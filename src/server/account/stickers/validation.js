import Boom from '@hapi/boom';
import { fields, revisionInput, validDate, validName } from '../collection-validation.js';
import { isMediaId } from '../media/storage/keys.js';

function sticker(input) {
  if (input.sticker_date != null && !validDate(input.sticker_date)) throw Boom.badRequest();
  return input.name === undefined ? input : { ...input, name: validName(input.name, 255) };
}

export function stickerCreate(input) {
  fields(input, ['name', 'media_asset_id', 'sticker_date'], ['name', 'media_asset_id']);
  if (!isMediaId(input.media_asset_id)) throw Boom.badRequest();
  return sticker(input);
}

export function stickerUpdate(input) {
  revisionInput(input, ['name', 'archived', 'sticker_date']);
  if (
    Object.keys(input).length === 1 ||
    (input.archived !== undefined && typeof input.archived !== 'boolean')
  )
    throw Boom.badRequest();
  return sticker(input);
}
