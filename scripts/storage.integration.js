import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { mediaKey } from '../src/server/account/media/storage/keys.js';
import { createPlatform } from '../src/server/account/storage/platform.js';
import { connectDrive, image, pay, storageHarness } from './storage-harness.js';

const locations = 'life_archive.media_locations';

test('Google Drive pribadi dan JEJAK Cloud', { timeout: 240000 }, async (t) => {
  const kit = await storageHarness(t);
  const { db, api, google, cloud, clock, account } = kit;
  const { platform } = api.app;
  const read = (user, id) => user.raw('GET', '/media/' + id);
  const places = (user) => db(locations).where({ user_id: user.id }).orderBy('id');
  const files = () => [...google.files.values()];
  const drain = async () => {
    while (await platform.jobs.step());
  };
  // Mempersingkat jeda ulang tanpa mengubah logikanya.
  const due = () => db('life_archive.media_job_items').update({ run_after: new Date(0) });
  const setQuota = (user, size) =>
    db('life_archive.user_subscriptions').where({ user_id: user.id }).update({ cloud_bytes: size });

  await t.test('Koneksi terikat sesi, sekali pakai, PKCE dan token terenkripsi', async () => {
    const user = await account('drive@example.org');
    const other = await account('lain@example.org');
    assert.equal((await user.get('/storage')).needs_choice, true);
    assert.equal(await user.upload('photo', await image(), { status: 422 }), 'STORAGE_REQUIRED');
    const { url } = await user.post('/storage/drive/connect');
    const { code, state, query } = google.consent(url);
    assert.equal(query.get('scope'), 'https://www.googleapis.com/auth/drive.file');
    assert.equal(query.get('access_type'), 'offline');
    assert.equal(query.get('code_challenge_method'), 'S256');
    const complete = (who, body, status) => who.post('/storage/drive/complete', body, status);
    assert.equal(await complete(other, { code, state }, 400), 'OAUTH_STATE');
    assert.equal(await complete(user, { code, state: state + 'x' }, 400), 'OAUTH_STATE');
    const { url: late } = await user.post('/storage/drive/connect');
    await db('life_archive.oauth_states')
      .where({
        state_hash: createHash('sha256').update(google.consent(late).state).digest('hex'),
      })
      .update({ expires_at: new Date(0) });
    assert.equal(
      await complete(
        user,
        google.consent(late).query && { code, state: google.consent(late).state },
        400,
      ),
      'OAUTH_STATE',
    );
    await complete(user, { code, state });
    assert.equal(await complete(user, { code, state }, 400), 'OAUTH_STATE');
    const view = await user.get('/storage');
    assert.deepEqual(
      [view.drive.status, view.drive.account, view.destination, view.needs_choice],
      ['active', 'n•••@example.org', 'google_drive', false],
    );
    const [row] = await db('life_archive.storage_connections').where({ user_id: user.id });
    assert.doesNotMatch(JSON.stringify(row), /segar-|akses-|nara@/);
    assert.doesNotMatch(JSON.stringify(view), /akun-1|refresh|token/);
    assert.deepEqual(await user.get('/storage/drive/space'), { limit: 1e9, usage: 1234 });
    // Halaman callback statis, tertutup, dan tidak memantulkan parameter.
    const page = await api.inject('/api/v1/storage/drive/callback?code=%3Cb%3E&state=rahasia');
    assert.equal(page.statusCode, 200);
    assert.doesNotMatch(page.payload, /rahasia|<b>/);
    assert.match(page.headers['content-security-policy'], /default-src 'none'/);
    // Pengguna tanpa Google tetap dapat memakai akun.
    assert.equal((await other.get('/storage')).drive, null);
  });

  await t.test(
    'Unggahan Drive: folder idempotent, turunan, isolasi akun dan batas izin',
    async () => {
      const user = await account('folder@example.org');
      const other = await account('tetangga@example.org');
      google.state.account = { permissionId: 'akun-folder', emailAddress: 'f@example.org' };
      await connectDrive(user, google);
      google.state.account = { permissionId: 'akun-tetangga', emailAddress: 't@example.org' };
      await connectDrive(other, google);
      const bytes = await image(1800, 900);
      const [images] = await Promise.all([
        user.upload('photo', bytes),
        image(64, 48).then((data) => user.upload('photo', data)),
      ]);
      assert.deepEqual(Object.keys(images).sort(), ['original', 'preview', 'thumbnail']);
      assert.deepEqual((await read(user, images.original.id)).rawPayload, bytes);
      const mine = files().filter((file) => file.owner === 'akun-folder');
      const names = mine.filter((file) => !file.bytes).map((file) => file.name);
      assert.equal(new Set(names).size, names.length, 'folder tidak boleh ganda');
      assert.ok(
        ['JEJAK', 'Photos', 'Thumbnails', 'Previews'].every((name) => names.includes(name)),
      );
      assert.ok(mine.every((file) => file.appProperties));
      await user.photo(images);
      for (const { id } of Object.values(images)) {
        assert.equal((await read(other, id)).statusCode, 404);
        await other.post('/media/' + id + '/url', undefined, 404);
        await other.post('/media/' + id + '/check', undefined, 404);
        await other.post('/media/' + id + '/replace', {}, 404);
        await other.post('/storage/media/trash', { ids: [id] }, 404);
        await other.post('/storage/media/restore', { ids: [id] }, 404);
      }
      const [photo] = await user.get('/photos');
      assert.deepEqual([photo.storage, photo.storage_status], ['google_drive', 'active']);
      assert.equal(photo.preview_asset_id, images.preview.id);
      assert.doesNotMatch(JSON.stringify(photo), /object_key|akun-folder/);
      const { linked_objects, bytes: used } = (await user.get('/storage')).drive;
      assert.equal(linked_objects, 0);
      assert.ok(used > bytes.length);
      // Folder dibuang pengguna: unggahan berikutnya membuat susunan baru, bukan masuk sampah.
      const root = mine.find((file) => file.name === 'JEJAK');
      for (const file of mine) if (!file.bytes) google.files.delete(file.id);
      google.files.delete(root.id);
      const next = await user.upload('photo', await image());
      assert.equal((await read(user, next.original.id)).statusCode, 200);
    },
  );

  await t.test(
    'Token disegarkan sekali, izin dicabut, lalu akun yang sama disambung lagi',
    async () => {
      const user = await account('sambung@example.org');
      google.state.account = { permissionId: 'akun-sambung', emailAddress: 's@example.org' };
      await connectDrive(user, google);
      const images = await user.upload('photo', await image());
      google.access.clear();
      const before = google.state.refreshes;
      const reads = await Promise.all(
        Array.from({ length: 8 }, () => read(user, images.thumbnail.id)),
      );
      assert.ok(reads.every((r) => r.statusCode === 200));
      assert.equal(google.state.refreshes - before, 1);
      google.refresh.clear();
      google.access.clear();
      assert.equal(await user.get('/media/' + images.original.id, 424), 'DRIVE_RECONNECT');
      assert.equal((await user.get('/storage')).drive.status, 'needs_reauth');
      assert.equal((await user.get('/photos')).length, 0);
      google.state.account = { permissionId: 'akun-salah', emailAddress: 'x@example.org' };
      await assert.rejects(connectDrive(user, google), /DRIVE_ACCOUNT_MISMATCH/);
      google.state.scope = 'openid';
      google.state.account = { permissionId: 'akun-sambung', emailAddress: 's@example.org' };
      await assert.rejects(connectDrive(user, google), /DRIVE_SCOPE/);
      google.state.scope = google.scope;
      await connectDrive(user, google);
      assert.equal((await read(user, images.original.id)).statusCode, 200);
      const count = files().length;
      await user.post('/storage/drive/disconnect');
      assert.equal(files().length, count);
      assert.equal(await user.get('/media/' + images.original.id, 424), 'DRIVE_RECONNECT');
      const [row] = await db('life_archive.storage_connections').where({ user_id: user.id });
      assert.equal(row.refresh_token, null);
      assert.equal(await user.upload('photo', await image(), { status: 424 }), 'DRIVE_RECONNECT');
      await connectDrive(user, google);
      assert.equal((await read(user, images.original.id)).statusCode, 200);
    },
  );

  await t.test('Drive penuh, 429, 5xx, berubah, dibuang, hilang dan ditautkan ulang', async () => {
    const user = await account('gangguan@example.org');
    google.state.account = { permissionId: 'akun-ganggu', emailAddress: 'g@example.org' };
    await connectDrive(user, google);
    const upload = /POST \/upload/;
    google.failures.push({ match: upload, status: 403, reason: 'storageQuotaExceeded' });
    assert.equal(await user.upload('photo', await image(), { status: 507 }), 'DRIVE_FULL');
    assert.equal((await places(user)).length, 0);
    google.failures.push(
      { match: upload, status: 429, reason: 'rateLimitExceeded' },
      { match: upload, status: 503 },
    );
    const images = await user.upload('photo', await image(400, 300));
    const photo = await user.photo(images);
    const file = files().find(
      (f) => f.owner === 'akun-ganggu' && f.appProperties?.jejakAsset === images.original.id,
    );
    const state = async () => (await user.post('/media/' + images.original.id + '/check')).state;
    file.name = 'dipindah dan diganti nama.png';
    assert.equal(await state(), 'ok');
    file.trashed = true;
    assert.equal(await state(), 'trashed');
    file.trashed = false;
    const edited = await image(500, 200);
    file.bytes = edited;
    assert.equal(await user.get('/media/' + images.original.id, 424), 'MEDIA_CHANGED');
    assert.equal((await user.get('/photos')).at(0).storage_status, 'changed');
    assert.equal((await user.get('/storage')).problems, 1);
    const thumb = (await read(user, images.thumbnail.id)).rawPayload;
    await user.post('/media/' + images.original.id + '/replace', {});
    assert.deepEqual((await read(user, images.original.id)).rawPayload, edited);
    assert.notDeepEqual((await read(user, images.thumbnail.id)).rawPayload, thumb);
    google.files.delete(file.id);
    assert.equal(await user.get('/media/' + images.original.id, 424), 'MEDIA_MISSING');
    const chosen = google.addFile(await image(90, 60));
    await user.post('/media/' + images.original.id + '/replace', { file_id: chosen });
    const [after] = await user.get('/photos');
    assert.deepEqual(
      [after.public_id, after.media_asset_id, after.linked, after.storage_status],
      [photo.public_id, images.original.id, true, 'active'],
    );
  });

  await t.test('Foto pilihan Picker ditautkan tanpa salinan dan tidak pernah dihapus', async () => {
    const user = await account('tautan@example.org');
    google.state.account = { permissionId: 'akun-tautan', emailAddress: 'p@example.org' };
    await connectDrive(user, google);
    const token = await user.post('/storage/drive/picker-token');
    assert.deepEqual(Object.keys(token).sort(), ['appId', 'key', 'token']);
    const bytes = await image(700, 500);
    const id = google.addFile(bytes);
    const link = (file_id, status = 200) =>
      user.post('/storage/drive/link', { file_id }, status, { 'x-jejak-upload-key': randomUUID() });
    const { name, images } = await link(id);
    assert.equal(name, 'liburan.png');
    const uploaded = files().filter((f) => f.owner === 'akun-tautan' && f.bytes);
    assert.equal(uploaded.length, 3, 'asli milik pengguna ditambah miniatur dan pratinjau');
    assert.deepEqual((await read(user, images.original.id)).rawPayload, bytes);
    assert.equal(
      await link(google.addFile(Buffer.from('%PDF'), 'application/pdf'), 422),
      'FILE_UNSUPPORTED',
    );
    assert.equal(await link(google.addFile(Buffer.from('palsu')), 422), 'FILE_UNSUPPORTED');
    assert.equal(await link('tidakada12345', 424), 'MEDIA_MISSING');
    google.state.account = { permissionId: 'akun-asing', emailAddress: 'z@example.org' };
    assert.equal(await link(google.addFile(bytes), 424), 'MEDIA_MISSING');
    const photo = await user.photo(images);
    await user.remove('/photos/' + photo.public_id);
    await user.post('/storage/media/trash', { ids: [images.original.id] });
    assert.equal(google.files.get(id).trashed, false);
    assert.ok(uploaded.filter((f) => f.id !== id).every((f) => f.trashed));
    await user.post('/storage/media/restore', { ids: [images.original.id] });
    assert.deepEqual((await read(user, images.original.id)).rawPayload, bytes);
  });

  await t.test(
    'Kuota Cloud atomik: batas tepat, lebih satu byte dan unggahan serentak',
    async () => {
      const user = await account('kuota@example.org');
      assert.equal(
        await user.patch('/storage', { destination: 'gcs' }, 403),
        'CLOUD_PLAN_REQUIRED',
      );
      await pay(kit, user, 'plus');
      await user.patch('/storage', { destination: 'gcs' });
      const bytes = await image(300, 200);
      const images = await user.upload('photo', bytes);
      const size = (await user.get('/storage')).cloud.used;
      assert.equal(
        size,
        Object.values(images).reduce((sum, item) => sum + item.byteSize, 0),
      );
      // Berkas yang sama persis berukuran sama, sehingga batas dapat diuji tepat pada byte-nya.
      await setQuota(user, size * 2 - 1);
      const objects = cloud.objects.size;
      assert.equal(await user.upload('photo', bytes, { status: 507 }), 'CLOUD_QUOTA');
      assert.equal(cloud.objects.size, objects);
      await setQuota(user, size * 2);
      cloud.state.delay = 40;
      const send = () =>
        user.raw('POST', '/media/photo', bytes, {
          'content-type': 'image/png',
          'x-jejak-upload-key': randomUUID(),
        });
      const pair = await Promise.all([send(), send()]);
      cloud.state.delay = 0;
      assert.deepEqual(pair.map((r) => r.statusCode).sort(), [201, 507]);
      const view = (await user.get('/storage')).cloud;
      assert.deepEqual([view.used, view.reserved, view.remaining], [size * 2, 0, 0]);
      // Cloud penuh tidak mengalihkan foto ke Drive atau server tanpa pilihan pengguna.
      assert.equal(await user.upload('photo', bytes, { status: 507 }), 'CLOUD_QUOTA');
      assert.equal(kit.storage.files.size, 0);
      // Memakai media yang sama di foto lain tidak menambah pemakaian.
      await user.photo(images);
      await user.photo(images);
      assert.equal((await user.get('/storage')).cloud.used, size * 2);
    },
  );

  await t.test(
    'Gagal pada turunan, jawaban unggah hilang, kunci ulang dan reservasi lewat waktu',
    async () => {
      const user = await account('ulang@example.org');
      await pay(kit, user, 'plus');
      const bytes = await image(320, 200);
      const key = randomUUID();
      const base = cloud.objects.size;
      // SDK mengulang galat 5xx, jadi kegagalan menetap perlu lebih banyak entri daripada percobaan.
      const preview = { match: /POST \/upload/, status: 400 };
      let uploads = 0;
      cloud.failures.push({
        ...preview,
        match: { test: (v) => /POST \/upload/.test(v) && ++uploads === 2 },
      });
      assert.equal(
        await user.upload('photo', bytes, { destination: 'gcs', key, status: 503 }),
        'PROVIDER_DOWN',
      );
      cloud.failures.length = 0;
      assert.equal(cloud.objects.size, base, 'objek yang sempat tertulis dibersihkan');
      assert.equal((await user.get('/storage')).cloud.reserved, 0);
      const images = await user.upload('photo', bytes, { destination: 'gcs', key });
      assert.deepEqual(await user.upload('photo', bytes, { destination: 'gcs', key }), images);
      assert.equal(cloud.objects.size, base + 3);
      const wrong = await user.upload('photo', await image(), {
        destination: 'gcs',
        key,
        status: 422,
      });
      assert.equal(wrong, 'UPLOAD_KEY_REUSED');
      // Unggahan berhasil, POST foto diulang dengan ID yang sama tidak membuat foto ganda.
      const public_id = randomUUID();
      const first = await user.photo(images, { public_id });
      assert.deepEqual(await user.photo(images, { public_id }), first);
      assert.equal((await user.get('/photos')).length, 1);
      // Proses mati sesudah menulis objek: reservasi lewat waktu dilepas dan objeknya dihapus.
      const lost = 'jejak-cloud/v1/' + 'a'.repeat(32) + '/' + randomUUID();
      await platform.providers.put({ provider: 'gcs' }, { key: lost, bytes, mime: 'image/png' });
      const stuck = {
        user_id: user.id,
        public_id: randomUUID(),
        fingerprint: 'x',
        kind: 'photo',
        provider: 'gcs',
        status: 'pending',
        lease: randomUUID(),
        reserved_bytes: 1000,
        objects: JSON.stringify([{ provider: 'gcs', key: lost, asset: randomUUID() }]),
        expires_at: new Date(Date.now() + 60000),
      };
      await db('life_archive.upload_operations').insert(stuck);
      assert.equal((await user.get('/storage')).cloud.reserved, 1000);
      const age = (values) =>
        db.transaction(async (trx) => {
          await trx.raw('SET LOCAL session_replication_role = replica');
          await trx('life_archive.upload_operations')
            .where({ public_id: stuck.public_id })
            .update(values);
        });
      await age({ updated_at: new Date(0) });
      await platform.uploads.recover();
      assert.ok(cloud.objects.has(lost), 'reservasi yang masih berlaku tidak disentuh');
      await age({ updated_at: new Date(0), expires_at: new Date(0) });
      assert.equal((await user.get('/storage')).cloud.reserved, 0);
      await platform.uploads.recover();
      assert.ok(!cloud.objects.has(lost));
      assert.ok(cloud.objects.size === base + 3);
    },
  );

  await t.test('Alamat sementara hanya untuk pemilik objek Cloud', async () => {
    const user = await account('alamat@example.org');
    await pay(kit, user, 'plus');
    google.state.account = { permissionId: 'akun-alamat', emailAddress: 'a@example.org' };
    await connectDrive(user, google);
    const inCloud = await user.upload('photo', await image(), { destination: 'gcs' });
    const inDrive = await user.upload('photo', await image(), { destination: 'google_drive' });
    const { url, expiresAt } = await user.post('/media/' + inCloud.original.id + '/url');
    const params = new URL(url).searchParams;
    assert.equal(params.get('X-Goog-Expires') <= 300, true);
    assert.ok(new Date(expiresAt) - Date.now() <= 300000);
    assert.equal((await user.post('/media/' + inDrive.original.id + '/url')).url, null);
    assert.doesNotMatch(JSON.stringify(await places(user)), /X-Goog/);
  });

  await t.test('Pemindahan mempertahankan ID, memeriksa salinan dan dapat dipulihkan', async () => {
    const user = await account('pindah@example.org');
    google.state.account = { permissionId: 'akun-pindah', emailAddress: 'm@example.org' };
    await connectDrive(user, google);
    const data = await Promise.all([image(200, 100), image(210, 100), image(220, 100)]);
    const photos = [];
    for (const bytes of data) {
      const images = await user.upload('photo', bytes);
      photos.push({ images, row: await user.photo(images) });
    }
    const ids = photos.map(({ row }) => row.public_id);
    const post = (path, body, status) => user.post('/storage/jobs' + path, body, status);
    assert.equal((await post('/preview', { all: true })).allowed, false);
    assert.equal(await post('', { all: true }, 403), 'CLOUD_PLAN_REQUIRED');
    await pay(kit, user, 'plus');
    const summary = await post('/preview', { photos: [ids[0], ids[0]].slice(0, 1) });
    assert.deepEqual([summary.items, summary.objects, summary.fits], [1, 3, true]);
    const all = await post('/preview', { all: true });
    assert.deepEqual([all.items, all.objects], [3, 9]);
    await setQuota(user, all.bytes - 1);
    assert.equal(await post('', { all: true }, 507), 'CLOUD_QUOTA');
    await setQuota(user, all.bytes);
    const job = await post('', { all: true });
    assert.equal((await user.get('/storage')).cloud.reserved, all.bytes);
    assert.equal(await post('', { all: true }, 409), 'JOB_ACTIVE');
    const other = await account('pengintip@example.org');
    await other.post('/storage/jobs/' + job.id + '/cancel', undefined, 404);
    // Jeda melepas reservasi. Melanjutkan memeriksa kuota lagi.
    await post('/' + job.id + '/pause');
    assert.equal((await user.get('/storage')).cloud.reserved, 0);
    assert.equal(await platform.jobs.step(), false);
    await post('/' + job.id + '/resume');

    // Isi rusak di tujuan: lokasi lama tetap dipakai sampai salinan benar-benar cocok.
    const { get } = platform.providers;
    platform.providers.get = async (location) => {
      const bytes = await get(location);
      return location.provider === 'gcs' && !location.id ? Buffer.alloc(bytes.length) : bytes;
    };
    await platform.jobs.step();
    platform.providers.get = get;
    assert.ok((await places(user)).every((row) => row.provider === 'google_drive'));
    assert.ok([...cloud.objects.values()].every((o) => o.name && o.bytes.length));

    // Judul diubah selagi pemindahan berjalan. Dua worker berbagi antrean.
    await user.patch('/photos/' + ids[1], { name: 'Judul baru' });
    await due();
    cloud.state.delay = 10;
    await Promise.all([drain(), drain()]);
    cloud.state.delay = 0;
    let [state] = await user.get('/storage/jobs');
    assert.deepEqual([state.status, state.done, state.old_copies], ['done', 3, 9]);
    const moved = await user.get('/photos?sort=old');
    assert.ok(moved.every((photo) => photo.storage === 'gcs'));
    assert.ok(moved.some((photo) => photo.name === 'Judul baru'));
    for (const [i, { images }] of photos.entries())
      assert.deepEqual((await read(user, images.original.id)).rawPayload, data[i]);
    assert.equal((await user.get('/storage')).cloud.used, all.bytes);
    assert.ok(
      files()
        .filter((f) => f.owner === 'akun-pindah')
        .every((f) => !f.trashed),
    );

    // Pemulihan ke Drive lalu pemindahan ulang satu foto dan pembuangan sumber.
    const back = await post('/' + job.id + '/restore');
    assert.deepEqual(back, { restored: 3, remaining: 0 });
    assert.equal((await user.get('/storage')).cloud.used, 0);
    assert.deepEqual((await read(user, photos[0].images.original.id)).rawPayload, data[0]);
    const again = await post('', { photos: [ids[0]] });
    await drain();
    const old = await post('/' + again.id + '/trash-sources');
    assert.deepEqual(old, { trashed: 3, delayed: 0 });
    assert.equal(files().filter((f) => f.owner === 'akun-pindah' && f.trashed).length, 3);
    assert.deepEqual((await read(user, photos[0].images.original.id)).rawPayload, data[0]);
  });

  await t.test('Worker mati, sumber berubah, koneksi putus dan pembatalan', async () => {
    const user = await account('putus@example.org');
    google.state.account = { permissionId: 'akun-putus', emailAddress: 'u@example.org' };
    await connectDrive(user, google);
    await pay(kit, user, 'plus');
    const photos = [];
    for (let i = 0; i < 2; i++) {
      const images = await user.upload('photo', await image(), { destination: 'google_drive' });
      await user.photo(images);
      photos.push(images);
    }
    const objects = cloud.objects.size;
    const start = () => user.post('/storage/jobs', { all: true });
    const job = await start();
    // Worker pertama mati setelah menulis objek. Lease lewat waktu membuat item diambil lagi.
    const orphan = 'jejak-cloud/v1/' + 'b'.repeat(32) + '/' + randomUUID();
    await platform.providers.put(
      { provider: 'gcs' },
      { key: orphan, bytes: Buffer.from('x'), mime: 'image/png' },
    );
    const [item] = await db('life_archive.media_job_items')
      .where({ user_id: user.id })
      .orderBy('id');
    await db('life_archive.media_job_items')
      .where({ id: item.id })
      .update({
        status: 'working',
        lease: randomUUID(),
        run_after: new Date(0),
        objects: JSON.stringify([{ provider: 'gcs', key: orphan }]),
      });
    const source = files().find((f) => f.appProperties?.jejakAsset === photos[1].original.id);
    const original = source.bytes;
    source.bytes = await image(70, 70);
    await drain();
    assert.ok(!cloud.objects.has(orphan));
    let [state] = await user.get('/storage/jobs');
    assert.deepEqual([state.done, state.failed, state.status], [1, 1, 'done']);
    assert.equal(state.problems[0].code, 'MEDIA_CHANGED');
    assert.equal(cloud.objects.size, objects + 3);
    source.bytes = original;
    await user.post('/media/' + photos[1].original.id + '/check');
    google.refresh.clear();
    google.access.clear();
    await user.post('/storage/jobs/' + job.id + '/retry');
    await drain();
    [state] = await user.get('/storage/jobs');
    assert.deepEqual([state.status, state.problems[0].code], ['paused', 'DRIVE_RECONNECT']);
    await connectDrive(user, google);
    await user.post('/storage/jobs/' + job.id + '/cancel');
    assert.equal((await user.get('/storage/jobs'))[0].status, 'cancelled');
    assert.equal((await user.get('/storage')).cloud.reserved, 0);
    assert.equal(cloud.objects.size, objects + 3);
    assert.equal((await read(user, photos[1].original.id)).statusCode, 200);
    // Foto dari dua provider tetap terbaca berdampingan sesudah login baru.
    const mixed = (await user.get('/photos')).map((photo) => photo.storage).sort();
    assert.deepEqual(mixed, ['gcs', 'google_drive']);
  });

  await t.test(
    'Sampah hanya untuk media tanpa rujukan, dengan masa pulih dan hapus akhir',
    async () => {
      const user = await account('sampah@example.org');
      await pay(kit, user, 'plus');
      const images = await user.upload('photo', await image(), { destination: 'gcs' });
      const photo = await user.photo(images, { name: 'Pantai' });
      const ids = [images.original.id];
      assert.equal(await user.post('/storage/media/trash', { ids }, 409), 'MEDIA_IN_USE');
      await user.remove('/photos/' + photo.public_id);
      const { used } = (await user.get('/storage')).cloud;
      assert.ok(used > 0, 'melepas foto dari arsip tidak menghapus berkas');
      await user.post('/storage/media/trash', { ids });
      assert.equal((await user.get('/storage')).cloud.used, 0);
      const [row] = await user.get('/storage/media?state=trashed');
      assert.deepEqual([row.id, row.name, row.photo_date], [ids[0], 'Pantai', '2026-05-04']);
      assert.equal(await user.get('/media/' + ids[0], 424), 'MEDIA_MISSING');
      const refused = await user.raw('POST', '/photos', {
        name: 'x',
        photo_date: '2026-05-04',
        media_asset_id: ids[0],
      });
      assert.equal(refused.result.error.code, 'MEDIA_RELEASED');
      assert.deepEqual(await platform.library.purge(30, { apply: true }), { found: 0, purged: 0 });
      await user.post('/storage/media/restore', { ids });
      assert.equal((await user.get('/storage')).cloud.used, used);
      await user.post('/storage/media/trash', { ids });
      const count = cloud.objects.size;
      await db(locations)
        .where({ user_id: user.id })
        .update({ trashed_at: new Date(Date.now() - 31 * 86400000) });
      assert.equal((await platform.library.purge(30)).found, 3);
      assert.equal(cloud.objects.size, count);
      assert.equal((await platform.library.purge(30, { apply: true })).purged, 3);
      assert.equal(cloud.objects.size, count - 3);
      assert.equal(await user.post('/storage/media/restore', { ids }, 424), 'MEDIA_MISSING');
    },
  );

  await t.test('Media lokal lama tetap terbaca dan pratinjau dapat dibuat bertahap', async () => {
    const user = await account('lama@example.org');
    const bytes = await image(1700, 850);
    const key = mediaKey(randomUUID());
    kit.storage.files.set(key, bytes);
    await db('life_archive.media_assets').insert({
      user_id: user.id,
      storage_key: key,
      mime_type: 'image/png',
      byte_size: bytes.length,
      width: 1700,
      height: 850,
      role: 'original',
    });
    const id = key.split('/').pop();
    assert.deepEqual((await read(user, id)).rawPayload, bytes);
    await user.photo({ original: { id }, thumbnail: {} }, { thumbnail_asset_id: null });
    assert.equal((await user.get('/photos'))[0].storage, 'server');
    await platform.library.derive({ userId: user.id }, id);
    const [photo] = await user.get('/photos');
    assert.equal((await read(user, photo.preview_asset_id)).statusCode, 200);
    assert.equal((await user.get('/storage')).server.objects, 2);
  });

  await t.test('Halaman foto stabil saat data bertambah dan kursor asing ditolak', async () => {
    const user = await account('halaman@example.org');
    const [asset] = await db('life_archive.media_assets')
      .insert({
        user_id: user.id,
        storage_key: mediaKey(randomUUID()),
        mime_type: 'image/png',
        byte_size: 10,
        role: 'original',
      })
      .returning('id');
    const row = (i, photo_date) => ({
      user_id: user.id,
      public_id: 'foto-' + i,
      name: i % 2 ? 'Gunung ' + i : 'Laut ' + i,
      position: i,
      photo_date,
      media_asset_id: asset.id,
    });
    await db('life_archive.photos').insert(
      Array.from({ length: 25 }, (_, i) =>
        row(i, '2026-01-' + String(1 + (i % 5)).padStart(2, '0')),
      ),
    );
    for (const query of ['sort=new', 'sort=old', 'sort=new&q=laut', 'sort=old&inbox=true']) {
      const whole = await user.get('/photos?' + query);
      const seen = [];
      let cursor;
      do {
        const page = await user.get(
          '/photos?limit=7&' + query + (cursor ? '&cursor=' + cursor : ''),
        );
        assert.equal(page.total, whole.length + (seen.length ? 1 : 0));
        if (!cursor)
          await db('life_archive.photos').insert({
            ...row(99, query.includes('old') ? '2025-01-01' : '2027-01-01'),
            name: 'Laut baru',
          });
        seen.push(...page.items);
        cursor = page.next_cursor;
      } while (cursor);
      await db('life_archive.photos').where({ public_id: 'foto-99', user_id: user.id }).delete();
      assert.deepEqual(
        seen.map((photo) => photo.public_id),
        whole.map((photo) => photo.public_id),
        query,
      );
    }
    const { next_cursor } = await user.get('/photos?limit=2');
    await user.get('/photos?limit=2&sort=old&cursor=' + next_cursor, 400);
    await user.get('/photos?limit=0', 400);
    await user.get('/photos?limit=2&cursor=zzz', 400);
    await user.get('/photos?limit=5&sort=name', 400);
    const some = await user.get('/photos?ids=foto-3,foto-4,tidak-ada');
    assert.equal(some.length, 2);
  });

  await t.test('Layanan yang tidak dikonfigurasi memberi status jujur', async () => {
    const config = { ...kit.config, google: null, gcs: null, midtrans: null, serverUploads: true };
    const plain = createPlatform(db, { storage: kit.storage, config });
    const user = await account('polos@example.org');
    const who = { userId: user.id };
    const { features, needs_choice } = await plain.service.overview(who);
    assert.deepEqual(
      [features.drive, features.cloud, features.payments, needs_choice],
      [false, false, false, false],
    );
    await assert.rejects(plain.connections.begin(who), { data: 'NOT_CONFIGURED' });
    await assert.rejects(plain.billing.checkout(who, 'plus'), { data: 'NOT_CONFIGURED' });
    assert.equal(clock.offset, 0);
  });
});
