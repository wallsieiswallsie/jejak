import { entry } from '../app/signal.ts';
import { renderBook } from '../editor/book.ts';
import { setSelection } from '../editor/selection.ts';

import { change, undo } from '../model/history.ts';
import type { Spread } from '../model/archive.ts';
import { copyItems, newSpread } from '../model/items.js';
import { journal, spread } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { clearPhotoIntent } from '../photos/destination.ts';

import { clone, uid } from '../shared/helpers.js';
import { settleImages } from '../shared/media.js';
import { render } from '../ui/render.ts';
import { notify } from '../ui/toast.ts';

export function openDialog(
  title: string,
  label: string,
  initial: string,
  fn: (value: string) => void,
) {
  entry.publish({ title, label, initial: initial || '', commit: fn });
}

export function makeJournal() {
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

export function addSpread() {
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

export function duplicateSpread() {
  change(() => {
    const { items, ...metadata } = spread();
    const s: Spread = { ...clone(metadata), id: uid(), items: copyItems(items) };
    s.title = (s.title || 'Halaman baru').slice(0, 245).toWellFormed() + ' (salinan)';
    journal().spreads.splice(session.state.spread + 1, 0, s);
    session.state.spread++;
    setSelection([]);
  });
}

export function setZoom(value: string) {
  session.zoom = value === 'fit' ? 'fit' : Number(value);
  renderBook();
}

export function toggleCover() {
  session.coverMode = !session.coverMode;
  setSelection([]);
  render();
}

export async function printJournal() {
  if (session.view !== 'journal') return;
  await document.fonts.ready;
  await settleImages(document.getElementById('book'));
  window.print();
}

export function renameJournal() {
  openDialog('Ubah nama jurnal', 'Nama jurnal', journal().name, (v) =>
    change(() => (journal().name = v)),
  );
}
