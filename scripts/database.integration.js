import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { createServer } from '../src/server/account/server.js';
import { temporaryDatabase } from './temporary-postgres.js';
import { checkAuth } from './auth.integration.js';

const files = readdirSync(new URL('../src/database/migrations/', import.meta.url))
  .filter((file) => file.endsWith('.js'))
  .sort();
const schema = 'life_archive';
const tables = [
  'albums',
  'archive_imports',
  'auth_limits',
  'journal_items',
  'journal_spreads',
  'journals',
  'journey_revisions',
  'media_assets',
  'media_job_items',
  'media_jobs',
  'media_locations',
  'oauth_states',
  'payment_events',
  'payment_orders',
  'photos',
  'places',
  'sessions',
  'stickers',
  'storage_connections',
  'storage_folders',
  'storage_plans',
  'storage_preferences',
  'tracks',
  'upload_operations',
  'user_subscriptions',
  'users',
  'visit_journals',
  'visit_photos',
  'visits',
];
// Tanpa ID publik sendiri: tautan kunjungan dan revisi per pemilik.
const links = ['journey_revisions', 'visit_journals', 'visit_photos'];

function run(script) {
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', script, '--', '--env', 'test'], {
    stdio: 'inherit',
    windowsHide: true,
    timeout: 60000,
  });
}

async function history(db) {
  return db.withSchema('public').from('knex_migrations').orderBy('id').pluck('name');
}

async function catalog(db) {
  const info = (view) => db.withSchema('information_schema').from(view);
  const scoped = (view) => info(view).where('table_schema', schema);
  return {
    columns: await scoped('columns')
      .orderBy(['table_name', 'ordinal_position'])
      .select(
        'table_name',
        'column_name',
        'data_type',
        'is_nullable',
        'column_default',
        'generation_expression',
      ),
    keys: await scoped('table_constraints')
      .whereNot('constraint_name', 'like', '%_not_null')
      .orderBy(['table_name', 'constraint_name'])
      .select('table_name', 'constraint_type', 'constraint_name'),
    indexes: await db('pg_indexes')
      .where('schemaname', schema)
      .orderBy('indexname')
      .pluck('indexdef'),
    triggers: await info('triggers')
      .where('trigger_schema', schema)
      .orderBy(['event_object_table', 'trigger_name', 'event_manipulation'])
      .select('event_object_table', 'trigger_name', 'event_manipulation', 'action_statement'),
    functions: await info('routines')
      .where('routine_schema', schema)
      .orderBy('routine_name')
      .pluck('routine_name'),
  };
}

