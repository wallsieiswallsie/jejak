import { randomUUID } from 'node:crypto';
import { ownedRows, sessionUserId } from '../ownership.js';

const stickers = (db, credentials) => ownedRows(db, 'stickers', credentials);

export function stickerViews(db, credentials) {
  return stickers(db, credentials)
    .join('media_assets', {
      'media_assets.id': 'stickers.media_asset_id',
      'media_assets.user_id': 'stickers.user_id',
    })
    .select(
      'stickers.public_id',
      'stickers.name',
      'stickers.position',
      'stickers.revision',
      'stickers.archived',
      'media_assets.storage_key',
      db.raw("to_char(stickers.sticker_date,'YYYY-MM-DD') as sticker_date"),
    )
    .orderBy('stickers.position');
}

export async function insertSticker(trx, credentials, { name, sticker_date }, media_asset_id) {
  const { last } = await stickers(trx, credentials).max('position as last').first();
  const public_id = randomUUID();
  await trx('life_archive.stickers').insert({
    user_id: sessionUserId(credentials),
    public_id,
    name,
    media_asset_id,
    sticker_date,
    position: (last ?? -1) + 1,
  });
  return public_id;
}

export function updateSticker(trx, credentials, current, { name, archived, sticker_date }) {
  return stickers(trx, credentials)
    .where({ id: current.id })
    .update({ name, archived, sticker_date, revision: current.revision + 1 });
}

export async function deleteSticker(trx, credentials, current) {
  await stickers(trx, credentials).where({ id: current.id }).delete();
  await stickers(trx, credentials).where('position', '>', current.position).decrement('position');
}
