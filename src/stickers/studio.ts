import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { insertAndSelect } from '../editor/selection.ts';
import { fontFamilies } from '../fonts/catalog.js';
import { switchView } from '../journal/navigation.ts';
import { change, undo } from '../model/history.ts';
import { customStickerItem } from '../model/items.js';
import { photo, stickerAssets } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { dateKey } from '../shared/dates.js';
import { fileData } from '../shared/files.js';
import { uid } from '../shared/helpers.js';
import { imageUrl } from '../shared/media.js';
import { notify } from '../ui/toast.ts';
import { createStickerCanvas, type Mode, type Point } from './canvas.ts';

// Stiker dibuat sebagai PNG di perangkat. Tidak ada layanan gambar luar.
const fresh = {
  mode: 'image' as Mode,
  erasing: false,
  name: '',
  place: true,
  outline: 8,
  photo: '',
  removeBackground: false,
  tolerance: 65,
  picture: false,
  canUndo: false,
  ready: false,
};
export const studio = signal({
  ...fresh,
  // Pilihan alat tetap diingat selama halaman terbuka.
  eraseSize: 25,
  brushColor: '#56735c',
  brushSize: 16,
  text: 'my little memory',
  font: 'hand',
  style: 'bold',
  color: '#365f42',
  textSize: 70,
  sources: [] as { id: string; name: string }[],
});
type Studio = ReturnType<typeof studio.read>;

let engine: ReturnType<typeof createStickerCanvas> | null = null;
let pointer: { id: number; at: Point } | null = null;
let textRequest = 0;
let textPending = false;

export function attachStickerCanvas(canvas: HTMLCanvasElement) {
  engine = createStickerCanvas(canvas);
  return () => {
    engine = null;
    pointer = null;
  };
}

function redraw(fields: Partial<Studio> = {}) {
  if (!engine) return;
  const { mode, outline } = { ...studio.read(), ...fields };
  engine.render(mode, outline);
  studio.patch({
    ...fields,
    picture: engine.hasPicture,
    canUndo: engine.canUndo(mode),
    ready: !engine.isEmpty(mode) && !(mode === 'text' && textPending),
  });
}

export function setStickerMode(mode: Mode) {
  pointer = null;
  redraw({ mode, erasing: false });
  if (mode === 'text') void drawText();
}

export function openStickerStudio() {
  if (session.view !== 'journal') switchView('journal');
  session.coverMode = false;
  engine?.reset();
  redraw({
    ...fresh,
    sources: session.state.photos
      .filter((p) => p.data && !p.isDemo)
      .map(({ id, name }) => ({ id, name })),
  });
  showDialog('stickerDialog');
}

function drawPicture() {
  const { removeBackground, tolerance } = studio.read();
  engine?.drawPicture(removeBackground ? tolerance : null);
  redraw();
}

async function loadPicture(source: string, name: string) {
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    engine?.setPicture(image);
    studio.patch({
      mode: 'image',
      erasing: false,
      removeBackground: false,
      name: name.replace(/\.[^.]+$/, '').slice(0, 80),
    });
    drawPicture();
  } catch {
    notify('Gambar tidak dapat dibaca. Pilih PNG, JPG, atau WebP.');
  }
}
export async function loadStickerFile(file: File | undefined) {
  if (!file?.type.startsWith('image/')) return;
  try {
    await loadPicture((await fileData(file)) as string, file.name);
  } catch {
    notify('Gagal membaca gambar.');
  }
}
export async function loadStickerPhoto(id: string) {
  studio.patch({ photo: id });
  const p = photo(id);
  if (!p?.data) return;
  try {
    await loadPicture(await imageUrl(p.preview ?? p.data), p.name);
  } catch {
    notify('Foto belum dapat dimuat. Coba lagi.');
  }
}
export function setBackground(fields: Partial<Pick<Studio, 'removeBackground' | 'tolerance'>>) {
  const { picture, removeBackground } = studio.read();
  studio.patch(fields);
  if (!picture || !(removeBackground || fields.removeBackground)) return;
  engine?.checkpoint('image');
  drawPicture();
}

export const setOutline = (outline: number) => redraw({ outline });
export function setText(
  fields: Partial<Pick<Studio, 'text' | 'font' | 'style' | 'color' | 'textSize'>>,
) {
  studio.patch(fields);
  void drawText();
}

async function drawText() {
  if (!engine) return;
  const request = ++textRequest;
  const { text: raw, font, style, textSize, color } = studio.read();
  const text = raw.trim().slice(0, 220);
  const family = fontFamilies[font] || fontFamilies.hand;
  const face = (size: number) =>
    [
      style.includes('italic') ? 'italic' : 'normal',
      style.includes('bold') ? 'bold' : 'normal',
      size + 'px',
      family,
    ].join(' ');
  textPending = !!text;
  engine.clear('text');
  redraw();
  if (!text) return;
  // Canvas tidak menggambar ulang saat font selesai dimuat, dan permintaan lama diabaikan.
  const current = () => request === textRequest && studio.read().mode === 'text';
  try {
    await document.fonts.load(face(textSize), text);
  } catch {
    if (!current()) return;
    textPending = false;
    redraw();
    notify('Font belum dapat dimuat. Coba pilih ulang.');
    return;
  }
  if (!current()) return;
  textPending = false;
  engine?.write(text, textSize, color, face);
  redraw();
}

function pointAt(event: { clientX: number; clientY: number; currentTarget: Element }): Point {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * 512,
    y: ((event.clientY - rect.top) / rect.height) * 512,
  };
}
function paint(from: Point, to: Point) {
  const { mode, brushColor, brushSize, eraseSize, erasing } = studio.read();
  engine?.paint(mode, from, to, {
    color: brushColor,
    width: mode === 'image' ? eraseSize : brushSize,
    erase: erasing,
  });
  redraw();
}
type Stroke = React.PointerEvent<HTMLCanvasElement>;
export function startStroke(event: Stroke) {
  const { mode, erasing } = studio.read();
  if (mode === 'text' || (mode === 'image' && !erasing)) return;
  event.preventDefault();
  engine?.checkpoint(mode);
  const at = pointAt(event);
  pointer = { id: event.pointerId, at };
  event.currentTarget.setPointerCapture(event.pointerId);
  paint(at, at);
}
export function moveStroke(event: Stroke) {
  if (pointer?.id !== event.pointerId) return;
  const at = pointAt(event);
  paint(pointer.at, at);
  pointer.at = at;
}
export const endStroke = () => {
  pointer = null;
};

export function clearDrawing() {
  const { mode } = studio.read();
  engine?.checkpoint(mode);
  engine?.clear(mode);
  redraw();
}
export function undoStroke() {
  engine?.undo(studio.read().mode);
  redraw();
}

export function downloadSticker() {
  const data = studio.read().ready && engine?.export();
  if (!data) return;
  const a = document.createElement('a');
  a.href = data;
  a.download = (studio.read().name.trim() || 'stiker') + '.png';
  a.click();
}
export function saveSticker() {
  const { ready, name, place } = studio.read();
  const data = ready && engine?.export();
  if (!data) return notify('Buat stiker terlebih dahulu.');
  const asset = {
    id: uid(),
    name: name.trim() || 'Stiker ' + (stickerAssets().length + 1),
    data,
    date: dateKey(),
  };
  change(() => {
    stickerAssets().push(asset);
    if (place) insertAndSelect(customStickerItem(session.pageTarget, asset.id));
    else session.panel = 'stickers';
  });
  closeDialog('stickerDialog');
  notify('Stiker pribadi disimpan' + (place ? ' dan ditempel.' : '.'), undo);
}
