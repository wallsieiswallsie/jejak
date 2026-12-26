import { folderOptions } from '../albums/queries.js';
import { renderPanel } from '../editor/inspector.js';
import { selectOnly } from '../editor/selection.js';
import { planPhotos } from '../model/core.js';
import { change, undo } from '../model/history.js';
import { gallery, session } from '../model/session.js';
import { resolveDestination, selectDestination } from './destination.js';
import { applyPhotoPlan, openPlacement } from './placement.js';
import { mediaService, readPhoto } from './source.js';
import { byId, escapeHtml } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';

export function beginUpload(intent) {
  gallery.uploadIntent = intent;
  byId('upload').multiple = intent.kind !== 'replace';
  byId('upload').value = '';
  byId('upload').click();
}

export function openUploadDestination(album) {
  byId('uploadDestination').innerHTML =
    '<option value="">Ruang Tunggu</option>' +
    folderOptions({
      photosOnly: true,
    });
  byId('uploadDestination').value = album && album !== 'demoTravel' ? album : '';
  mediaService()?.prepareDialog();
  byId('uploadTargetDialog').showModal();
}

let running = null;

export const importing = () => !!running;

// Hasil tetap berurutan seperti pilihan pengguna walaupun beberapa berkas dikirim bersamaan.
async function readAll(list, intent, signal, onProgress) {
  const service = mediaService();
  const results = new Array(list.length);
  const album = intent.kind === 'archive' ? intent.album : '';
  const options = { signal, destination: intent.destination };
  let next = 0,
    done = 0,
    stopped = null;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      const source = list[i];
      if (signal.aborted || stopped) {
        results[i] = { source, error: stopped, skipped: true };
        continue;
      }
      try {
        const photo = source.driveId
          ? await service.link(source, album, options)
          : await readPhoto(source, album, options);
        results[i] = { source, photo };
      } catch (error) {
        results[i] = { source, error, skipped: signal.aborted };
        if (service?.stopsBatch(error)) stopped = error;
      }
      onProgress(++done);
    }
  }
  await Promise.all(Array.from({ length: service?.parallel ?? 1 }, worker));
  return results;
}

function showProblems(failed, cancelled) {
  const service = mediaService();
  const first = failed.find((item) => !item.skipped)?.error;
  const stopped = first && service.stopsBatch(first);
  byId('uploadProblemMessage').textContent = cancelled
    ? 'Unggahan dihentikan. Foto yang sudah selesai tetap disimpan.'
    : stopped
      ? service.describe(first)
      : 'Foto lain sudah tersimpan. Hanya foto berikut yang perlu diulang.';
  byId('uploadProblemList').innerHTML = failed
    .slice(0, 50)
    .map(
      ({ source, error, skipped }) =>
        '<li><strong>' +
        escapeHtml(source.name ?? 'Foto dari Google Drive') +
        '</strong><small>' +
        escapeHtml(skipped || stopped ? 'Belum dikirim' : service.describe(error)) +
        '</small></li>',
    )
    .join('');
  byId('uploadProblemStorage').hidden = !stopped;
  byId('uploadProblemDialog').showModal();
}

