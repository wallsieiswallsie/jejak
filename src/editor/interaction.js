import { layoutBook } from './book.js';
import { renderPanel } from './inspector.js';
import { getSelected, setSelection } from './selection.js';
import { renderContext } from './toolbar.js';
import { spread } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { clearPhotoIntent } from '../photos/destination.js';
import { queryAll } from '../shared/helpers.js';
import { save } from '../storage/archive.js';

export function selectItem(id, { toggle = false } = {}) {
  const it = spread().items.find((x) => x.id === id);
  if (!it) return;
  if (gallery.replacingPhoto && gallery.replacingPhoto.itemId !== it.id) clearPhotoIntent();
  let ids = it.group
      ? spread()
          .items.filter((x) => x.group === it.group)
          .map((x) => x.id)
      : [it.id],
    old = getSelected().map((x) => x.id);
  if (toggle) {
    const all = ids.every((id) => old.includes(id));
    ids = all ? old.filter((id) => !ids.includes(id)) : [...new Set([...old, ...ids])];
  } else if (old.includes(id) && old.length > 1) {
    ids = old;
  }
  setSelection(ids);
  if (session.pageTarget !== it.page) {
    session.pageTarget = it.page;
    save();
  }
  session.state.leafSide = session.pageTarget;
  if (session.panel !== 'layers') session.panel = 'element';
  syncSelection();
  renderContext();
  renderPanel();
}

export function syncSelection() {
  const active = new Set(getSelected().map((x) => x.id));
  queryAll('#book .item').forEach((el) => {
    const it = spread().items.find((x) => x.id === el.dataset.item);
    el.classList.toggle('selected', active.has(el.dataset.item));
    el.classList.toggle('locked', !!it?.locked);
    const chrome = el.querySelector('.selection-chrome');
    if (chrome)
      chrome.style.display =
        active.has(el.dataset.item) && !it?.locked && !session.readMode ? 'block' : 'none';
  });
  queryAll('#book .page').forEach((el) => {
    el.classList.toggle(
      'active-page',
      Number(el.dataset.page) === session.pageTarget && !session.readMode,
    );
    el.classList.toggle('active-leaf', Number(el.dataset.page) === session.pageTarget);
  });
  if (session.editorSingle) layoutBook();
}
