import { folderOptions } from '../albums/queries.js';
import { renderPanel } from '../editor/inspector.js';
import { selectOnly } from '../editor/selection.js';
import { localDate, planPhotos } from '../model/core.js';
import { change, undo } from '../model/history.js';
import { gallery, session } from '../model/session.js';
import { resolveDestination, selectDestination } from './destination.js';
import { applyPhotoPlan, openPlacement } from './placement.js';
import { fileData } from '../shared/files.js';
import { maxImageBytes, thumbnailQuality, thumbnailSize } from '../shared/image-settings.js';
import { byId, uid } from '../shared/helpers.js';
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
  byId('uploadTargetDialog').showModal();
}

export async function readPhoto(f, album) {
  if (!f.type.startsWith('image/')) throw new Error('Bukan gambar');
  const account = document.body.dataset.storage === 'account';
  if (
    account &&
    (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > maxImageBytes)
  )
    throw new Error('Format atau ukuran tidak didukung');
  const data = await fileData(f),
    img = new Image();
  img.src = data;
  await img.decode();
  if (
    account &&
    (Math.max(img.naturalWidth, img.naturalHeight) > 8192 ||
      img.naturalWidth * img.naturalHeight > 25000000)
  )
    throw new Error('Dimensi melebihi batas');
  const c = document.createElement('canvas'),
    scale = Math.min(1, thumbnailSize / Math.max(img.naturalWidth, img.naturalHeight));
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return {
    id: uid(),
    name: f.name,
    data,
    thumb: c.toDataURL('image/jpeg', thumbnailQuality / 100),
    date: localDate(f.lastModified || Date.now()),
    fileDate: localDate(f.lastModified || Date.now()),
    dateSource: 'file',
    album,
    isDemo: false,
  };
}

async function importPhotos(files, intent = gallery.uploadIntent) {
  gallery.uploadIntent = null;
  const list = Array.from(files);
  if (!list.length) {
    gallery.replacingPhoto = null;
    return;
  }
  intent = intent || {
    kind: 'archive',
    album: '',
  };
  const gen = ++gallery.importGeneration,
    incoming = [],
    failed = [];
  if (intent.kind === 'replace') list.splice(1);
  const progress = byId('importProgress');
  progress.hidden = false;
  progress.textContent = 'Membaca 0 / ' + list.length + ' foto…';
  for (let i = 0; i < list.length; i++) {
    try {
      incoming.push(await readPhoto(list[i], intent.kind === 'archive' ? intent.album : ''));
    } catch {
      failed.push(list[i]);
    }
    progress.textContent = 'Membaca ' + (i + 1) + ' / ' + list.length + ' foto…';
  }
  gallery.failedImports = failed;
  progress.hidden = true;
  if (failed.length) {
    byId('retryImport').hidden = false;
    byId('retryImport').textContent = 'Coba lagi ' + failed.length + ' foto gagal';
  } else byId('retryImport').hidden = true;
  if (gen !== gallery.importGeneration) {
    gallery.replacingPhoto = null;
    notify('Tujuan berubah. Impor dibatalkan; coba lagi.');
    return;
  }
  gallery.replacingPhoto = null;
  if (!incoming.length) {
    notify(
      document.body.dataset.storage === 'account'
        ? 'Gunakan JPEG, PNG, atau WebP statis hingga 10 MiB, 8.192 piksel per sisi dan 25 MP.'
        : 'Tidak ada foto berhasil dibaca.',
    );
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
      });
  };
  byId('uploadAlbum').onclick = () => openUploadDestination(session.albumView);
  byId('upload').onchange = (ev) => {
    const files = Array.from(ev.target.files);
    ev.target.value = '';
    importPhotos(files);
  };
}
