import sharp from 'sharp';
import { prefix } from '../media/storage/keys.js';
import { problemCode } from './errors.js';
import { bytes, currentStatuses } from './quota.js';

const assets = 'life_archive.media_assets';
const locations = 'life_archive.media_locations';
const day = 24 * 60 * 60 * 1000;

// Aset lama belum mencatat provider. Setiap objek diperiksa di provider yang disebut operator dan
// tidak pernah ditebak. Tanpa apply, hasilnya hanya ringkasan.
export async function identifyLegacy(
  db,
  providers,
  { provider, apply = false, batch = 200, samples = 20 },
) {
  const adapter = providers.adapter(provider);
  const others = ['local', 's3'].filter((name) => name !== provider && providers.has(name));
  const result = {
    provider,
    found: 0,
    bytes: 0,
    missing: 0,
    mismatched: 0,
    ambiguous: 0,
    sampled: 0,
    broken: 0,
    recorded: 0,
  };
  const stat = async (store, key) => {
    try {
      return await store.stat(key);
    } catch (error) {
      const status = error.$metadata?.httpStatusCode;
      if (problemCode(error) === 'MEDIA_MISSING' || error.code === 'ENOENT' || status === 404)
        return null;
      throw error;
    }
  };
  const pending = () =>
    db(assets + ' as a')
      .whereNotExists(db(locations).whereRaw('media_locations.asset_id = a.id').select('id'))
      .orderBy('a.id');
  const total = Number((await pending().clearOrder().count('* as n').first()).n);
  const every = Math.max(1, Math.floor(total / samples));
  let last = 0;
  let seen = 0;
  for (;;) {
    const rows = await pending().where('a.id', '>', last).limit(batch).select('a.*');
    if (!rows.length) break;
    last = rows.at(-1).id;
    const ready = [];
    for (const row of rows) {
      const saved = await stat(adapter, row.storage_key);
      const elsewhere = [];
      for (const name of others)
        if (await stat(providers.adapter(name), row.storage_key)) elsewhere.push(name);
      if (!saved) result.missing++;
      else if (elsewhere.length) result.ambiguous++;
      else if (saved.size !== Number(row.byte_size)) result.mismatched++;
      else {
        if (seen++ % every === 0 && result.sampled < samples) {
          result.sampled++;
          if (!(await readable(adapter, row))) {
            result.broken++;
            continue;
          }
        }
        result.found++;
        result.bytes += Number(row.byte_size);
        ready.push(row);
      }
    }
    if (!apply || !ready.length) continue;
    const inserted = await db(locations)
      .insert(
        ready.map((row) => ({
          user_id: row.user_id,
          asset_id: row.id,
          provider,
          object_key: row.storage_key,
          mime_type: row.mime_type,
          byte_size: row.byte_size,
          status: 'active',
          verified_at: new Date(),
        })),
      )
      // Unggahan ulang atau pembersihan bersamaan mungkin sudah mencatat lokasinya.
      .onConflict()
      .ignore()
      .returning('id');
    result.recorded += inserted.length;
  }
  return result;
}

async function readable(adapter, row) {
  try {
    const data = await adapter.get(row.storage_key, Number(row.byte_size));
    const { width, height } = await sharp(data).metadata();
    return width === row.width && height === row.height;
  } catch {
    return false;
  }
}

// Foto lama tanpa pratinjau. Batas jumlah wajib karena setiap foto membaca berkas asli satu kali.
export async function deriveMissing(db, library, { limit, apply = false, user }) {
  const query = db(assets + ' as a')
    .join('life_archive.photos as p', 'p.media_asset_id', 'a.id')
    .join('life_archive.users as u', 'u.id', 'a.user_id')
    .whereNotExists(
      db(assets + ' as d')
        .whereRaw("d.original_id = a.id AND d.role = 'preview'")
        .select('d.id'),
    );
  if (user) query.where('u.public_id', user);
  const { n, size } = await query
    .clone()
    .countDistinct('a.id as n')
    .sum('a.byte_size as size')
    .first();
  const result = { waiting: Number(n), bytesToRead: bytes(size), created: 0, failed: {} };
  if (!apply) return result;
  const rows = await query
    .distinct('a.id', 'a.storage_key', 'a.user_id')
    .orderBy('a.id')
    .limit(limit);
  for (const row of rows) {
    const who = { userId: row.user_id };
    try {
      await library.derive(who, row.storage_key.slice(prefix.length));
      result.created++;
    } catch (error) {
      const code = problemCode(error) ?? 'UNKNOWN';
      result.failed[code] = (result.failed[code] ?? 0) + 1;
      // Kuota, koneksi atau batas provider tidak membaik dengan foto berikutnya milik akun lain.
      if (code === 'PROVIDER_LIMIT' || code === 'PROVIDER_DOWN') break;
    }
  }
  return result;
}

// Mencocokkan catatan pemakaian dengan isi bucket. Tidak ada yang dihapus tanpa applyOrphans.
export async function reconcileCloud(
  db,
  providers,
  { applyOrphans = false, now = Date.now() } = {},
) {
  const store = providers.adapter('gcs');
  const saved = new Map();
  for await (const object of store.list()) saved.set(object.key, object);
  const rows = await db(locations)
    .where({ provider: 'gcs' })
    .whereNot({ status: 'deleted' })
    .select('user_id', 'object_key', 'byte_size', 'status');
  const result = {
    objects: saved.size,
    recorded: rows.length,
    recordedBytes: 0,
    storedBytes: 0,
    missing: 0,
    mismatched: 0,
    orphans: 0,
    orphanBytes: 0,
    recent: 0,
    removed: 0,
  };
  const known = new Set();
  for (const row of rows) {
    known.add(row.object_key);
    const object = saved.get(row.object_key);
    if (currentStatuses.includes(row.status)) result.recordedBytes += bytes(row.byte_size);
    if (!object) result.missing++;
    else if (object.size !== bytes(row.byte_size)) result.mismatched++;
  }
  for (const [key, object] of saved) {
    result.storedBytes += object.size;
    if (known.has(key)) continue;
    // Unggahan dan pemindahan mencatat kuncinya sebelum transfer.
    if (now - object.modified.getTime() < day || (await claimed(db, key))) {
      result.recent++;
      continue;
    }
    result.orphans++;
    result.orphanBytes += object.size;
    if (!applyOrphans) continue;
    await store.remove(key, object.version);
    result.removed++;
  }
  return result;
}

async function claimed(db, key) {
  const uses = (table) =>
    db(table).whereRaw("objects::text LIKE '%' || ? || '%'", [key]).first('id');
  return !!(
    (await db(locations).where({ provider: 'gcs', object_key: key }).first('id')) ||
    (await uses('life_archive.upload_operations')) ||
    (await uses('life_archive.media_job_items'))
  );
}
