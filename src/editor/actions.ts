import type { ID, Item } from '../model/archive.ts';
import { renderPanel } from './inspector.ts';
import { editableSelection, getSelected, insertAndSelect, setSelection } from './selection.ts';
import { renderContext } from './toolbar.ts';
import { openDialog } from '../journal/commands.ts';
import { change, redo, undo } from '../model/history.ts';
import { copyItems, customStickerItem, labelItem, tapeItem, textItem } from '../model/items.js';
import { journal, spread, stickerAsset } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { activeDestination, clearPhotoIntent } from '../photos/destination.ts';
import { clamp, clone, round, uid } from '../shared/helpers.js';
import { openStickerStudio } from '../stickers/studio.ts';
import { showInspector } from '../ui/drawers.ts';
import { render } from '../ui/render.ts';
import { notify } from '../ui/toast.ts';

export function addElement(type: string, extra?: string) {
  session.coverMode = false;
  if (type === 'photo') {
    clearPhotoIntent();
    session.panel = 'photos';
    render();
    showInspector();
    return;
  }
  if (type === 'sticker') {
    openStickerStudio();
    return;
  }
  const p = session.pageTarget;
  let it: Item | undefined;
  if (type === 'text') it = textItem(p, 10, 35, 75, 'Tulis ceritamu...', 7, 'hand', '#5a5746');
  if (type === 'tape') it = tapeItem(p, 25, 40, 37, '#c6b58b', -6);
  if (type === 'label') it = labelItem(p, 20, 45, 52, 'MEMORY', '#6e8266');
  if (type === 'shape')
    it = {
      id: uid(),
      type: 'shape',
      page: p,
      x: 25,
      y: 34,
      w: 44,
      color: '#c4d2b5',
      rot: 0,
      ratio: extra === 'ellipse' ? 1 : 1.6,
      shape: extra || 'rect',
      stroke: 0,
      strokeColor: '#495e4c',
    };
  if (!it) return;
  change(() => insertAndSelect(it));
  notify('Elemen ditambahkan.');
}

export function addCustomSticker(id: ID) {
  if (!stickerAsset(id)) return;
  session.coverMode = false;
  change(() => insertAndSelect(customStickerItem(session.pageTarget, id)));
  notify('Stiker pribadi ditempel.');
}

export function setPaper(property: 'paper' | 'pageColor', value: string) {
  const key = property === 'pageColor' ? 'color' : 'paper';
  change(() => {
    const j = journal();
    if (session.paperScope === 'page') {
      const overrides = (spread().pageOverrides ??= {});
      (overrides[session.pageTarget] ??= {})[key] = value;
      return;
    }
    j[property] = value;
    for (const sp of j.spreads)
      for (const override of Object.values(sp.pageOverrides || {})) delete override[key];
  });
}

export function heightPct(it: Item) {
  const el = Array.from(
    document.querySelectorAll<HTMLElement>('#book .item[data-item="' + CSS.escape(it.id) + '"]'),
  ).find((n) => n.offsetHeight);
  const page = el?.closest<HTMLElement>('.page');
  return el && page?.offsetHeight ? (el.offsetHeight / page.offsetHeight) * 100 : 20;
}

