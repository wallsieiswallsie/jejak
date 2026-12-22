import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { sessionUserId } from '../ownership.js';
import { checkOrphan } from './cleanup.js';
import { prepareImages } from './images.js';
import { findAsset, insertAssets, tryLock } from './repository.js';
import { mediaKey } from './storage/keys.js';
import { maxBytes, mimeTypes } from './validation.js';

export function createMediaService(db, storage) {
  let active = 0;

  async function save(userId, images) {
    const assets = Object.entries(images).map(([role, image]) => {
      const id = randomUUID();
      return { role, id, key: mediaKey(id), ...image };
    });
    const written = [];
    try {
      await db.transaction(async (trx) => {
        for (const { key, bytes, mime } of assets) {
          if (!(await tryLock(trx, key))) throw Boom.serverUnavailable();
          await storage.put(key, bytes, mime);
          written.push(key);
        }
        await insertAssets(trx, userId, assets);
      });
    } catch {
      // A lost COMMIT response can mean success. Recheck on a fresh transaction.
      // Unacknowledged writes and failed compensation are handled by the delayed sweep.
      for (const key of written) {
        try {
          await checkOrphan(db, storage, key, true);
        } catch {
          break;
        }
      }
      throw Boom.serverUnavailable();
    }
    return Object.fromEntries(
      assets.map(({ role, id, mime, width, height, bytes }) => [
        role,
        { id, mime, width, height, byteSize: bytes.length },
      ]),
    );
  }

  return {
    async upload(credentials, kind, bytes, mime) {
      const userId = sessionUserId(credentials);
      if (active >= 2) throw Boom.serverUnavailable();
      active++;
      try {
        return await save(userId, await prepareImages(kind, bytes, mime));
      } finally {
        active--;
      }
    },
    async read(credentials, id) {
      const asset = await findAsset(db, credentials, id);
      if (!asset) throw Boom.notFound();
      const size = Number(asset.byte_size);
      if (
        !mimeTypes.includes(asset.mime_type) ||
        size <= 0 ||
        size > maxBytes ||
        !Number.isInteger(size)
      ) {
        throw Boom.serverUnavailable();
      }
      try {
        const bytes = await storage.get(asset.storage_key, size);
        if (bytes.length !== size) throw Boom.serverUnavailable();
        return { bytes, mime: asset.mime_type };
      } catch {
        throw Boom.serverUnavailable();
      }
    },
  };
}
