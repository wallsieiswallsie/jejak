import { demoAlbum } from '../../model/defaults.js';
import { changes, remoteId, removeMissing } from './changes.js';
import { accountMedia } from './media.js';

const path = (collection, row) => collection + '/' + encodeURIComponent(row.public_id);

export function accountGallery(request) {
  const albums = new Map(),
    photos = new Map(),
    stickers = new Map();
  const media = accountMedia(request);
  async function read() {
    const state = { albums: [], photos: [], stickers: [] };
    for (const a of await request('albums')) {
      albums.set(a.public_id, a);
      state.albums.push({
        id: a.public_id,
        name: a.name,
        tone: a.tone,
        parentId: a.parent_id,
        coverPhoto: a.cover_photo_id,
        coverImage: a.cover_asset_id ? await media.load('cover', a.cover_asset_id) : null,
        coverX: a.cover_x,
        coverY: a.cover_y,
        coverZoom: a.cover_zoom,
      });
    }
    const rows = await request('photos');
    if (albums.has(demoAlbum.id)) rows.push(...(await request('photos?album_id=' + demoAlbum.id)));
    for (const p of rows.sort((a, b) => a.position - b.position)) {
      photos.set(p.public_id, p);
      const photo = {
        id: p.public_id,
        name: p.name,
        date: p.photo_date,
        album: p.album_id ?? '',
        isDemo: p.is_demo,
      };
      if (p.is_demo) photo.sample = p.sample;
      else {
        photo.fileDate = p.file_date;
        photo.dateSource = p.date_source;
        photo.data = await media.load('photo', p.media_asset_id, p.thumbnail_asset_id);
        if (p.thumbnail_asset_id) photo.thumb = await media.read(p.thumbnail_asset_id);
      }
      state.photos.push(photo);
    }
    for (const s of await request('stickers')) {
      stickers.set(s.public_id, s);
      state.stickers.push({
        id: s.public_id,
        name: s.name,
        date: s.sticker_date,
        archived: s.archived,
        data: await media.load('sticker', s.media_asset_id),
      });
    }
    return state;
  }

  async function writeAlbums(list) {
    // A parent may follow its child after the user moves an existing album.
    for (const a of list) {
      if (albums.has(a.id)) continue;
      const row = await request('albums', 'POST', {
        name: a.name,
        tone: a.tone,
        parent_id: remoteId(albums, a.parentId),
      });
      albums.set(a.id, row);
    }
    for (const a of list) {
      const old = albums.get(a.id);
      const delta = changes(old, {
        name: a.name,
        tone: a.tone,
        parent_id: remoteId(albums, a.parentId),
      });
      if (Object.keys(delta).length)
        albums.set(a.id, await request(path('albums', old), 'PATCH', delta));
    }
  }

  async function writeCovers(list) {
    for (const a of list) {
      const old = albums.get(a.id);
      const cover = a.coverImage ? (await media.upload('cover', a.coverImage)).id : null;
      const photo = remoteId(photos, a.coverPhoto);
      const crop = {
        cover_zoom: a.coverZoom ?? 1,
        cover_x: a.coverX ?? 50,
        cover_y: a.coverY ?? 50,
      };
      const delta =
        cover !== old.cover_asset_id || photo !== old.cover_photo_id
          ? { ...crop, ...(cover ? { cover_asset_id: cover } : { cover_photo_id: photo }) }
          : changes(old, crop);
      if (Object.keys(delta).length)
        albums.set(a.id, await request(path('albums', old), 'PATCH', delta));
    }
  }

  async function writePhotos(list) {
    const moves = new Map();
    for (const p of list) {
      if (p.isDemo) continue;
      const old = photos.get(p.id);
      const album_id = remoteId(albums, p.album);
      if (!old) {
        const asset = await media.upload('photo', p.data);
        photos.set(
          p.id,
          await request('photos', 'POST', {
            name: p.name,
            album_id,
            photo_date: p.date,
            file_date: p.fileDate,
            date_source: p.dateSource,
            media_asset_id: asset.id,
            thumbnail_asset_id: asset.thumb,
          }),
        );
        continue;
      }
      if (p.date !== old.photo_date || p.dateSource !== old.date_source) {
        const data = { photo_date: p.date };
        if (p.dateSource === 'file') data.date_source = 'file';
        photos.set(p.id, await request(path('photos', old), 'PATCH', data));
      }
      if (album_id !== old.album_id) {
        const key = JSON.stringify([old.album_id, album_id]);
        if (!moves.has(key)) moves.set(key, { from_album_id: old.album_id, album_id, ids: [] });
        moves.get(key).ids.push(p.id);
      }
    }
    for (const { from_album_id, album_id, ids } of moves.values()) {
      for (let i = 0; i < ids.length; i += 500) {
        const local = ids.slice(i, i + 500);
        const photo_ids = local.map((id) => remoteId(photos, id));
        await request('photos', 'PATCH', { from_album_id, album_id, photo_ids });
        for (const id of local) photos.get(id).album_id = album_id;
      }
    }
  }

  async function writeStickers(list) {
    for (const s of list) {
      let old = stickers.get(s.id);
      if (!old) {
        const asset = await media.upload('sticker', s.data);
        old = await request('stickers', 'POST', {
          name: s.name,
          media_asset_id: asset.id,
          sticker_date: s.date,
        });
        stickers.set(s.id, old);
      }
      const delta = changes(old, { name: s.name, sticker_date: s.date, archived: !!s.archived });
      if (Object.keys(delta).length)
        stickers.set(
          s.id,
          await request(path('stickers', old), 'PATCH', { revision: old.revision, ...delta }),
        );
    }
  }
  return {
    albums,
    photos,
    stickers,
    read,
    async prepare(state) {
      await writeAlbums(state.albums);
      await writePhotos(state.photos);
      await writeCovers(state.albums);
      await writeStickers(state.stickers);
    },
    async prune(state) {
      await removeMissing(request, 'stickers', stickers, state.stickers);
      await removeMissing(request, 'photos', photos, state.photos);
      await removeMissing(request, 'albums', albums, state.albums);
    },
  };
}
