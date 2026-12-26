import { insertAndSelect } from '../editor/selection.js';
import { fontFamilies, fontOptions } from '../fonts/catalog.js';
import { switchView } from '../journal/navigation.js';
import { change, undo } from '../model/history.js';
import { customStickerItem } from '../model/items.js';
import { photo, stickerAssets } from '../model/queries.js';
import { session } from '../model/session.js';
import { dateKey } from '../shared/dates.js';
import { fileData } from '../shared/files.js';
import { byId, clamp, escapeHtml, queryAll, uid } from '../shared/helpers.js';
import { imageUrl } from '../shared/media.js';
import { notify } from '../ui/toast.js';

// The sticker lab creates original PNG assets locally; no external image service.
const stickerCanvas = byId('stickerCanvas'),
  outputCtx = stickerCanvas.getContext('2d', {
    willReadFrequently: true,
  });

const rawCanvases = {},
  stickerHistory = {
    image: [],
    draw: [],
    text: [],
  };

let stickerMode = 'image',
  sourceImage = null,
  sourceRect = null,
  stickerPointer = null,
  eraser = false;

let stickerTextRequest = 0,
  stickerTextPending = false;

const raw = () => rawCanvases[stickerMode],
  rawCtx = () =>
    raw().getContext('2d', {
      willReadFrequently: true,
    });

function hasPixels(c) {
  const a = c
    .getContext('2d', {
      willReadFrequently: true,
    })
    .getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 10) return true;
  return false;
}

function stickerCheckpoint() {
  const stack = stickerHistory[stickerMode],
    ctx = rawCtx();
  stack.push(ctx.getImageData(0, 0, 512, 512));
  if (stack.length > 12) stack.shift();
  byId('undoSticker').disabled = false;
}

function redrawSticker() {
  outputCtx.clearRect(0, 0, 512, 512);
  const c = raw(),
    outline = Number(byId('stickerOutline').value || 0);
  if (outline > 0) {
    const mask = document.createElement('canvas');
    mask.width = mask.height = 512;
    const m = mask.getContext('2d');
    m.drawImage(c, 0, 0);
    m.globalCompositeOperation = 'source-in';
    m.fillStyle = '#fffdf8';
    m.fillRect(0, 0, 512, 512);
    for (let ring = 1; ring <= Math.max(1, Math.ceil(outline / 5)); ring++) {
      const r = (outline * ring) / Math.ceil(outline / 5);
      for (let i = 0; i < 20; i++) {
        const t = (i * Math.PI) / 10;
        outputCtx.drawImage(mask, Math.cos(t) * r, Math.sin(t) * r);
      }
    }
  }
  outputCtx.drawImage(c, 0, 0);
  byId('stickerEmpty').classList.toggle('hidden', stickerMode !== 'image' || !!sourceImage);
  byId('undoSticker').disabled = !stickerHistory[stickerMode].length;
  byId('saveSticker').disabled = byId('downloadDraftSticker').disabled =
    !hasPixels(c) || (stickerMode === 'text' && stickerTextPending);
  byId('saveSticker').textContent = byId('stickerPlace').checked
    ? 'Simpan dan tempel'
    : 'Simpan stiker';
  byId('replaceSticker').hidden = !sourceImage;
  byId('bgToleranceLabel').hidden = !byId('removeBackground').checked;
}

function setStickerMode(mode) {
  if (!rawCanvases[mode]) return;
  stickerMode = mode;
  eraser = false;
  stickerPointer = null;
  queryAll('#stickerModes button').forEach((b) => {
    b.classList.toggle('active', b.dataset.stickerMode === mode);
    b.setAttribute('aria-pressed', String(b.dataset.stickerMode === mode));
  });
  for (const k of ['image', 'draw', 'text']) byId(k + 'Settings').hidden = k !== mode;
  byId('eraseMode').classList.remove('active');
  byId('eraseMode').textContent = 'Hapus manual';
  byId('brushMode').classList.add('active');
  byId('drawingErase').classList.remove('active');
  byId('stickerCanvas').style.cursor = mode === 'draw' ? 'crosshair' : 'default';
  if (mode === 'text') renderStickerText();
  else redrawSticker();
}

