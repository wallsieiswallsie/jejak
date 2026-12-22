import { pickCover } from './cover.js';
import { editFolder, folderMenu } from './editor.js';
import { drawFolders } from './list.js';
import { openFolder } from './navigation.js';
import { albumById } from './queries.js';
import { photo } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { byId, queryAll } from '../shared/helpers.js';

export function bindFolders() {
  byId('createAlbum').onclick = () => editFolder(null, session.albumView || '');
  byId('folderSearch').oninput = byId('folderSort').onchange = drawFolders;
  byId('folderManage').onclick = () => folderMenu(session.albumView);
  byId('folderMini').onclick = () => pickCover(albumById(session.albumView));
  byId('archiveView').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.jump !== undefined) openFolder(b.dataset.jump);
    if (b.dataset.folderMenu) folderMenu(b.dataset.folderMenu);
  });
  byId('previewCover').onclick = () => {
    const p = photo(gallery.previewPhotoId),
      a = albumById(p?.album);
    if (a) {
      byId('photoPreviewDialog').close();
      pickCover(a, p.id);
    }
  };
  queryAll('[data-close-folder]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
}
