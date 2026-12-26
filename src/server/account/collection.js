import Boom from '@hapi/boom';
import { sessionUserId, ownedRows } from './ownership.js';
import { findAsset, released } from './media/repository.js';
import { managedKey, prefix } from './media/storage/keys.js';
import { mimeTypes } from './media/validation.js';
import { problem } from './storage/errors.js';

// Serialize collection writes per owner, including inserts into an empty collection.
// Run reads after acquiring the lock so sibling names and positions are current.
export async function writeCollection(db, credentials, work) {
  const id = sessionUserId(credentials);
  try {
    return await db.transaction(async (trx) => {
      const owner = await trx('life_archive.users').where({ id }).forNoKeyUpdate().first('id');
      if (!owner) throw Boom.unauthorized(null, 'Session');
      return work(trx);
    });
  } catch (error) {
    // Includes check_album_path, RESTRICT, and deferred position checks at commit.
    if (['23503', '23505', '23514', '40001', '40P01'].includes(error.code)) {
      throw Boom.conflict();
    }
    throw error;
  }
}

export async function albumId(db, credentials, publicId) {
  if (publicId == null) return null;
  const album = await ownedRows(db, 'albums', credentials)
    .where({ public_id: publicId })
    .first('id');
  if (!album) throw Boom.notFound();
  return album.id;
}

export async function assetId(db, credentials, id, jpegOnly = false) {
  if (id == null) return null;
  const asset = await findAsset(db, credentials, id).forShare();
  if (!asset) throw Boom.notFound();
  if (await released(db, asset.id)) throw problem('MEDIA_RELEASED');
  if (!mimeTypes.includes(asset.mime_type) || (jpegOnly && asset.mime_type !== 'image/jpeg')) {
    throw Boom.badRequest();
  }
  return asset.id;
}

export function publicAsset(key) {
  return managedKey(key) ? key.slice(prefix.length) : null;
}

// Called inside writeCollection, after the owner's previous writer has committed.
export async function currentRevision(trx, table, credentials, publicId, revision) {
  const row = await ownedRows(trx, table, credentials)
    .where({ public_id: publicId })
    .forUpdate()
    .first('id', 'position', 'revision');
  if (!row) throw Boom.notFound();
  if (row.revision !== revision) throw Boom.conflict();
  return row;
}
