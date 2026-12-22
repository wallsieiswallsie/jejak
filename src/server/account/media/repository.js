import { ownedRows } from '../ownership.js';
import { mediaKey } from './storage/keys.js';

const table = 'life_archive.media_assets';

export function findAsset(db, credentials, id) {
  return ownedRows(db, 'media_assets', credentials)
    .where({ storage_key: mediaKey(id) })
    .first('id', 'storage_key', 'mime_type', 'byte_size', 'width', 'height');
}

// Uploads and cleanup take the same transaction lock before touching an object.
// A hash collision only delays cleanup. Read metadata in a separate statement after locking.
export async function tryLock(trx, key) {
  const { rows } = await trx.raw(
    'SELECT pg_try_advisory_xact_lock(hashtextextended(?, 0)) AS acquired',
    [key],
  );
  return rows[0].acquired;
}

export function registered(trx, key) {
  return trx(table).where({ storage_key: key }).first('id');
}

export function insertAssets(trx, userId, assets) {
  return trx(table).insert(
    assets.map(({ key, bytes, mime, width, height }) => ({
      user_id: userId,
      storage_key: key,
      mime_type: mime,
      byte_size: bytes.length,
      width,
      height,
    })),
  );
}
