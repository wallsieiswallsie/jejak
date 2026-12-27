import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { setSelection } from '../editor/selection.ts';
import type { Archive } from '../model/archive.ts';
import { exportBackup, readBackup } from '../model/backup.js';
import { journal } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { resetArchiveSelection } from '../photos/archive.ts';
import { clearPhotoIntent } from '../photos/destination.ts';
import { dateKey } from '../shared/dates.js';
import { render } from '../ui/render.ts';
import { notify } from '../ui/toast.ts';
import { save } from './archive.js';

export const accountMode = () => document.body.dataset.storage === 'account';

// Kemajuan pembacaan media akun. Mode lokal mengunduh tanpa langkah ini.
export const backupView = signal({
  progress: '',
  problems: [] as string[],
  running: false,
  incomplete: false,
});
export const restoreView = signal<{ state: Archive; summary: string; missing: number } | null>(
  null,
);

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBackup(state: Archive) {
  download(
    new Blob([exportBackup(state)], { type: 'application/json' }),
    'jejak-archive-' + dateKey() + '.json',
  );
}

// Mode akun mengumpulkan media dari server sebelum menulis cadangan.
interface Exporter {
  run(): Promise<void>;
  cancel(): void;
  partial(): void;
}
let exporter: Exporter | null = null;
export const setExporter = (value: Exporter) => {
  exporter = value;
};
export function startBackup() {
  if (exporter) return void exporter.run();
  downloadBackup(session.state);
  notify('Backup mencakup jurnal, album, foto pribadi, dan riwayat lokasi bila ada.');
}
export const cancelBackup = () => exporter?.cancel();
export const downloadPartial = () => exporter?.partial();

function summarize(state: Archive) {
  const { journals, photos, albums, stickers = [], places, visits, tracks } = state;
  const journey =
    visits.length || tracks.length
      ? [places.length + ' tempat', visits.length + ' kunjungan', tracks.length + ' lintasan']
      : [];
  return [
    journals.length + ' jurnal',
    photos.length + ' foto',
    albums.length + ' album',
    stickers.length + ' stiker',
    ...journey,
  ].join(' · ');
}

export async function openRestore(file: File) {
  try {
    const { state, missing } = readBackup(await file.text()) as {
      state: Archive;
      missing: number;
    };
    restoreView.publish({ state, missing, summary: summarize(state) });
    showDialog('restoreDialog');
  } catch {
    notify('Cadangan tidak valid. Arsip lama tetap utuh.');
  }
}

export function confirmRestore() {
  const next = restoreView.read()?.state;
  if (!next) return;
  clearPhotoIntent();
  session.albumView = null;
  gallery.folderSearch = gallery.archiveSearch = '';
  session.state = next;
  if (!next.journals.some((j) => j.id === next.active)) next.active = next.journals[0].id;
  next.spread = Math.max(0, Math.min(next.spread || 0, journal().spreads.length - 1));
  session.pageTarget = next.leafSide === 1 ? 1 : 0;
  session.undoStack = [];
  session.redoStack = [];
  setSelection([]);
  resetArchiveSelection();
  save();
  render();
  closeDialog('restoreDialog');
  notify('Cadangan dimuat. Periksa status penyimpanan.');
}
