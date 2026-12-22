import Boom from '@hapi/boom';
import { albumColors } from '../../../model/gallery.js';
import { fields, validId, validName, validText } from '../collection-validation.js';
import { isMediaId } from '../media/storage/keys.js';

const base = ['name', 'tone', 'parent_id'];
const crop = { cover_x: [0, 100], cover_y: [0, 100], cover_zoom: [1, 2.5] };

export function albumQuery(query) {
  fields(query, ['parent_id', 'q', 'sort']);
  if (
    (query.parent_id !== undefined && query.parent_id !== '' && !validId(query.parent_id)) ||
    (query.q !== undefined && !validText(query.q, 90)) ||
    (query.sort !== undefined && !['position', 'name'].includes(query.sort))
  )
    throw Boom.badRequest();
  return query;
}

function validateAlbum(input, create) {
  fields(
    input,
    create ? base : [...base, 'position', 'cover_photo_id', 'cover_asset_id', ...Object.keys(crop)],
    create ? ['name'] : [],
  );
  const { parent_id, tone, position, cover_photo_id, cover_asset_id } = input;
  if (
    !Object.keys(input).length ||
    (parent_id != null && !validId(parent_id)) ||
    (tone !== undefined && (!Number.isInteger(tone) || tone < 0 || tone >= albumColors.length)) ||
    (position !== undefined && (!Number.isSafeInteger(position) || position < 0)) ||
    (cover_photo_id != null && !validId(cover_photo_id)) ||
    (cover_asset_id != null && !isMediaId(cover_asset_id)) ||
    (cover_asset_id && cover_photo_id)
  )
    throw Boom.badRequest();
  for (const [key, [min, max]] of Object.entries(crop)) {
    const n = input[key];
    if (n !== undefined && (!Number.isFinite(n) || n < min || n > max)) throw Boom.badRequest();
  }
  return input.name === undefined ? input : { ...input, name: validName(input.name, 90) };
}

export const albumCreate = (input) => validateAlbum(input, true);
export const albumUpdate = (input) => validateAlbum(input, false);
