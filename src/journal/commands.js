import { renderBook } from '../editor/book.js';
import { setSelection } from '../editor/selection.js';
import { navigatePage } from './navigation.js';
import { change, redo, undo } from '../model/history.js';
import { copyItems, newSpread } from '../model/items.js';
import { journal, spread } from '../model/queries.js';
import { session } from '../model/session.js';
import { clearPhotoIntent } from '../photos/destination.js';
import { openReader } from '../reader/controls.js';
import { byId, clone, uid } from '../shared/helpers.js';
import { settleImages } from '../shared/media.js';
import { render } from '../ui/render.js';
import { notify } from '../ui/toast.js';

export function openDialog(title, label, initial, fn) {
  session.dialogAction = fn;
  byId('entryTitle').textContent = title;
  byId('entryLabel').textContent = label;
  byId('entryName').value = initial || '';
  byId('entryDialog').showModal();
}

function makeJournal() {
  openDialog('Jurnal baru', 'Nama jurnal', '', (name) => {
    change(() => {
      const j = {
        id: uid(),
        name,
        cover: '#465d48',
        paper: 'plain',
        pageColor: '#fff9e9',
        spreads: [newSpread()],
      };
      session.state.journals.push(j);
      session.state.active = j.id;
      session.state.spread = 0;
      session.pageTarget = 0;
      session.selected = null;
      session.selectedIds.clear();
      session.coverMode = false;
      session.panel = 'style';
      session.view = 'journal';
    });
    notify('Jurnal baru dibuat.');
  });
}

function addSpread() {
  clearPhotoIntent();
  change(() => {
    journal().spreads.push({
      id: uid(),
      title: 'Halaman baru',
      items: [],
    });
    session.state.spread = journal().spreads.length - 1;
    setSelection([]);
    session.coverMode = false;
    session.pageTarget = 0;
  });
  notify('Dua halaman baru siap diisi.', undo);
}

export function bindJournalCommands() {
  byId('entryForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const value = byId('entryName').value.trim();
    if (value && session.dialogAction) {
      byId('entryDialog').close();
      session.dialogAction(value);
      session.dialogAction = null;
    }
  });
  byId('closeDialog').onclick = byId('cancelDialog').onclick = () => {
    byId('entryDialog').close();
    session.dialogAction = null;
  };
  byId('newJournal').onclick = byId('newBlank').onclick = makeJournal;
  byId('newSpread').onclick = byId('addSpread').onclick = addSpread;
  byId('renameJournal').onclick = () =>
    openDialog('Ubah nama jurnal', 'Nama jurnal', journal().name, (v) =>
      change(() => (journal().name = v)),
    );
  byId('prevSpread').onclick = () => navigatePage(-1);
  byId('nextSpread').onclick = () => navigatePage(1);
  byId('duplicateSpread').onclick = () => {
    byId('optionsDialog').close();
    change(() => {
      const { items, ...metadata } = spread();
      const s = clone(metadata);
      s.id = uid();
      s.title = (s.title || 'Halaman baru').slice(0, 245).toWellFormed() + ' (salinan)';
      s.items = copyItems(items);
      journal().spreads.splice(session.state.spread + 1, 0, s);
      session.state.spread++;
      setSelection([]);
    });
  };
  byId('undo').onclick = undo;
  byId('redo').onclick = redo;
  byId('zoom').onchange = (ev) => {
    session.zoom = ev.target.value === 'fit' ? 'fit' : Number(ev.target.value);
    renderBook();
  };
  byId('coverView').onclick = () => {
    byId('optionsDialog').close();
    session.coverMode = !session.coverMode;
    setSelection([]);
    render();
  };
  byId('reader').onclick = openReader;
  byId('print').onclick = async () => {
    if (session.view !== 'journal') return;
    byId('optionsDialog').close();
    await document.fonts.ready;
    await settleImages(byId('book'));
    window.print();
  };
}
