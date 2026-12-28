import type { Art, Item, Spread, Side, Journal } from '../model/archive.ts';
import { session, gallery } from '../model/session.ts';
import { journal, spread, item } from '../model/queries.ts';
import { change } from '../model/history.ts';
import { clone, uid } from '../shared/helpers.js';
import { copyItems } from '../model/items.js';
import { onLeaf, rescope, validLinks, validArt } from '../model/editorial.js';
import { notify } from '../ui/toast.ts';
import { activeDestination } from '../photos/destination.ts';
import { isDrawer, hideDrawers } from '../ui/drawers.ts';
import { render } from '../ui/render.ts';
import { slot, fill } from './templates.ts';
import { looks, resetLook } from './effects.ts';
import { setSelection, editableSelection, insertAndSelect } from './selection.ts';
import { outlines } from './geometry.ts';
import { trip } from './trip.ts';
export function reletter(current: Item, word: string) {
  const pool = spread()
    .items.filter((x) => x.page === current.page && x.art?.band && x.art?.glyph)
    .sort((a, b) => a.y - b.y);
  const chars = Array.from(
    new Intl.Segmenter('id', { granularity: 'grapheme' }).segment(word.trim()),
    (s) => s.segment,
  );
  if (
    !pool.length ||
    chars.length > 12 ||
    !chars.length ||
    pool.some((o) => o.locked) ||
    chars.some((g) => !validArt({ glyph: g }))
  )
    return notify('Gunakan 1–12 karakter dan buka kunci semua baris.');
  const height = 90 / chars.length;
  change(() => {
    const last = pool.at(-1)!;
    const next = chars.map((glyph, i) => {
      const entry = pool[i] || slot(copyItems([last])[0]);
      entry.art = { ...entry.art, glyph, band: true };
      entry.y = 5 + height * i;
      const ratio = (entry.w * 0.76) / (height - 1);
      if (entry.type === 'photo') entry.photoRatio = ratio;
      else if (entry.type === 'shape') entry.ratio = Math.min(8, ratio);
      return entry;
    });
    const a = spread().items,
      index = a.indexOf(pool[0]);
    spread().items = a.filter((o) => !pool.includes(o));
    spread().items.splice(index, 0, ...next);
    setSelection([next[0].id]);
  });
}
export function crop(it: Item, x: number, y: number) {
  if (it.locked || it.type !== 'photo') return;
  const current = item();
  if (current?.id !== it.id || current.type !== 'photo' || current.locked) return;
  change(() => {
    current.cropX = x;
    current.cropY = y;
    current.art ??= {};
  });
}

