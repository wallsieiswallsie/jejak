import type { View } from '../app/signal.ts';
import { setSelection } from '../editor/selection.ts';
import type { ID, Side } from '../model/archive.ts';
import { journal } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { resetArchiveSelection } from '../photos/archive.ts';
import { clearPhotoIntent } from '../photos/destination.ts';
import { abortReaderTurn } from '../reader/reader.js';
import { save } from '../storage/archive.js';
import { resetTimeline } from '../timeline/stage.js';
import { hideDrawers } from '../ui/drawers.ts';
import { render } from '../ui/render.ts';

export function switchView(view: View) {
  hideDrawers();
  clearPhotoIntent();
  abortReaderTurn();

  session.view = view;
  if (view === 'timeline') resetTimeline();
  session.albumView = null;
  gallery.folderSearch = gallery.archiveSearch = '';
  setSelection([]);
  session.readMode = false;
  session.coverMode = false;
  resetArchiveSelection();
  render();
}

export function openJournal(id: ID) {
  hideDrawers();
  clearPhotoIntent();
  session.state.active = id;
  session.state.spread = 0;
  session.pageTarget = 0;
  setSelection([]);
  session.panel = 'style';
  session.coverMode = false;
  void save();
  render();
}

export function navigateSpread(index: number, side: Side = session.pageTarget) {
  if (index < 0 || index >= journal().spreads.length) return;
  clearPhotoIntent();
  session.state.spread = index;
  session.pageTarget = side;
  setSelection([]);
  session.coverMode = false;
  void save();
  render();
}
export function openSpread(index: number) {
  hideDrawers();
  navigateSpread(index);
}

export function navigatePage(direction: 1 | -1) {
  if (!session.editorSingle) return navigateSpread(session.state.spread + direction);
  const leaf = session.state.spread * 2 + session.pageTarget + direction;
  if (leaf >= 0 && leaf < journal().spreads.length * 2)
    navigateSpread(Math.floor(leaf / 2), (leaf % 2) as Side);
}
