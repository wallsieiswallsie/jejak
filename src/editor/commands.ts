import { rescope } from '../model/editorial.js';
import type { DragEvent, FormEvent, MouseEvent } from 'react';

import type { ID, Item, Side } from '../model/archive.ts';
import { change } from '../model/history.ts';
import { journal, spread, stickerAsset } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { activeDestination, clearPhotoIntent } from '../photos/destination.ts';
import { beginUpload } from '../photos/import.ts';
import { addPhoto } from '../photos/placement.ts';
import { downloadImage } from '../shared/media.js';
import { save } from '../storage/archive.js';
import { hideDrawers, isDrawer, showInspector } from '../ui/drawers.ts';
import { notify } from '../ui/toast.ts';
import { action, addCustomSticker, addElement, setPaper, updateItemValue } from './actions.ts';
import { renderBook } from './book.ts';
import { renderPanel } from './inspector.ts';
import { selectItem, syncSelection } from './interaction.ts';
import { editableSelection, setSelection } from './selection.ts';
import { renderContext } from './toolbar.ts';
import { layerTarget, rangeText } from './views.ts';

const themes: Record<string, [cover: string, color: string, paper: string]> = {
  vintage: ['#745d4c', '#e5cba6', 'lined'],
  botanic: ['#465d48', '#fff9e9', 'dot'],
  minimal: ['#354f5b', '#fcfbf5', 'plain'],
  blush: ['#b8918b', '#f5e4e1', 'plain'],
};

export function openPanel(panel: string) {
  if (panel !== 'photos') clearPhotoIntent();
  session.panel = panel;
  renderPanel();
  showInspector();
}

function applyTheme(name: string) {
  change(() => {
    const j = journal();
    [j.cover, j.pageColor, j.paper] = themes[name];
    for (const sp of j.spreads) delete sp.pageOverrides;
  });
}

function choose(field: string, value: string) {
  if (field === 'pageTarget') {
    clearPhotoIntent();
    session.pageTarget = Number(value) as Side;
    setSelection([]);
    void save();
    syncSelection();
    renderContext();
    renderPanel();
    return;
  }
  if (field === 'paperScope') {
    session.paperScope = value;
    renderPanel();
    return;
  }
  const group = editableSelection();
  if (!group.length) return;
  change(() => {
    if (field === 'photoRatio') for (const it of group) delete it.h;
    if (field === 'itemPage') {
      if (value === 'spread') {
        for (const it of group) rescope(it, value);
        session.fullSpread = true;
        return;
      }
      session.pageTarget = Number(value) as Side;
      for (const it of group) rescope(it, session.pageTarget);
    } else
      for (const it of group)
        Object.assign(it, { [field]: field === 'photoRatio' ? Number(value) : value });
  });
}

function toggleLayer(id: ID, field: 'hidden' | 'locked') {
  change(() => {
    const it = spread().items.find((x) => x.id === id);
    if (it) it[field] = !it[field];
  });
}

function downloadSticker(id: ID) {
  const sticker = stickerAsset(id);
  if (sticker)
    downloadImage(sticker.data, sticker.name + '.png').catch(() =>
      notify('Berkas belum dapat dimuat. Coba lagi.'),
    );
}

function archiveSticker(id: ID) {
  change(() => {
    const sticker = stickerAsset(id);
    if (sticker) sticker.archived = true;
  });
  notify('Stiker disembunyikan dari koleksi; desain lama tetap utuh.');
}

export function uploadToJournal() {
  const { replacingPhoto } = gallery;
  beginUpload(
    replacingPhoto
      ? { kind: 'replace', ...replacingPhoto }
      : { kind: 'add', ...activeDestination() },
  );
}

