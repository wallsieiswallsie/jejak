import { setPaper, updateItemValue } from './actions.js';
import { renderBook } from './book.js';
import { renderPanel } from './inspector.js';
import { editableSelection } from './selection.js';
import { renderContext } from './toolbar.js';
import { renderSidebar } from '../journal/sidebar.js';
import { change, checkpoint } from '../model/history.js';
import { photo, spread } from '../model/queries.js';
import { round } from '../shared/helpers.js';
import { save } from '../storage/archive.js';

let rangeCheckpoint = false;

export function bindEditorInputs() {
  document.addEventListener('change', (ev) => {
    const d = ev.target.dataset,
      it = editableSelection()[0];
    if (d.assign) {
      const p = photo(d.assign);
      if (p) change(() => (p.album = ev.target.value));
    }
    if (d.spreadTitle !== undefined) {
      const v = ev.target.value.trim();
      if (v) change(() => (spread().title = v));
    }
    if (d.customPaper !== undefined) setPaper('pageColor', ev.target.value);
    if (d.textFont !== undefined && it) change(() => (it.font = ev.target.value));
    if (d.field && it) change(() => (it[d.field] = ev.target.value));
    if (d.number && it) {
      const v = Number(ev.target.value);
      if (Number.isFinite(v)) change(() => updateItemValue(it, d.number, v));
    }
    if (d.range && it) {
      rangeCheckpoint = false;
      save();
      renderSidebar();
      renderContext();
      renderPanel();
    }
  });
  document.addEventListener('input', (ev) => {
    const d = ev.target.dataset,
      it = editableSelection()[0];
    if (d.range && it) {
      if (!rangeCheckpoint) {
        checkpoint();
        rangeCheckpoint = true;
      }
      const v = Number(ev.target.value);
      if (Number.isFinite(v)) updateItemValue(it, d.range, v);
      renderBook();
      const out = ev.target.parentElement.querySelector('.range-value');
      if (out)
        out.textContent =
          round(v) +
          (d.range === 'opacity' ||
          d.range === 'cropX' ||
          d.range === 'cropY' ||
          d.range === 'photoZoom'
            ? '%'
            : '');
    }
  });
  document.addEventListener('pointerup', () => {
    if (rangeCheckpoint) {
      rangeCheckpoint = false;
      save();
      renderSidebar();
    }
  });
}