test(
  'Knex pada klaster PostgreSQL sekali pakai',
  { timeout: Number(process.env.JEJAK_TEST_DB_TIMEOUT ?? 300000) },
  async (t) => {
    // No env file or existing database is eligible for the destructive suite.
    const db = await temporaryDatabase(t);
    try {
      await t.test(
        'Konfigurasi test tidak beralih ke database utama dan memverifikasi TLS',
        async () => {
          const { default: configs } = await import('../src/database/knexfile.js');
          const url = process.env.TEST_DATABASE_URL;
          try {
            assert.throws(configs.development.connection, /DATABASE_URL/);
            process.env.DATABASE_URL = url;
            process.env.TEST_DATABASE_URL = '';
            assert.throws(configs.test.connection, /Isi TEST_DATABASE_URL/);
            process.env.TEST_DATABASE_URL = url;
            assert.throws(configs.test.connection, /terpisah/);
            process.env.DATABASE_URL = '';
            process.env.TEST_DATABASE_URL = url + '?sslmode=disable';
            assert.throws(configs.test.connection, /tanpa parameter/);
            process.env.TEST_DATABASE_URL = url;
            process.env.DATABASE_SSL = 'true';
            assert.equal(configs.test.connection().ssl.rejectUnauthorized, true);
          } finally {
            Object.assign(process.env, {
              DATABASE_URL: '',
              TEST_DATABASE_URL: url,
              DATABASE_SSL: 'false',
            });
          }
        },
      );
      const target = new URL(process.env.TEST_DATABASE_URL);
      const server = await db.raw(
        "SELECT current_database() AS name, inet_server_addr() AS host, inet_server_port() AS port, current_setting('server_version') AS version",
      );
      const { name, host, port, version } = server.rows[0];
      assert.equal(name, 'postgres');
      assert.equal(host, '127.0.0.1');
      assert.equal(port, Number(target.port));
      t.diagnostic('PostgreSQL ' + version);
      const schemas = () => db('pg_namespace').where('nspname', schema).first();
      assert.equal(await schemas(), undefined);
      assert.equal(
        await db('pg_tables')
          .whereNotIn('schemaname', ['pg_catalog', 'information_schema'])
          .first(),
        undefined,
      );

      run('migrate:list');
      assert.deepEqual(await history(db), []);
      const api = createServer({ db });
      try {
        assert.equal((await api.inject('/api/v1/ready')).statusCode, 503);
        assert.equal((await api.inject('/api/v1/health')).statusCode, 200);
        run('migrate');
        assert.equal((await api.inject('/api/v1/ready')).statusCode, 200);
      } finally {
        await api.stop();
      }
      run('migrate:list');
      assert.deepEqual(await history(db), files);
      await checkArchive(t, db);
      const initial = await catalog(db);
      assert.deepEqual([...new Set(initial.columns.map((c) => c.table_name))], tables);
      assert.deepEqual(initial.functions, [
        'check_album_path',
        'reset_photo_cover',
        'touch_updated_at',
      ]);
      for (const table of tables.filter((name) => !links.includes(name))) {
        const columns = initial.columns.filter((c) => c.table_name === table);
        assert.ok(columns.some((c) => c.column_name === 'id' && c.data_type === 'integer'));
        for (const key of ['created_at', 'updated_at']) {
          assert.ok(
            columns.some(
              (c) =>
                c.column_name === key &&
                c.data_type === 'timestamp with time zone' &&
                c.column_default &&
                c.is_nullable === 'NO',
            ),
          );
        }
        assert.ok(
          initial.triggers.some(
            (row) => row.event_object_table === table && row.trigger_name === 'touch_updated_at',
          ),
        );
        assert.ok(
          initial.keys.some((k) => k.table_name === table && k.constraint_type === 'PRIMARY KEY'),
        );
      }
      t.diagnostic(`${initial.columns.length} kolom dan ${initial.indexes.length} indeks`);
      run('migrate');
      assert.deepEqual(await history(db), files);
      // Riwayat yang sudah terisi tidak boleh hilang karena rollback.
      const [owner] = await db('life_archive.users')
        .insert({ public_id: 'rollback' })
        .returning('id');
      const row = { user_id: owner.id, public_id: 'p', name: 'Tempat', lat: 0, lon: 0 };
      await checkStorageRollback(db, owner.id);
      assert.deepEqual(await history(db), files.slice(0, -3));
      await db('life_archive.places').insert(row);
      await assert.rejects(db.migrate.down(), /sudah terisi/);
      await db('life_archive.places').delete();
      await db('life_archive.users').where({ id: owner.id }).delete();
      run('migrate:down');
      assert.deepEqual(await history(db), files.slice(0, -4));
      assert.equal(await db.schema.withSchema(schema).hasTable('visits'), false);
      assert.equal(await db.schema.withSchema(schema).hasTable('journey_revisions'), false);
      await db('jejak.places').insert({ document: { id: 'p' }, position: 1 });
      await assert.rejects(db.migrate.down(), /sudah terisi/);
      await db('jejak.places').delete();
      run('migrate:down');
      assert.equal(await db.schema.withSchema('jejak').hasTable('visits'), false);
      assert.equal(await db.schema.withSchema('jejak').hasTable('archive'), true);
      run('migrate:down');
      assert.deepEqual(await history(db), files.slice(0, -6));
      assert.equal(await db.schema.withSchema(schema).hasTable('archive_imports'), false);
      run('migrate:down');
      for (const table of ['journals', 'stickers']) {
        assert.equal(await db.schema.withSchema(schema).hasColumn(table, 'revision'), false);
      }
      const stickers = await db('life_archive.stickers').orderBy('id');
      assert.ok(stickers.length);
      run('migrate:up');
      assert.deepEqual(
        await db('life_archive.stickers').orderBy('id'),
        stickers.map((row) => ({ ...row, revision: 1 })),
      );
      run('migrate:down');
      run('migrate:down');
      assert.deepEqual(await history(db), files.slice(0, -8));
      assert.equal(await db.schema.withSchema(schema).hasColumn('users', 'email'), false);
      assert.equal(await db.schema.withSchema(schema).hasTable('sessions'), false);
      assert.equal(await db.schema.withSchema(schema).hasTable('auth_limits'), false);
      const beforeAuth = await catalog(db);
      const legacy = await db('life_archive.users').orderBy('id');
      run('migrate:down');
      assert.equal(await db.schema.withSchema('jejak').hasTable('archive'), false);
      assert.deepEqual(await catalog(db), beforeAuth);
      run('migrate:down');
      assert.equal(
        await db('pg_tables').where({ schemaname: schema, tablename: 'journal_items' }).first(),
        undefined,
      );
      run('migrate:up');
      assert.deepEqual(await catalog(db), beforeAuth);
      run('migrate:up');
      run('migrate:up');
      assert.deepEqual(
        await db('life_archive.users').orderBy('id'),
        legacy.map((row) => ({ ...row, email: null, password_hash: null })),
      );
      for (let i = 0; i < 7; i++) run('migrate:up');
      assert.deepEqual(await history(db), files);
      assert.equal(await db.schema.withSchema('jejak').hasTable('archive'), true);
      run('migrate:rollback');
      assert.deepEqual(await history(db), files.slice(0, -1));
      run('migrate');
      assert.deepEqual(await catalog(db), initial);
      run('migrate:rollback:all');
      assert.equal(await schemas(), undefined);
      assert.equal(await db('pg_namespace').where({ nspname: 'jejak' }).first(), undefined);
      assert.deepEqual(await history(db), []);
      run('migrate');
      run('migrate:list');
      assert.deepEqual(await history(db), files);
      assert.deepEqual(await catalog(db), initial);
      run('seed');
      await t.test('Autentikasi dan kepemilikan pada Hapi', (t) => checkAuth(t, db));
    } finally {
      await db.destroy();
    }
  },
);

