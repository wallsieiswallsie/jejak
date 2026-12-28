import { onLeaf } from '../model/editorial.js';
import type { ID } from '../model/archive.ts';
import { action, heightPct } from './actions.ts';
import { renderPanel } from './inspector.ts';
import { syncSelection } from './interaction.ts';
import { editableSelection, getSelected, selectOnly, setSelection } from './selection.ts';
import { renderContext } from './toolbar.ts';
import { change, redo, undo } from '../model/history.ts';
import { spread } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { clamp, round } from '../shared/helpers.js';
import { render } from '../ui/render.ts';

export function inlineText(id: ID) {
  const it = spread().items.find((x) => x.id === id);
  if (!it || it.locked) return;
  if (it.type === 'photo') {
    action('cropPhoto');
    requestAnimationFrame(() => {
      const tools = document.querySelector<HTMLDetailsElement>('#panel .crop-tools');
      if (tools) {
        tools.open = true;
        tools.scrollIntoView({ block: 'nearest' });
      }
    });
    return;
  }
  if (!('text' in it)) return;
  if (it.art || it.scope === 'spread') {
    action('openEdit');
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>('#panel textarea[data-field=text]')?.focus(),
    );
    return;
  }
  selectOnly(it);
  session.panel = 'element';
  syncSelection();
  renderPanel();
  renderContext();
  const el = document.querySelector<HTMLElement>(
    '#book .item[data-item="' + CSS.escape(id) + '"] .element-content',
  );
  if (!el) return;
  session.inlineEdit = true;
  el.contentEditable = 'true';
  el.focus();
  let canceled = false;
  const field = it;
  const node = el;
  function finish() {
    if (!session.inlineEdit) return;
    session.inlineEdit = false;
    node.contentEditable = 'false';
    const text = node.innerText;
    if (!canceled && text !== field.text) {
      change(() => (field.text = text));
    } else render();
  }
  el.addEventListener('blur', finish, {
    once: true,
  });
  el.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.isComposing) return;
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

// Pintasan berlaku di seluruh halaman, jadi dipasang komponen Journal pada document.
export function editorKey(ev: KeyboardEvent) {
  const target = ev.target instanceof Element ? ev.target : document.body;
  if (session.view !== 'journal') {
    if (
      (ev.ctrlKey || ev.metaKey) &&
      ev.key.toLowerCase() === 'z' &&
      !target.matches('input,textarea,select') &&
      !document.querySelector('dialog[open]')
    ) {
      ev.preventDefault();
      if (ev.shiftKey) redo();
      else undo();
    }
    return;
  }
  if (
    session.readMode ||
    session.inlineEdit ||
    target.matches('input,textarea,select,[contenteditable=true]') ||
    document.querySelector('dialog[open]')
  )
    return;
  const meta = ev.ctrlKey || ev.metaKey,
    key = ev.key.toLowerCase();
  if (meta && key === 'z') {
    ev.preventDefault();
    if (ev.shiftKey) redo();
    else undo();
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
        .items.filter((x) => onLeaf(x, session.pageTarget) && !x.hidden)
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
  const dirs: Record<string, [number, number]> = {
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
}
