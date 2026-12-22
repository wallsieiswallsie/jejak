import { action, heightPct } from './actions.js';
import { renderPanel } from './inspector.js';
import { selectItem, syncSelection } from './interaction.js';
import { editableSelection, getSelected, selectOnly, setSelection } from './selection.js';
import { renderContext } from './toolbar.js';
import { change, redo, undo } from '../model/history.js';
import { spread } from '../model/queries.js';
import { session } from '../model/session.js';
import { byId, clamp, queryAll, round } from '../shared/helpers.js';
import { render } from '../ui/render.js';

function inlineText(id) {
  const it = spread().items.find((x) => x.id === id);
  if (!it || it.locked || !['text', 'label', 'sticker'].includes(it.type)) return;
  selectOnly(it);
  session.panel = 'element';
  syncSelection();
  renderPanel();
  renderContext();
  const el = queryAll('#book .item')
    .find((x) => x.dataset.item === id)
    ?.querySelector('.element-content');
  if (!el) return;
  session.inlineEdit = true;
  el.contentEditable = 'true';
  el.focus();
  let canceled = false;
  function finish() {
    if (!session.inlineEdit) return;
    session.inlineEdit = false;
    el.contentEditable = 'false';
    let text = el.innerText;
    if (!canceled && text !== it.text) {
      change(() => (it.text = text));
    } else render();
  }
  el.addEventListener('blur', finish, {
    once: true,
  });
  el.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      canceled = true;
      el.blur();
    }
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      el.blur();
    }
  });
}

export function bindEditorKeyboard() {
  byId('book').addEventListener('dblclick', (ev) => {
    if (session.readMode) return;
    const el = ev.target.closest('[data-item]');
    if (el) inlineText(el.dataset.item);
  });
  byId('book').addEventListener('keydown', (ev) => {
    if (session.inlineEdit || session.readMode) return;
    const el = ev.target.closest('[data-item]');
    if (el && (ev.key === 'Enter' || ev.key === ' ')) {
      ev.preventDefault();
      selectItem(el.dataset.item, {
        toggle: ev.shiftKey || session.multiMode,
      });
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (session.view !== 'journal') {
      if (
        (ev.ctrlKey || ev.metaKey) &&
        ev.key.toLowerCase() === 'z' &&
        !ev.target.matches('input,textarea,select') &&
        !document.querySelector('dialog[open]')
      ) {
        ev.preventDefault();
        ev.shiftKey ? redo() : undo();
      }
      return;
    }
    if (
      session.readMode ||
      session.inlineEdit ||
      ev.target.matches('input,textarea,select,[contenteditable=true]') ||
      document.querySelector('dialog[open]')
    )
      return;
    const meta = ev.ctrlKey || ev.metaKey,
      key = ev.key.toLowerCase();
    if (meta && key === 'z') {
      ev.preventDefault();
      ev.shiftKey ? redo() : undo();
      return;
    }
    if (meta && key === 'y') {
      ev.preventDefault();
      redo();
      return;
    }
    if (meta && key === 'd') {
      ev.preventDefault();
      action('duplicate');
      return;
    }
    if (meta && key === 'c' && getSelected().length) {
      ev.preventDefault();
      action('copy');
      return;
    }
    if (meta && key === 'v' && session.clipboard.length) {
      ev.preventDefault();
      action('paste');
      return;
    }
    if (meta && key === 'a') {
      ev.preventDefault();
      setSelection(
        spread()
          .items.filter((x) => x.page === session.pageTarget && !x.hidden)
          .map((x) => x.id),
      );
      render();
      return;
    }
    if (ev.key === 'Escape') {
      setSelection([]);
      render();
      return;
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (editableSelection().length) {
        ev.preventDefault();
        action('remove');
      }
      return;
    }
    const dirs = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (dirs[ev.key] && editableSelection().length) {
      ev.preventDefault();
      const d = dirs[ev.key],
        speed = ev.shiftKey ? 2 : 0.5;
      change(() =>
        editableSelection().forEach((it) => {
          it.x = round(clamp(it.x + d[0] * speed, 0, 100 - it.w));
          it.y = round(clamp(it.y + d[1] * speed, 0, Math.max(0, 100 - heightPct(it))));
        }),
      );
    }
  });
}
