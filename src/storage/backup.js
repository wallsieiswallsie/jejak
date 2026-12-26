import { setSelection } from '../editor/selection.js';
import { exportBackup, readBackup } from '../model/backup.js';
import { journal } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { resetArchiveSelection } from '../photos/archive.js';
import { clearPhotoIntent } from '../photos/destination.js';
import { dateKey } from '../shared/dates.js';
import { byId } from '../shared/helpers.js';
import { save } from './archive.js';
import { render } from '../ui/render.js';
import { notify } from '../ui/toast.js';

export function download(blob, name) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBackup(state) {
  download(
    new Blob([exportBackup(state)], { type: 'application/json' }),
    'jejak-archive-' + dateKey() + '.json',
  );
}

let exporter = null;
// Mode akun mengumpulkan media dari server sebelum menulis cadangan.
export const setExporter = (value) => (exporter = value);

function doBackup() {
  if (exporter) return exporter();
  downloadBackup(session.state);
  notify('Backup mencakup jurnal, album, foto pribadi, dan riwayat lokasi bila ada.');
}

let pendingRestore = null;

export function bindStorageBackup() {
  byId('backup').onclick = () => byId('backupDialog').showModal();
  byId('backupDownload').onclick = byId('warningDownload').onclick = doBackup;
  if (document.body.dataset.storage === 'account') {
    byId('backupRestore').hidden = true;
    byId('restore').disabled = true;
    return;
  }
  byId('backupRestore').onclick = () => {
    byId('backupDialog').close();
    byId('restore').click();
  };
  byId('restore').onchange = async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    try {
      const { state, missing } = readBackup(await f.text());
      pendingRestore = state;
      byId('restoreSummary').textContent =
        state.journals.length +
        ' jurnal · ' +
        state.photos.length +
        ' foto · ' +
        state.albums.length +
        ' album · ' +
        (state.stickers || []).length +
        ' stiker' +
        (state.visits.length || state.tracks.length
          ? ' · ' +
            state.places.length +
            ' tempat · ' +
            state.visits.length +
            ' kunjungan · ' +
            state.tracks.length +
            ' lintasan'
          : '');
      byId('restoreMissing').hidden = !missing;
      byId('restoreMissing').textContent =
        'Cadangan ini tidak lengkap. ' +
        missing +
        ' gambar tidak terbaca saat diunduh dan memakai versi kecil atau kosong.';
      byId('restoreDialog').showModal();
    } catch {
      notify('Cadangan tidak valid. Arsip lama tetap utuh.');
    }
  };
  byId('restoreDialog').addEventListener('close', () => (pendingRestore = null));
  byId('restoreCurrentDownload').onclick = doBackup;
  byId('restoreConfirm').onclick = () => {
    if (!pendingRestore) return;
    const next = pendingRestore;
    clearPhotoIntent();
    session.albumView = null;
    byId('folderSearch').value = '';
    gallery.archiveSearch = '';
    session.state = next;
    if (!session.state.journals.some((j) => j.id === session.state.active))
      session.state.active = session.state.journals[0].id;
    session.state.spread = Math.max(
      0,
      Math.min(session.state.spread || 0, journal().spreads.length - 1),
    );
    session.pageTarget = session.state.leafSide === 1 ? 1 : 0;
    session.undoStack = [];
    session.redoStack = [];
    setSelection([]);
    resetArchiveSelection();
    save();
    render();
    byId('restoreDialog').close();
    notify('Cadangan dimuat. Periksa status penyimpanan.');
  };
}
