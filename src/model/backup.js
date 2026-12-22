import { validateBackup } from './core.js';

export function exportBackup(state) {
  return JSON.stringify({ version: 3, state }, null, 2);
}

export function backupState(data) {
  if (![2, 3].includes(data?.version) || !validateBackup(data.state)) {
    throw new Error('Cadangan tidak valid.');
  }
  return data.state;
}

export function importBackup(text) {
  return backupState(JSON.parse(text));
}
