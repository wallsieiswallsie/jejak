import { setSelection } from '../editor/selection.js';
import { copyState } from './core.js';
import { dropMissingLinks } from './journey.js';
import { trackRemovals } from './removals.js';
import { session, storage } from './session.js';
import { resetArchiveSelection } from '../photos/archive.js';
import { save } from '../storage/archive.js';
import { render } from '../ui/render.js';
import { notify } from '../ui/toast.js';

export function checkpoint() {
  session.undoStack.push(copyState(session.state));
  if (session.undoStack.length > 18) session.undoStack.shift();
  session.redoStack = [];
}

export function change(fn, { refresh = true, remember = true } = {}) {
  if (storage.loadingArchive) return;
  if (remember) checkpoint();
  trackRemovals(() => {
    fn();
    dropMissingLinks(session.state);
  });
  save();
  if (refresh) render();
}

export function undo() {
  if (session.undoStack.length) {
    session.redoStack.push(copyState(session.state));
    trackRemovals(() => (session.state = session.undoStack.pop()));
    session.pageTarget = session.state.leafSide === 1 ? 1 : 0;
    setSelection([]);
    resetArchiveSelection();
    save();
    render();
    notify('Perubahan diurungkan.');
  }
}

export function redo() {
  if (session.redoStack.length) {
    session.undoStack.push(copyState(session.state));
    trackRemovals(() => (session.state = session.redoStack.pop()));
    session.pageTarget = session.state.leafSide === 1 ? 1 : 0;
    setSelection([]);
    resetArchiveSelection();
    save();
    render();
    notify('Perubahan diterapkan kembali.');
  }
}
