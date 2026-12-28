import type { ID } from '../model/archive.ts';
import { spread } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { clearPhotoIntent } from '../photos/destination.ts';
import { save } from '../storage/archive.js';
import { layoutBook } from './book.ts';
import { renderPanel } from './inspector.ts';
import { getSelected, setSelection } from './selection.ts';
import { renderContext } from './toolbar.ts';
import { bookView } from './views.ts';

export function selectItem(id: ID, { toggle = false } = {}) {
  const { items } = spread();
  const it = items.find((x) => x.id === id);
  if (!it) return;
  if (gallery.replacingPhoto && gallery.replacingPhoto.itemId !== it.id) clearPhotoIntent();
  let ids = it.group ? items.filter((x) => x.group === it.group).map((x) => x.id) : [it.id];
  const old = getSelected().map((x) => x.id);
  if (toggle) {
    const all = ids.every((key) => old.includes(key));
    ids = all ? old.filter((key) => !ids.includes(key)) : [...new Set([...old, ...ids])];
  } else if (old.includes(id) && old.length > 1) {
    ids = old;
  }
  setSelection(ids);
  if (it.scope !== 'spread' && session.pageTarget !== it.page) {
    session.pageTarget = it.page;
    void save();
  }
  session.state.leafSide = session.pageTarget;
  if (session.panel !== 'layers') session.panel = 'element';
  syncSelection();
  renderContext();
  renderPanel();
}

// Pilihan berganti tanpa membuat ulang elemen, jadi gerakan pointer yang sedang berjalan aman.
export function syncSelection() {
  const view = bookView.read();
  if (view && 'pages' in view)
    bookView.publish({
      ...view,
      selected: new Set(getSelected().map((x) => x.id)),
      active: session.pageTarget,
      reading: session.readMode,
    });
  if (session.editorSingle) layoutBook();
}
