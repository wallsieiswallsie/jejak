import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function checkGallery(
  t,
  api,
  db,
  { headers, first, second, photo, cover, foreign: foreignMedia },
) {
  async function send(method, path, payload, status = 200, cookie = first) {
    const response = await api.inject({
      method,
      url: '/api/v1' + path,
      headers: { ...headers, cookie },
      payload,
    });
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.payload);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.doesNotMatch(
      response.payload,
      /storage_key|user_id|jejak-media|life_archive|"id":|original_key|thumbnail_key/,
    );
    if (status === 409) assert.equal(response.result.error.code, 'CONFLICT');
    return response.result.data;
  }
  const get = (path) => send('GET', path);
  const patch = (path, data, status) => send('PATCH', path, data, status);
  const album = (name, parent_id = null) => send('POST', '/albums', { name, parent_id }, 201);
  const root = await album('  Liburan  ');
  const child = await album('Bali', root.public_id);
  const leaf = await album('Ubud', child.public_id);
  const other = await album('Bali');
  const rootUrl = '/albums/' + root.public_id;
  const childUrl = '/albums/' + child.public_id;
  const leafUrl = '/albums/' + leaf.public_id;
  const ids = (rows) => rows.map((row) => row.public_id);
  await t.test('Induk, duplikat, siklus, perubahan urutan dan penghapusan kosong', async () => {
    assert.equal(root.name, 'Liburan');
    assert.equal((await get(rootUrl)).child_count, 1);
    assert.deepEqual(ids(await get('/albums?parent_id=' + root.public_id)), [child.public_id]);
    assert.deepEqual(ids(await get('/albums?q=BALI')), [child.public_id, other.public_id]);
    await send('POST', '/albums', { name: ' bali ', parent_id: root.public_id }, 409);
    await patch(childUrl, { parent_id: null }, 409);
    await patch(rootUrl, { name: 'BaLi' }, 409);
    await send('DELETE', rootUrl, undefined, 409);
    const before = await get('/albums');
    await patch(rootUrl, { parent_id: leaf.public_id, position: 0, name: 'Siklus' }, 409);
    await patch(childUrl, { parent_id: child.public_id }, 409);
    assert.deepEqual(await get('/albums'), before);
    const updated = await patch(leafUrl, { parent_id: null, position: 0, name: 'Sawah', tone: 5 });
    assert.equal(updated.public_id, leaf.public_id);
    assert.equal(updated.parent_id, null);
    assert.equal(updated.name, 'Sawah');
    assert.equal(updated.tone, 5);
    assert.equal((await get('/albums?parent_id='))[0].public_id, leaf.public_id);
    await patch(leafUrl, { position: 3 });
    await send('DELETE', leafUrl);
    await send('GET', leafUrl, undefined, 404);
    const rows = await get('/albums');
    assert.deepEqual(
      rows.map((a) => a.position),
      rows.map((_, i) => i),
    );
  });
  await t.test('Transaksi serentak mencegah nama ganda dan perpindahan silang', async () => {
    const attempt = (method, path, payload) =>
      api.inject({
        method,
        url: '/api/v1' + path,
        headers: { ...headers, cookie: first },
        payload,
      });
    const results = await Promise.all(
      ['Laut', ' LAUT '].map((name) => attempt('POST', '/albums', { name })),
    );
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [201, 409]);
    const [x, y] = await Promise.all([album('X'), album('Y')]);
    const moves = await Promise.all(
      [
        [x, y],
        [y, x],
      ].map(([a, b]) => attempt('PATCH', '/albums/' + a.public_id, { parent_id: b.public_id })),
    );
    assert.deepEqual(moves.map((r) => r.statusCode).sort(), [200, 409]);
  });

  const data = {
    name: 'Pagi_100%.png',
    media_asset_id: photo.original.id,
    thumbnail_asset_id: photo.thumbnail.id,
    photo_date: '2024-02-29',
  };
  const one = await send('POST', '/photos', data, 201);
  const two = await send(
    'POST',
    '/photos',
    { ...data, name: 'Awan', photo_date: '2025-03-01', album_id: child.public_id },
    201,
  );
  const url = '/photos/' + one.public_id;
  const both = [one.public_id, two.public_id];
  await t.test(
    'Referensi media, Ruang Tunggu, pencarian literal dan tanggal kalender',
    async () => {
      assert.equal(one.album_id, null);
      assert.equal(one.media_asset_id, photo.original.id);
      assert.equal(one.thumbnail_asset_id, photo.thumbnail.id);
      assert.equal(one.file_date, data.photo_date);
      assert.equal(one.date_source, 'file');
      assert.deepEqual(await get(url), one);
      assert.deepEqual(ids(await get('/photos?inbox=true')), [one.public_id]);
      assert.deepEqual(ids(await get('/photos?q=PAGI_100%25')), [one.public_id]);
      assert.deepEqual(ids(await get('/photos?sort=old')), both);
      assert.deepEqual(ids(await get('/photos?sort=name')), [...both].reverse());
      assert.deepEqual(ids(await get('/photos')), [...both].reverse());
      for (const photo_date of [
        '2023-02-29',
        '2024-11-31',
        '0000-01-01',
        '2024-13-01',
        '2024-02-01T00:00Z',
      ]) {
        await patch(url, { photo_date }, 400);
        await send('POST', '/photos', { ...data, photo_date }, 400);
      }
      assert.deepEqual(await get(url), one);
      await patch(url, { photo_date: '2026-01-03' });
      const changed = await patch(url, { photo_date: '2025-03-02' });
      assert.equal(changed.date_source, 'capture');
      assert.equal(changed.file_date, data.photo_date);
      await patch(url, { photo_date: '2023-01-02', date_source: 'file' }, 409);
      assert.deepEqual(await patch(url, { photo_date: data.photo_date, date_source: 'file' }), one);
      await patch(url, { photo_date: changed.photo_date });
      const timeline = await get('/timeline');
      assert.deepEqual(
        timeline.map((g) => g.month),
        ['2025-03'],
      );
      assert.deepEqual(ids(timeline[0].photos), both);
      await send('POST', '/photos', { ...data, media_asset_id: randomUUID() }, 404);
      await send('POST', '/photos', { ...data, thumbnail_asset_id: cover.original.id }, 400);
      await send('POST', '/photos', { ...data, thumbnail_asset_id: randomUUID() }, 404);
    },
  );

  await t.test('Sampul JPEG, anggota langsung, pemindahan atomik dan reset otomatis', async () => {
    const crop = { cover_x: 10, cover_y: 70, cover_zoom: 2.5 };
    const custom = await patch(rootUrl, { cover_asset_id: cover.cover.id, ...crop });
    assert.equal(custom.cover_asset_id, cover.cover.id);
    assert.equal(custom.photo_count, 0);
    await patch(rootUrl, { cover_asset_id: photo.original.id }, 400);
    await patch(rootUrl, { cover_photo_id: two.public_id }, 409);
    assert.deepEqual(await get(rootUrl), custom);
    await patch(url, { album_id: root.public_id, from_album_id: null });
    await send('DELETE', rootUrl, undefined, 409);
    const selected = await patch(rootUrl, { cover_photo_id: one.public_id, ...crop });
    assert.equal(selected.cover_asset_id, null);
    assert.equal(selected.cover_photo_id, one.public_id);
    assert.equal(selected.first_photo_id, one.public_id);
    assert.equal(selected.cover_zoom, 2.5);
    assert.equal((await patch(rootUrl, { cover_x: 12 })).cover_photo_id, one.public_id);
    await patch(url, { album_id: root.public_id });
    await patch(url, { album_id: null, from_album_id: null }, 409);
    await patch('/photos', { photo_ids: both, album_id: null, from_album_id: root.public_id }, 409);
    await patch('/photos', { photo_ids: [one.public_id, randomUUID()], album_id: null }, 404);
    assert.equal((await get(rootUrl)).cover_x, 12);
    await patch(url, { album_id: child.public_id, from_album_id: root.public_id });
    const reset = await get(rootUrl);
    assert.deepEqual(
      [reset.cover_photo_id, reset.cover_zoom, reset.cover_x, reset.cover_y],
      [null, 1, 50, 50],
    );
    assert.equal((await get(childUrl)).photo_count, 2);
    await send('DELETE', childUrl, undefined, 409);
    await patch('/photos', { photo_ids: both, new_album: { name: 'Bali' } }, 409);
    const moved = await patch('/photos', {
      photo_ids: both,
      new_album: { name: 'Baru', parent_id: root.public_id },
    });
    assert.deepEqual(ids(moved), both);
    assert.equal(moved[0].album_id, moved[1].album_id);
    assert.equal((await get('/albums/' + moved[0].album_id)).photo_count, 2);
    await patch('/photos', { photo_ids: both, album_id: null });
    assert.equal((await get('/photos?inbox=true')).length, 2);
    assert.equal((await get(url)).media_asset_id, one.media_asset_id);
  });

  await t.test(
    'Hanya satu pemindahan bersyarat berhasil dan kegagalan batch membatalkan album baru',
    async () => {
      const moves = await Promise.all(
        [root, child].map((target) =>
          api.inject({
            method: 'PATCH',
            url: '/api/v1' + url,
            headers: { ...headers, cookie: first },
            payload: { album_id: target.public_id, from_album_id: null },
          }),
        ),
      );
      assert.deepEqual(moves.map((r) => r.statusCode).sort(), [200, 409]);
      const winner = moves.find((r) => r.statusCode === 200).result.data;
      assert.deepEqual(await get(url), winner);
      const path = '/albums/' + winner.album_id;
      const before = await patch(path, { cover_photo_id: one.public_id, cover_zoom: 2 });
      // Simulate a rejected photo UPDATE after the new album has been inserted.
      await db.raw(
        'ALTER TABLE life_archive.photos ADD CONSTRAINT reject_gallery_test CHECK (false) NOT VALID',
      );
      try {
        await patch('/photos', { photo_ids: both, new_album: { name: 'Batal' } }, 409);
      } finally {
        await db.raw('ALTER TABLE life_archive.photos DROP CONSTRAINT reject_gallery_test');
      }
      assert.deepEqual(await get('/albums?q=Batal'), []);
      assert.deepEqual(await get(path), before);
      assert.deepEqual(await get(url), winner);
      const cleared = await patch(path, { cover_photo_id: null });
      assert.equal(cleared.cover_zoom, 1);
      assert.equal(cleared.cover_photo_id, null);
      await patch(url, { album_id: null });
    },
  );

  await t.test(
    'Isolasi dua sesi berlaku untuk baca, ubah, hapus dan seluruh referensi',
    async () => {
      const foreign = await send('POST', '/albums', { name: root.name }, 201, second);
      const foreignUrl = '/albums/' + foreign.public_id;
      for (const path of [rootUrl, url]) await send('GET', path, undefined, 404, second);
      await send('DELETE', rootUrl, undefined, 404, second);
      await send('PATCH', rootUrl, { tone: 4 }, 404, second);
      await send('PATCH', url, { album_id: null }, 404, second);
      await send('PATCH', foreignUrl, { cover_asset_id: cover.cover.id }, 404, second);
      await send('PATCH', foreignUrl, { cover_photo_id: one.public_id }, 404, second);
      await send('POST', '/photos', data, 404, second);
      await send(
        'POST',
        '/photos',
        { ...data, thumbnail_asset_id: foreignMedia.thumbnail.id },
        404,
      );
      await send('POST', '/photos', { ...data, media_asset_id: foreignMedia.original.id }, 404);
      await send('POST', '/albums', { name: 'Sub', parent_id: foreign.public_id }, 404);
      await patch(rootUrl, { parent_id: foreign.public_id }, 404);
      await patch(url, { album_id: foreign.public_id }, 404);
      assert.deepEqual(await send('GET', '/timeline', undefined, 200, second), []);
      assert.deepEqual(await send('GET', '/photos', undefined, 200, second), []);
      assert.deepEqual(await send('GET', foreignUrl, undefined, 200, second), foreign);
    },
  );

  await t.test(
    'Contoh Bandung per akun bersifat tetap dan terpisah dari foto pribadi',
    async () => {
      const extra = await send('POST', '/photos', data, 201);
      await send('DELETE', '/photos/' + extra.public_id, undefined, 404, second);
      await send('DELETE', '/photos/' + extra.public_id);
      await send('GET', '/photos/' + extra.public_id, undefined, 404);
      const demo = await send('POST', '/photos/demo');
      await send('DELETE', '/photos/demo1', undefined, 404);
      assert.equal(demo.photo_count, 4);
      assert.deepEqual(await send('POST', '/photos/demo'), demo);
      const samples = await get('/photos?album_id=demoTravel');
      assert.deepEqual(
        samples.map((p) => p.sample),
        [0, 1, 2, 3],
      );
      assert.ok(samples.every((p) => p.is_demo && p.media_asset_id === null));
      assert.equal((await get('/timeline'))[0].photos.length, 2);
      assert.equal((await get('/photos')).length, 2);
      await patch('/photos/demo1', { photo_date: '2024-02-01' }, 409);
      await patch('/photos/demo1', { album_id: null }, 409);
      await patch(url, { album_id: demo.public_id }, 409);
      await send('POST', '/photos', { ...data, album_id: demo.public_id }, 409);
      await send('GET', '/photos/demo1', undefined, 404, second);
      await send('POST', '/photos/demo', undefined, 200, second);
      await patch('/albums/demoTravel', { cover_photo_id: 'demo2' });
      assert.equal(
        (await send('GET', '/albums/demoTravel', undefined, 200, second)).cover_photo_id,
        null,
      );
    },
  );
}
