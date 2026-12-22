import Boom from '@hapi/boom';
import { ownedRows, sessionUserId } from '../ownership.js';
import { readStyle } from './validation.js';

async function references(trx, credentials, table, ids) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await ownedRows(trx, table, credentials)
    .whereIn('public_id', unique)
    .select('public_id', 'id');
  if (rows.length !== unique.length) throw Boom.notFound();
  return new Map(rows.map((row) => [row.public_id, row.id]));
}

// The editor sends the complete stack, back to front across both pages.
// Keep existing row identities. The unique layer constraint is deferred until commit.
export async function saveItems(trx, credentials, spread_id, items) {
  const photos = await references(
    trx,
    credentials,
    'photos',
    items.filter((it) => it.type === 'photo').map((it) => it.photo),
  );
  const stickers = await references(
    trx,
    credentials,
    'stickers',
    items.filter((it) => it.type === 'customSticker').map((it) => it.stickerId),
  );
  const user_id = sessionUserId(credentials);
  const rows = items.map(
    (
      {
        id,
        type,
        page,
        x,
        y,
        w,
        h = null,
        rot = 0,
        text = null,
        caption = null,
        photo,
        stickerId,
        hidden = false,
        locked = false,
        ...style
      },
      layer,
    ) => ({
      user_id,
      spread_id,
      public_id: id,
      item_type: type,
      page,
      layer,
      x,
      y,
      width: w,
      height: h,
      rotation: rot,
      content: text,
      caption,
      hidden,
      locked,
      style,
      photo_id: photos.get(photo) ?? null,
      sticker_id: stickers.get(stickerId) ?? null,
    }),
  );
  await ownedRows(trx, 'journal_items', credentials)
    .where({ spread_id })
    .whereNotIn(
      'public_id',
      rows.map((row) => row.public_id),
    )
    .delete();
  // Bound the number of PostgreSQL parameters even for large stacks.
  for (let i = 0; i < rows.length; i += 500) {
    await trx('life_archive.journal_items')
      .insert(rows.slice(i, i + 500))
      .onConflict(['spread_id', 'public_id'])
      .merge();
  }
}

export async function loadItems(db, credentials, spreads) {
  if (!spreads.length) return;
  const stacks = new Map(spreads.map((spread) => [spread.id, spread.items]));
  const rows = await ownedRows(db, 'journal_items', credentials)
    .leftJoin('photos', {
      'photos.id': 'journal_items.photo_id',
      'photos.user_id': 'journal_items.user_id',
    })
    .leftJoin('stickers', {
      'stickers.id': 'journal_items.sticker_id',
      'stickers.user_id': 'journal_items.user_id',
    })
    .whereIn('journal_items.spread_id', [...stacks.keys()])
    .select(
      ...[
        'spread_id',
        'public_id',
        'item_type',
        'page',
        'x',
        'y',
        'width',
        'height',
        'rotation',
        'content',
        'caption',
        'hidden',
        'locked',
        'style',
      ].map((field) => 'journal_items.' + field),
      'photos.public_id as photo',
      'stickers.public_id as sticker',
    )
    .orderBy(['journal_items.spread_id', 'journal_items.layer']);
  for (const row of rows) {
    const item = {
      ...readStyle(row.item_type, row.style),
      id: row.public_id,
      type: row.item_type,
      page: row.page,
      x: row.x,
      y: row.y,
      w: row.width,
      rot: row.rotation,
      hidden: row.hidden,
      locked: row.locked,
    };
    if (row.height !== null) item.h = row.height;
    if (row.content !== null) item.text = row.content;
    if (row.caption !== null) item.caption = row.caption;
    if (row.photo !== null) item.photo = row.photo;
    if (row.sticker !== null) item.stickerId = row.sticker;
    stacks.get(row.spread_id).push(item);
  }
}