function alignSelected(action: string) {
  const list = editableSelection();
  if (!list.length) return;
  const heights = new Map(list.map((it) => [it.id, heightPct(it)]));
  const height = (it: Item) => heights.get(it.id) ?? 20;
  change(() => {
    const byPage = [0, 1, 2]
      .map((p) => list.filter((x) => (x.scope === 'spread' ? 2 : x.page) === p))
      .filter((x) => x.length);
    for (const group of byPage) {
      const minX = Math.min(...group.map((x) => x.x)),
        maxX = Math.max(...group.map((x) => x.x + x.w)),
        minY = Math.min(...group.map((x) => x.y)),
        maxY = Math.max(...group.map((x) => x.y + height(x)));
      const combined =
        group.length === 1 || (group[0].group && group.every((x) => x.group === group[0].group));
      let dx = 0,
        dy = 0;
      if (combined) {
        if (action === 'alignLeft') dx = -minX;
        if (action === 'alignCenter') dx = 50 - (minX + maxX) / 2;
        if (action === 'alignRight') dx = 100 - maxX;
        if (action === 'alignTop') dy = -minY;
        if (action === 'alignMiddle') dy = 50 - (minY + maxY) / 2;
        if (action === 'alignBottom') dy = 100 - maxY;
        group.forEach((it) => {
          it.x = round(clamp(it.x + dx, 0, 100 - it.w));
          it.y = round(clamp(it.y + dy, 0, Math.max(0, 100 - height(it))));
        });
      } else
        group.forEach((it) => {
          const h = height(it);
          let x = it.x,
            y = it.y;
          if (action === 'alignLeft') x = minX;
          if (action === 'alignCenter') x = (minX + maxX - it.w) / 2;
          if (action === 'alignRight') x = maxX - it.w;
          if (action === 'alignTop') y = minY;
          if (action === 'alignMiddle') y = (minY + maxY - h) / 2;
          if (action === 'alignBottom') y = maxY - h;
          it.x = round(clamp(x, 0, 100 - it.w));
          it.y = round(clamp(y, 0, Math.max(0, 100 - h)));
        });
    }
  });
}

export function copyDemo() {
  openDialog('Salin sebagai jurnal saya', 'Nama jurnal', journal().name + ' (salinan)', (name) =>
    change(() => {
      const j = clone(journal());
      j.id = uid();
      j.name = name;
      j.isDemo = false;
      for (const sp of j.spreads) {
        sp.id = uid();
        sp.items = copyItems(sp.items);
      }
      session.state.journals.push(j);
      session.state.active = j.id;
      setSelection([]);
    }),
  );
}

function reorder(name: string, editable: Item[]) {
  change(() => {
    const items = spread().items;
    const ids = new Set(editable.map((x) => x.id));
    const chosen = items.filter((x) => ids.has(x.id));
    const rest = items.filter((x) => !ids.has(x.id));
    if (name === 'front') {
      spread().items = [...rest, ...chosen];
      return;
    }
    if (name === 'back') {
      spread().items = [...chosen, ...rest];
      return;
    }
    for (const page of items.some((x) => x.scope === 'spread') ? [-1] : [0, 1]) {
      const slots = items.flatMap((x, i) => (page === -1 || x.page === page ? [i] : []));
      const rows = slots.map((i) => items[i]);
      const swap = (a: number, b: number) => {
        if (ids.has(rows[a].id) && !ids.has(rows[b].id)) [rows[a], rows[b]] = [rows[b], rows[a]];
      };
      if (name === 'forward') for (let i = rows.length - 2; i >= 0; i--) swap(i, i + 1);
      else for (let i = 1; i < rows.length; i++) swap(i, i - 1);
      slots.forEach((slot, i) => (items[slot] = rows[i]));
    }
  });
}

const flags = ['bold', 'italic', 'underline', 'flipX', 'flipY'] as const;

