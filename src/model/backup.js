import { validateBackup } from './core.js';
import { copyJourney } from './journey.js';

export function exportBackup(state) {
  return JSON.stringify({ version: 4, state }, null, 2);
}

export function backupState(data) {
  if (![2, 3, 4].includes(data?.version) || !validateBackup(data.state)) {
    throw new Error('Cadangan tidak valid.');
  }
  // Cadangan versi 2 dan 3 belum mengenal perjalanan, jadi koleksinya kosong.
  return { ...data.state, ...copyJourney(data.state) };
}

export function importBackup(text) {
  return backupState(JSON.parse(text));
}