export async function importPhotos(files, intent = gallery.uploadIntent) {
  gallery.uploadIntent = null;
  const list = Array.from(files);
  if (!list.length) {
    gallery.replacingPhoto = null;
    return;
  }
  if (running) return notify('Tunggu sampai unggahan sebelumnya selesai atau batalkan dahulu.');
  intent = intent || {
    kind: 'archive',
    album: '',
  };
  const service = mediaService();
  const gen = ++gallery.importGeneration;
  if (intent.kind === 'replace') list.splice(1);
  const progress = byId('importProgress');
  const verb = service ? 'Mengunggah ' : 'Membaca ';
  const count = (n) =>
    (byId('importStatus').textContent = verb + n + ' / ' + list.length + ' foto…');
  const controller = (running = new AbortController());
  byId('importCancel').hidden = !service;
  byId('importCancel').disabled = false;
  byId('retryImport').hidden = true;
  progress.hidden = false;
  count(0);
  let results;
  try {
    results = await readAll(list, intent, controller.signal, count);
  } finally {
    running = null;
    progress.hidden = true;
  }
  const incoming = results.filter((r) => r.photo).map((r) => r.photo);
  const failed = results.filter((r) => !r.photo);
  gallery.failedImports = failed.map((r) => r.source);
  gallery.failedDestination = intent.destination;
  if (failed.length) {
    byId('retryImport').hidden = false;
    byId('retryImport').textContent = 'Coba lagi ' + failed.length + ' foto gagal';
    if (service) showProblems(failed, controller.signal.aborted);
  }
  if (gen !== gallery.importGeneration && (!service || intent.kind !== 'archive')) {
    gallery.replacingPhoto = null;
    if (!service || !incoming.length) {
      notify('Tujuan berubah. Impor dibatalkan; coba lagi.');
      return;
    }
    // Berkas sudah tersimpan, jadi fotonya menunggu di Ruang Tunggu.
    intent = { kind: 'archive', album: '' };
  }
  gallery.replacingPhoto = null;
  if (!incoming.length) {
    if (!service) notify('Tidak ada foto berhasil dibaca.');
    return;
  }
  if (intent.kind === 'archive') {
    const a = session.state.albums.some((a) => a.id === intent.album && a.id !== 'demoTravel')
      ? intent.album
      : '';
    incoming.forEach((p) => (p.album = a));
    change(() => session.state.photos.push(...incoming));
    notify(
      incoming.length +
        ' foto berhasil ditambahkan' +
        (failed.length ? ' · ' + failed.length + ' gagal.' : '.'),
      undo,
    );
    return;
  }
  const dest = resolveDestination(intent);
  if (intent.kind === 'replace') {
    const it = dest?.j.spreads[dest.i].items.find(
      (x) => x.id === intent.itemId && x.type === 'photo' && !x.locked,
    );
    if (!it) {
      notify('Foto tujuan tidak tersedia.');
      return;
    }
    change(() => {
      session.state.photos.push(incoming[0]);
      it.photo = incoming[0].id;
      selectDestination(dest.j, dest.leaf);
      selectOnly(it);
    });
    notify('Foto berhasil diganti.', undo);
    return;
  }
  if (!dest) {
    notify('Halaman tujuan tidak tersedia.');
    return;
  }
  if (incoming.length === 1) {
    const plan = planPhotos(dest.j, dest.leaf, 1);
    change(() => {
      session.state.photos.push(...incoming);
      applyPhotoPlan(dest.j, incoming, plan);
    });
    notify('Foto ditempel di halaman ' + (plan.starts + 1) + '.', undo);
  } else {
    openPlacement(
      incoming.map((p) => p.id),
      incoming,
      intent,
    );
    notify(
      incoming.length +
        ' foto siap disusun' +
        (failed.length ? ' · ' + failed.length + ' gagal.' : '.'),
    );
  }
}

export function bindPhotosImport() {
  if (document.body.dataset.storage === 'account')
    byId('upload').accept = 'image/jpeg,image/png,image/webp';
  byId('uploadTargetCancel').onclick = () => byId('uploadTargetDialog').close();
  byId('uploadTargetConfirm').onclick = () => {
    const album = byId('uploadDestination').value;
    byId('uploadTargetDialog').close();
    beginUpload({
      kind: 'archive',
      album,
      destination: byId('uploadStorage').value || undefined,
    });
  };
  byId('upload').addEventListener('cancel', () => {
    gallery.replacingPhoto = null;
    gallery.uploadIntent = null;
    if (session.panel === 'photos' && session.view === 'journal') renderPanel();
  });
  byId('retryImport').onclick = () => {
    const list = gallery.failedImports.slice();
    if (list.length)
      importPhotos(list, {
        kind: 'archive',
        album: session.albumView && session.albumView !== 'demoTravel' ? session.albumView : '',
        destination: gallery.failedDestination,
      });
  };
  byId('importCancel').onclick = () => {
    byId('importCancel').disabled = true;
    byId('importStatus').textContent = 'Menghentikan unggahan…';
    running?.abort();
  };
  byId('uploadProblemRetry').onclick = () => {
    byId('uploadProblemDialog').close();
    byId('retryImport').click();
  };
  window.addEventListener('beforeunload', (event) => {
    if (running) event.preventDefault();
  });
  byId('uploadAlbum').onclick = () => openUploadDestination(session.albumView);
  byId('upload').onchange = (ev) => {
    const files = Array.from(ev.target.files);
    ev.target.value = '';
    importPhotos(files);
  };
}
