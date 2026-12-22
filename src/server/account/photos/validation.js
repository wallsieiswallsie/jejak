import Boom from '@hapi/boom';
import { fields, validDate, validId, validName, validText } from '../collection-validation.js';
import { albumCreate } from '../albums/validation.js';
import { isMediaId } from '../media/storage/keys.js';

export function photoQuery(query) {
  fields(query, ['album_id', 'inbox', 'q', 'sort']);
  if (
    (query.album_id !== undefined && !validId(query.album_id)) ||
    (query.inbox !== undefined && (query.inbox !== 'true' || query.album_id !== undefined)) ||
    (query.q !== undefined && !validText(query.q, 255)) ||
    (query.sort !== undefined && !['new', 'old', 'name'].includes(query.sort))
  )
    throw Boom.badRequest();
  return query;
}

export function timelineQuery(query) {
  fields(query, ['q', 'sort']);
  return photoQuery(query);
}

export function photoCreate(input) {
  fields(
    input,
    [
      'name',
      'album_id',
      'media_asset_id',
      'thumbnail_asset_id',
      'photo_date',
      'file_date',
      'date_source',
    ],
    ['name', 'media_asset_id', 'photo_date'],
  );
  const {
    album_id,
    media_asset_id,
    thumbnail_asset_id,
    photo_date,
    file_date,
    date_source = 'file',
  } = input;
  if (
    !isMediaId(media_asset_id) ||
    (album_id != null && !validId(album_id)) ||
    (thumbnail_asset_id != null &&
      (!isMediaId(thumbnail_asset_id) || thumbnail_asset_id === media_asset_id)) ||
    !validDate(photo_date) ||
    (file_date != null && !validDate(file_date)) ||
    !['file', 'capture'].includes(date_source) ||
    (date_source === 'file' && file_date != null && file_date !== photo_date)
  )
    throw Boom.badRequest();
  return {
    ...input,
    name: validName(input.name, 255),
    date_source,
    file_date: file_date ?? (date_source === 'file' ? photo_date : null),
  };
}

function validateMove(input) {
  for (const id of [input.album_id, input.from_album_id]) {
    if (id != null && !validId(id)) throw Boom.badRequest();
  }
}

export function photoUpdate(input) {
  fields(input, ['album_id', 'from_album_id', 'photo_date', 'date_source']);
  if (input.date_source !== undefined && (input.date_source !== 'file' || !input.photo_date))
    throw Boom.badRequest();
  if (
    (input.album_id === undefined &&
      (input.photo_date === undefined || input.from_album_id !== undefined)) ||
    (input.photo_date !== undefined && !validDate(input.photo_date))
  )
    throw Boom.badRequest();
  validateMove(input);
  return input;
}

export function photoMove(input) {
  fields(input, ['photo_ids', 'album_id', 'from_album_id', 'new_album'], ['photo_ids']);
  const { photo_ids } = input;
  if (
    !Array.isArray(photo_ids) ||
    !photo_ids.length ||
    photo_ids.length > 500 ||
    !photo_ids.every(validId) ||
    new Set(photo_ids).size !== photo_ids.length ||
    (input.album_id === undefined) === (input.new_album === undefined)
  )
    throw Boom.badRequest();
  validateMove(input);
  return input.new_album === undefined
    ? input
    : { ...input, new_album: albumCreate(input.new_album) };
}
