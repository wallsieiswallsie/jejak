import { clamp } from '../shared/helpers.js';

export type Mode = 'image' | 'draw' | 'text';
export interface Point {
  x: number;
  y: number;
}
const size = 512;
const context = (canvas: HTMLCanvasElement) =>
  canvas.getContext('2d', { willReadFrequently: true })!;

interface Picture {
  image: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Pemilik piksel studio stiker. Kontrol, status tombol dan isian ada di React.
export function createStickerCanvas(output: HTMLCanvasElement) {
  const out = context(output);
  const layers = {} as Record<Mode, CanvasRenderingContext2D>;
  const history: Record<Mode, ImageData[]> = { image: [], draw: [], text: [] };
  for (const mode of ['image', 'draw', 'text'] as const) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    layers[mode] = context(canvas);
  }
  let picture: Picture | null = null;

  const clear = (mode: Mode) => layers[mode].clearRect(0, 0, size, size);

  // Hanya piksel yang tersambung dari tepi yang dibuang. Warna serupa di dalam subjek tetap ada.
  function removeEdges(tolerance: number) {
    const ctx = layers.image;
    const { x: left, y: top, w, h } = picture!;
    const frame = ctx.getImageData(0, 0, size, size);
    const { data } = frame;
    const seen = new Uint8Array(size * size);
    const queue = new Int32Array(size * size);
    const samples = [
      [left + 2, top + 2],
      [left + w - 3, top + 2],
      [left + 2, top + h - 3],
      [left + w - 3, top + h - 3],
    ]
      .map(([x, y]) => {
        const i =
          (clamp(Math.floor(y), 0, size - 1) * size + clamp(Math.floor(x), 0, size - 1)) * 4;
        return data.slice(i, i + 4);
      })
      .filter((c) => c[3] > 40);
    let head = 0;
    let tail = 0;
    function enqueue(i: number) {
      if (i < 0 || i >= size * size || seen[i]) return;
      seen[i] = 1;
      const n = i * 4;
      const match =
        data[n + 3] < 20 ||
        samples.some(
          (c) => Math.hypot(data[n] - c[0], data[n + 1] - c[1], data[n + 2] - c[2]) < tolerance,
        );
      if (!match) return;
      data[n + 3] = 0;
      queue[tail++] = i;
    }
    for (let i = 0; i < size; i++) {
      enqueue(i);
      enqueue((size - 1) * size + i);
      enqueue(i * size);
      enqueue(i * size + size - 1);
    }
    while (head < tail) {
      const i = queue[head++];
      const x = i % size;
      if (x > 0) enqueue(i - 1);
      if (x < size - 1) enqueue(i + 1);
      enqueue(i - size);
      enqueue(i + size);
    }
    ctx.putImageData(frame, 0, 0);
  }

  return {
    get hasPicture() {
      return !!picture;
    },
    canUndo: (mode: Mode) => history[mode].length > 0,
    isEmpty(mode: Mode) {
      const { data } = layers[mode].getImageData(0, 0, size, size);
      for (let i = 3; i < data.length; i += 4) if (data[i] > 10) return false;
      return true;
    },
    reset() {
      picture = null;
      for (const mode of ['image', 'draw', 'text'] as const) {
        clear(mode);
        history[mode] = [];
      }
    },
    clear,
    checkpoint(mode: Mode) {
      history[mode].push(layers[mode].getImageData(0, 0, size, size));
      if (history[mode].length > 12) history[mode].shift();
    },
    undo(mode: Mode) {
      const last = history[mode].pop();
      if (last) layers[mode].putImageData(last, 0, 0);
    },
    setPicture(image: HTMLImageElement) {
      const scale = Math.min(450 / image.naturalWidth, 450 / image.naturalHeight);
      const w = image.naturalWidth * scale;
      const h = image.naturalHeight * scale;
      picture = { image, x: (size - w) / 2, y: (size - h) / 2, w, h };
      history.image = [];
    },
    drawPicture(tolerance: number | null) {
      if (!picture) return;
      clear('image');
      const { image, x, y, w, h } = picture;
      layers.image.drawImage(image, x, y, w, h);
      if (tolerance !== null) removeEdges(tolerance);
    },
    paint(
      mode: Mode,
      from: Point,
      to: Point,
      brush: { color: string; width: number; erase: boolean },
    ) {
      const ctx = layers[mode];
      ctx.save();
      ctx.globalCompositeOperation = brush.erase ? 'destination-out' : 'source-over';
      ctx.strokeStyle = ctx.fillStyle = brush.color;
      ctx.lineWidth = brush.width;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      if (from.x === to.x && from.y === to.y) {
        ctx.beginPath();
        ctx.arc(from.x, from.y, brush.width / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    write(text: string, start: number, color: string, font: (size: number) => string) {
      const ctx = layers.text;
      let px = start;
      ctx.font = font(px);
      function wrap() {
        const rows: string[] = [];
        for (const line of text.split(/\n/)) {
          let row = '';
          for (const word of line.split(/\s+/)) {
            const trial = row ? row + ' ' + word : word;
            if (ctx.measureText(trial).width > 440 && row) {
              rows.push(row);
              row = word;
            } else row = trial;
          }
          rows.push(row);
        }
        return rows;
      }
      let lines = wrap();
      while (
        (lines.length * px * 1.16 > 450 || lines.some((l) => ctx.measureText(l).width > 450)) &&
        px > 14
      ) {
        px -= 3;
        ctx.font = font(px);
        lines = wrap();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      lines.forEach((line, i) =>
        ctx.fillText(line, 256, 256 + (i - (lines.length - 1) / 2) * px * 1.16, 450),
      );
    },
    render(mode: Mode, outline: number) {
      out.clearRect(0, 0, size, size);
      const { canvas } = layers[mode];
      if (outline > 0) {
        const mask = document.createElement('canvas');
        mask.width = mask.height = size;
        const m = mask.getContext('2d')!;
        m.drawImage(canvas, 0, 0);
        m.globalCompositeOperation = 'source-in';
        m.fillStyle = '#fffdf8';
        m.fillRect(0, 0, size, size);
        const rings = Math.ceil(outline / 5);
        for (let ring = 1; ring <= rings; ring++) {
          const r = (outline * ring) / rings;
          for (let i = 0; i < 20; i++) {
            const t = (i * Math.PI) / 10;
            out.drawImage(mask, Math.cos(t) * r, Math.sin(t) * r);
          }
        }
      }
      out.drawImage(canvas, 0, 0);
    },
    // PNG yang dipotong sampai batas gambar, atau null bila kosong.
    export() {
      const { data } = out.getImageData(0, 0, size, size);
      let x0 = size;
      let y0 = size;
      let x1 = -1;
      let y1 = -1;
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++)
          if (data[(y * size + x) * 4 + 3] > 4) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      if (x1 < 0) return null;
      const margin = 4;
      const x = Math.max(0, x0 - margin);
      const y = Math.max(0, y0 - margin);
      const c = document.createElement('canvas');
      c.width = Math.min(size, x1 + margin + 1) - x;
      c.height = Math.min(size, y1 + margin + 1) - y;
      c.getContext('2d')!.drawImage(output, x, y, c.width, c.height, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    },
  };
}
