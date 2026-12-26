import { pickCover } from './cover.js';
import {
  albumById,
  albumChildren,
  albumColors,
  albumPath,
  albumPhotos,
  albumTone,
  albumTrail,
  folderOptions,
  nameTaken,
} from './queries.js';
import { change, undo } from '../model/history.js';
import { photoCount } from '../model/library.js';
import { gallery, session } from '../model/session.js';
import { resetArchiveSelection } from '../photos/archive.js';
import { openUploadDestination } from '../photos/import.js';
import { byId, uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';

export function folderMenu(id) {
  const a = albumById(id);
  if (!a) return;
  byId('folderMenuName').textContent = a.name;
  byId('folderMenuPath').textContent = albumPath(a.parentId);
  byId('folderMenuUpload').hidden = id === 'demoTravel';
  byId('folderMenuRemove').hidden =
    id === 'demoTravel' ||
    albumChildren(id).length > 0 ||
    photoCount(id, albumPhotos(id).length) > 0;
  byId('folderMenuRemove').textContent = 'Hapus album kosong';
  const action = (fn) => () => {
    byId('folderMenu').close();
    fn();
  };
  byId('folderMenuNew').onclick = action(() => editFolder(null, id));
  byId('folderMenuEdit').onclick = action(() => editFolder(a));
  byId('folderMenuCover').onclick = action(() => pickCover(a));
  byId('folderMenuUpload').onclick = action(() => openUploadDestination(id));
  byId('folderMenuRemove').onclick = () => {
    if (byId('folderMenuRemove').textContent === 'Hapus album kosong') {
      byId('folderMenuRemove').textContent = 'Konfirmasi hapus album kosong';
      return;
    }
    if (albumChildren(id).length || photoCount(id, albumPhotos(id).length)) return;
    byId('folderMenu').close();
    if (session.albumView === id) session.albumView = a.parentId || null;
    change(() => (session.state.albums = session.state.albums.filter((it) => it.id !== id)));
    notify('Album kosong dihapus.', undo);
  };
  byId('folderMenu').showModal();
}

export function editFolder(a, parent = a?.parentId || '') {
  const dlg = byId('folderEditor'),
    name = byId('folderName'),
    dest = byId('folderParent');
  byId('folderTitle').textContent = a ? 'Atur album' : parent ? 'Buat subalbum' : 'Buat album';
  byId('folderSubmit').textContent = a ? 'Simpan' : 'Buat';
  name.value = a?.name || '';
  name.setCustomValidity('');
  dest.innerHTML =
    '<option value="">Semua album</option>' +
    folderOptions({
      exclude: a?.id,
    });
  dest.value = parent;
  byId('folderLocation').textContent = albumPath(parent);
  dest.onchange = () => {
    byId('folderLocation').textContent = albumPath(dest.value);
    name.setCustomValidity('');
  };
  name.oninput = () => name.setCustomValidity('');
  const tone = a ? albumTone(a) : session.state.albums.length % albumColors.length;
  byId('folderColors').innerHTML = albumColors
    .map(
      ([n, c], i) =>
        '<label title="' +
        n +
        '"><input type="radio" name="tone" aria-label="' +
        n +
        '" value="' +
        i +
        '" ' +
        (i === tone ? 'checked' : '') +
        '><span style="background:' +
        c +
        '"></span></label>',
    )
    .join('');
  byId('folderForm').onsubmit = (ev) => {
    ev.preventDefault();
    const value = name.value.trim(),
      parentId = dest.value || null;
    if (
      !value ||
      (nameTaken(value, parentId, a?.id) &&
        !(a && value === a.name && (a.parentId || null) === parentId))
    ) {
      name.setCustomValidity(value ? 'Nama sudah dipakai di lokasi ini.' : 'Masukkan nama album.');
      name.reportValidity();
      return;
    }
    if (a && albumTrail(parentId).some((p) => p.id === a.id)) return;
    const fields = {
      name: value,
      parentId,
      tone: Number(byId('folderForm').elements.tone.value),
    };
    dlg.close();
    byId('folderSearch').value = '';
    if (!a && session.albumView !== parentId) {
      session.albumView = parentId;
      gallery.archiveSearch = '';
      resetArchiveSelection();
    }
    change(() =>
      a
        ? Object.assign(a, fields)
        : session.state.albums.push({
            id: uid(),
            ...fields,
          }),
    );
    notify(
      a ? 'Pengaturan album diperbarui.' : (parentId ? 'Subalbum' : 'Album') + ' dibuat.',
      undo,
    );
  };
  dlg.showModal();
  name.focus();
  name.select();
}
