import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { prepareImages } from '../media/images.js';
import { insertAssets, registered, tryLock } from '../media/repository.js';
import { mediaKey } from '../media/storage/keys.js';
import { checksum } from '../storage/providers.js';

export const imports = 'life_archive.archive_imports';

export function planMedia(state) {
  const plans = [];
  function add(owner, kind, data, role = 'original') {
    const keys = [mediaKey(randomUUID())];
    if (kind === 'photo' && !owner.thumb) keys.push(mediaKey(randomUUID()));
    plans.push({ owner, kind, data, role, keys });
  }
  for (const a of state.albums) if (a.coverImage) add(a, 'cover', a.coverImage);
  for (const p of state.photos)
    if (!p.isDemo) {
      add(p, 'photo', p.data);
      if (p.thumb) add(p, 'photo', p.thumb, 'thumbnail');
    }
  for (const s of state.stickers) add(s, 'sticker', s.data);
  return plans;
}

async function decode({ kind, data }, options) {
  const [prefix, body] = data.split(',');
  const bytes = Buffer.from(body, 'base64');
  if (bytes.toString('base64') !== body) throw Boom.badRequest();
  return prepareImages(kind, bytes, prefix.slice(5, -7), options);
}

export async function uploadMedia(trx, storage, userId, plans) {
  const assets = new Map();
  for (const plan of plans) {
    const { owner, role, keys } = plan;
    const images = await decode(plan, { originalOnly: keys.length === 1 });
    const asset = assets.get(owner) ?? {};
    const rows = keys.map((key, i) => {
      const image = i ? images.thumbnail : images.original;
      return {
        ...image,
        key,
        role: i ? 'thumbnail' : role,
        location: {
          provider: storage.provider ?? 'local',
          object_key: key,
          checksum: checksum(image.bytes),
        },
      };
    });
    for (const { key, bytes, mime } of rows) {
      if (!(await tryLock(trx, key))) throw Boom.serverUnavailable();
      await storage.put(key, bytes, mime);
      const saved = await storage.get(key, bytes.length);
      if (!bytes.equals(saved)) throw Boom.serverUnavailable();
    }
    for (const { id, role } of await insertAssets(trx, userId, rows, { original: asset.original }))
      asset[role] = id;
    assets.set(owner, asset);
  }
  return assets;
}

// Drive dan JEJAK Cloud memakai jalur unggahan biasa di luar transaksi arsip. Kunci tiap berkas
// diturunkan dari isi impor, jadi impor yang terputus melanjutkan berkas yang sudah selesai.
export async function transferMedia(db, uploads, credentials, target, digest, plans) {
  const owners = new Map();
  for (const plan of plans) owners.set(plan.owner, [...(owners.get(plan.owner) ?? []), plan]);
  const assets = new Map();
  let index = 0;
  for (const [owner, [main, thumb]] of owners) {
    const images = await decode(main, { originalOnly: main.kind !== 'photo' });
    // Miniatur dari cadangan dipertahankan agar arsip akun tetap sama dengan sumbernya.
    if (thumb) images.thumbnail = (await decode(thumb, { originalOnly: true })).original;
    const key = importKey(digest, index++);
    const saved = await uploads.save(credentials, { target, kind: main.kind, images, key });
    const roles = Object.entries(saved);
    const rows = await db('life_archive.media_assets')
      .where({ user_id: credentials.userId })
      .whereIn(
        'storage_key',
        roles.map(([, image]) => mediaKey(image.id)),
      )
      .select('id', 'role');
    assets.set(owner, Object.fromEntries(rows.map((row) => [row.role, row.id])));
  }
  return assets;
}

function importKey(digest, index) {
  const hex = checksum(digest + ':' + index);
  const variant = '89ab'[parseInt(hex[16], 16) % 4];
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    '4' + hex.slice(13, 16),
    variant + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join('-');
}

// Lock the intent before touching its objects. A committed import has cleared
// pending_keys, including when the connection was lost during COMMIT.
export async function cleanupImport(db, storage, id) {
  await db.transaction(async (trx) => {
    const pending = await trx(imports)
      .where({ id })
      .whereNotNull('pending_keys')
      .forUpdate()
      .skipLocked()
      .first('pending_keys');
    if (!pending) return;
    for (const key of pending.pending_keys) {
      if (!(await tryLock(trx, key))) throw Boom.serverUnavailable();
      if (!(await registered(trx, key))) await storage.remove(key);
    }
    await trx(imports).where({ id }).delete();
  });
}

export async function recoverImports(db, storage) {
  const ids = await db(imports)
    .whereNotNull('pending_keys')
    .where('created_at', '<', db.raw("now() - interval '1 minute'"))
    .pluck('id');
  for (const id of ids) {
    try {
      await cleanupImport(db, storage, id);
    } catch {
      /* Retain the list for the next pass if the storage provider is down. */
    }
  }
}
