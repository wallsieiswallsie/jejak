import { demoAlbum } from '../../model/defaults.js';
import { library, setPosition } from '../../model/library.js';
import { mediaId, mediaRef } from '../../shared/media.js';
import { changes, remoteId, removeRecords } from './changes.js';
import { accountMedia } from './media.js';

const firstPage = 30;
const path = (collection, row) => collection + '/' + encodeURIComponent(row.public_id);

export function accountGallery(request) {
  const albums = new Map(),
    photos = new Map(),
    stickers = new Map();
  const media = accountMedia(request);
  let cursor = null;
  function place(p) {
    library.places.set(p.public_id, {
      storage: p.storage,
      status: p.storage_status,
      linked: p.linked,
    });
    for (const id of [p.media_asset_id, p.thumbnail_asset_id, p.preview_asset_id])
      if (id) library.cloud[p.storage === 'gcs' ? 'add' : 'delete'](id);
  }

  function photoState(p) {
    photos.set(p.public_id, p);
    setPosition(p.public_id, p.position);
    place(p);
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
      for (const [key, value] of Object.entries(media.photoFields(p)))
        if (value) photo[key] = value;
    }
    return photo;
  }

  const fresh = (rows) => rows.filter((p) => !photos.has(p.public_id)).map(photoState);
  async function byIds(ids) {
    const rows = [];
    for (let i = 0; i < ids.length; i += 100)
      rows.push(
        ...(await request(
          'photos?ids=' +
            ids
              .slice(i, i + 100)
              .map(encodeURIComponent)
              .join(','),
        )),
      );
    return rows;
  }

  // Halaman pertama dan foto yang dirujuk jurnal, sampul atau kunjungan cukup untuk membuka arsip.
  // Tidak ada byte gambar yang dibaca di sini.
  async function read(referenced = []) {
    const state = { albums: [], photos: [], stickers: [] };
    const [albumRows, page, stickerRows] = await Promise.all([
      request('albums'),
      request('photos?limit=' + firstPage),
      request('stickers'),
    ]);
    for (const a of albumRows) {
      albums.set(a.public_id, a);
      library.counts.set(a.public_id, Number(a.photo_count));
      state.albums.push({
        id: a.public_id,
        name: a.name,
        tone: a.tone,
        parentId: a.parent_id,
        coverPhoto: a.cover_photo_id,
        coverImage: mediaRef(a.cover_asset_id) ?? null,
        coverX: a.cover_x,
        coverY: a.cover_y,
        coverZoom: a.cover_zoom,
      });
    }
    // Server versi lama mengirim seluruh daftar sekaligus.
    const {
      items,
      next_cursor = null,
      total = items?.length,
    } = Array.isArray(page) ? { items: page, total: page.length } : page;
    cursor = next_cursor;
    library.total = total;
    library.complete = !cursor;
    library.loaded = items.length;
    library.failed = false;
    state.photos.push(...fresh(items));
    const wanted = new Set([
      ...referenced,
      ...albumRows.map((a) => a.cover_photo_id).filter(Boolean),
    ]);
    state.photos.push(...fresh(await byIds([...wanted].filter((id) => !photos.has(id)))));
    if (albums.has(demoAlbum.id))
      state.photos.push(...fresh(await request('photos?album_id=' + demoAlbum.id)));
    state.photos.sort((a, b) => photos.get(a.id).position - photos.get(b.id).position);
    for (const s of stickerRows) {
      stickers.set(s.public_id, s);
      state.stickers.push({
        id: s.public_id,
        name: s.name,
        date: s.sticker_date,
        archived: s.archived,
        data: mediaRef(s.media_asset_id),
      });
    }
    return state;
  }

  // Sisa metadata dimuat berurutan. Kegagalan mempertahankan kursor, jadi percobaan berikutnya
  // melanjutkan halaman yang sama.
  async function next() {
    if (!cursor) return null;
    const page = await request('photos?limit=100&cursor=' + cursor);
    cursor = page.next_cursor;
    library.total = page.total;
    library.loaded += page.items.length;
    const rows = fresh(page.items);
    if (!cursor) library.complete = true;
    return rows;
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
        const saved = await request('photos', 'POST', {
          public_id: media.createId(p.id),
          name: p.name,
          album_id,
          photo_date: p.date,
          file_date: p.fileDate,
          date_source: p.dateSource,
          media_asset_id: asset.id,
          thumbnail_asset_id: asset.thumb ?? mediaId(p.thumb),
        });
        photos.set(p.id, saved);
        place(saved);
        continue;
      }
      const data = {};
      if (p.name !== old.name) data.name = p.name;
      if (p.date !== old.photo_date || p.dateSource !== old.date_source) {
        data.photo_date = p.date;
        if (p.dateSource === 'file') data.date_source = 'file';
      }
      if (Object.keys(data).length) {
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
    next,
    // Letak berkas berubah di luar editor, misalnya sesudah pemindahan atau penautan ulang.
    async refreshPlaces(ids) {
      const rows = await byIds(ids);
      for (const p of rows) {
        photos.set(p.public_id, p);
        place(p);
      }
      return rows.map((p) => ({ id: p.public_id, ...media.photoFields(p) }));
    },
    async prepare(state) {
      await writeAlbums(state.albums);
      await writePhotos(state.photos);
      await writeCovers(state.albums);
      await writeStickers(state.stickers);
    },
    async prune(removed) {
      await removeRecords(request, 'stickers', stickers, removed.stickers);
      await removeRecords(request, 'photos', photos, removed.photos);
      await removeRecords(request, 'albums', albums, removed.albums);
    },
  };
}
