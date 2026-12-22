import { gallery, session } from '../model/session.js';
import { renderArchive, resetArchiveSelection } from '../photos/archive.js';
import { byId } from '../shared/helpers.js';

export function openFolder(id) {
  session.albumView = id || null;
  gallery.archiveSearch = '';
  byId('folderSearch').value = '';
  resetArchiveSelection();
  renderArchive();
  byId('archiveTitle').focus({
    preventScroll: true,
  });
  window.scrollTo(0, 0);
}