export function put(it: Item) {
  change(() => {
    session.coverMode = false;
    insertAndSelect(it);
  });
}
export function patchArt(patch: Partial<Art>) {
  const current = item();
  if (!current || current.locked) return;
  const art = { ...current.art, ...patch };
  if ('points' in patch && !('handles' in patch)) delete art.handles;
  for (const k of Object.keys(art) as (keyof Art)[]) if (art[k] === undefined) delete art[k];
  if (
    !validArt(art) ||
    !validLinks(spread().items.map((it) => (it === current ? { ...it, art } : it)))
  )
    return notify('Periksa nilai atau sambungan objek.');
  change(() => {
    current.art = art;
    if (
      (patch.points && patch.points === outlines.Persegi) ||
      (patch.points && patch.points === outlines.Lingkaran)
    ) {
      if (current.type === 'photo') current.photoRatio = 1;
      else if (current.type === 'shape') current.ratio = 1;
    }
    if (art.mode === 'flow' && !current.h) current.h = 40;
    if (current.type === 'photo' && (art.glyph || art.points || art.strokes))
      current.frame = 'bare';
  });
}
export function resetPhoto() {
  const it = item();
  if (it?.type === 'photo' && !it.locked)
    change(() => {
      Object.assign(it, {
        cropX: 50,
        cropY: 50,
        photoZoom: 100,
        fit: 'cover',
        flipX: false,
        flipY: false,
      });
      if (it.art) {
        delete it.art.angle;
        delete it.art.quad;
      }
    });
}
export function toggle(key: 'guides' | 'fullSpread') {
  session[key] = !session[key];
  render();
}
export function scope(target: Side | 'spread') {
  const list = editableSelection();
  if (list.length)
    change(() => {
      for (const it of list) rescope(it, target);
      if (target === 'spread') session.fullSpread = true;
      else session.pageTarget = target;
    });
}
export function pickFrame() {
  const it = item();
  if (!it || it.locked) return;
  gallery.replacingPhoto = { ...activeDestination(), itemId: it.id };
  session.panel = 'photos';
  render();
}
export function dropPhoto(id: string, target: string) {
  const it = spread().items.find((i) => i.id === target);
  if (
    !it ||
    it.locked ||
    !['photo', 'shape'].includes(it.type) ||
    !session.state.photos.some((p) => p.id === id)
  )
    return;
  change(() => {
    spread().items[spread().items.indexOf(it)] = fill(it, id);
    setSelection([it.id]);
    session.panel = 'element';
    gallery.replacingPhoto = null;
  });
}
export function applyDesign(source: Spread, page: Side, fresh: boolean) {
  const sp = clone(source);
  sp.id = uid();
  sp.items = copyItems(sp.items);
  if (
    sp.items.some((t) => t.type === 'photo' && !session.state.photos.some((p) => p.id === t.photo))
  )
    return notify('Foto sumber belum tersedia.');
  if (
    !fresh &&
    spread().items.length &&
    !window.confirm('Tambahkan objek di atas isi lama? Warna kertas tujuan akan mengikuti desain.')
  )
    return;
  change(() => {
    if (fresh) {
      journal().spreads.push(sp);
      session.state.spread = journal().spreads.length - 1;
    } else {
      const current = spread();
      current.items.push(...sp.items);
      current.pageOverrides = { ...current.pageOverrides, ...sp.pageOverrides };
      current.title = sp.title;
    }
    session.pageTarget = page;
    session.coverMode = false;
    session.fullSpread = sp.items.some((x) => x.scope === 'spread');
    setSelection([]);
    session.panel = 'element';
  });
  if (isDrawer()) hideDrawers();
  notify('Desain ditempatkan. Pilih objek untuk mengedit.');
}
export function targets(scope: string) {
  return scope === 'journal'
    ? journal().spreads.flatMap((s) => s.items)
    : scope === 'page'
      ? spread().items.filter((i) => onLeaf(i, session.pageTarget))
      : editableSelection();
}
export function applyLook(name: string, scope: string) {
  const list = targets(scope).filter((x) => !x.locked && x.type === 'photo');
  if (!list.length) return notify('Tidak ada foto yang bisa disunting.');
  change(() =>
    list.forEach((it) => {
      const a = (it.art ??= {});
      resetLook(a);
      Object.assign(a, looks[name] || {});
    }),
  );
}
// A separate, ordinary journal keeps templates under the same ownership, backup and deletion rules.
export const shelfName = 'Aset Saya · Studio';
export function saveAsset(name: string, kind: string, media: boolean) {
  const s = session.state,
    sp = spread(),
    items =
      kind === 'spread'
        ? sp.items
        : kind === 'page'
          ? sp.items.filter((i) => i.page === session.pageTarget && i.scope !== 'spread')
          : editableSelection();
  if (!items.length) return notify('Pilih objek atau halaman yang berisi objek.');
  if (!name.trim()) return notify('Isi nama aset.');
  const entries = copyItems(items)
    .filter((it) => media || it.type !== 'customSticker')
    .map((it) => {
      if (media) return it;
      if (it.art) {
        for (const k of ['auto', 'place', 'from', 'to', 'route'] as const) delete it.art[k];
      }
      if (it.type === 'text' || it.type === 'label') it.text = 'Tulis di sini';
      return slot(it);
    });
  if (!entries.length || !validLinks(entries))
    return notify('Pilih aset lengkap atau sertakan media stiker.');
  const source: Spread = {
    id: uid(),
    title: name.trim().slice(0, 90),
    items: entries,
    pageOverrides: clone(sp.pageOverrides || {}),
  };
  change(() => {
    let shelf = s.journals.find((j) => j.name === shelfName);
    if (!shelf) {
      shelf = {
        id: uid(),
        name: shelfName,
        cover: '#52604a',
        paper: 'plain',
        pageColor: '#fffaf0',
        spreads: [],
      };
      s.journals.push(shelf);
    }
    shelf.spreads.push(source);
  });
  notify('Tersimpan di jurnal Aset Saya.');
}
export function manage(shelf: Journal, sp: Spread, remove: boolean) {
  if (remove && (shelf === journal() || !window.confirm('Hapus aset ini dari koleksi?'))) return;
  change(() => {
    if (!remove)
      shelf.spreads.push({
        ...clone(sp),
        title: (sp.title + ' (salinan)').slice(0, 255),
        id: uid(),
        items: copyItems(sp.items),
      });
    else if (shelf.spreads.length > 1) shelf.spreads = shelf.spreads.filter((x) => x !== sp);
    else session.state.journals = session.state.journals.filter((x) => x !== shelf);
  });
}
export function detach() {
  const it = item();
  if (it?.type !== 'text' || !it.art?.auto || it.locked) return;
  const v = trip(session.state, it.art, session.state.spread + 1).value;
  change(() => {
    it.text = v || it.text;
    delete it.art!.auto;
  });
}