// Setiap langkah turun menolak bila masih ada data yang tidak dapat dipulihkan tanpanya.
async function checkStorageRollback(db, user_id) {
  const refuse = async (table, row, message) => {
    const [saved] = await db('life_archive.' + table)
      .insert(row)
      .returning('id');
    await assert.rejects(db.migrate.down(), message);
    return () =>
      db('life_archive.' + table)
        .where({ id: saved.id })
        .delete();
  };
  const uuid = '7b0e64d2-9a3f-4c59-8f0f-0c2f6c1d9a10';
  const later = new Date(Date.now() + 60000);
  const operation = await refuse(
    'upload_operations',
    {
      user_id,
      public_id: uuid,
      fingerprint: 'x',
      kind: 'photo',
      provider: 'gcs',
      status: 'pending',
      lease: uuid,
      reserved_bytes: 1,
      objects: '[]',
      expires_at: later,
    },
    /belum direkonsiliasi/,
  );
  await operation();
  const job = await refuse(
    'media_jobs',
    { user_id, public_id: uuid, status: 'paused', source: 'google_drive', target: 'gcs' },
    /masih ada pemindahan/i,
  );
  await job();
  run('migrate:down');

  await db('life_archive.storage_plans').insert({
    code: 'uji',
    name: 'Uji',
    price_idr: 1000,
    cloud_bytes: 1000,
    position: 9,
  });
  const order = await refuse(
    'payment_orders',
    {
      user_id,
      order_id: 'uji-1',
      plan_code: 'uji',
      plan_name: 'Uji',
      amount_idr: 1000,
      cloud_bytes: 1000,
      gateway: 'midtrans',
      environment: 'sandbox',
      status: 'expired',
      expires_at: later,
    },
    /Riwayat pembayaran/,
  );
  await order();
  run('migrate:down');

  const connection = {
    user_id,
    public_id: uuid,
    provider: 'google_drive',
    account_id: 'akun',
    status: 'disconnected',
  };
  const [{ id: connection_id }] = await db('life_archive.storage_connections')
    .insert(connection)
    .returning('id');
  await assert.rejects(db.migrate.down(), /Koneksi penyimpanan/);
  const assets = await db('life_archive.media_assets')
    .insert({ user_id, storage_key: 'aset-uji', mime_type: 'image/png', byte_size: 5 })
    .returning('id');
  const place = {
    user_id,
    asset_id: assets[0].id,
    provider: 'google_drive',
    connection_id,
    object_key: 'berkas',
    mime_type: 'image/png',
    byte_size: 5,
    status: 'active',
  };
  const location = await refuse('media_locations', place, /masih direferensikan/);
  const invalid = (row, code) =>
    assert.rejects(db('life_archive.media_locations').insert({ ...place, ...row }), { code });
  await invalid({ object_key: 'kedua' }, '23505');
  await invalid({ status: 'retired', connection_id: null }, '23514');
  await invalid({ status: 'retired', provider: 'gcs' }, '23514');
  await invalid({ status: 'trashed', origin: 'linked' }, '23514');
  const [{ id: stranger }] = await db('life_archive.users')
    .insert({ public_id: 'orang-lain' })
    .returning('id');
  // Kunci gabungan menolak aset maupun koneksi milik akun lain.
  await invalid({ status: 'retired', user_id: stranger, object_key: 'asing' }, '23503');
  await location();
  await db('life_archive.storage_connections').delete();
  run('migrate:down');

  // Naik lagi dari basis data berisi foto lama: peran aset diisi dari hubungan yang ada.
  const asset = async (key, mime_type = 'image/jpeg') =>
    (
      await db('life_archive.media_assets')
        .insert({ user_id, storage_key: key, mime_type, byte_size: 9 })
        .returning('id')
    )[0].id;
  const [a, b, thumb, cover, loose] = [
    await asset('a'),
    await asset('b'),
    await asset('thumb'),
    await asset('cover'),
    await asset('loose'),
  ];
  const photo = { user_id, name: 'F', photo_date: '2024-02-29', thumbnail_asset_id: thumb };
  await db('life_archive.photos').insert([
    { ...photo, public_id: 'a', position: 0, media_asset_id: a },
    { ...photo, public_id: 'b', position: 1, media_asset_id: b },
  ]);
  await db('life_archive.albums').insert({
    user_id,
    public_id: 'a',
    name: 'A',
    position: 0,
    cover_asset_id: cover,
  });
  run('migrate:up');
  const roles = await db('life_archive.media_assets')
    .whereIn('id', [a, b, thumb, cover, loose])
    .orderBy('id')
    .select('role', 'original_id');
  assert.deepEqual(roles, [
    { role: 'original', original_id: null },
    { role: 'original', original_id: null },
    { role: 'thumbnail', original_id: a },
    { role: 'cover', original_id: null },
    { role: null, original_id: null },
  ]);
  assert.equal(await db('life_archive.media_locations').first(), undefined);
  run('migrate:down');
  for (const table of ['albums', 'photos', 'media_assets'])
    await db('life_archive.' + table)
      .where({ user_id })
      .delete();
  await db('life_archive.users').where({ id: stranger }).delete();
}

