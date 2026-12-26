import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createServer } from '../src/server/account/server.js';
import { cleanupOrphans } from '../src/server/account/media/cleanup.js';
import { tryLock } from '../src/server/account/media/repository.js';
import { mediaKey } from '../src/server/account/media/storage/keys.js';
import { localStorage } from '../src/server/account/media/storage/local.js';
import { storageConfig } from '../src/server/account/storage/config.js';
import { createPlatform } from '../src/server/account/storage/platform.js';
import { checkGallery } from './gallery.integration.js';
import { checkJourney } from './journey.integration.js';
import { checkJournals } from './journals.integration.js';

export async function checkMedia(t, db, { origin, headers, first, second, alice }) {
  const dir = await mkdtemp(join(tmpdir(), 'jejak-assets-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const storage = localStorage(dir);
  const api = createServer({ db, origin, storage });
  t.after(() => api.stop());
  const base = '/api/v1/media/';
  const payload = await sharp({
    create: { width: 1800, height: 900, channels: 4, background: '#ff000080' },
  })
    .png()
    .toBuffer();
  const post = (kind, cookie = first) =>
    api.inject({
      method: 'POST',
      url: base + kind,
      headers: { ...headers, cookie, 'content-type': 'image/png' },
      payload,
    });
  const get = (id, cookie) => api.inject({ url: base + id, headers: { ...headers, cookie } });
  const rows = () => db('life_archive.media_assets').orderBy('id');
  const assets = [];

  await t.test(
    'Asli, miniatur, sampul JPEG dan alfa stiker hanya dapat dibaca pemilik',
    async () => {
      for (const kind of ['photo', 'cover', 'sticker']) {
        const response = await post(kind);
        assert.equal(response.statusCode, 201);
        assert.doesNotMatch(response.payload, /storage_key|user_id|jejak-media|base64/);
        const images = response.result.data;
        const extra = { photo: ['preview'], cover: ['cover'], sticker: [] };
        assert.deepEqual(
          Object.keys(images).sort(),
          ['original', 'thumbnail', ...extra[kind]].sort(),
        );
        for (const [role, item] of Object.entries(images)) {
          const { id, mime, width, height, byteSize } = item;
          const key = mediaKey(id);
          assets.push(key);
          const row = await rows().where({ storage_key: key }).first();
          assert.equal(row.user_id, alice.id);
          assert.equal(row.mime_type, mime);
          assert.equal(Number(row.byte_size), byteSize);
          assert.deepEqual([row.width, row.height], [width, height]);
          const file = await get(id, first);
          assert.equal(file.statusCode, 200);
          assert.equal(file.headers['cache-control'], 'no-store');
          assert.equal(file.headers['x-content-type-options'], 'nosniff');
          assert.equal(file.headers['content-type'], mime);
          assert.equal(file.rawPayload.length, byteSize);
          assert.equal((await get(id, second)).statusCode, 404);
          assert.equal((await get(id + '?user_id=' + alice.id, second)).statusCode, 400);
          if (role === 'original') assert.deepEqual(file.rawPayload, payload);
          if (role === 'thumbnail') {
            assert.deepEqual([width, height], [360, 180]);
            if (kind === 'sticker') {
              assert.equal(mime, 'image/png');
              assert.equal((await sharp(file.rawPayload).raw().toBuffer())[3], 128);
            } else assert.equal(mime, 'image/jpeg');
          }
          if (role === 'preview') {
            assert.deepEqual([mime, width, height], ['image/webp', 1600, 800]);
            assert.equal((await sharp(file.rawPayload).raw().toBuffer())[3], 128);
          }
          if (role === 'cover') {
            assert.deepEqual([mime, width, height], ['image/jpeg', 1440, 720]);
            assert.equal(row.jpeg_id, row.id);
            await db('life_archive.albums').insert({
              user_id: alice.id,
              public_id: 'cover-test',
              name: 'Test',
              position: 0,
              cover_asset_id: row.id,
            });
          }
        }
      }
      assert.equal(new Set(assets).size, 8);
      assert.equal((await get(randomUUID(), first)).statusCode, 404);
    },
  );

  await t.test(
    'Gagal menulis objek kedua dan gagal INSERT tidak meninggalkan baris atau objek',
    async () => {
      const before = await rows();
      const files = await readdir(dir);
      async function failed() {
        const response = await post('photo');
        assert.equal(response.statusCode, 503);
        assert.doesNotMatch(response.payload, /internal-detail|media_assets|jejak-media/);
        assert.deepEqual(await rows(), before);
        assert.deepEqual(await readdir(dir), files);
      }
      const put = storage.put;
      let writes = 0;
      storage.put = async (...args) => {
        if (++writes === 2) throw new Error('internal-detail');
        return put(...args);
      };
      try {
        await failed();
        assert.equal(writes, 2);
      } finally {
        storage.put = put;
      }
      await db.raw(
        'ALTER TABLE life_archive.media_assets ADD CONSTRAINT reject_test CHECK (false) NOT VALID',
      );
      try {
        await failed();
      } finally {
        await db.raw('ALTER TABLE life_archive.media_assets DROP CONSTRAINT reject_test');
      }
    },
  );

  await t.test(
    'Simulasi dan penghapusan melewati objek terdaftar, baru, asing dan terkunci',
    async () => {
      const old = mediaKey(randomUUID());
      const recent = mediaKey(randomUUID());
      await storage.put(old, payload);
      await writeFile(join(dir, 'foreign'), payload);
      for (const name of await readdir(dir)) await utimes(join(dir, name), 1, 1);
      await storage.put(recent, payload);
      const apply = { apply: true };
      await db.transaction(async (trx) => {
        assert.ok(await tryLock(trx, old));
        assert.equal(await cleanupOrphans(db, storage, apply), 0);
      });
      assert.equal(await cleanupOrphans(db, storage), 1);
      assert.deepEqual(await storage.get(old, payload.length), payload);
      assert.equal(await cleanupOrphans(db, storage, apply), 1);
      await assert.rejects(storage.get(old, payload.length), { code: 'ENOENT' });
      assert.equal(await cleanupOrphans(db, storage, apply), 0);
      assert.equal((await readdir(dir)).length, assets.length + 2);
    },
  );

  await t.test(
    'Konfirmasi COMMIT terputus tetap melindungi berkas yang sudah terdaftar',
    async () => {
      // COMMIT terakhir berhasil, tetapi jawabannya tidak sampai ke server aplikasi.
      const lossy = (lost) =>
        new Proxy(db, {
          get(target, name) {
            if (name !== 'transaction') return target[name];
            return async (...args) => {
              const result = await target.transaction(...args);
              if (lost(++calls)) throw new Error('Konfirmasi terputus');
              return result;
            };
          },
        });
      let calls = 0;
      const config = storageConfig({});
      const service = (client) => createPlatform(client, { storage, config }).media;
      const upload = (client, key) =>
        service(client).upload({ userId: alice.id }, 'photo', payload, 'image/png', { key });
      const saved = () => rows().whereNotIn('storage_key', assets);
      const key = randomUUID();
      // Transaksi kedua mendaftarkan aset. Pemeriksaan ulang menemukan hasilnya.
      const images = await upload(
        lossy((n) => n === 2),
        key,
      );
      assert.equal((await saved()).length, 3);
      // Database juga hilang saat pemeriksaan ulang: hasil belum pasti dan berkas tidak dihapus.
      calls = 0;
      const second = randomUUID();
      await assert.rejects(
        upload(
          lossy((n) => n >= 2),
          second,
        ),
        (error) => error.output.statusCode === 503,
      );
      assert.equal((await saved()).length, 6);
      // Permintaan ulang dengan kunci sama mengembalikan hasil lama tanpa objek baru.
      const files = (await readdir(dir)).length;
      assert.deepEqual(await upload(db, key), images);
      await upload(db, second);
      assert.equal((await saved()).length, 6);
      assert.equal((await readdir(dir)).length, files);
      for (const row of await saved()) {
        const bytes = await storage.get(row.storage_key, Number(row.byte_size));
        assert.equal(bytes.length, Number(row.byte_size));
      }
    },
  );

  await t.test('Album dan foto dengan media unggahan dua akun', async (t) => {
    const photo = await post('photo');
    const cover = await post('cover');
    const foreign = await post('photo', second);
    await checkGallery(t, api, db, {
      headers,
      first,
      second,
      photo: photo.result.data,
      cover: cover.result.data,
      foreign: foreign.result.data,
    });
  });
  await t.test('Perjalanan: revisi, pemilik dan relasi lintas tabel', async () => {
    const photo = (await post('photo')).result.data;
    const foreign = (await post('photo', second)).result.data;
    await checkJourney(api, db, { headers, first, second, photo, foreign });
  });
  await t.test('Jurnal dan stiker melalui sesi Hapi', async (t) => {
    const sticker = (await post('sticker')).result.data;
    const foreign = (await post('sticker', second)).result.data;
    const jpeg = (await post('cover')).result.data.cover.id;
    await checkJournals(t, api, db, { headers, first, second, sticker, foreign, jpeg });
  });
}
