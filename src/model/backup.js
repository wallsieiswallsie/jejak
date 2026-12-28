import { validateBackup } from './core.js';
import { copyJourney } from './journey.js';

export const backupVersion = (state) =>
  state.journals.some((j) => j.spreads.some((s) => s.items.some((i) => i.scope || i.art))) ? 5 : 4;
export function exportBackup(state) {
  return JSON.stringify({ version: backupVersion(state), state }, null, 2);
}

export function backupState(data) {
  if (![2, 3, 4, 5].includes(data?.version) || !validateBackup(data.state)) {
    throw new Error('Cadangan tidak valid.');
  }
  // Cadangan versi 2 dan 3 belum mengenal perjalanan, jadi koleksinya kosong.
  return { ...data.state, ...copyJourney(data.state) };
}

// Cadangan yang dibuat saat sebagian gambar tidak terbaca menyebut jumlahnya sendiri.
export const missingImages = (data) =>
  Array.isArray(data?.incomplete) ? data.incomplete.length : 0;

export function readBackup(text) {
  const data = JSON.parse(text);
  return { state: backupState(data), missing: missingImages(data) };
}

export const importBackup = (text) => readBackup(text).state;
