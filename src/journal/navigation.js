import { setSelection } from '../editor/selection.js';
import { journal } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { resetArchiveSelection } from '../photos/archive.js';
import { clearPhotoIntent } from '../photos/destination.js';
import { abortReaderTurn } from '../reader/reader.js';
import { byId } from '../shared/helpers.js';
import { save } from '../storage/archive.js';
import { resetTimeline } from '../timeline/stage.js';
import { hideDrawers } from '../ui/drawers.js';
import { render } from '../ui/render.js';

export function switchView(v) {
  hideDrawers();
  clearPhotoIntent();
  abortReaderTurn();
  byId('readerExperience').hidden = true;
  session.view = v;
  if (v === 'timeline') resetTimeline();
  session.albumView = null;
  byId('folderSearch').value = '';
  gallery.archiveSearch = '';
  setSelection([]);
  session.readMode = false;
  session.coverMode = false;
  document.body.classList.remove('read-mode');
  resetArchiveSelection();
  render();
}

export function navigateSpread(i, side = session.pageTarget) {
  if (i < 0 || i >= journal().spreads.length) return;
  clearPhotoIntent();
  session.state.spread = i;
  session.pageTarget = side;
  setSelection([]);
  session.coverMode = false;
  save();
  render();
}

export function navigatePage(direction) {
  if (session.editorSingle) {
    const leaf = session.state.spread * 2 + session.pageTarget + direction;
    if (leaf >= 0 && leaf < journal().spreads.length * 2)
      navigateSpread(Math.floor(leaf / 2), leaf % 2);
  } else navigateSpread(session.state.spread + direction);
}
