import { ownedRows, sessionUserId } from '../ownership.js';

const albums = (db, credentials) => ownedRows(db, 'albums', credentials);

export function albumViews(db, credentials) {
  return albums(db, credentials)
    .leftJoin('albums as parent', {
      'parent.id': 'albums.parent_id',
      'parent.user_id': 'albums.user_id',
    })
    .leftJoin('photos as cover', {
      'cover.id': 'albums.cover_photo_id',
      'cover.user_id': 'albums.user_id',
    })
    .leftJoin('media_assets as asset', {
      'asset.id': 'albums.cover_asset_id',
      'asset.user_id': 'albums.user_id',
    })
    .select(
      'albums.public_id',
      'albums.name',
      'albums.position',
      'albums.tone',
      'parent.public_id as parent_id',
      'cover.public_id as cover_photo_id',
      'asset.storage_key',
      'albums.cover_zoom',
      'albums.cover_x',
      'albums.cover_y',
      db.raw(`(select count(*)::int from life_archive.albums a
        where a.user_id = albums.user_id and a.parent_id = albums.id) as child_count,
        (select count(*)::int from life_archive.photos p
        where p.user_id = albums.user_id and p.album_id = albums.id) as photo_count,
        (select p.public_id from life_archive.photos p
        where p.user_id = albums.user_id and p.album_id = albums.id
        order by p.position limit 1) as first_photo_id`),
    )
    .orderBy('albums.position');
}

export function findAlbum(db, credentials, publicId) {
  return albums(db, credentials)
    .where({ public_id: publicId })
    .first('id', 'parent_id', 'name', 'position');
}

export function siblingNames(db, credentials, parent, except) {
  const query = albums(db, credentials).where({ parent_id: parent });
  if (except != null) query.whereNot('id', except);
  return query.pluck('name');
}

export function albumStats(db, credentials) {
  return albums(db, credentials).max('position as last').count('* as total').first();
}

export function insertAlbum(db, credentials, data) {
  return db('life_archive.albums')
    .insert({ ...data, user_id: sessionUserId(credentials) })
    .returning('id');
}

export function coverPhoto(db, credentials, publicId) {
  return ownedRows(db, 'photos', credentials)
    .where({ public_id: publicId })
    .first('id', 'album_id');
}

export function updateAlbum(db, credentials, id, changes) {
  return albums(db, credentials).where({ id }).update(changes);
}

export function deleteAlbum(db, credentials, id) {
  return albums(db, credentials).where({ id }).delete();
}

// UNIQUE(user_id, position) is deferred, so all affected positions can shift at once.
export function shiftPositions(db, credentials, oldPosition, newPosition) {
  const query = albums(db, credentials);
  if (newPosition === undefined)
    return query.where('position', '>', oldPosition).decrement('position');
  if (newPosition < oldPosition) {
    return query
      .where('position', '>=', newPosition)
      .where('position', '<', oldPosition)
      .increment('position');
  }
  return query
    .where('position', '>', oldPosition)
    .where('position', '<=', newPosition)
    .decrement('position');
}
