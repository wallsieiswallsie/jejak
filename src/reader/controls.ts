import { setSelection } from '../editor/selection.ts';
import type { Side } from '../model/archive.ts';
import { session } from '../model/session.ts';
import { clearPhotoIntent } from '../photos/destination.ts';
import { focus } from '../app/dialogs.ts';
import { save } from '../storage/archive.js';
import { hideDrawers } from '../ui/drawers.ts';
import { render } from '../ui/render.ts';
import { abortReaderTurn, requestReaderTurn } from './reader.js';

export function openReader() {
  hideDrawers();
  clearPhotoIntent();
  session.coverMode = false;
  setSelection([]);
  session.readerLogicalLeaf = session.state.spread * 2 + session.pageTarget;
  session.readMode = true;
  render();
  focus('readerStage');
}

export function closeReader() {
  abortReaderTurn();
  session.readMode = false;
  session.state.spread = Math.floor(session.readerLogicalLeaf / 2);
  session.pageTarget = (session.readerLogicalLeaf % 2) as Side;
  void save();
  render();
  focus(innerWidth < 1200 ? 'headerRead' : 'reader');
}

export function readerKey(event: KeyboardEvent) {
  if (!session.readMode || event.altKey || event.ctrlKey || event.metaKey) return;
  if (
    event.target instanceof Element &&
    event.target.closest('input,textarea,select,[contenteditable="true"]')
  )
    return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    requestReaderTurn(event.key === 'ArrowRight' ? 1 : -1);
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    closeReader();
  }
}
