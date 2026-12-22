import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createServer } from '../src/server/account/server.js';
import { photoCreate } from '../src/server/account/photos/validation.js';

test('Semua rute koleksi mewajibkan login dan header aplikasi untuk menulis', async (t) => {
  const server = createServer({ db: {}, origin: '' });
  t.after(() => server.stop());
  for (const [path, methods] of [
    ['/albums', ['GET', 'POST']],
    ['/albums/travel', ['GET', 'PATCH', 'DELETE']],
    ['/photos', ['GET', 'POST', 'PATCH']],
    ['/photos/demo1', ['GET', 'PATCH']],
    ['/photos/demo', ['POST']],
    ['/timeline', ['GET']],
  ]) {
    const url = '/api/v1' + path;
    for (const method of methods) {
      const denied = await server.inject({ method, url, headers: { 'x-jejak': 'account' } });
      assert.equal(denied.statusCode, 401);
      if (method !== 'GET') assert.equal((await server.inject({ method, url })).statusCode, 403);
    }
  }
});

test('Lewati akses database untuk parameter, referensi dan bidang yang tidak sah', async (t) => {
  const server = createServer({ db: {}, origin: '' });
  t.after(() => server.stop());
  async function invalid(method, path, payload) {
    const response = await server.inject({
      method,
      url: '/api/v1' + path,
      payload,
      headers: { 'x-jejak': 'account' },
      auth: { strategy: 'session', credentials: { userId: 1 } },
    });
    assert.equal(response.statusCode, 400, method + ' ' + path + ' ' + JSON.stringify(payload));
    assert.equal(response.result.error.code, 'BAD_REQUEST');
  }
  for (const path of [
    '/albums?user_id=2',
    '/albums?sort=id',
    '/photos?sort=desc',
    '/photos?q=a&q=b',
    '/photos?album_id=x&inbox=true',
    '/timeline?album_id=demoTravel',
    '/photos/demo1?user_id=2',
  ])
    await invalid('GET', path);
  for (const input of [
    {},
    { name: ' ' },
    { name: 'a'.repeat(91) },
    { name: 'a', tone: 6 },
    { name: 'a', parent_id: 1 },
    { name: 'a', public_id: 'a' },
  ])
    await invalid('POST', '/albums', input);
  for (const input of [
    {},
    { tone: null },
    { tone: 1.1 },
    { position: -1 },
    { user_id: 2 },
    { cover_zoom: 0.99 },
    { cover_zoom: 2.51 },
    { cover_x: 101 },
    { cover_y: '0' },
    { cover_photo_id: 'p', cover_asset_id: randomUUID() },
    { cover_asset_id: 123 },
  ])
    await invalid('PATCH', '/albums/a', input);
  const photo = { name: 'Foto', media_asset_id: randomUUID(), photo_date: '2000-02-29' };
  assert.equal(photoCreate(photo).file_date, photo.photo_date);
  for (const input of [
    { sample: 0 },
    { user_id: 1 },
    { media_asset_id: 23 },
    { storage_key: 'x' },
    { file_date: '1900-02-29' },
    { date_source: 'exif' },
    { photo_date: '2024-2-1' },
    { file_date: '2001-01-01' },
    { thumbnail_asset_id: photo.media_asset_id },
  ])
    await invalid('POST', '/photos', { ...photo, ...input });
  for (const input of [
    {},
    { from_album_id: null },
    { photo_date: null },
    { album_id: '' },
    { media_asset_id: randomUUID() },
    { photo_date: '2024-04-31' },
  ])
    await invalid('PATCH', '/photos/p', input);
  for (const input of [
    { photo_ids: [] },
    { photo_ids: ['x', 'x'] },
    { photo_ids: [1] },
    { photo_ids: ['x'], new_album: { name: 'A' } },
  ])
    await invalid('PATCH', '/photos', { ...input, album_id: null });
  await invalid('POST', '/photos/demo', { sample: 42 });
});
