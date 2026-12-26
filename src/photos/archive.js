import { drawFolders } from '../albums/list.js';
import { albumById, albumChildren } from '../albums/queries.js';
import { gallery, session } from '../model/session.js';
import { orderedPhotos, photoMonths } from '../model/gallery.js';
import { library } from '../model/library.js';
import { bindGrid, clearGrid, renderGrid } from './grid.js';
import { mediaService } from './source.js';
import { photoMarkup } from './markup.js';
import { dateLabel } from '../shared/dates.js';
import { byId, escapeHtml } from '../shared/helpers.js';

let archiveSort = 'new',
  archiveVisible = [];

function filteredPhotos() {
  let list = session.state.photos.filter((p) => !p.isDemo),
    photos = session.albumView
      ? session.state.photos.filter((p) => p.album === session.albumView)
      : session.view === 'inbox'
        ? list.filter((p) => !p.album)
        : list;
  return orderedPhotos(photos, gallery.archiveSearch, archiveSort);
}

export function renderArchive() {
  if (session.albumView && !albumById(session.albumView)) {
    session.albumView = null;
    gallery.archiveSearch = '';
    resetArchiveSelection();
  }
  byId('herePhotos').hidden = true;
  const overview = session.view === 'albums' && !session.albumView,
    album = session.state.albums.find((a) => a.id === session.albumView);
  byId('createAlbum').classList.toggle('hidden', session.view !== 'albums');
  byId('archiveControls').hidden = overview;
  byId('archiveSearch').value = gallery.archiveSearch;
  byId('archiveSort').value = archiveSort;
  const titles = {
    inbox: ['Ruang Tunggu', 'Foto baru menunggu di sini sampai kamu memilih album.'],
    albums: ['Album', 'Kelompokkan foto tanpa menggandakan file.'],
    timeline: ['Linimasa', 'Kenangan menurut tanggal. Tanggal berkas dapat dikoreksi.'],
  };
  byId('archiveTitle').textContent = album ? album.name : titles[session.view][0];
  byId('archiveSub').textContent = album ? 'Foto dalam album ini.' : titles[session.view][1];
  byId('uploadAlbum').textContent =
    album && !album.id.startsWith('demo') ? 'Tambahkan ke ' + album.name : 'Tambah foto';
  byId('uploadAlbum').hidden = overview || album?.id === 'demoTravel';
  drawFolders();
  if (overview) {
    clearGrid(byId('archiveContent'));
    archiveVisible = [];
    syncArchiveActions();
    return;
  }
  const photos = filteredPhotos();
  archiveVisible = photos.map((p) => p.id);
  const card = (p) =>
    '<article class="archive-card ' +
    (gallery.archiveSelected.has(p.id) ? 'chosen' : '') +
    '"><button class="photo-card-preview" ' +
    (gallery.archiveMulti ? 'data-select-photo' : 'data-preview-photo') +
    '="' +
    escapeHtml(p.id) +
    '" aria-label="' +
    (gallery.archiveMulti ? 'Pilih ' : 'Pratinjau ') +
    escapeHtml(p.name) +
    '">' +
    photoMarkup(p, true) +
    (gallery.archiveMulti
      ? '<span class="photo-check" aria-hidden="true">' +
        (gallery.archiveSelected.has(p.id) ? '✓' : '') +
        '</span>'
      : '') +
    '</button><div class="archive-card-meta"><div><strong title="' +
    escapeHtml(p.name) +
    '">' +
    escapeHtml(p.name) +
    '</strong><small>' +
    escapeHtml(dateLabel(p.date)) +
    (p.dateSource === 'capture' ? ' · Diambil' : p.isDemo ? ' · Contoh' : ' · Berkas') +
    '</small></div><button class="icon-btn photo-menu" data-preview-photo="' +
    escapeHtml(p.id) +
    '" aria-label="Tindakan ' +
    escapeHtml(p.name) +
    '">⋯</button></div></article>';
  const content = byId('archiveContent');
  if (!photos.length) {
    const hasChildren = album && albumChildren(album.id).length;
    const empty = !library.complete
      ? 'Foto masih dimuat'
      : gallery.archiveSearch
        ? 'Tidak ada hasil'
        : session.view === 'inbox'
          ? 'Ruang Tunggu masih kosong'
          : hasChildren
            ? 'Belum ada foto langsung di sini'
            : 'Belum ada foto';
    const hint = !library.complete
      ? 'Hasilnya muncul begitu daftar foto selesai dibaca.'
      : gallery.archiveSearch
        ? 'Coba kata kunci lain.'
        : session.view === 'inbox'
          ? 'Foto baru menunggu di sini sampai kamu memilih album.'
          : album
            ? 'Pilih “Tambah foto” untuk mengisi album ini atau buat subalbum.'
            : 'Tambahkan foto kenangan dari perangkatmu.';
    clearGrid(content);
    content.innerHTML =
      '<div class="archive-empty"><strong>' + empty + '</strong><p>' + hint + '</p></div>';
  } else if (session.view === 'timeline') {
    const title = (month) =>
      new Date(month + '-01T12:00:00').toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric',
      });
    renderGrid(
      content,
      photoMonths(photos).map(({ month, photos }) => ({ title: title(month), photos })),
      card,
    );
  } else renderGrid(content, [{ photos }], card);
  syncArchiveActions();
}

