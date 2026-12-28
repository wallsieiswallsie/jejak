import { validArt, validLinks } from '../../../model/editorial.js';
import Boom from '@hapi/boom';
import { fontFamilies } from '../../../fonts/catalog.js';
import { fields, idParams, revisionInput, validId, validName } from '../collection-validation.js';

const oneOf =
  (...values) =>
  (value) =>
    values.includes(value);
const range = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const flag = (value) => typeof value === 'boolean';
const color = (value) => typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value);
const paper = oneOf('plain', 'lined', 'grid', 'dot');
const text = (value) => typeof value === 'string' && value.isWellFormed() && !value.includes('\0');
const percent = range(0, 100);

const common = {
  scope: oneOf('page', 'spread'),
  art: validArt,
  color,
  opacity: percent,
  group: validId,
};
const typography = {
  font: (value) => typeof value === 'string' && Object.hasOwn(fontFamilies, value),
  size: range(2, 30),
  align: oneOf('left', 'center', 'right', 'justify'),
  bold: flag,
  italic: flag,
  underline: flag,
  spacing: range(-5, 25),
  lineHeight: range(0.8, 2.4),
};
const styles = {
  text: typography,
  label: typography,
  sticker: typography,
  tape: {},
  customSticker: {},
  shape: {
    shape: oneOf('rect', 'ellipse', 'rounded', 'line'),
    ratio: range(0.35, 8),
    stroke: range(0, 10),
    strokeColor: color,
  },
  photo: {
    frame: oneOf('polaroid', 'bare', 'film', 'circle'),
    photoRatio: range(0.01, 100),
    cropX: percent,
    cropY: percent,
    photoZoom: range(100, 250),
    fit: oneOf('contain', 'cover'),
    flipX: flag,
    flipY: flag,
  },
};
const geometry = {
  id: validId,
  page: oneOf(0, 1),
  x: Number.isFinite,
  y: Number.isFinite,
  w: (value) => Number.isFinite(value) && value > 0,
  h: (value) => value === null || (Number.isFinite(value) && value > 0),
  rot: range(-360, 360),
  hidden: flag,
  locked: flag,
};

// Older rows can predate the API. Never let JSONB supply IDs, references or arbitrary CSS.
export function readStyle(type, style) {
  const rules = { ...common, ...styles[type] };
  return Object.fromEntries(
    Object.entries(style).filter(([key, value]) => Object.hasOwn(rules, key) && rules[key](value)),
  );
}

function validate(value, rules, required = []) {
  fields(value, Object.keys(rules), required);
  for (const [key, field] of Object.entries(value)) {
    if (!rules[key](field)) throw Boom.badRequest();
  }
}

export function validateItems(items) {
  if (!Array.isArray(items)) throw Boom.badRequest();
  const ids = new Set();
  for (const item of items) {
    const type = item?.type;
    if (typeof type !== 'string' || !Object.hasOwn(styles, type)) throw Boom.badRequest();
    const specific =
      type === 'photo'
        ? { photo: validId, caption: text }
        : type === 'customSticker'
          ? { stickerId: validId }
          : ['text', 'label', 'sticker'].includes(type)
            ? { text }
            : {};
    const required = ['id', 'page', 'x', 'y', 'w'];
    if (type === 'photo') required.push('photo');
    if (type === 'customSticker') required.push('stickerId');
    validate(
      item,
      { ...geometry, type: oneOf(type), ...common, ...styles[type], ...specific },
      required,
    );
    if (ids.has(item.id)) throw Boom.badRequest();
    ids.add(item.id);
  }
  if (!validLinks(items)) throw Boom.badRequest();
}

export function spreadParams(params) {
  if (!validId(params.spread)) throw Boom.badRequest();
  return idParams(params);
}

function journal(input, create) {
  const keys = ['name', 'cover', 'paper', 'pageColor'];
  if (create) fields(input, keys, ['name']);
  else {
    revisionInput(input, keys);
    if (Object.keys(input).length === 1) throw Boom.badRequest();
  }
  if (
    (input.cover !== undefined && !color(input.cover)) ||
    (input.paper !== undefined && !paper(input.paper)) ||
    (input.pageColor !== undefined && !color(input.pageColor))
  )
    throw Boom.badRequest();
  return input.name === undefined ? input : { ...input, name: validName(input.name, 90) };
}
export const journalCreate = (input) => journal(input, true);
export const journalUpdate = (input) => journal(input, false);

function spread(input, create) {
  revisionInput(input, ['title', 'pageOverrides', 'items', ...(create ? [] : ['position'])]);
  if (!create && Object.keys(input).length === 1) throw Boom.badRequest();
  if (input.position !== undefined && (!Number.isSafeInteger(input.position) || input.position < 0))
    throw Boom.badRequest();
  if (input.pageOverrides !== undefined) {
    fields(input.pageOverrides, ['0', '1']);
    for (const side of Object.values(input.pageOverrides)) validate(side, { paper, color });
  }
  if (input.items !== undefined) validateItems(input.items);
  return input.title == null ? input : { ...input, title: validName(input.title, 255) };
}
export const spreadCreate = (input) => spread(input, true);
export const spreadUpdate = (input) => spread(input, false);
