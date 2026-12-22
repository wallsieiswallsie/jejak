import { photo, spread, stickerAsset } from '../model/queries.js';
import { session } from '../model/session.js';

export const getSelected = () => {
  if (!session.selected) {
    session.selectedIds.clear();
    return [];
  }
  if (!session.selectedIds.has(session.selected)) {
    session.selectedIds.clear();
    session.selectedIds.add(session.selected);
  }
  const list = spread().items.filter((x) => session.selectedIds.has(x.id));
  if (!list.length) {
    session.selected = null;
    session.selectedIds.clear();
  }
  return list;
};

export function setSelection(ids) {
  session.selectedIds = new Set(ids);
  session.selected = ids[ids.length - 1] || null;
}

export function selectOnly(it) {
  setSelection(it ? [it.id] : []);
}

export function insertAndSelect(it) {
  spread().items.push(it);
  selectOnly(it);
  session.panel = 'element';
}

export const editableSelection = () => getSelected().filter((it) => !it.locked);

export function itemLabel(it) {
  return it.type === 'photo'
    ? photo(it.photo)?.name || 'Foto'
    : it.type === 'customSticker'
      ? stickerAsset(it.stickerId)?.name || 'Stiker pribadi'
      : it.type === 'shape'
        ? 'Bentuk ' + (it.shape || 'kotak')
        : it.type === 'tape'
          ? 'Selotip'
          : String(it.text || it.type)
              .replace(/\n/g, ' ')
              .slice(0, 38);
}
