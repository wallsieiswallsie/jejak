import Boom from '@hapi/boom';
import { currentRevision, publicAsset, writeCollection } from '../collection.js';
import { findAsset } from '../media/repository.js';
import * as repository from './repository.js';

function present(row) {
  if (!row) throw Boom.notFound();
  const { storage_key, ...sticker } = row;
  return { ...sticker, media_asset_id: publicAsset(storage_key) };
}

async function readSticker(db, credentials, id) {
  return present(
    await repository.stickerViews(db, credentials).where('stickers.public_id', id).first(),
  );
}

export function createStickerService(db) {
  return {
    async list(credentials) {
      return (await repository.stickerViews(db, credentials)).map(present);
    },
    get: (credentials, id) => readSticker(db, credentials, id),
    create(credentials, input) {
      return writeCollection(db, credentials, async (trx) => {
        const asset = await findAsset(trx, credentials, input.media_asset_id).forShare();
        if (!asset) throw Boom.notFound();
        if (!['image/png', 'image/webp'].includes(asset.mime_type)) throw Boom.badRequest();
        const id = await repository.insertSticker(trx, credentials, input, asset.id);
        return readSticker(trx, credentials, id);
      });
    },
    update(credentials, id, input) {
      return writeCollection(db, credentials, async (trx) => {
        const current = await currentRevision(trx, 'stickers', credentials, id, input.revision);
        await repository.updateSticker(trx, credentials, current, input);
        return readSticker(trx, credentials, id);
      });
    },
    remove(credentials, id, input) {
      return writeCollection(db, credentials, async (trx) => {
        const current = await currentRevision(trx, 'stickers', credentials, id, input.revision);
        await repository.deleteSticker(trx, credentials, current);
        return { deleted: true };
      });
    },
  };
}
