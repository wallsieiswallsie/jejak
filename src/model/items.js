import { linkCopies } from './editorial.js';
import { clone, uid } from '../shared/helpers.js';

// A group belongs to a single spread. Keep links to media but give copies new identities.
/** @typedef {import('./archive.ts').Item} Item */

/** @param {Item[]} items @returns {Item[]} */
export function copyItems(items, nextId = uid) {
  const groups = new Map();
  const ids = new Map();
  const copies = clone(items).map((item) => {
    const id = nextId();
    ids.set(item.id, id);
    item.id = id;
    if (item.group) {
      if (!groups.has(item.group)) groups.set(item.group, nextId());
      item.group = groups.get(item.group);
    }
    return item;
  });
  return linkCopies(copies, ids);
}

/** @returns {Item} */
export const textItem = (
  page,
  x,
  y,
  w,
  text,
  size = 8,
  font = 'hand',
  color = '#514739',
  rot = 0,
) => ({
  id: uid(),
  type: 'text',
  page,
  x,
  y,
  w,
  text,
  size,
  font,
  color,
  rot,
});

/** @returns {Item} */
export const photoItem = (page, x, y, w, photo, caption = '', rot = 0, frame = 'polaroid') => ({
  id: uid(),
  type: 'photo',
  page,
  x,
  y,
  w,
  photo,
  caption,
  rot,
  frame,
});

/** @returns {Item} */
export const tapeItem = (page, x, y, w, color = '#ccb98e', rot = 0) => ({
  id: uid(),
  type: 'tape',
  page,
  x,
  y,
  w,
  color,
  rot,
});

/** @returns {Item} */
export const customStickerItem = (page, stickerId) => ({
  id: uid(),
  type: 'customSticker',
  page,
  x: 30,
  y: 32,
  w: 38,
  rot: 0,
  stickerId,
  opacity: 100,
});

/** @returns {Item} */
export const labelItem = (page, x, y, w, text, color = '#6d8262', rot = 0) => ({
  id: uid(),
  type: 'label',
  page,
  x,
  y,
  w,
  text,
  color,
  rot,
});

/** @returns {import('./archive.ts').Spread} */
export function newSpread(title = 'Halaman baru') {
  return {
    id: uid(),
    title,
    items: [
      textItem(0, 10, 8, 80, 'Dear journal...', 10, 'hand', '#587151'),
      textItem(0, 10, 24, 80, 'Tuliskan ceritamu di sini.', 7, 'hand', '#71654f'),
    ],
  };
}