// Tombol toolbar dan inspector menyebut perintahnya lewat data-*. Satu handler React di induk
// panel menjalankannya, jadi tidak ada listener global.
const clicks: Record<string, (value: string, data: DOMStringMap, shift: boolean) => void> = {
  panel: openPanel,
  add: (type) => addElement(type, type === 'shape' ? 'rounded' : undefined),
  shape: (shape) => addElement('shape', shape),
  cover: (color) => change(() => (journal().cover = color)),
  paperColor: (color) => setPaper('pageColor', color),
  paper: (paper) => setPaper('paper', paper),
  theme: applyTheme,
  choice: (field, data) => choose(field, data.value ?? ''),
  pickPhoto(id) {
    addPhoto(id);
    if (isDrawer()) hideDrawers();
  },
  pickSticker: addCustomSticker,
  downloadSticker,
  archiveSticker,
  layer(id, _, shift) {
    selectItem(id, { toggle: shift || session.multiMode });
    session.panel = 'layers';
    renderPanel();
  },
  layerVisible: (id) => toggleLayer(id, 'hidden'),
  layerLock: (id) => toggleLayer(id, 'locked'),
  action,
};
export function editorClick(event: MouseEvent) {
  const button = event.target instanceof Element && event.target.closest('button');
  if (!button) return;
  for (const [name, value] of Object.entries(button.dataset))
    if (value !== undefined && Object.hasOwn(clicks, name))
      clicks[name](value, button.dataset, event.shiftKey);
}

// Satu gerakan penggeser hanya membuat satu titik urungkan dan satu penyimpanan.
let sliding: { original: Item; draft: Item; control: Control; frame: number } | null = null;
const percent = ['opacity', 'cropX', 'cropY', 'photoZoom'];

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export function editorInput(event: FormEvent) {
  const { value, dataset } = event.target as Control;
  const it = editableSelection()[0];
  if (!dataset.range || !it) return;
  if (!sliding)
    sliding = { original: it, draft: { ...it }, control: event.target as Control, frame: 0 };
  const n = Number(value);
  if (Number.isFinite(n)) updateItemValue(sliding.draft, dataset.range, n);
  if (!sliding.frame)
    sliding.frame = requestAnimationFrame(() => {
      if (!sliding) return;
      sliding.frame = 0;
      renderBook(sliding.draft);
    });
  rangeText.publish({
    field: dataset.range,
    text: Math.round(n * 10) / 10 + (percent.includes(dataset.range) ? '%' : ''),
  });
}
export function endSlide() {
  if (!sliding) return;
  const { original, draft, frame } = sliding;
  sliding = null;
  cancelAnimationFrame(frame);
  if (spread().items.includes(original) && JSON.stringify(draft) !== JSON.stringify(original))
    change(() => Object.assign(original, draft));
  else renderBook();
}
export function cancelSlide(e: Event) {
  if (!sliding || (e instanceof KeyboardEvent && e.key !== 'Escape')) return;
  const { control, frame } = sliding;
  sliding = null;
  cancelAnimationFrame(frame);
  if (control instanceof HTMLInputElement) control.value = control.defaultValue;
  renderBook();
  renderPanel();
}
// Dipanggil saat nilai selesai diubah, bukan pada setiap ketukan.
export function commitField(control: Control) {
  const { value, dataset } = control;
  const it = editableSelection()[0];
  if (dataset.spreadTitle !== undefined) {
    const title = value.trim();
    if (title) change(() => (spread().title = title));
  }
  if (dataset.customPaper !== undefined) setPaper('pageColor', value);
  if (!it) return;
  if (dataset.field && dataset.field !== 'font')
    change(() => Object.assign(it, { [dataset.field!]: value }));
  if (dataset.number && Number.isFinite(Number(value)))
    change(() => updateItemValue(it, dataset.number!, Number(value)));
  if (dataset.range) endSlide();
}
export function setFont(id: string) {
  const it = editableSelection()[0];
  if (it) change(() => (it.font = id));
}

let dragged: ID | null = null;
export const layerDrag = {
  start(event: DragEvent, id: ID) {
    dragged = id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  },
  over(event: DragEvent, id: ID) {
    if (!dragged) return;
    event.preventDefault();
    layerTarget.publish(id);
  },
  drop(event: DragEvent, id: ID) {
    if (!dragged) return;
    event.preventDefault();
    const find = (key: ID | null): Item | undefined => spread().items.find((it) => it.id === key);
    const source = find(dragged);
    const target = find(id);
    if (source && target && source !== target && !source.locked)
      change(() => {
        const { items } = spread();
        items.splice(items.indexOf(source), 1);
        if (source.scope !== 'spread' && target.scope !== 'spread') source.page = target.page;
        items.splice(items.indexOf(target) + 1, 0, source);
        setSelection([source.id]);
      });
    layerDrag.end();
  },
  end() {
    dragged = null;
    layerTarget.publish(null);
  },
};
