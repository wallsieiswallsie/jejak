import { isDeepStrictEqual } from 'node:util';
import Boom from '@hapi/boom';
import { ownedRows, sessionUserId } from '../ownership.js';
import { saveItems } from '../journals/items.js';
import { readSpreads } from '../journals/repository.js';
import { putPlaces, putTracks, putVisits } from '../journey/repository.js';
import { imports } from './media.js';

export function receipt(db, credentials) {
  return ownedRows(db, 'archive_imports', credentials)
    .whereNotNull('digest')
    .first('digest', 'bookmark');
}

export async function emptyAccount(db, credentials) {
  for (const table of [
    'journals',
    'albums',
    'photos',
    'stickers',
    'media_assets',
    'places',
    'tracks',
  ]) {
    const rows = ownedRows(db, table, credentials);
    // Unggahan yang belum dipakai arsip tidak menghalangi impor pertama yang diulang.
    if (table === 'media_assets') rows.whereNull('operation_id');
    if (await rows.first('id')) return false;
  }
  return true;
}

export async function insertArchive(trx, credentials, state, assets) {
  const user_id = sessionUserId(credentials);
  async function insert(table, source, position, values) {
    const [row] = await trx('life_archive.' + table)
      .insert({ user_id, public_id: source.id, position, ...values })
      .returning('id');
    return row.id;
  }
  // Preserve global positions even if a child precedes its parent.
  const albums = new Map(),
    photos = new Map();
  for (const [i, a] of state.albums.entries()) {
    albums.set(
      a.id,
      await insert('albums', a, i, {
        name: a.name,
        tone: a.tone,
        cover_zoom: a.coverZoom,
        cover_x: a.coverX,
        cover_y: a.coverY,
        cover_asset_id: a.coverImage ? assets.get(a).original : null,
      }),
    );
  }
  for (const [i, p] of state.photos.entries()) {
    const source = p.isDemo
      ? { sample: p.sample }
      : {
          media_asset_id: assets.get(p).original,
          thumbnail_asset_id: assets.get(p).thumbnail,
          file_date: p.fileDate,
          date_source: p.dateSource,
        };
    photos.set(
      p.id,
      await insert('photos', p, i, {
        ...source,
        name: p.name,
        photo_date: p.date,
        album_id: albums.get(p.album) ?? null,
      }),
    );
  }
  for (const a of state.albums) {
    if (!a.parentId && !a.coverPhoto) continue;
    await ownedRows(trx, 'albums', credentials)
      .where({ id: albums.get(a.id) })
      .update({
        parent_id: albums.get(a.parentId) ?? null,
        cover_photo_id: photos.get(a.coverPhoto) ?? null,
      });
  }
  for (const [i, s] of state.stickers.entries()) {
    await insert('stickers', s, i, {
      name: s.name,
      media_asset_id: assets.get(s).original,
      sticker_date: s.date,
      archived: s.archived,
    });
  }
  for (const [i, j] of state.journals.entries()) {
    const journal_id = await insert('journals', j, i, {
      name: j.name,
      cover: j.cover,
      paper: j.paper,
      page_color: j.pageColor,
      is_demo: j.isDemo,
    });
    for (const [position, sp] of j.spreads.entries()) {
      const spreadId = await insert('journal_spreads', sp, position, {
        journal_id,
        title: sp.title,
        page_overrides: sp.pageOverrides,
      });
      if (sp.items.length) await saveItems(trx, credentials, spreadId, sp.items);
    }
    const saved = await readSpreads(trx, credentials, journal_id);
    const expected = j.spreads.map(({ id, ...sp }, position) => ({
      ...sp,
      public_id: id,
      position,
    }));
    if (!isDeepStrictEqual(saved, expected)) throw Boom.serverUnavailable();
  }
  await putPlaces(trx, credentials, state.places ?? []);
  await putVisits(trx, credentials, state.visits ?? []);
  await putTracks(trx, credentials, state.tracks ?? []);
}

export async function finishImport(trx, credentials, id, digest, state, summary, mediaCount) {
  for (const [table, n] of Object.entries({
    journals: summary.journals,
    journal_spreads: summary.spreads,
    journal_items: summary.items,
    albums: summary.albums,
    photos: summary.photos,
    stickers: summary.stickers,
    media_assets: mediaCount,
    places: summary.places,
    visits: summary.visits,
    tracks: summary.tracks,
  })) {
    if (n === null) continue;
    const row = await ownedRows(trx, table, credentials).count('* as total').first();
    if (Number(row.total) !== n) throw Boom.serverUnavailable();
  }
  const journal = state.journals.find((j) => j.id === state.active);
  const bookmark = {
    journal: journal.id,
    spread: journal.spreads[state.spread].id,
    leafSide: state.leafSide,
  };
  await trx(imports)
    .where({ id, user_id: sessionUserId(credentials) })
    .update({ pending_keys: null, digest, bookmark });
}
