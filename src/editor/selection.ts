import type { ID, Item } from '../model/archive.ts';
import { photo, spread, stickerAsset } from '../model/queries.ts';
import { session } from '../model/session.ts';

export function getSelected(): Item[] {
  if (!session.selected) {
    session.selectedIds.clear();
    return [];
  }
  if (!session.selectedIds.has(session.selected)) session.selectedIds = new Set([session.selected]);
  const list = spread().items.filter((x) => session.selectedIds.has(x.id));
  if (!list.length) {
    session.selected = null;
    session.selectedIds.clear();
  }
  return list;
}

export function setSelection(ids: ID[]) {
  session.selectedIds = new Set(ids);
  session.selected = ids[ids.length - 1] || null;
}

export function selectOnly(it?: Item | null) {
  setSelection(it ? [it.id] : []);
}

export function insertAndSelect(it: Item) {
  spread().items.push(it);
  selectOnly(it);
  session.panel = 'element';
}

export const editableSelection = () => getSelected().filter((it) => !it.locked);

export function itemLabel(it: Item) {
  if (it.type === 'photo') return photo(it.photo)?.name || 'Foto';
  if (it.type === 'customSticker') return stickerAsset(it.stickerId)?.name || 'Stiker pribadi';
  if (it.type === 'shape' && it.art?.route) return 'Diagram perjalanan';
  if (it.type === 'shape' && it.art?.slot) return 'Bingkai kosong ' + (it.art.glyph || '');
  if (it.type === 'shape' && it.art?.open) return it.art.arrow ? 'Panah' : 'Garis anotasi';
  if (it.type === 'shape') return 'Bentuk ' + (it.shape || 'kotak');
  if (it.type === 'tape') return 'Selotip';
  return String(it.text || it.type)
    .replace(/\n/g, ' ')
    .slice(0, 38);
}
