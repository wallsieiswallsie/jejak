import { sampleJourney } from '../src/timeline/sample.js';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { defaultState } from '../src/model/defaults.js';
import { createServer } from '../src/server/account/server.js';
import { recoverImports } from '../src/server/account/migration/media.js';

export async function syntheticArchive() {
  const state = defaultState();
  const image = sharp({ create: { width: 30, height: 20, channels: 4, background: '#40808080' } });
  const data = 'data:image/png;base64,' + (await image.png().toBuffer()).toString('base64');
  const jpeg = 'data:image/jpeg;base64,' + (await image.jpeg().toBuffer()).toString('base64');
  state.albums.unshift({
    id: 'sub',
    name: 'Anak',
    parentId: 'daily',
    coverPhoto: 'p',
    coverZoom: 1.8,
    coverX: 10,
    coverY: 75,
  });
  state.albums[2].coverImage = jpeg;
  state.photos.unshift({
    id: 'p',
    name: 'Foto uji',
    album: 'sub',
    date: '2024-02-29',
    fileDate: '2024-03-01',
    dateSource: 'capture',
    data,
    thumb: jpeg,
  });
  state.photos.push({ id: 'inbox', name: 'Ruang tunggu', album: '', date: '2023-11-12', data });
  Object.assign(state, sampleJourney(['p', 'inbox']));
  state.visits[1] = { ...state.visits[1], journals: ['cerita'] };
  state.stickers = [{ id: 'st', name: 'Stiker uji', data, date: '2023-09-09', archived: true }];
  const item = { page: 1, x: -1.1234, y: 25.75, w: 60, rot: -13.25, group: 'g' };
  state.journals.push({
    id: 'cerita',
    name: 'Kisah uji',
    paper: 'lined',
    pageColor: '#fff',
    cover: '#123456',
    spreads: [
      { id: 'awal', title: 'Awal', items: [] },
      {
        id: 'akhir',
        title: 'Akhir',
        pageOverrides: { 1: { paper: 'dot', color: '#ffeedd' } },
        items: [
          {
            ...item,
            id: 'obj1',
            type: 'customSticker',
            stickerId: 'st',
            opacity: 50,
            hidden: true,
          },
          {
            ...item,
            id: 'obj2',
            type: 'photo',
            photo: 'p',
            frame: 'film',
            caption: 'Foto',
            photoZoom: 123,
            cropX: 12.4,
            flipY: true,
            locked: true,
          },
          { ...item, id: 'obj3', type: 'shape', shape: 'line', color: '#aabbcc', stroke: 4 },
        ],
      },
    ],
  });
  return { ...state, active: 'cerita', spread: 1, leafSide: 1 };
}

