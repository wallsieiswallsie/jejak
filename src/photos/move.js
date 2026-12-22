import { albumById, albumColors, folderOptions, nameTaken } from '../albums/queries.js';
import { change, undo } from '../model/history.js';
import { photo } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { resetArchiveSelection } from './archive.js';
import { byId, uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';

export function openMove(ids, newAlbum = false) {
  gallery.movingIds = ids.filter((id) => photo(id) && !photo(id).isDemo);
  if (!gallery.movingIds.length) {
    notify('Foto contoh tidak dapat dipindahkan.');
    return;
  }
  byId('moveAlbumCount').textContent = gallery.movingIds.length + ' foto dipilih';
  byId('moveAlbumSelect').innerHTML =
    '<option value="">Ruang Tunggu</option>' +
    folderOptions({
      photosOnly: true,
    }) +
    '<option value="__new">+ Buat album baru</option>';
  byId('moveAlbumSelect').value = newAlbum ? '__new' : '';
  byId('moveParent').innerHTML = '<option value="">Semua album</option>' + folderOptions();
  byId('moveParent').value = session.albumView || '';
  byId('moveAlbumNewName').setCustomValidity('');
  byId('moveParentLabel').hidden = byId('moveAlbumNewLabel').hidden = !newAlbum;
  byId('moveAlbumNewName').value = '';
  byId('moveAlbumDialog').showModal();
}

export function bindPhotosMove() {
  byId('archiveMove').onclick = () => openMove([...gallery.archiveSelected]);
  byId('archiveNewAlbum').onclick = () => openMove([...gallery.archiveSelected], true);
  byId('moveAlbumSelect').onchange = (ev) =>
    (byId('moveParentLabel').hidden = byId('moveAlbumNewLabel').hidden =
      ev.target.value !== '__new');
  byId('moveParent').onchange = byId('moveAlbumNewName').oninput = () =>
    byId('moveAlbumNewName').setCustomValidity('');
  byId('moveAlbumConfirm').onclick = () => {
    let target = byId('moveAlbumSelect').value;
    const field = byId('moveAlbumNewName'),
      name = field.value.trim(),
      parentId = byId('moveParent').value || null;
    if (target === '__new' && (!name || nameTaken(name, parentId))) {
      field.setCustomValidity(name ? 'Nama sudah dipakai di lokasi ini.' : 'Masukkan nama album.');
      field.reportValidity();
      return;
    }
    const ids = new Set(gallery.movingIds);
    let reverted = false;
    change(() => {
      if (target === '__new') {
        target = uid();
        session.state.albums.push({
          id: target,
          name,
          parentId,
          tone: session.state.albums.length % albumColors.length,
        });
      }
      session.state.photos
        .filter((p) => ids.has(p.id) && !p.isDemo)
        .forEach((p) => {
          const prev = albumById(p.album);
          if (prev && prev.id !== target && prev.coverPhoto === p.id) {
            prev.coverPhoto = null;
            prev.coverZoom = 1;
            prev.coverX = prev.coverY = 50;
            reverted = true;
          }
          p.album = target;
        });
      resetArchiveSelection();
      gallery.archiveSearch = '';
    });
    byId('moveAlbumDialog').close();
    notify(
      ids.size + ' foto dipindahkan.' + (reverted ? ' Sampul asal kembali otomatis.' : ''),
      undo,
    );
  };
}
