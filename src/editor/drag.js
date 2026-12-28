import { heightPct } from './actions.ts';
import { renderPanel } from './inspector.ts';
import { selectItem, syncSelection } from './interaction.ts';
import { editableSelection, getSelected, setSelection } from './selection.ts';
import { renderContext } from './toolbar.ts';
import { change } from '../model/history.ts';
import { spread } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { clearPhotoIntent } from '../photos/destination.ts';
import { byId, clamp, queryAll, round } from '../shared/helpers.js';
import { save } from '../storage/archive.js';
import { render } from '../ui/render.ts';

let drag = null;

function pointerAngle(x, y, cx, cy) {
  return (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
}

function clearGuides() {
  queryAll('.guide').forEach((g) => g.classList.remove('visible'));
}

function pageBounds(page) {
  return byId('book')
    .querySelector('.page[data-page="' + page + '"]')
    ?.getBoundingClientRect();
}

function endDrag(ev) {
  if (!drag || ev.pointerId !== drag.pointer) return;
  if (drag.moved) {
    if (!drag.wide && drag.mode === 'move' && ev.type === 'pointerup') {
      const dest = 1 - drag.anchorPage,
        dr = pageBounds(dest);
      if (
        dr &&
        ev.clientX >= dr.left &&
        ev.clientX <= dr.right &&
        ev.clientY >= dr.top &&
        ev.clientY <= dr.bottom
      ) {
        const offsetX = ((ev.clientX - dr.left) / dr.width) * 100 - (drag.maxX - drag.minX) / 2,
          offsetY = ((ev.clientY - dr.top) / dr.height) * 100 - (drag.maxY - drag.minY) / 2;
        drag.entries.forEach((before) => {
          const it = before.draft;
          if (it) {
            it.page = dest;
            it.x = round(clamp(before.x - drag.minX + offsetX, 0, 100 - it.w));
            it.y = round(
              clamp(before.y - drag.minY + offsetY, 0, Math.max(0, 100 - before.height)),
            );
          }
        });
        session.pageTarget = dest;
      }
    }
    const entries = drag.entries;
    drag = null;
    if (ev.type === 'pointerup')
      change(() => {
        for (const { original, draft } of entries)
          if (spread().items.includes(original)) Object.assign(original, draft);
      });
    else render();
  }
  clearGuides();
  drag = null;
}

// Mesin seret memiliki gaya sementara elemen sampai render() berikutnya menggantinya.
// React menyerahkan elemen #book dan memanggil fungsi yang dikembalikan saat dilepas.
export function bindEditorDrag(book) {
  const abort = new AbortController();
  const on = (name, run) => book.addEventListener(name, run, { signal: abort.signal });
  on('pointerdown', (ev) => {
    if (drag || session.readMode || session.inlineEdit) return;
    const el = ev.target.closest('[data-item]'),
      pageEl = ev.target.closest('.page'),
      handle = ev.target.closest('[data-handle]');
    if (!el) {
      if (pageEl) {
        clearPhotoIntent();
        session.pageTarget = Number(pageEl.dataset.page);
        setSelection([]);
        save();
        syncSelection();
        renderContext();
        renderPanel();
      }
      return;
    }
    if (ev.button !== undefined && ev.button !== 0) return;
    const it = spread().items.find((x) => x.id === el.dataset.item);
    if (!it) return;
    if (it.scope === 'spread' && session.pageTarget !== Number(pageEl.dataset.page))
      session.pageTarget = Number(pageEl.dataset.page);
    const alreadySelected = getSelected().some((x) => x.id === it.id);
    if (ev.pointerType === 'touch' && !alreadySelected && !handle) {
      selectItem(it.id, {
        toggle: session.multiMode,
      });
      save();
      return;
    }
    ev.preventDefault();
    selectItem(it.id, {
      toggle: !handle && (ev.shiftKey || session.multiMode),
    });
    if (!getSelected().some((x) => x.id === it.id) || it.locked) return;
    const wide = it.scope === 'spread',
      list = editableSelection().filter((x) =>
        wide ? x.scope === 'spread' : x.scope !== 'spread' && x.page === it.page,
      );
    const box = pageEl.getBoundingClientRect(),
      r = wide
        ? {
            width: box.width * 2,
            height: box.height,
            top: box.top,
            left: box.left - Number(pageEl.dataset.page) * box.width,
          }
        : box;
    if (!list.length) return;
    const entries = list.map((x) => {
      const nodes = queryAll('#book .item').filter((n) => n.dataset.item === x.id),
        node = nodes.find((n) => n.closest('.page') === pageEl) || nodes[0];
      return {
        id: x.id,
        x: x.x,
        y: x.y,
        w: x.w,
        rot: x.rot || 0,
        size: x.size || 7,
        height: node ? (node.offsetHeight / r.height) * 100 : 20,
        el: node,
        nodes,
        original: x,
        draft: { ...x },
      };
    });
    const minX = Math.min(...entries.map((x) => x.x)),
      maxX = Math.max(...entries.map((x) => x.x + x.w)),
      minY = Math.min(...entries.map((x) => x.y)),
      maxY = Math.max(...entries.map((x) => x.y + x.height));
    const targetRect = el.getBoundingClientRect(),
      cx =
        list.length === 1
          ? targetRect.left + targetRect.width / 2
          : r.left + ((minX + maxX) / 2 / 100) * r.width,
      cy =
        list.length === 1
          ? targetRect.top + targetRect.height / 2
          : r.top + ((minY + maxY) / 2 / 100) * r.height;
    drag = {
      wide,
      pointer: ev.pointerId,
      mode: handle?.dataset.handle || 'move',
      startX: ev.clientX,
      startY: ev.clientY,
      rect: r,
      entries,
      anchor: it.id,
      anchorPage: it.page,
      minX,
      maxX,
      minY,
      maxY,
      cx,
      cy,
      angle: pointerAngle(ev.clientX, ev.clientY, cx, cy),
      moved: false,
    };
    // Keep click and double-click targeted at the item, including inline text.
    el.setPointerCapture(ev.pointerId);
  });
  let frame = 0,
    pending;
  function update(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const dx = ev.clientX - drag.startX,
      dy = ev.clientY - drag.startY,
      r = drag.rect;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
    }
    const anchor = drag.entries.find((x) => x.id === drag.anchor),
      items = drag.entries
        .map((x) => ({
          before: x,
          it: x.draft,
        }))
        .filter((x) => x.it);
    clearGuides();
    if (drag.mode === 'move') {
      let px = (dx / r.width) * 100,
        py = (dy / r.height) * 100;
      px = clamp(px, -drag.minX, 100 - drag.maxX);
      py = clamp(py, -drag.minY, 100 - drag.maxY);
      if (!ev.altKey) {
        const pageEl = anchor.el?.closest('.page'),
          ids = new Set(drag.entries.map((x) => x.id)),
          xs = session.guides ? [0, 5, 25, 50, 75, 95, 100] : [0, 50, 100],
          ys = [0, 50, 100];
        spread()
          .items.filter(
            (x) =>
              (drag.wide
                ? x.scope === 'spread'
                : x.page === drag.anchorPage && x.scope !== 'spread') &&
              !x.hidden &&
              !ids.has(x.id),
          )
          .forEach((x) => {
            const h = heightPct(x);
            xs.push(x.x, x.x + x.w / 2, x.x + x.w);
            ys.push(x.y, x.y + h / 2, x.y + h);
          });
        function snap(points, targets) {
          let best = null;
          for (const a of points)
            for (const b of targets) {
              const delta = b - a;
              if (Math.abs(delta) < 1.5 && (!best || Math.abs(delta) < Math.abs(best.delta)))
                best = {
                  delta,
                  pos: b,
                };
            }
          return best;
        }
        const sx = snap([drag.minX + px, (drag.minX + drag.maxX) / 2 + px, drag.maxX + px], xs),
          sy = snap([drag.minY + py, (drag.minY + drag.maxY) / 2 + py, drag.maxY + py], ys);
        if (sx) {
          px = clamp(px + sx.delta, -drag.minX, 100 - drag.maxX);
          const g = pageEl?.querySelector('.guide.vertical');
          if (g) {
            g.style.left =
              (drag.wide ? sx.pos * 2 - 100 * Number(pageEl.dataset.page) : sx.pos) + '%';
            g.classList.add('visible');
          }
        }
        if (sy) {
          py = clamp(py + sy.delta, -drag.minY, 100 - drag.maxY);
          const g = pageEl?.querySelector('.guide.horizontal');
          if (g) {
            g.style.top = sy.pos + '%';
            g.classList.add('visible');
          }
        }
      }
      items.forEach(({ before, it }) => {
        it.x = round(before.x + px);
        it.y = round(before.y + py);
      });
    } else if (drag.mode === 'rotate') {
      let delta = pointerAngle(ev.clientX, ev.clientY, drag.cx, drag.cy) - drag.angle;
      if (ev.shiftKey) delta = Math.round(delta / 15) * 15;
      const rad = (delta * Math.PI) / 180,
        cos = Math.cos(rad),
        sin = Math.sin(rad);
      items.forEach(({ before, it }) => {
        it.rot = round(((before.rot + delta + 540) % 360) - 180);
        if (items.length > 1) {
          const px = r.left + ((before.x + before.w / 2) / 100) * r.width - drag.cx,
            py = r.top + ((before.y + before.height / 2) / 100) * r.height - drag.cy;
          it.x = round(
            clamp(
              ((drag.cx + px * cos - py * sin - r.left) / r.width) * 100 - before.w / 2,
              0,
              100 - before.w,
            ),
          );
          it.y = round(
            clamp(
              ((drag.cy + px * sin + py * cos - r.top) / r.height) * 100 - before.height / 2,
              0,
              Math.max(0, 100 - before.height),
            ),
          );
        }
      });
    } else {
      const left = drag.mode.includes('w'),
        top = drag.mode.includes('n'),
        base = items.length > 1 ? drag.maxX - drag.minX : anchor.w;
      const rad = (anchor.rot * Math.PI) / 180,
        localDX = ((dx * Math.cos(rad) + dy * Math.sin(rad)) / r.width) * 100;
      const delta = left ? -localDX : localDX;
      const scale = clamp((base + delta) / Math.max(base, 1), 0.15, 4);
      const gx = left ? drag.maxX : drag.minX,
        gy = top ? drag.maxY : drag.minY;
      items.forEach(({ before, it }) => {
        const nw = round(clamp(before.w * scale, 5, 100));
        it.w = nw;
        it.x = round(clamp(gx + (before.x - gx) * scale, 0, 100 - nw));
        it.y = round(
          clamp(gy + (before.y - gy) * scale, 0, Math.max(0, 100 - before.height * scale)),
        );
        if (['text', 'sticker'].includes(it.type))
          it.size = round(clamp(before.size * scale, 2, 30));
      });
    }
    items.forEach(({ before, it }) => {
      for (const node of before.nodes) {
        const side = Number(node.closest('.page').dataset.page);
        node.style.setProperty('--x', (drag.wide ? it.x * 2 - side * 100 : it.x) + '%');
        node.style.setProperty('--y', it.y + '%');
        node.style.setProperty('--w', (drag.wide ? it.w * 2 : it.w) + '%');
        node.style.setProperty('--rot', (it.rot || 0) + 'deg');
        node.style.setProperty('--font', it.size || 7);
      }
    });
  }
  function flush() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (pending) update(pending);
    pending = null;
  }
  on('pointermove', (e) => {
    if (e.pointerId !== drag?.pointer) return;
    pending = e;
    if (!frame) frame = requestAnimationFrame(flush);
  });
  function finish(e) {
    if (e.pointerId !== drag?.pointer) return;
    flush();
    endDrag(e);
  }
  on('pointerup', finish);
  on('pointercancel', finish);
  on('lostpointercapture', finish);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && drag) {
        e.stopImmediatePropagation();
        finish({ pointerId: drag.pointer, type: 'cancel' });
      }
    },
    { capture: true, signal: abort.signal },
  );
  return () => {
    cancelAnimationFrame(frame);
    abort.abort();
    drag = null;
  };
}
