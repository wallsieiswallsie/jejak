import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { temporaryDatabase } from './temporary-postgres.js';
import test from 'node:test';
import { exportBackup, importBackup } from '../src/model/backup.js';
import { defaultState } from '../src/model/defaults.js';
import { archiveApi } from '../src/server/api.js';
import localArchive from '../src/database/migrations/20261220134529_create_local_archive.js';
import { sampleJourney } from '../src/timeline/sample.js';
import { serverStore } from '../src/storage/server.js';
import { checkMigration } from './migration.integration.js';

test('PostgreSQL — migrasi, pemulihan v2/v3, konflik dan rollback', async (t) => {
  const db = await temporaryDatabase(t);
  const server = createServer((req, res) => archiveApi(req, res, db)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const fetchLocal = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, options) => fetchLocal(new URL(url, origin), options));
  try {
    assert.ok((await db.migrate.latest())[1].length > 0);
    assert.deepEqual((await db.migrate.latest())[1], []);
    await t.test('Migrasi akun v2/v3, gangguan media, koneksi, rollback dan retry', (t) =>
      checkMigration(t, db),
    );
    const links = await db('pg_constraint')
      .whereRaw("connamespace = 'jejak'::regnamespace")
      .where({ contype: 'f', condeferrable: true, condeferred: true })
      .orderBy('conname')
      .pluck('conname');
    assert.deepEqual(links, [
      'albums_id_cover_photo_fkey',
      'albums_parent_id_fkey',
      'photos_album_id_fkey',
      'visits_place_id_fkey',
    ]);
    await assert.rejects(
      db('jejak.albums').insert({ document: { id: 'a', parentId: 'missing' }, position: 1 }),
      { code: '23503' },
    );
    await assert.rejects(
      db('jejak.journals').insert({ document: { id: 'j', spreads: [] }, position: 1 }),
      { code: '23514' },
    );
    const tab = serverStore();
    const stale = serverStore();
    assert.equal(await tab.read(), null);
    assert.equal(await stale.read(), null);
    const demo = defaultState();
    const v2 = importBackup(JSON.stringify({ version: 2, state: demo }));
    await tab.write(v2);
    await assert.rejects(stale.write(demo), { status: 409 });
    const loaded = await serverStore().read();
    assert.deepEqual(loaded, { ...demo, stickers: [] });
    loaded.photos.push({
      id: 'p',
      album: 'a',
      name: 'Foto',
      date: '2026-01-01',
      data: 'data:image/jpeg;base64,YQ==',
    });
    loaded.albums.unshift({ id: 'a', name: 'Subalbum', parentId: 'travel', coverPhoto: 'p' });
    loaded.stickers.push({ id: 's', name: 'Stiker', data: 'data:image/png;base64,Yg==' });
    loaded.journals[0].spreads[0].items.push({
      id: 'i',
      type: 'customSticker',
      stickerId: 's',
      page: 0,
      x: 5,
      y: 6,
      w: 10,
    });
    Object.assign(loaded, sampleJourney(['p']));
    const restored = importBackup(exportBackup(loaded));
    await tab.write(restored);
    assert.deepEqual(importBackup(exportBackup(await serverStore().read())), restored);
    await assert.rejects(tab.write({ ...restored, photos: [] }), { status: 400 });
    await t.test(
      'Perjalanan: koleksi yang sama dilewati, tempat dan kunjungan diganti bersama',
      async () => {
        const bodies = [];
        const send = globalThis.fetch;
        t.mock.method(globalThis, 'fetch', (url, options) => {
          if (options?.method === 'PUT') bodies.push(JSON.parse(options.body));
          return send(url, options);
        });
        await tab.write(restored);
        assert.ok(['places', 'visits', 'tracks'].every((key) => bodies[0].reuse.includes(key)));
        const [first] = restored.places;
        const moved = {
          ...restored,
          places: [{ ...first, id: 'baru' }],
          visits: [{ ...restored.visits[0], place: 'baru' }],
        };
        await tab.write(moved);
        assert.deepEqual((await serverStore().read()).visits, moved.visits);
        await assert.rejects(tab.write({ ...moved, places: [] }), { status: 400 });
        await tab.write(restored);
        assert.deepEqual(await serverStore().read(), restored);
      },
    );
    await t.test('Adopsi memeriksa riwayat dan mempertahankan data beserta revisinya', async () => {
      await assert.rejects(db.transaction(localArchive.down), /sudah terisi/);
      await assert.rejects(db.transaction(localArchive.up), /tanpa riwayat/);
      // Reproduce the old installer's marker on the disposable cluster only.
      await db.schema.withSchema('jejak').createTable('migrations', (table) => {
        table.text('name').primary();
        table.text('checksum').notNullable();
        table.timestamp('applied_at').notNullable().defaultTo(db.fn.now());
      });
      await assert.rejects(db.transaction(localArchive.up), /tidak cocok/);
      await db('jejak.migrations').insert({
        name: '001_archive.sql',
        checksum: '3082a7a30138814f372f27bfda1ac05ada8bc4e95debcbedd9d7fb6348ae4586',
      });
      const before = await db('jejak.archive').first();
      await db.transaction(localArchive.up);
      await db.transaction(localArchive.down);
      await db.transaction(localArchive.up);
      assert.deepEqual(await db('jejak.archive').first(), before);
      assert.deepEqual(await serverStore().read(), restored);
    });
    await db.raw('ALTER TABLE jejak.stickers ADD CONSTRAINT test_failure CHECK (false) NOT VALID');
    const broken = structuredClone(restored);
    broken.stickers[0].name = 'Gagal';
    broken.journals[0].name = 'Gagal';
    await assert.rejects(tab.write(broken), { status: 503 });
    assert.deepEqual(await serverStore().read(), restored);
    await tab.write(v2);
    assert.deepEqual(await serverStore().read(), { ...demo, stickers: [] });
    assert.equal((await fetch('/api/archive')).status, 403);
    assert.equal(
      (
        await fetch('/api/archive', {
          headers: { 'X-Jejak': 'archive', Origin: 'https://example.org' },
        })
      ).status,
      403,
    );
  } finally {
    server.close();
    await db.destroy();
  }
});
