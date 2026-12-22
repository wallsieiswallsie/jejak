import { ownedRows, sessionUserId } from '../ownership.js';

const photos = (db, credentials) => ownedRows(db, 'photos', credentials);

export function photoViews(db, credentials) {
  return photos(db, credentials)
    .leftJoin('albums', { 'albums.id': 'photos.album_id', 'albums.user_id': 'photos.user_id' })
    .leftJoin('media_assets as original', {
      'original.id': 'photos.media_asset_id',
      'original.user_id': 'photos.user_id',
    })
    .leftJoin('media_assets as thumb', {
      'thumb.id': 'photos.thumbnail_asset_id',
      'thumb.user_id': 'photos.user_id',
    })
    .select(
      'photos.public_id',
      'photos.name',
      'photos.position',
      'photos.sample',
      'photos.date_source',
      'albums.public_id as album_id',
      'original.storage_key as original_key',
      'thumb.storage_key as thumbnail_key',
      db.raw(
        "to_char(photos.photo_date,'YYYY-MM-DD') as photo_date, to_char(photos.file_date,'YYYY-MM-DD') as file_date",
      ),
    )
    .orderBy('photos.position');
}

export async function insertPhotos(db, credentials, items) {
  const { last } = await photos(db, credentials).max('position as last').first();
  return db('life_archive.photos').insert(
    items.map((item, i) => ({
      ...item,
      user_id: sessionUserId(credentials),
      position: (last ?? -1) + 1 + i,
    })),
  );
}

export function updatePhotos(db, credentials, ids, changes) {
  if (changes.photo_date !== undefined) {
    changes.file_date = db.raw(
      "case when date_source = 'capture' then file_date else coalesce(file_date, photo_date) end",
    );
  }
  return photos(db, credentials).whereIn('public_id', ids).update(changes);
}

export async function deletePhoto(db, credentials, id) {
  const [row] = await photos(db, credentials)
    .where({ public_id: id })
    .whereNull('sample')
    .delete()
    .returning('position');
  if (!row) return false;
  await photos(db, credentials).where('position', '>', row.position).decrement('position');
  return true;
}

export function selectedPhotos(db, credentials, ids) {
  return photoViews(db, credentials).whereIn('photos.public_id', ids);
}

export function moveSources(db, credentials, ids) {
  return photos(db, credentials)
    .leftJoin('albums', { 'albums.id': 'photos.album_id', 'albums.user_id': 'photos.user_id' })
    .whereIn('photos.public_id', ids)
    .select(
      'photos.sample',
      'albums.public_id as album_id',
      db.raw("to_char(photos.file_date,'YYYY-MM-DD') as file_date"),
    );
}
