import { escapeHtml } from './helpers.js';

// Mode akun menyimpan rujukan media, bukan base64. Arsip offline tetap memakai data URL.
const scheme = 'jejak-media:';
const pattern = /^jejak-media:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const mediaRef = (id) => (id ? scheme + id : undefined);
export const mediaId = (value) =>
  typeof value === 'string' && pattern.test(value) ? value.slice(scheme.length) : null;
export const isImage = (value) =>
  typeof value === 'string' && (value.startsWith('data:image/') || pattern.test(value));

let loader = null;
export const setMediaLoader = (value) => (loader = value);

// Rujukan dimuat saat gambar mendekati layar. Ukuran dan posisi wadah tidak bergantung pada muatannya.
export function imageSource(value) {
  const id = mediaId(value);
  return id ? 'data-media="' + id + '"' : 'src="' + escapeHtml(value) + '"';
}

export async function imageUrl(value) {
  const id = mediaId(value);
  return id ? loader.url(id) : value;
}

export async function imageBlob(value) {
  const id = mediaId(value);
  if (id) return loader.blob(id);
  const bytes = Uint8Array.from(atob(value.slice(value.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: value.slice(5, value.indexOf(';')) });
}

export async function downloadImage(value, name) {
  const a = document.createElement('a');
  a.href = await imageUrl(value);
  a.download = name;
  a.click();
}

// Cetak menunggu gambar halaman yang terlihat. Gambar yang gagal tidak menahan pencetakan.
export const settleImages = (root) =>
  Promise.allSettled(
    Array.from(root.querySelectorAll('img[data-media]'), (img) =>
      imageUrl(scheme + img.dataset.media).then(() => img.decode()),
    ),
  );

// Halaman jurnal berikutnya disiapkan tanpa menahan yang sedang dibaca.
export function prefetchImages(values) {
  const ids = values.map(mediaId).filter(Boolean);
  if (ids.length) loader?.prefetch(ids);
}
