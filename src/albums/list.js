import { albumCard, albumCount, albumCover } from './cards.js';
import { albumById, albumChildren, albumPhotos, albumTrail } from './queries.js';
import { gallery, session } from '../model/session.js';
import { byId, escapeHtml } from '../shared/helpers.js';

export function drawFolders() {
  const active = session.view === 'albums';
  byId('archiveView').classList.toggle('is-albums', active);
  byId('folderNav').hidden =
    byId('folderTools').hidden =
    byId('folderSection').hidden =
    byId('folderManage').hidden =
    byId('folderMini').hidden =
      true;
  byId('createAlbum').classList.toggle('green', active && !session.albumView);
  byId('createAlbum').classList.toggle('outlined', !!session.albumView);
  byId('createAlbum').textContent = session.albumView ? '+ Subalbum' : '+ Album baru';
  if (!active) return;
  const a = albumById(session.albumView),
    q = !a ? byId('folderSearch').value.trim().toLocaleLowerCase('id') : '';
  const list = q
    ? session.state.albums.filter((item) => item.name.toLocaleLowerCase('id').includes(q))
    : albumChildren(session.albumView);
  if (!a && byId('folderSort').value === 'name')
    list.sort((x, y) =>
      x.name.localeCompare(y.name, 'id', {
        numeric: true,
      }),
    );
  byId('folderTools').hidden = !!a;
  byId('folderManage').hidden = byId('folderMini').hidden = byId('folderNav').hidden = !a;
  const photos = a ? albumPhotos(a.id) : [];
  byId('archiveSub').textContent = a
    ? albumCount(photos.length, list.length)
    : albumChildren(null).length +
      ' album utama · ' +
      session.state.albums.filter((it) => it.parentId).length +
      ' subalbum';
  if (a) {
    const trail = albumTrail(a.id);
    const crumb = (id, name) =>
      '<button data-jump="' + escapeHtml(id) + '">' + escapeHtml(name) + '</button>';
    byId('folderNav').innerHTML =
      crumb('', 'Semua album') +
      trail
        .slice(0, -1)
        .map((it) => '<span>/</span>' + crumb(it.id, it.name))
        .join('') +
      '<span>/</span><strong aria-current="page">' +
      escapeHtml(a.name) +
      '</strong>';
    const nav = byId('folderNav');
    nav.scrollLeft = nav.scrollWidth;
    requestAnimationFrame(() => {
      nav.scrollLeft = nav.scrollWidth;
    });
    byId('folderMini').innerHTML = albumCover(a, photos) + '<span>Ubah sampul</span>';
    byId('uploadAlbum').textContent = '+ Tambah foto';
    byId('archiveControls').hidden = !photos.length && !gallery.archiveMulti;
  }
  byId('folderSection').hidden = !!a && !list.length;
  byId('folderSection').innerHTML =
    (a ? '<h2>Subalbum</h2>' : q ? '<h2>' + list.length + ' hasil pencarian</h2>' : '') +
    (list.length
      ? '<div class="folder-grid">' + list.map((it) => albumCard(it, !!q)).join('') + '</div>'
      : '<div class="archive-empty">' +
        (q
          ? 'Album tidak ditemukan. Coba nama lain.'
          : 'Buat album pertamamu untuk mulai mengelompokkan foto.') +
        '</div>');
  byId('herePhotos').hidden = !a || !photos.length;
}
