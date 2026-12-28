import type { Item } from '../model/archive.ts';
import { session } from '../model/session.ts';
import { photo, stickerAssets } from '../model/queries.ts';
import { change } from '../model/history.ts';
import { uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.ts';
import { mask } from './geometry.ts';
import { flood } from '../stickers/flood.ts';
import { imageUrl } from '../shared/media.js';

// Rasterize a new personal sticker, never replace the original image or its editable mask.
export async function makeSticker(it: Item) {
  if (it.type !== 'photo' || it.locked) return;
  const owner = session.state,
    p = photo(it.photo),
    src = p?.preview || p?.data,
    a = it.art || {};
  if (!src || p?.isDemo) return notify('Pilih foto pribadi yang tersedia.');
  try {
    const img = new Image();
    img.src = await imageUrl(src);
    await img.decode();
    if (owner !== session.state) return;
    const W = img.naturalWidth,
      H = img.naturalHeight;
    const original = document.createElement('canvas'),
      output = document.createElement('canvas');
    const k = Math.min(1, 2048 / Math.max(W, H)),
      w = (original.width = Math.max(1, Math.round(W * k))),
      h = (original.height = Math.max(1, Math.round(H * k)));
    const ctx = original.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    if (a.edges || a.wand) {
      const pixels = ctx.getImageData(0, 0, w, h);
      flood(pixels, a.tolerance ?? 52, a.wand);
      ctx.putImageData(pixels, 0, 0);
    }
    const ratio = it.frame === 'circle' ? 1 : it.photoRatio || 1.35;
    const ow = (output.width = Math.max(1, Math.round(1024 * Math.min(1, ratio)))),
      oh = (output.height = Math.max(1, Math.round(1024 * Math.min(1, 1 / ratio))));
    const scale =
      ((it.fit === 'contain' ? Math.min : Math.max)(ow / w, oh / h) * (it.photoZoom || 100)) / 100;
    const out = output.getContext('2d')!;
    out.save();
    out.translate(ow / 2, oh / 2);
    out.rotate(((a.angle || 0) * Math.PI) / 180);
    out.scale(it.flipX ? -1 : 1, it.flipY ? -1 : 1);
    out.drawImage(
      original,
      ((ow - w * scale) * (it.cropX ?? 50)) / 100 - ow / 2,
      ((oh - h * scale) * (it.cropY ?? 50)) / 100 - oh / 2,
      w * scale,
      h * scale,
    );
    out.restore();
    const silhouette = new Image(ow, oh);
    silhouette.src = mask(a, ow, oh).slice(5, -2);
    await silhouette.decode();
    out.globalCompositeOperation = 'destination-in';
    out.drawImage(silhouette, 0, 0, ow, oh);
    if (owner !== session.state || !photo(it.photo)) return;
    const data = output.toDataURL('image/png');
    change(() =>
      stickerAssets().push({ id: uid(), name: ('Potongan ' + p!.name).slice(0, 80), data }),
    );
    notify('Potongan tersimpan di Stiker.');
  } catch {
    notify('Potongan belum dapat dibuat. Periksa sumber foto.');
  }
}
