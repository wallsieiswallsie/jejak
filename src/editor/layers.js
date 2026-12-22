import { setSelection } from './selection.js';
import { change } from '../model/history.js';
import { spread } from '../model/queries.js';
import { byId, queryAll } from '../shared/helpers.js';

let draggedLayer = null;

export function bindEditorLayers() {
  byId('panel').addEventListener('dragstart', (ev) => {
    const row = ev.target.closest('[data-layer-row]');
    if (row) {
      draggedLayer = row.dataset.layerRow;
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', draggedLayer);
    }
  });
  byId('panel').addEventListener('dragover', (ev) => {
    const row = ev.target.closest('[data-layer-row]');
    if (row && draggedLayer) {
      ev.preventDefault();
      queryAll('.layer-row').forEach((r) => r.classList.remove('drag-over'));
      row.classList.add('drag-over');
    }
  });
  byId('panel').addEventListener('drop', (ev) => {
    const row = ev.target.closest('[data-layer-row]');
    if (!row || !draggedLayer) return;
    ev.preventDefault();
    const src = spread().items.find((it) => it.id === draggedLayer),
      target = spread().items.find((it) => it.id === row.dataset.layerRow);
    if (src && target && src !== target && !src.locked) {
      change(() => {
        let arr = spread().items;
        arr.splice(arr.indexOf(src), 1);
        src.page = target.page;
        arr.splice(arr.indexOf(target) + 1, 0, src);
        setSelection([src.id]);
      });
    }
    draggedLayer = null;
  });
  byId('panel').addEventListener('dragend', () => {
    draggedLayer = null;
    queryAll('.layer-row').forEach((r) => r.classList.remove('drag-over'));
  });
}
