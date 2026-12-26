import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { demoAlbum, demos } from '../../../model/defaults.js';
import { orderedPhotos, photoMonths } from '../../../model/gallery.js';
import { addAlbum, readAlbum } from '../albums/service.js';
import { findAlbum } from '../albums/repository.js';
import { albumId, assetId, publicAsset, writeCollection } from '../collection.js';
import * as repository from './repository.js';
import { encodeCursor } from './validation.js';

function present(row) {
  if (!row) throw Boom.notFound();
  const { row_id, original_key, thumbnail_key, preview_key, storage, storage_status, ...rest } =
    row;
  const { storage_origin, ...photo } = rest;
  return {
    ...photo,
    storage: storage && ['google_drive', 'gcs'].includes(storage) ? storage : 'server',
    storage_status: storage_status ?? 'active',
    linked: storage_origin === 'linked',
    preview_asset_id: publicAsset(preview_key),
    media_asset_id: publicAsset(original_key),
    thumbnail_asset_id: publicAsset(thumbnail_key),
    is_demo: photo.sample !== null,
  };
}

async function readPhoto(db, credentials, id) {
  return present(
    await repository.photoViews(db, credentials).where('photos.public_id', id).first(),
  );
}

async function destination(trx, credentials, id) {
  const target = await albumId(trx, credentials, id);
  if (id === demoAlbum.id) throw Boom.conflict();
  return target;
}

async function list(db, credentials, { album_id, inbox, q, sort, ids, limit, after }) {
  const query = repository.photoViews(db, credentials);
  if (ids) return (await query.whereIn('photos.public_id', ids)).map(present);
  if (album_id !== undefined) query.where('albums.public_id', album_id);
  else query.whereNull('photos.sample');
  if (inbox) query.whereNull('photos.album_id');
  if (limit) {
    const counted = query.clone().clearOrder().clearSelect().count('* as total').first();
    const total = Number((await repository.pageOf(counted, { q }).clearOrder()).total);
    const rows = await repository.pageOf(query, { sort, q, limit: limit + 1, after });
    const items = rows.slice(0, limit);
    return {
      items: items.map(present),
      next_cursor: rows.length > limit ? encodeCursor(sort, items.at(-1)) : null,
      total,
    };
  }
  return orderedPhotos((await query).map(present), q, sort);
}

async function update(trx, credentials, ids, input) {
  const rows = await repository.moveSources(trx, credentials, ids);
  if (rows.length !== ids.length) throw Boom.notFound();
  if (
    rows.some(
      (row) =>
        row.sample !== null ||
        (input.from_album_id !== undefined && input.from_album_id !== row.album_id),
    )
  )
    throw Boom.conflict();

  const changes = {};
  if (input.new_album) {
    changes.album_id = (await addAlbum(trx, credentials, input.new_album)).id;
  } else if (input.album_id !== undefined) {
    changes.album_id = await destination(trx, credentials, input.album_id);
  }
  if (input.name !== undefined) changes.name = input.name;
  if (input.photo_date !== undefined) {
    changes.photo_date = input.photo_date;
    changes.date_source = input.date_source ?? 'capture';
    if (changes.date_source === 'file' && rows[0].file_date !== input.photo_date)
      throw Boom.conflict();
  }
  // reset_photo_cover handles the old album and crop in this same transaction.
  await repository.updatePhotos(trx, credentials, ids, changes);
  return (await repository.selectedPhotos(trx, credentials, ids)).map(present);
}

export function createPhotoService(db) {
  return {
    list: (credentials, query) => list(db, credentials, query),
    async timeline(credentials, query) {
      return photoMonths(await list(db, credentials, query));
    },
    get: (credentials, id) => readPhoto(db, credentials, id),
    remove(credentials, id) {
      return writeCollection(db, credentials, async (trx) => {
        if (!(await repository.deletePhoto(trx, credentials, id))) throw Boom.notFound();
        return { deleted: true };
      });
    },
    create(credentials, input) {
      return writeCollection(db, credentials, async (trx) => {
        const public_id = input.public_id ?? randomUUID();
        // Jawaban yang hilang dapat diulang dengan ID sama tanpa membuat foto kedua.
        const [saved] = input.public_id
          ? await repository.selectedPhotos(trx, credentials, [public_id])
          : [];
        if (saved) {
          if (publicAsset(saved.original_key) !== input.media_asset_id) throw Boom.conflict();
          return present(saved);
        }
        await repository.insertPhotos(trx, credentials, [
          {
            public_id,
            name: input.name,
            photo_date: input.photo_date,
            file_date: input.file_date,
            date_source: input.date_source,
            album_id: await destination(trx, credentials, input.album_id),
            media_asset_id: await assetId(trx, credentials, input.media_asset_id),
            thumbnail_asset_id: await assetId(trx, credentials, input.thumbnail_asset_id, true),
          },
        ]);
        return readPhoto(trx, credentials, public_id);
      });
    },
    update(credentials, id, input) {
      return writeCollection(
        db,
        credentials,
        async (trx) => (await update(trx, credentials, [id], input))[0],
      );
    },
    move(credentials, input) {
      return writeCollection(db, credentials, (trx) =>
        update(trx, credentials, input.photo_ids, input),
      );
    },
    installDemo(credentials) {
      return writeCollection(db, credentials, async (trx) => {
        const album =
          (await findAlbum(trx, credentials, demoAlbum.id)) ??
          (await addAlbum(trx, credentials, { name: demoAlbum.name, tone: 3 }, demoAlbum.id));
        const existing = await repository.selectedPhotos(
          trx,
          credentials,
          demos.map((photo) => photo.id),
        );
        const missing = demos.filter((photo) => {
          const row = existing.find((item) => item.public_id === photo.id);
          if (row && (row.album_id !== demoAlbum.id || row.sample !== photo.sample))
            throw Boom.conflict();
          return !row;
        });
        if (missing.length) {
          await repository.insertPhotos(
            trx,
            credentials,
            missing.map((photo) => ({
              public_id: photo.id,
              album_id: album.id,
              name: photo.name,
              sample: photo.sample,
              photo_date: photo.date,
            })),
          );
        }
        return readAlbum(trx, credentials, demoAlbum.id);
      });
    },
  };
}
