import { ownedRows, sessionUserId } from '../ownership.js';
import { currentStatuses } from '../storage/quota.js';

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
    .leftJoin('media_assets as preview', {
      'preview.original_id': 'original.id',
      'preview.user_id': 'photos.user_id',
      'preview.role': db.raw("'preview'"),
    })
    .leftJoin(
      db
        .from('life_archive.media_locations')
        .whereIn('status', currentStatuses)
        .select('asset_id', 'provider', 'status', 'origin')
        .as('location'),
      'location.asset_id',
      'original.id',
    )
    .select(
      'photos.id as row_id',
      'location.provider as storage',
      'location.status as storage_status',
      'location.origin as storage_origin',
      'preview.storage_key as preview_key',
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

// Batas halaman memakai nilai kolom, bukan offset, sehingga foto baru tidak menggeser halaman.
export function pageOf(query, { sort, q, limit, after }) {
  const direction = sort === 'old' ? 'asc' : 'desc';
  query.clearOrder().orderBy([
    { column: 'photos.photo_date', order: direction },
    { column: 'photos.id', order: 'asc' },
  ]);
  if (q?.trim()) query.whereRaw('position(lower(?) in lower(photos.name)) > 0', [q.trim()]);
  if (after)
    query.where((page) =>
      page
        .where('photos.photo_date', sort === 'old' ? '>' : '<', after.date)
        .orWhere((tie) =>
          tie.where('photos.photo_date', after.date).where('photos.id', '>', after.id),
        ),
    );
  return limit ? query.limit(limit) : query;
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
    .returning([
      'position',
      'name',
      'media_asset_id',
      db.raw("to_char(photo_date,'YYYY-MM-DD') as photo_date"),
    ]);
  if (!row) return false;
  // Media tetap tersimpan. Nama dan tanggalnya dipakai bila foto dipulihkan dari Penyimpanan.
  await ownedRows(db, 'media_assets', credentials)
    .where({ id: row.media_asset_id })
    .update({ released: { name: row.name, photo_date: row.photo_date } });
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