function syncLoading() {
  byId('archiveLoading').hidden = library.complete;
  byId('archiveLoadRetry').hidden = !library.failed;
  byId('archiveLoadingText').textContent = library.failed
    ? 'Sebagian daftar foto belum termuat. Foto yang tampil tetap dapat dipakai.'
    : 'Memuat daftar foto ' + library.loaded + ' dari ' + library.total + '…';
}

function syncArchiveActions() {
  syncLoading();
  const n = gallery.archiveSelected.size;
  byId('archiveCloud').hidden = !mediaService()?.canMove();
  byId('archiveCloud').disabled = !n;
  byId('archiveActions').hidden = !gallery.archiveMulti;
  byId('archiveSelectedCount').textContent = n + ' dipilih';
  byId('archiveMulti').classList.toggle('active', gallery.archiveMulti);
  byId('archiveMulti').setAttribute('aria-pressed', String(gallery.archiveMulti));
  byId('archiveMulti').textContent = gallery.archiveMulti ? 'Mode pilih aktif' : 'Pilih banyak';
  ['archiveMove', 'archiveNewAlbum', 'archivePaste'].forEach((id) => (byId(id).disabled = !n));
  // Pilihan semua hasil baru benar sesudah daftar lengkap.
  byId('archiveAll').disabled = !library.complete;
  byId('archiveUndo').disabled = !session.undoStack.length;
  byId('archiveUndoSingle').hidden = gallery.archiveMulti || !session.undoStack.length;
}

export function togglePhotoSelection(id) {
  if (gallery.archiveSelected.has(id)) gallery.archiveSelected.delete(id);
  else gallery.archiveSelected.add(id);
  renderArchive();
}

export function resetArchiveSelection() {
  gallery.archiveSelected.clear();
  gallery.archiveMulti = false;
}

export function bindPhotosArchive() {
  bindGrid();
  byId('archiveSearch').oninput = (ev) => {
    gallery.archiveSearch = ev.target.value;
    renderArchive();
  };
  byId('archiveSort').onchange = (ev) => {
    archiveSort = ev.target.value;
    renderArchive();
  };
  byId('archiveMulti').onclick = () => {
    gallery.archiveMulti = !gallery.archiveMulti;
    if (!gallery.archiveMulti) gallery.archiveSelected.clear();
    renderArchive();
  };
  byId('archiveCancel').onclick = () => {
    resetArchiveSelection();
    renderArchive();
  };
  byId('archiveAll').onclick = () => {
    archiveVisible.forEach((id) => gallery.archiveSelected.add(id));
    renderArchive();
  };
}
