import { setSelection } from '../editor/selection.js';
import { session } from '../model/session.js';
import { clearPhotoIntent } from '../photos/destination.js';
import { abortReaderTurn, requestReaderTurn } from './reader.js';
import { byId } from '../shared/helpers.js';
import { save } from '../storage/archive.js';
import { hideDrawers } from '../ui/drawers.js';
import { render } from '../ui/render.js';

export function openReader() {
  hideDrawers();
  clearPhotoIntent();
  session.coverMode = false;
  setSelection([]);
  session.readerLogicalLeaf = session.state.spread * 2 + session.pageTarget;
  session.readMode = true;
  document.body.classList.add('read-mode');
  render();
  byId('readerStage').focus({
    preventScroll: true,
  });
}

function closeReader() {
  abortReaderTurn();
  session.readMode = false;
  session.state.spread = Math.floor(session.readerLogicalLeaf / 2);
  session.pageTarget = session.readerLogicalLeaf % 2;
  save();
  byId('readerExperience').hidden = true;
  document.body.classList.remove('read-mode');
  render();
  (innerWidth < 1200 ? byId('headerRead') : byId('reader')).focus({
    preventScroll: true,
  });
}

export function bindReaderControls() {
  byId('leaveReader').onclick = closeReader;
  byId('readerPrev').onclick = () => requestReaderTurn(-1);
  byId('readerNext').onclick = () => requestReaderTurn(1);
  document.addEventListener('keydown', (ev) => {
    if (
      !session.readMode ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.target.closest('input,textarea,select,[contenteditable="true"]')
    )
      return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      requestReaderTurn(ev.key === 'ArrowRight' ? 1 : -1);
    }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeReader();
    }
  });
}
