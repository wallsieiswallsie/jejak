import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deriveMissing,
  identifyLegacy,
  reconcileCloud,
} from '../src/server/account/storage/maintenance.js';
import { seedGallery } from './seed-gallery.js';
import { image, memoryStorage, pay, storageHarness } from './storage-harness.js';
import { createProviders } from '../src/server/account/storage/providers.js';

test('Pemeliharaan penyimpanan', { timeout: 120000 }, async (t) => {
  const kit = await storageHarness(t, { env: { JEJAK_SERVER_UPLOADS: 'true' } });
  const { db, storage, cloud, account, api } = kit;
  const { platform } = api.app;
  const locations = () => db('life_archive.media_locations');

  await t.test('Letak media lama dicatat hanya setelah terbukti ada', async () => {
    const user = await account('lama@example.org');
    const { photos } = await seedGallery(db, storage, user.id, 12);
    const keys = await db('life_archive.media_assets')
      .where({ user_id: user.id })
      .orderBy('id')
      .pluck('storage_key');
    storage.files.delete(keys[1]);
    storage.files.set(keys[3], Buffer.from('ukuran berbeda'));
    const other = { ...memoryStorage(), provider: 's3' };
    other.files.set(keys[5], storage.files.get(keys[5]));
    const providers = createProviders({ server: storage, others: { s3: other } });
    const dry = await identifyLegacy(db, providers, { provider: 'local' });
    assert.deepEqual(
      [dry.found, dry.missing, dry.mismatched, dry.ambiguous, dry.broken, dry.recorded],
      [21, 1, 1, 1, 0, 0],
    );
    assert.ok(dry.sampled > 0);
    assert.equal(Number((await locations().count('* as n').first()).n), 0);
    const done = await identifyLegacy(db, providers, { provider: 'local', apply: true });
    assert.equal(done.recorded, 21);
    assert.equal(
      (await identifyLegacy(db, providers, { provider: 'local', apply: true })).recorded,
      0,
    );
    const rows = await locations().where({ user_id: user.id });
    assert.ok(rows.every((row) => row.provider === 'local' && row.status === 'active'));
    const first = await user.get('/photos/' + photos[0].public_id);
    assert.equal((await user.raw('GET', '/media/' + first.media_asset_id)).statusCode, 200);
  });

  await t.test('Pratinjau lama dibuat bertahap dan aman diulang', async () => {
    const user = await account('turunan@example.org');
    await seedGallery(db, storage, user.id, 3);
    const options = { limit: 2, user: user.session.userId };
    const dry = await deriveMissing(db, platform.library, options);
    assert.deepEqual([dry.waiting, dry.created], [3, 0]);
    const once = await deriveMissing(db, platform.library, { ...options, apply: true });
    assert.deepEqual([once.created, once.failed], [2, {}]);
    const twice = await deriveMissing(db, platform.library, { ...options, apply: true });
    assert.deepEqual([twice.waiting, twice.created], [1, 1]);
    const { items } = await user.get('/photos?limit=30');
    assert.ok(items.every((photo) => photo.preview_asset_id));
  });

  await t.test('Bucket Cloud dicocokkan tanpa menghapus yang masih dicatat', async () => {
    const user = await account('cocok@example.org');
    await pay(kit, user, 'plus');
    await user.photo(await user.upload('photo', await image(), { destination: 'gcs' }));
    const ok = await reconcileCloud(db, platform.providers);
    assert.deepEqual([ok.objects, ok.missing, ok.orphans], [3, 0, 0]);
    assert.equal(ok.recordedBytes, ok.storedBytes);
    assert.equal(ok.recordedBytes, (await user.get('/storage')).cloud.used);
    const [sample] = cloud.objects.values();
    const stray = sample.name.replace(/[^/]+$/, crypto.randomUUID());
    cloud.objects.set(stray, { ...sample, name: stray, created: new Date(0) });
    const fresh = sample.name.replace(/[^/]+$/, crypto.randomUUID());
    cloud.objects.set(fresh, { ...sample, name: fresh, created: new Date() });
    const dry = await reconcileCloud(db, platform.providers);
    assert.deepEqual([dry.orphans, dry.recent, dry.removed], [1, 1, 0]);
    const applied = await reconcileCloud(db, platform.providers, { applyOrphans: true });
    assert.equal(applied.removed, 1);
    assert.deepEqual([cloud.objects.has(stray), cloud.objects.has(fresh)], [false, true]);
    cloud.objects.delete(sample.name);
    assert.equal((await reconcileCloud(db, platform.providers)).missing, 1);
  });
});
