import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { albumColors, albumNameKey } from '../../../model/gallery.js';
import { demoAlbum } from '../../../model/defaults.js';
import { albumId, assetId, publicAsset, writeCollection } from '../collection.js';
import * as repository from './repository.js';

function present(row) {
  if (!row) throw Boom.notFound();
  const { storage_key, ...album } = row;
  return { ...album, cover_asset_id: publicAsset(storage_key) };
}

export async function readAlbum(db, credentials, publicId) {
  return present(
    await repository.albumViews(db, credentials).where('albums.public_id', publicId).first(),
  );
}

async function checkName(trx, credentials, name, parent, except) {
  const names = await repository.siblingNames(trx, credentials, parent, except);
  const key = albumNameKey(name);
  if (names.some((item) => albumNameKey(item) === key)) throw Boom.conflict();
}

// Also used inside batch photo moves and sample installation.
export async function addAlbum(trx, credentials, input, publicId = randomUUID()) {
  const parent = await albumId(trx, credentials, input.parent_id);
  await checkName(trx, credentials, input.name, parent);
  const { last, total } = await repository.albumStats(trx, credentials);
  const [row] = await repository.insertAlbum(trx, credentials, {
    public_id: publicId,
    parent_id: parent,
    name: input.name,
    position: (last ?? -1) + 1,
    tone: input.tone ?? Number(total) % albumColors.length,
  });
  return { id: row.id, public_id: publicId };
}

async function coverChanges(trx, credentials, id, input) {
  const changes = {};
  if (input.cover_photo_id !== undefined || input.cover_asset_id !== undefined) {
    let photo = null;
    if (input.cover_photo_id != null) {
      photo = await repository.coverPhoto(trx, credentials, input.cover_photo_id);
      if (!photo) throw Boom.notFound();
      if (photo.album_id !== id) throw Boom.conflict();
    }
    changes.cover_photo_id = photo?.id ?? null;
    changes.cover_asset_id = await assetId(trx, credentials, input.cover_asset_id, true);
    changes.cover_x = changes.cover_y = 50;
    changes.cover_zoom = 1;
  }
  for (const key of ['cover_x', 'cover_y', 'cover_zoom']) {
    if (input[key] !== undefined) changes[key] = input[key];
  }
  return changes;
}

export function createAlbumService(db) {
  return {
    async list(credentials, { parent_id, q, sort }) {
      const query = repository.albumViews(db, credentials);
      if (parent_id === '') query.whereNull('albums.parent_id');
      else if (parent_id !== undefined) query.where('parent.public_id', parent_id);
      let rows = (await query).map(present);
      if (q) rows = rows.filter((a) => albumNameKey(a.name).includes(albumNameKey(q)));
      if (sort === 'name')
        rows.sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
      return rows;
    },
    get: (credentials, id) => readAlbum(db, credentials, id),
    create(credentials, input) {
      return writeCollection(db, credentials, async (trx) => {
        const album = await addAlbum(trx, credentials, input);
        return readAlbum(trx, credentials, album.public_id);
      });
    },
    update(credentials, publicId, input) {
      return writeCollection(db, credentials, async (trx) => {
        const current = await repository.findAlbum(trx, credentials, publicId);
        if (!current) throw Boom.notFound();
        const { id } = current;
        const changes = {};
        if (input.tone !== undefined) changes.tone = input.tone;
        if (input.name !== undefined) changes.name = input.name;
        if (input.parent_id !== undefined)
          changes.parent_id = await albumId(trx, credentials, input.parent_id);
        const parent = input.parent_id === undefined ? current.parent_id : changes.parent_id;
        const name = input.name ?? current.name;
        if (parent !== current.parent_id || name !== current.name)
          await checkName(trx, credentials, name, parent, id);
        if (input.position !== undefined && input.position !== current.position) {
          const { last } = await repository.albumStats(trx, credentials);
          if (input.position > last) throw Boom.badRequest();
          await repository.shiftPositions(trx, credentials, current.position, input.position);
          changes.position = input.position;
        }
        Object.assign(changes, await coverChanges(trx, credentials, id, input));
        if (Object.keys(changes).length)
          await repository.updateAlbum(trx, credentials, id, changes);
        return readAlbum(trx, credentials, publicId);
      });
    },
    remove(credentials, publicId) {
      return writeCollection(db, credentials, async (trx) => {
        const album = await repository.findAlbum(trx, credentials, publicId);
        if (!album) throw Boom.notFound();
        if (publicId === demoAlbum.id) throw Boom.conflict();
        await repository.deleteAlbum(trx, credentials, album.id);
        await repository.shiftPositions(trx, credentials, album.position);
        return { deleted: true };
      });
    },
  };
}