export function openStickerStudio() {
  if (session.view !== 'journal') switchView('journal');
  session.coverMode = false;
  byId('stickerName').value = '';
  byId('stickerPlace').checked = true;
  byId('stickerOutline').value = 8;
  sourceImage = null;
  sourceRect = null;
  byId('stickerArchivePhoto').innerHTML =
    '<option value="">Pilih foto pribadi</option>' +
    session.state.photos
      .filter((p) => p.data && !p.isDemo)
      .map((p) => '<option value="' + escapeHtml(p.id) + '">' + escapeHtml(p.name) + '</option>')
      .join('');
  Object.values(rawCanvases).forEach((c) => c.getContext('2d').clearRect(0, 0, 512, 512));
  Object.keys(stickerHistory).forEach((k) => (stickerHistory[k] = []));
  byId('removeBackground').checked = false;
  byId('bgTolerance').value = 65;
  setStickerMode('image');
  byId('stickerDialog').showModal();
}

function applyImageBackground() {
  if (!sourceImage) return;
  const ctx = rawCanvases.image.getContext('2d', {
    willReadFrequently: true,
  });
  ctx.clearRect(0, 0, 512, 512);
  ctx.drawImage(sourceImage, sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h);
  if (byId('removeBackground').checked) {
    const im = ctx.getImageData(0, 0, 512, 512),
      data = im.data,
      w = 512,
      h = 512,
      seen = new Uint8Array(w * h),
      queue = new Int32Array(w * h);
    const tolerance = Number(byId('bgTolerance').value || 65),
      r = sourceRect;
    const samplePoints = [
      [r.x + 2, r.y + 2],
      [r.x + r.w - 3, r.y + 2],
      [r.x + 2, r.y + r.h - 3],
      [r.x + r.w - 3, r.y + r.h - 3],
    ];
    const samples = samplePoints
      .map(([x, y]) => {
        const i = (clamp(Math.floor(y), 0, h - 1) * w + clamp(Math.floor(x), 0, w - 1)) * 4;
        return [data[i], data[i + 1], data[i + 2], data[i + 3]];
      })
      .filter((c) => c[3] > 40);
    let head = 0,
      tail = 0;
    function enqueue(i) {
      if (i < 0 || i >= w * h || seen[i]) return;
      seen[i] = 1;
      const n = i * 4,
        a = data[n + 3];
      const match =
        a < 20 ||
        samples.some(
          (c) => Math.hypot(data[n] - c[0], data[n + 1] - c[1], data[n + 2] - c[2]) < tolerance,
        );
      if (match) {
        data[n + 3] = 0;
        queue[tail++] = i;
      }
    }
    // Flood only connected edge pixels, preserving similar colors enclosed in the subject.
    for (let x = 0; x < w; x++) {
      enqueue(x);
      enqueue((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      enqueue(y * w);
      enqueue(y * w + w - 1);
    }
    while (head < tail) {
      const i = queue[head++],
        x = i % w;
      if (x > 0) enqueue(i - 1);
      if (x < w - 1) enqueue(i + 1);
      enqueue(i - w);
      enqueue(i + w);
    }
    ctx.putImageData(im, 0, 0);
  }
  redrawSticker();
}

async function loadStickerImage(data, name) {
  try {
    const img = new Image();
    img.src = data;
    await img.decode();
    sourceImage = img;
    const scale = Math.min(450 / img.naturalWidth, 450 / img.naturalHeight),
      w = img.naturalWidth * scale,
      h = img.naturalHeight * scale;
    sourceRect = {
      x: (512 - w) / 2,
      y: (512 - h) / 2,
      w,
      h,
    };
    byId('removeBackground').checked = false;
    byId('stickerName').value = name.replace(/\.[^.]+$/, '').slice(0, 80);
    stickerHistory.image = [];
    setStickerMode('image');
    applyImageBackground();
  } catch {
    notify('Gambar tidak dapat dibaca. Pilih PNG, JPG, atau WebP.');
  }
}

function point(ev) {
  const rect = stickerCanvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * 512,
    y: ((ev.clientY - rect.top) / rect.height) * 512,
  };
}

function paint(from, to) {
  const ctx = rawCtx();
  ctx.save();
  ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
  ctx.strokeStyle = byId('brushColor').value;
  ctx.fillStyle = byId('brushColor').value;
  ctx.lineWidth = Number(
    stickerMode === 'image' ? byId('imageEraseSize').value || 25 : byId('brushSize').value || 16,
  );
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  if (from.x === to.x && from.y === to.y) {
    ctx.beginPath();
    ctx.arc(from.x, from.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  redrawSticker();
}

async function renderStickerText() {
  const request = ++stickerTextRequest,
    ctx = rawCanvases.text.getContext('2d', {
      willReadFrequently: true,
    });
  const text = byId('stickerText').value.trim().slice(0, 220),
    fam = fontFamilies[byId('stickerFont').value] || fontFamilies.hand;
  const style = byId('stickerFontStyle').value,
    weight = style.includes('bold') ? 'bold' : 'normal',
    slant = style.includes('italic') ? 'italic' : 'normal';
  let size = Number(byId('stickerTextSize').value) || 70;
  const canvasFont = () => slant + ' ' + weight + ' ' + size + 'px ' + fam;
  stickerTextPending = true;
  ctx.clearRect(0, 0, 512, 512);
  redrawSticker();
  if (!text) {
    stickerTextPending = false;
    redrawSticker();
    return;
  }
  // Canvas does not automatically repaint when a downloaded font becomes available.
  // Wait for the requested face, and ignore obsolete requests after rapid input.
  try {
    if (document.fonts) await document.fonts.load(canvasFont(), text);
  } catch {
    if (request === stickerTextRequest && stickerMode === 'text') {
      stickerTextPending = false;
      redrawSticker();
      notify('Font belum dapat dimuat. Coba pilih ulang.');
    }
    return;
  }
  if (request !== stickerTextRequest || stickerMode !== 'text') return;
  stickerTextPending = false;
  ctx.font = canvasFont();
  function linesFor() {
    const rows = [];
    text.split(/\n/).forEach((line) => {
      let curr = '';
      for (const word of line.split(/\s+/)) {
        let trial = curr ? curr + ' ' + word : word;
        if (ctx.measureText(trial).width > 440 && curr) {
          rows.push(curr);
          curr = word;
        } else curr = trial;
      }
      rows.push(curr);
    });
    return rows;
  }
  let lines = linesFor();
  while (
    (lines.length * size * 1.16 > 450 || lines.some((l) => ctx.measureText(l).width > 450)) &&
    size > 14
  ) {
    size -= 3;
    ctx.font = canvasFont();
    lines = linesFor();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = byId('stickerColor').value;
  lines.forEach((line, i) =>
    ctx.fillText(line, 256, 256 + (i - (lines.length - 1) / 2) * size * 1.16, 450),
  );
  redrawSticker();
}

function trimSticker() {
  const pixels = outputCtx.getImageData(0, 0, 512, 512).data;
  let x0 = 512,
    y0 = 512,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++)
      if (pixels[(y * 512 + x) * 4 + 3] > 4) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return null;
  const margin = 4;
  const x = Math.max(0, x0 - margin),
    y = Math.max(0, y0 - margin),
    w = Math.min(512, x1 + margin + 1) - x,
    h = Math.min(512, y1 + margin + 1) - y;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(stickerCanvas, x, y, w, h, 0, 0, w, h);
  return c.toDataURL('image/png');
}

export function bindStickersStudio() {
  for (const mode of ['image', 'draw', 'text']) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    rawCanvases[mode] = c;
  }
  byId('stickerFont').innerHTML = fontOptions();
  byId('openSticker').onclick = openStickerStudio;
  byId('closeSticker').onclick = () => byId('stickerDialog').close();
  byId('stickerModes').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sticker-mode]');
    if (b) setStickerMode(b.dataset.stickerMode);
  });
  byId('pickSticker').onclick = byId('replaceSticker').onclick = () => byId('stickerFile').click();
  byId('stickerFile').onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      await loadStickerImage(await fileData(file), file.name);
    } catch {
      notify('Gagal membaca gambar.');
    }
  };
  byId('stickerArchivePhoto').onchange = (ev) => {
    const p = photo(ev.target.value);
    if (p?.data)
      imageUrl(p.preview ?? p.data)
        .then((url) => loadStickerImage(url, p.name))
        .catch(() => notify('Foto belum dapat dimuat. Coba lagi.'));
  };
  byId('removeBackground').onchange = () => {
    byId('bgToleranceLabel').hidden = !byId('removeBackground').checked;
    if (sourceImage) {
      stickerCheckpoint();
      applyImageBackground();
    }
  };
  byId('bgTolerance').onchange = () => {
    if (sourceImage && byId('removeBackground').checked) {
      stickerCheckpoint();
      applyImageBackground();
    }
  };
  byId('eraseMode').onclick = () => {
    eraser = !eraser;
    byId('eraseMode').classList.toggle('active', eraser);
    byId('eraseMode').textContent = eraser ? 'Mode hapus aktif' : 'Hapus manual';
    stickerCanvas.style.cursor = eraser ? 'crosshair' : 'default';
  };
  byId('brushMode').onclick = () => {
    eraser = false;
    byId('brushMode').classList.add('active');
    byId('drawingErase').classList.remove('active');
  };
  byId('drawingErase').onclick = () => {
    eraser = true;
    byId('drawingErase').classList.add('active');
    byId('brushMode').classList.remove('active');
  };
  byId('clearDrawing').onclick = () => {
    stickerCheckpoint();
    rawCtx().clearRect(0, 0, 512, 512);
    redrawSticker();
  };
  byId('undoSticker').onclick = () => {
    const last = stickerHistory[stickerMode].pop();
    if (last) {
      rawCtx().putImageData(last, 0, 0);
      redrawSticker();
    }
  };
  byId('stickerOutline').oninput = redrawSticker;
  stickerCanvas.addEventListener('pointerdown', (ev) => {
    if (stickerMode === 'text' || (stickerMode === 'image' && !eraser)) return;
    ev.preventDefault();
    stickerCheckpoint();
    const p = point(ev);
    stickerPointer = {
      id: ev.pointerId,
      p,
    };
    stickerCanvas.setPointerCapture(ev.pointerId);
    paint(p, p);
  });
  stickerCanvas.addEventListener('pointermove', (ev) => {
    if (stickerPointer?.id !== ev.pointerId) return;
    const p = point(ev);
    paint(stickerPointer.p, p);
    stickerPointer.p = p;
  });
  stickerCanvas.addEventListener('pointerup', () => (stickerPointer = null));
  stickerCanvas.addEventListener('pointercancel', () => (stickerPointer = null));
  for (const id of [
    'stickerText',
    'stickerFont',
    'stickerFontStyle',
    'stickerColor',
    'stickerTextSize',
  ])
    byId(id).addEventListener('input', renderStickerText);
  byId('stickerPlace').onchange = redrawSticker;
  byId('downloadDraftSticker').onclick = () => {
    if (stickerMode === 'text' && stickerTextPending) return;
    const data = trimSticker();
    if (data) {
      const a = document.createElement('a');
      a.href = data;
      a.download = (byId('stickerName').value.trim() || 'stiker') + '.png';
      a.click();
    }
  };
  byId('saveSticker').onclick = () => {
    if (stickerMode === 'text' && stickerTextPending) return;
    const data = trimSticker();
    if (!data) {
      notify('Buat stiker terlebih dahulu.');
      return;
    }
    const name = byId('stickerName').value.trim() || 'Stiker ' + (stickerAssets().length + 1);
    const asset = {
      id: uid(),
      name,
      data,
      date: dateKey(),
    };
    const place = byId('stickerPlace').checked;
    change(() => {
      stickerAssets().push(asset);
      if (place) insertAndSelect(customStickerItem(session.pageTarget, asset.id));
      else session.panel = 'stickers';
    });
    byId('stickerDialog').close();
    notify('Stiker pribadi disimpan' + (place ? ' dan ditempel.' : '.'), undo);
  };
}
