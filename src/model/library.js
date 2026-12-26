import { session } from './session.js';

// Keadaan daftar foto akun yang dimuat bertahap. Tidak ikut riwayat edit maupun cadangan.
export const library = {
  complete: true,
  failed: false,
  total: 0,
  loaded: 0,
  counts: new Map(),
  // Letak berkas per foto: { storage, status, linked }.
  places: new Map(),
  // ID media yang dapat dibaca langsung dari JEJAK Cloud.
  cloud: new Set(),
};

const positions = new Map();
export const setPosition = (id, position) => positions.set(id, position);

export function mergeInto(state, rows) {
  const known = new Set(state.photos.map((p) => p.id));
  const fresh = rows.filter((row) => !known.has(row.id));
  if (!fresh.length) return;
  const at = (photo) => positions.get(photo.id) ?? Infinity;
  const list = [...state.photos, ...fresh.map((row) => ({ ...row }))];
  state.photos = list
    .map((photo, i) => ({ photo, i, at: at(photo) }))
    .sort((a, b) => (a.at === b.at ? a.i - b.i : a.at - b.at))
    .map(({ photo }) => photo);
}

// Undo tidak boleh mengeluarkan foto yang baru selesai dimuat, jadi semua salinan ikut dilengkapi.
export function mergePhotos(rows) {
  for (const state of [session.state, ...session.undoStack, ...session.redoStack])
    mergeInto(state, rows);
}

export const photoCount = (album, loaded) =>
  library.complete ? loaded : Math.max(loaded, library.counts.get(album) ?? 0);

// Rujukan berkas berubah di luar riwayat edit, misalnya sesudah berkas ditautkan ulang.
export function patchPhoto(id, fields) {
  for (const state of [session.state, ...session.undoStack, ...session.redoStack]) {
    const photo = state.photos.find((p) => p.id === id);
    if (photo) Object.assign(photo, fields);
  }
}