async function checkArchive(t, db) {
  const from = (name, client = db) => client.withSchema(schema).from(name);
  const insert = async (name, row) => (await from(name).insert(row).returning('*'))[0];
  const byId = (name, id) => from(name).where({ id });
  const invalid = (query, code = '23514') => assert.rejects(async () => await query, { code });

  const { id: user_id } = await insert('users', { public_id: 'owner' });
  const { id: other } = await insert('users', { public_id: 'other' });
  const asset = (owner, key, mime_type = 'image/jpeg') =>
    insert('media_assets', { user_id: owner, storage_key: key, mime_type });
  const jpeg = await asset(user_id, 'original');
  const png = await asset(user_id, 'drawing', 'image/png');
  const foreign = await asset(other, 'foreign');
  const base = { user_id, public_id: 'legacy-a', name: 'A', position: 0 };
  const journal = await insert('journals', base);
  const spreadData = { user_id, journal_id: journal.id, public_id: 'spread', position: 0 };
  const spread = await insert('journal_spreads', spreadData);
  const second = await insert('journal_spreads', {
    ...spreadData,
    public_id: 'spread-b',
    position: 1,
  });
  const album = await insert('albums', base);
  const child = await insert('albums', {
    ...base,
    parent_id: album.id,
    public_id: 'child',
    name: 'B',
    position: 1,
  });
  const leaf = await insert('albums', {
    ...base,
    parent_id: child.id,
    public_id: 'leaf',
    name: 'C',
    position: 2,
  });
  const theirs = await insert('albums', { ...base, user_id: other });
  const photoData = { ...base, photo_date: '2024-02-29', media_asset_id: jpeg.id };
  const photo = await insert('photos', { ...photoData, album_id: album.id });
  const inbox = await insert('photos', { ...photoData, public_id: 'waiting', position: 1 });
  const otherPhoto = await insert('photos', {
    ...photoData,
    user_id: other,
    media_asset_id: foreign.id,
    album_id: theirs.id,
  });
  const sticker = await insert('stickers', { ...base, media_asset_id: png.id });
  const otherSticker = await insert('stickers', {
    ...base,
    user_id: other,
    media_asset_id: foreign.id,
  });
  const item = {
    user_id,
    public_id: 'item',
    spread_id: spread.id,
    page: 0,
    layer: 0,
    x: -0.125,
    y: 12.75,
    width: 31.375,
    item_type: 'photo',
    photo_id: photo.id,
  };

  await t.test('Pemilik, jurnal, album bertingkat, tanggal kalender dan Ruang Tunggu', async () => {
    assert.equal(leaf.parent_id, child.id);
    assert.equal(inbox.album_id, null);
    assert.equal(photo.photo_date, '2024-02-29');
    assert.equal(journal.paper, 'plain');
    assert.equal(spread.journal_id, journal.id);
    assert.equal(
      (
        await insert('photos', {
          ...base,
          public_id: 'demo',
          position: 2,
          sample: 0,
          photo_date: photo.photo_date,
        })
      ).sample,
      0,
    );
    await invalid(byId('photos', photo.id).update({ media_asset_id: null }));
    await invalid(byId('media_assets', jpeg.id).update({ byte_size: -1 }));
    await invalid(asset(other, 'original'), '23505');
  });

  await t.test('Tujuh tipe item, satu foto pada dua spread dan ID lokal', async () => {
    const saved = await insert('journal_items', item);
    assert.equal(saved.width, item.width);
    assert.equal(saved.x, item.x);
    await insert('journal_items', { ...item, spread_id: second.id, page: 1 });
    assert.equal((await from('journal_items').where('photo_id', photo.id)).length, 2);
    for (const [index, item_type] of [
      'text',
      'label',
      'tape',
      'sticker',
      'shape',
      'customSticker',
    ].entries()) {
      await insert('journal_items', {
        ...item,
        item_type,
        public_id: item_type,
        layer: index + 1,
        photo_id: null,
        sticker_id: item_type === 'customSticker' ? sticker.id : null,
        style: { color: '#abc' },
      });
    }
    await byId('stickers', sticker.id).update({ archived: true });
    await invalid(byId('stickers', sticker.id).delete(), '23503');
    await invalid(byId('photos', photo.id).delete(), '23503');
    await invalid(byId('media_assets', jpeg.id).delete(), '23503');
  });

  await t.test('Referensi invalid dan kepemilikan lintas pengguna ditolak', async () => {
    for (const [name, id, changes] of [
      ['photos', photo.id, { album_id: -1 }],
      ['photos', photo.id, { album_id: theirs.id }],
      ['albums', album.id, { parent_id: theirs.id }],
      ['albums', album.id, { cover_asset_id: foreign.id }],
      ['photos', photo.id, { media_asset_id: foreign.id }],
      ['photos', photo.id, { thumbnail_asset_id: foreign.id }],
      ['stickers', sticker.id, { media_asset_id: foreign.id }],
      ['journal_spreads', spread.id, { user_id: other }],
    ])
      await invalid(byId(name, id).update(changes), '23503');
    for (const changes of [
      { photo_id: otherPhoto.id },
      { user_id: other, photo_id: otherPhoto.id },
      { item_type: 'customSticker', photo_id: null, sticker_id: otherSticker.id },
    ])
      await invalid(
        insert('journal_items', { ...item, public_id: 'bad', layer: 7, ...changes }),
        '23503',
      );
  });

  await t.test('Jenis, halaman, geometri, JSONB dan tautan item', async () => {
    for (const changes of [
      { item_type: 'video', photo_id: null },
      { page: 2 },
      { page: -1 },
      { x: NaN },
      { width: Infinity },
      { photo_id: null },
      { item_type: 'text' },
      { item_type: 'customSticker', photo_id: null },
      { sticker_id: sticker.id },
      { style: '[]' },
      { layer: -1 },
    ])
      await invalid(insert('journal_items', { ...item, public_id: 'bad', layer: 7, ...changes }));
    await invalid(byId('journal_spreads', spread.id).update({ page_overrides: { 2: {} } }));
  });

  await t.test('ID dan urutan unik per induk, tukar posisi secara atomik', async () => {
    await invalid(insert('albums', { ...base, position: 3 }), '23505');
    await invalid(insert('journal_items', { ...item, layer: 7 }), '23505');
    await invalid(insert('journal_spreads', { ...spreadData, position: 2 }), '23505');
    await invalid(byId('journal_spreads', second.id).update({ position: 0 }), '23505');
    await db.transaction(async (trx) => {
      await from('journal_spreads', trx).where({ id: second.id }).update({ position: 0 });
      await from('journal_spreads', trx).where({ id: spread.id }).update({ position: 1 });
    });
    assert.deepEqual(await from('journal_spreads').orderBy('position').pluck('id'), [
      second.id,
      spread.id,
    ]);
  });

  await t.test('Hierarki, rentang tampilan dan perlindungan album berisi', async () => {
    for (const fields of [
      { parent_id: album.id },
      { parent_id: leaf.id },
      { tone: -1 },
      { tone: 6 },
      { cover_zoom: 0.99 },
      { cover_zoom: 2.51 },
      { cover_x: -1 },
      { cover_y: 101 },
    ])
      await invalid(byId('albums', album.id).update(fields));
    await invalid(byId('albums', album.id).delete(), '23503');
    await invalid(byId('albums', child.id).delete(), '23503');
  });

  await t.test('Sampul JPEG, kepemilikan, keanggotaan langsung dan perpindahan foto', async () => {
    const update = (fields) => byId('albums', album.id).update(fields);
    for (const fields of [
      { cover_photo_id: otherPhoto.id },
      { cover_photo_id: inbox.id },
      { cover_asset_id: png.id },
    ])
      await invalid(update(fields), '23503');
    await invalid(byId('albums', child.id).update({ cover_photo_id: photo.id }), '23503');
    await update({ cover_asset_id: jpeg.id });
    await invalid(update({ cover_photo_id: photo.id }));
    await invalid(byId('media_assets', jpeg.id).update({ mime_type: 'image/png' }), '23503');
    await update({
      cover_asset_id: null,
      cover_photo_id: photo.id,
      cover_zoom: 2.5,
      cover_x: 0,
      cover_y: 100,
    });
    await byId('photos', photo.id).update({ album_id: child.id });
    const moved = await byId('albums', album.id).first();
    assert.deepEqual(
      [moved.cover_photo_id, moved.cover_zoom, moved.cover_x, moved.cover_y],
      [null, 1, 50, 50],
    );
    assert.equal((await byId('photos', photo.id).first()).media_asset_id, jpeg.id);
    assert.ok(moved.updated_at > album.updated_at);
  });

  await t.test('Dua pemindahan serentak tidak membentuk siklus', async () => {
    const a = await insert('albums', { ...base, name: 'X', public_id: 'x', position: 3 });
    const b = await insert('albums', { ...base, name: 'Y', public_id: 'y', position: 4 });
    const results = await Promise.allSettled([
      byId('albums', a.id).update({ parent_id: b.id }),
      byId('albums', b.id).update({ parent_id: a.id }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.ok(
      ['23514', '40P01'].includes(results.find((r) => r.status === 'rejected').reason.code),
    );
  });

  await t.test('Menghapus item dan jurnal mempertahankan sumber media', async () => {
    await from('journal_items').where({ spread_id: spread.id }).delete();
    assert.ok(await byId('photos', photo.id).first());
    assert.ok(await byId('stickers', sticker.id).first());
    await byId('journals', journal.id).delete();
    assert.equal(await from('journal_spreads').first(), undefined);
    assert.equal(await from('journal_items').first(), undefined);
    await byId('albums', child.id).update({ cover_photo_id: photo.id });
    await byId('photos', photo.id).delete();
    assert.equal((await byId('albums', child.id).first()).cover_photo_id, null);
    assert.ok(await byId('media_assets', jpeg.id).first());
  });
}