export async function checkMigration(t, db) {
  const files = new Map();
  let failPut = false,
    failRemove = false,
    writes = 0,
    failConnection = false;
  const storage = {
    async put(key, bytes) {
      assert.ok(!files.has(key));
      files.set(key, bytes);
      writes++;
      if (failPut && files.size === 2) throw new Error('Respons unggah hilang');
      if (failConnection && files.size === 2) {
        const { rows } = await db.raw(
          `select pg_terminate_backend(pid) as stopped from pg_locks
             where locktype='advisory' and database=(select oid from pg_database where datname=current_database())
               and pid<>pg_backend_pid() and granted and objsubid=1
               and classid::bigint = (hashtextextended(?,0) >> 32 & 4294967295)
               and objid::bigint = (hashtextextended(?,0) & 4294967295)`,
          [key, key],
        );
        assert.equal(rows.length, 1);
        assert.equal(rows[0].stopped, true);
        failConnection = false;
      }
    },
    async get(key) {
      return files.get(key);
    },
    async remove(key) {
      if (failRemove) throw new Error('Penyimpanan terputus');
      files.delete(key);
    },
  };
  const api = createServer({ db, storage, origin: 'https://jejak.example' });
  t.after(() => api.stop());
  const headers = { host: 'jejak.example', 'x-jejak': 'account' };
  const call = (path, auth, payload) =>
    api.inject({
      method: payload ? 'POST' : 'GET',
      url: '/api/v1/' + path,
      headers: { ...headers, ...auth },
      payload,
    });
  async function login(email) {
    const body = { email, password: 'Kata sandi sintetis 123456' };
    assert.equal((await call('auth/register', {}, body)).statusCode, 201);
    const response = await call('auth/login', {}, body);
    return {
      cookie: response.headers['set-cookie'][0].split(';')[0],
      'x-jejak-session': response.result.data.sessionId,
    };
  }
  const a = await login('migrasi-a@example.org');
  const input = { confirmed: true, backup: { version: 4, state: await syntheticArchive() } };
  const post = (payload = input, auth = a) => call('migration', auth, payload);
  async function empty() {
    for (const name of [
      'archive_imports',
      'albums',
      'photos',
      'stickers',
      'journals',
      'journal_spreads',
      'journal_items',
      'media_assets',
      'places',
      'visits',
    ])
      assert.equal(await db('life_archive.' + name).first('id'), undefined, name);
    assert.equal(files.size, 0);
  }
  assert.equal((await call('migration', a)).result.data.available, true);
  assert.equal((await post(input, {})).statusCode, 401);
  assert.equal((await post(input, { cookie: a.cookie })).statusCode, 401);
  assert.equal((await post({ ...input, confirmed: false })).statusCode, 400);
  for (const corrupt of [
    (s) => (s.photos[0].date = '2023-02-29'),
    (s) => (s.albums[0].parentId = 'sub'),
    (s) => (s.journals[1].spreads[1].items[1].photo = 'missing'),
    (s) => (s.stickers = []),
    (s) => (s.journals[1].spreads[1].items[1].frame = 'invalid'),
    (s) => (s.photos[0].data = 'data:image/png;base64,YQ=='),
    (s) => (s.active = 'missing'),
    (s) => (s.visits[0].photos = ['missing']),
  ]) {
    const bad = structuredClone(input);
    corrupt(bad.backup.state);
    assert.equal((await post(bad)).statusCode, 400);
    await empty();
  }
  failPut = true;
  assert.equal((await post()).statusCode, 503);
  await empty();
  failRemove = true;
  assert.equal((await post()).statusCode, 503);
  assert.ok(files.size);
  await db('life_archive.archive_imports').update({ created_at: new Date(0) });
  failRemove = failPut = false;
  await recoverImports(db, storage);
  await empty();

  failConnection = true;
  assert.equal((await post()).statusCode, 503);
  assert.equal(failConnection, false);
  await empty();

  await db.raw(
    "ALTER TABLE life_archive.journal_items ADD CONSTRAINT test_import_failure CHECK (public_id <> 'obj3')",
  );
  assert.equal((await post()).statusCode, 409);
  await db.raw('ALTER TABLE life_archive.journal_items DROP CONSTRAINT test_import_failure');
  await empty();
  const before = writes;
  const pair = await Promise.all([post(), post()]);
  assert.deepEqual(
    pair.map((r) => r.statusCode),
    [200, 200],
  );
  assert.deepEqual(pair.map((r) => r.result.data.repeated).sort(), [false, true]);
  assert.equal(files.size, 6);
  assert.equal(writes - before, 6);
  assert.equal((await post()).result.data.repeated, true);
  const changed = structuredClone(input);
  changed.backup.state.journals[0].name = 'Jangan timpa';
  assert.equal((await post(changed)).statusCode, 409);
  assert.equal(writes - before, 6);
  assert.equal((await call('migration', a)).result.data.available, false);
  assert.equal((await call('albums', a)).result.data[0].cover_photo_id, 'p');
  const photo = (await call('photos/p', a)).result.data;
  assert.equal(photo.album_id, 'sub');
  assert.equal(photo.file_date, '2024-03-01');
  const b = await login('migrasi-b@example.org');
  assert.equal((await call('media/' + photo.media_asset_id, b)).statusCode, 404);
  const legacy = { confirmed: true, backup: { version: 2, state: defaultState() } };
  assert.equal((await post(legacy, b)).statusCode, 200);
  assert.equal((await post(legacy, b)).result.data.repeated, true);
  const c = await login('migrasi-c@example.org');
  assert.equal((await call('albums', c, { name: 'Sudah ada' })).statusCode, 201);
  assert.equal((await post(input, c)).statusCode, 409);
  assert.equal((await call('albums', c)).result.data[0].name, 'Sudah ada');
  assert.equal(writes - before, 6);
}