export function action(name: string) {
  const list = getSelected(),
    editable = editableSelection();
  if (name === 'copyDemo') return copyDemo();
  if (name === 'cancelReplace') {
    clearPhotoIntent();
    session.panel = 'element';
    renderPanel();
    return;
  }
  if (name === 'openStudio') {
    session.panel = 'style';
    renderPanel();
    showInspector();
    return;
  }
  if (name === 'toolbarUndo') {
    undo();
    return;
  }
  if (name === 'toolbarRedo') {
    redo();
    return;
  }
  if (
    [
      'openEdit',
      'openObjectOptions',
      'openShapes',
      'cropPhoto',
      'framePhoto',
      'openAlignment',
    ].includes(name)
  ) {
    session.panel = 'element';
    renderPanel();
    showInspector();
    return;
  }
  if (name === 'deselect') {
    setSelection([]);
    render();
    return;
  }
  if (name === 'toggleMulti') {
    session.multiMode = !session.multiMode;
    renderContext();
    notify(session.multiMode ? 'Mode pilih banyak aktif.' : 'Mode pilih banyak nonaktif.');
    return;
  }
  if (name === 'stickerStudio') {
    openStickerStudio();
    return;
  }
  if (name === 'spreadEarlier' || name === 'spreadLater') {
    const direction = name === 'spreadEarlier' ? -1 : 1,
      idx = session.state.spread + direction;
    if (idx >= 0 && idx < journal().spreads.length)
      change(() => {
        const arr = journal().spreads;
        [arr[idx], arr[session.state.spread]] = [arr[session.state.spread], arr[idx]];
        session.state.spread = idx;
        setSelection([]);
      });
    return;
  }
  if (name === 'deleteSpread') {
    if (journal().spreads.length === 1) {
      notify('Simpan minimal satu spread di jurnal.');
      return;
    }
    if (window.confirm('Hapus spread ini? Kamu dapat mengurungkan perubahan.'))
      change(() => {
        journal().spreads.splice(session.state.spread, 1);
        session.state.spread = Math.min(session.state.spread, journal().spreads.length - 1);
        setSelection([]);
      });
    return;
  }
  if (name === 'openLayers') {
    session.panel = 'layers';
    renderPanel();
    showInspector();
    return;
  }
  if (name === 'replacePhoto' && editable[0]?.type === 'photo') {
    gallery.replacingPhoto = {
      ...activeDestination(),
      itemId: editable[0].id,
    };
    session.panel = 'photos';
    renderPanel();
    showInspector();
    return;
  }
  if (name === 'copy') {
    session.clipboard = clone(list);
    renderContext();
    if (session.clipboard.length) notify('Objek disalin di editor.');
    return;
  }
  if (name === 'paste') {
    if (!session.clipboard.length) {
      notify('Belum ada objek yang disalin.');
      return;
    }
    change(() => {
      const pasted = copyItems(session.clipboard);
      pasted.forEach((c) => {
        c.page = session.pageTarget;
        c.x = round(Math.min(100 - c.w, c.x + 4));
        c.y = Math.min(85, c.y + 4);
        c.locked = false;
      });
      spread().items.push(...pasted);
      setSelection(pasted.map((c) => c.id));
      session.panel = 'element';
    });
    return;
  }
  if (name === 'lock' && list.length) {
    change(() => {
      const lock = !list.every((x) => x.locked);
      list.forEach((x) => (x.locked = lock));
    });
    return;
  }
  if (name === 'ungroup' && editable.length) {
    change(() => editable.forEach((x) => delete x.group));
    return;
  }
  if (name === 'group' && editable.length > 1) {
    if (new Set(editable.map((x) => (x.scope === 'spread' ? 2 : x.page))).size > 1) {
      notify('Grup harus berada di halaman yang sama.');
      return;
    }
    change(() => {
      const group = uid();
      editable.forEach((x) => (x.group = group));
    });
    return;
  }
  if (name.startsWith('align')) {
    alignSelected(name);
    return;
  }
  if (!editable.length) return;
  const flag = flags.find((key) => key === name);
  if (flag) {
    change(() => {
      const value = !editable.every((x) => x[flag]);
      editable.forEach((x) => (x[flag] = value));
    });
    return;
  }
  if (name === 'duplicate') {
    change(() => {
      const dup = copyItems(editable);
      dup.forEach((c) => {
        c.x = round(Math.min(100 - c.w, c.x + 4));
        c.y = Math.min(85, c.y + 4);
      });
      spread().items.push(...dup);
      setSelection(dup.map((x) => x.id));
    });
    return;
  }
  if (name === 'remove') {
    change(() => {
      const ids = new Set(editable.map((x) => x.id));
      spread().items = spread().items.filter((x) => !ids.has(x.id));
      setSelection(list.filter((x) => !ids.has(x.id)).map((x) => x.id));
    });
    return;
  }
  if (['front', 'back', 'forward', 'backward'].includes(name)) reorder(name, editable);
}

export function updateItemValue(it: Item, key: string, value: number) {
  if (key === 'size') {
    it.size = round(clamp(value, 2, 30));
    return;
  }
  if (key === 'x') it.x = round(clamp(value, 0, 100 - it.w));
  else if (key === 'y') it.y = round(clamp(value, 0, Math.max(0, 100 - heightPct(it))));
  else if (key === 'w') {
    it.w = round(clamp(value, 5, 100));
    it.x = round(clamp(it.x, 0, 100 - it.w));
  } else if (key === 'rot') {
    it.rot = round(clamp(value, -360, 360));
  } else Object.assign(it, { [key]: value });
}
