import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { prepareImages } from '../media/images.js';
import { insertAssets, registered, tryLock } from '../media/repository.js';
import { mediaKey } from '../media/storage/keys.js';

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

export async function uploadMedia(trx, storage, userId, plans) {
  const assets = new Map();
  for (const { owner, data, kind, role, keys } of plans) {
    const [prefix, body] = data.split(',');
    const bytes = Buffer.from(body, 'base64');
    if (bytes.toString('base64') !== body) throw Boom.badRequest();
    const images = await prepareImages(kind, bytes, prefix.slice(5, -7), {
      originalOnly: keys.length === 1,
    });
    const rows = keys.map((key, i) => ({ key, ...(i ? images.thumbnail : images.original) }));
    for (const { key, bytes, mime } of rows) {
      if (!(await tryLock(trx, key))) throw Boom.serverUnavailable();
      await storage.put(key, bytes, mime);
      const saved = await storage.get(key, bytes.length);
      if (!bytes.equals(saved)) throw Boom.serverUnavailable();
    }
    const ids = await insertAssets(trx, userId, rows).returning(['id', 'storage_key']);
    const asset = assets.get(owner) ?? {};
    keys.forEach((key, i) => {
      asset[i ? 'thumbnail' : role] = ids.find((row) => row.storage_key === key).id;
    });
    assets.set(owner, asset);
  }
  return assets;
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
