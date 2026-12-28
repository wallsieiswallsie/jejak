import { backupVersion } from '../../model/backup.js';
import { mediaId } from '../../shared/media.js';

const parallel = 3;
// PNG 1 × 1 transparan untuk gambar yang sama sekali tidak terbaca.
const blank =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const dataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// Setiap gambar arsip dengan pengganti bila berkas utamanya tidak terbaca. Miniatur bersifat
// opsional karena dapat dibuat ulang dari foto.
function wanted(state) {
  const list = [];
  for (const p of state.photos) {
    if (mediaId(p.data)) list.push({ row: p, key: 'data', spare: [p.preview, p.thumb] });
    if (mediaId(p.thumb)) list.push({ row: p, key: 'thumb', optional: true });
  }
  for (const a of state.albums)
    if (mediaId(a.coverImage)) list.push({ row: a, key: 'coverImage', drop: true });
  for (const s of state.stickers)
    if (mediaId(s.data)) list.push({ row: s, key: 'data', spare: [] });
  return list;
}

// Menyalin keadaan lalu mengganti setiap rujukan dengan hasil place(blob). read membaca berkas
// asli. Rujukan, token atau alamat sementara tidak pernah tertinggal di hasil.
async function collect(source, read, place, { signal, onProgress }) {
  const state = {
    ...source,
    photos: source.photos.map((p) => ({ ...p })),
    albums: source.albums.map((a) => ({ ...a })),
    stickers: (source.stickers ?? []).map((s) => ({ ...s })),
  };
  const list = wanted(state);
  const missing = [];
  const known = new Map();
  let next = 0,
    done = 0,
    bytes = 0;
  const load = (value) => {
    if (!known.has(value))
      known.set(
        value,
        read(mediaId(value), signal).then(async (blob) => {
          bytes += Math.ceil(blob.size / 3) * 4;
          return place(await dataUrl(blob));
        }),
      );
    return known.get(value);
  };
  async function resolve({ row, key, spare = [], optional, drop }) {
    try {
      row[key] = await load(row[key]);
    } catch (error) {
      signal?.throwIfAborted();
      if (optional) return void delete row[key];
      missing.push({ id: row.id, name: row.name, code: error.code ?? null });
      if (drop) return void (row[key] = null);
      for (const value of spare.filter(mediaId)) {
        const found = await load(value).catch(() => null);
        if (found) return void (row[key] = found);
      }
      row[key] = place(blank);
    }
  }
  async function worker() {
    while (next < list.length) {
      signal?.throwIfAborted();
      await resolve(list[next++]);
      onProgress?.(++done, list.length);
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker));
  for (const p of state.photos) delete p.preview;
  return { state, missing, bytes };
}

export const materialize = (state, read, options = {}) =>
  collect(state, read, (value) => value, options);

// Gambar disimpan sebagai potongan Blob, jadi arsip besar tidak menjadi satu string raksasa.
export async function exportArchive(source, read, options = {}) {
  const mark = 'media-' + crypto.randomUUID() + '-';
  const parts = [];
  const place = (value) => mark + (parts.push(new Blob([value])) - 1) + ';';
  const { state, missing, bytes } = await collect(source, read, place, options);
  const backup = {
    version: backupVersion(state),
    ...(missing.length && { incomplete: missing }),
    state,
  };
  const pieces = JSON.stringify(backup, null, 2).split(new RegExp(mark + '(\\d+);'));
  const blob = new Blob(
    pieces.map((piece, i) => (i % 2 ? parts[Number(piece)] : piece)),
    { type: 'application/json' },
  );
  return { blob, missing, bytes };
}
