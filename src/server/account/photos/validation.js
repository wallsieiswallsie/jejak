import Boom from '@hapi/boom';
import { fields, validDate, validId, validName, validText } from '../collection-validation.js';
import { albumCreate } from '../albums/validation.js';
import { isMediaId } from '../media/storage/keys.js';

// Kursor buram: tanggal dan urutan simpan foto terakhir. Isinya diperiksa ulang di setiap halaman.
export function encodeCursor(sort, { photo_date, row_id }) {
  return Buffer.from(JSON.stringify([sort, photo_date, row_id])).toString('base64url');
}

function decodeCursor(value, sort) {
  try {
    const [saved, date, id, ...rest] = JSON.parse(Buffer.from(value, 'base64url'));
    if (saved === sort && validDate(date) && Number.isSafeInteger(id) && id > 0 && !rest.length)
      return { date, id };
  } catch {
    /* Ditolak di bawah. */
  }
  throw Boom.badRequest();
}

function pageQuery({ ids, limit, cursor, ...query }) {
  if (ids !== undefined) {
    const list = ids.split(',');
    if (
      limit !== undefined ||
      cursor !== undefined ||
      Object.keys(query).length ||
      list.length > 100 ||
      !list.every(validId)
    )
      throw Boom.badRequest();
    return { ids: list };
  }
  if (limit === undefined && cursor === undefined) return query;
  const size = Number(limit);
  const sort = query.sort ?? 'new';
  if (!/^\d{1,3}$/.test(limit ?? '') || size < 1 || size > 100 || sort === 'name')
    throw Boom.badRequest();
  return {
    ...query,
    sort,
    limit: size,
    ...(cursor !== undefined && { after: decodeCursor(cursor, sort) }),
  };
}

export function photoQuery(query) {
  fields(query, ['album_id', 'inbox', 'q', 'sort', 'ids', 'limit', 'cursor']);
  if (Object.values(query).some((value) => typeof value !== 'string')) throw Boom.badRequest();
  if (
    (query.album_id !== undefined && !validId(query.album_id)) ||
    (query.inbox !== undefined && (query.inbox !== 'true' || query.album_id !== undefined)) ||
    (query.q !== undefined && !validText(query.q, 255)) ||
    (query.sort !== undefined && !['new', 'old', 'name'].includes(query.sort))
  )
    throw Boom.badRequest();
  return pageQuery(query);
}

export function timelineQuery(query) {
  fields(query, ['q', 'sort']);
  return photoQuery(query);
}

export function photoCreate(input) {
  fields(
    input,
    [
      'public_id',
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
    (input.public_id !== undefined && !isMediaId(input.public_id)) ||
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
  fields(input, ['name', 'album_id', 'from_album_id', 'photo_date', 'date_source']);
  if (input.date_source !== undefined && (input.date_source !== 'file' || !input.photo_date))
    throw Boom.badRequest();
  if (
    (input.album_id === undefined &&
      ((input.photo_date === undefined && input.name === undefined) ||
        input.from_album_id !== undefined)) ||
    (input.photo_date !== undefined && !validDate(input.photo_date))
  )
    throw Boom.badRequest();
  validateMove(input);
  return input.name === undefined ? input : { ...input, name: validName(input.name, 255) };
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
