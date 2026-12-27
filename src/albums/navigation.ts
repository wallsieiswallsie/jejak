import { focus } from '../app/dialogs.ts';
import { gallery, session } from '../model/session.ts';
import { renderArchive, resetArchiveSelection } from '../photos/archive.ts';

export function openFolder(id: string | null) {
  session.albumView = id || null;
  gallery.archiveSearch = gallery.folderSearch = '';
  resetArchiveSelection();
  renderArchive();
  focus('archiveTitle');
  window.scrollTo(0, 0);
}
