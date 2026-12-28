import { attach } from '../editor/geometry.ts';
import { setSelection } from '../editor/selection.ts';
import { resetArchiveSelection } from '../photos/archive.ts';
import { save } from '../storage/archive.js';
import { render } from '../ui/render.ts';
import { notify } from '../ui/toast.ts';
import type { Archive } from './archive.ts';
import { copyState } from './core.js';
import { dropMissingLinks } from './journey.js';
import { trackRemovals } from './removals.js';
import { session, storage } from './session.ts';

const copy = () => copyState(session.state) as Archive;

export function checkpoint() {
  session.undoStack.push(copy());
  if (session.undoStack.length > 18) session.undoStack.shift();
  session.redoStack = [];
}

// Satu tindakan pengguna menghasilkan satu titik urungkan, satu penyimpanan dan satu gambar ulang.
export function change(fn: () => unknown, { refresh = true, remember = true } = {}) {
  if (storage.loadingArchive) return;
  if (remember) checkpoint();
  trackRemovals(() => {
    fn();
    for (const j of session.state.journals)
      for (const s of j.spreads)
        if (s.items.some((x) => x.art?.target || x.art?.next)) attach(s.items);
    dropMissingLinks(session.state);
  });
  void save();
  if (refresh) render();
}

function travel(from: Archive[], to: Archive[], message: string) {
  const state = from.pop();
  if (!state) return;
  to.push(copy());
  trackRemovals(() => (session.state = state));
  session.pageTarget = session.state.leafSide === 1 ? 1 : 0;
  setSelection([]);
  resetArchiveSelection();
  void save();
  render();
  notify(message);
}
export const undo = () => travel(session.undoStack, session.redoStack, 'Perubahan diurungkan.');
export const redo = () =>
  travel(session.redoStack, session.undoStack, 'Perubahan diterapkan kembali.');
