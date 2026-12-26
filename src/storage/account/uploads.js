import { mediaRef } from '../../shared/media.js';
import { localDate } from '../../model/core.js';
import { maxImageBytes } from '../../shared/image-settings.js';

// Sesudah salah satu masalah ini, foto berikutnya pasti gagal juga. Batch berhenti dan sisanya
// dapat dicoba lagi tanpa mengunggah ulang yang sudah selesai.
const blocking = new Set([
  'STORAGE_REQUIRED',
  'NOT_CONFIGURED',
  'DRIVE_RECONNECT',
  'DRIVE_FULL',
  'CLOUD_QUOTA',
  'CLOUD_PLAN_REQUIRED',
  'CLOUD_SUSPENDED',
]);
export const stopsBatch = (error) => blocking.has(error.code) || error.status === 401;

const retryable = (error) => !error.status || [423, 429, 503].includes(error.status);
const invalid = (message) => Object.assign(new Error(message), { status: 422, code: 'FILE' });

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

export function accountUploads(request) {
  const keys = new WeakMap();
  // Kunci menempel pada berkas dan tujuan, jadi percobaan ulang tidak membuat salinan kedua.
  function keyFor(source, destination = '') {
    if (!keys.has(source)) keys.set(source, new Map());
    const saved = keys.get(source);
    if (!saved.has(destination)) saved.set(destination, crypto.randomUUID());
    return saved.get(destination);
  }
  async function send(path, body, options) {
    for (let n = 1; ; n++) {
      try {
        return await request(path, 'POST', body, options);
      } catch (error) {
        if (options.signal?.aborted || n >= 4 || !retryable(error)) throw error;
        await pause(700 * 2 ** n * (0.5 + Math.random() / 2), options.signal);
      }
    }
  }
  const fields = (images) => ({
    id: crypto.randomUUID(),
    data: mediaRef(images.original.id),
    thumb: mediaRef(images.thumbnail.id),
    preview: mediaRef(images.preview?.id),
  });
  return {
    parallel: 2,
    stopsBatch,
    async photo(file, { signal, destination } = {}) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
        throw invalid('Format tidak didukung. Gunakan JPEG, PNG, atau WebP statis.');
      if (file.size > maxImageBytes) throw invalid('Ukuran melebihi 10 MiB.');
      const key = keyFor(file, destination);
      return fields(await send('media/photo', file, { signal, destination, key }));
    },
    // Berkas pilihan di Drive ditautkan. Byte aslinya tetap di tempat semula.
    async link(source, album, { signal } = {}) {
      const body = { file_id: source.driveId };
      const { name, images } = await send('storage/drive/link', body, {
        signal,
        key: keyFor(source),
      });
      const date = localDate(Date.now());
      return {
        ...fields(images),
        name,
        date,
        fileDate: date,
        dateSource: 'file',
        album,
        isDemo: false,
      };
    },
  };
}
