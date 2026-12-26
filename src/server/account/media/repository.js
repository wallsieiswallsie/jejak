import { ownedRows } from '../ownership.js';
import { currentStatuses } from '../storage/quota.js';
import { mediaKey, prefix } from './storage/keys.js';

const table = 'life_archive.media_assets';
const locations = 'life_archive.media_locations';

// storage_key hanya identitas logis. Letak byte dibaca dari media_locations.
export function findAsset(db, credentials, id) {
  return ownedRows(db, 'media_assets', credentials)
    .where({ storage_key: mediaKey(id) })
    .first('id', 'storage_key', 'mime_type', 'byte_size', 'width', 'height', 'role', 'original_id');
}

// Aset dari sebelum tabel lokasi ada selalu berada di penyimpanan server dengan kunci logisnya.
export async function currentLocation(db, asset, legacyProvider) {
  const rows = await db(locations).where({ asset_id: asset.id });
  if (!rows.length)
    return {
      provider: legacyProvider,
      object_key: asset.storage_key,
      mime_type: asset.mime_type,
      byte_size: asset.byte_size,
      origin: 'managed',
      status: 'active',
    };
  return rows.find((row) => currentStatuses.includes(row.status));
}

export function markLocation(db, { id, status }, next) {
  return db(locations)
    .where({ id, status })
    .update({ status: next, ...(next === 'active' && { verified_at: new Date() }) });
}

// Aset lama belum memiliki baris lokasi. Aset yang semua lokasinya sudah dilepas tidak boleh dipakai.
export async function released(db, id) {
  const rows = await db(locations).where({ asset_id: id }).pluck('status');
  return rows.length > 0 && !rows.some((status) => currentStatuses.includes(status));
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

export async function registered(trx, key) {
  return (
    (await trx(table).where({ storage_key: key }).first('id')) ??
    (await trx(locations).where({ object_key: key }).whereNot({ status: 'deleted' }).first('id'))
  );
}

// Aset asli didaftarkan lebih dulu agar turunannya dapat menunjuk kelompok yang sama.
export async function insertAssets(
  trx,
  userId,
  assets,
  { operationId = null, original = null } = {},
) {
  const saved = [];
  for (const { role, key, mime, width, height, bytes, location } of assets) {
    const [{ id }] = await trx(table)
      .insert({
        user_id: userId,
        storage_key: key,
        mime_type: mime,
        byte_size: bytes.length,
        width,
        height,
        role,
        original_id: role === 'original' ? null : original,
        operation_id: operationId,
      })
      .returning('id');
    if (role === 'original') original = id;
    await trx(locations).insert({
      user_id: userId,
      asset_id: id,
      mime_type: mime,
      byte_size: bytes.length,
      status: 'active',
      verified_at: new Date(),
      ...location,
    });
    saved.push({ id, role, storage_key: key });
  }
  return saved;
}

export async function operationImages(db, userId, operationId) {
  const rows = await db(table)
    .where({ user_id: userId, operation_id: operationId })
    .orderBy('id')
    .select('storage_key', 'role', 'mime_type', 'width', 'height', 'byte_size');
  return Object.fromEntries(
    rows.map((row) => [
      row.role,
      {
        id: row.storage_key.slice(prefix.length),
        mime: row.mime_type,
        width: row.width,
        height: row.height,
        byteSize: Number(row.byte_size),
      },
    ]),
  );
}
