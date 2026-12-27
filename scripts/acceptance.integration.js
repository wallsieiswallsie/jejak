import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import { readBackup } from '../src/model/backup.js';
import { compile } from './compile.js';
import { storageHarness } from './storage-harness.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const password = 'Kata sandi uji sintetis 123';
const locations = 'life_archive.media_locations';

const picture = async (name, background, size = [2400, 1600]) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await sharp({
    create: { width: size[0], height: size[1], channels: 3, background },
  })
    .jpeg()
    .toBuffer(),
});

test('Alur penyimpanan di browser', { timeout: 240000 }, async (t) => {
  const kit = await storageHarness(t, {
    server: { origin: '', html: compile({ account: true }) },
  });
  const { db, api, google, cloud, midtrans } = kit;
  await api.start();
  const base = api.info.uri;
  const { platform } = api.app;
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    // Jendela baru pun tidak dapat mencapai layanan sungguhan.
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-proxy-server'],
  });
  t.after(() => browser.close());
  const shots = process.env.JEJAK_TEST_SHOTS;
  const errors = [];

  // Layar izin Google dan halaman bayar diganti tiruan. Selain itu tidak ada asal luar yang boleh dibuka.
  async function open(viewport = { width: 1440, height: 900 }) {
    const context = await browser.newContext({ viewport });
    context.setDefaultTimeout(8000);
    const outside = [];
    await context.route(/^https:/, async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'accounts.google.com') {
        const { code, state } = google.consent(url.href);
        const target =
          base + '/api/v1/storage/drive/callback?' + new URLSearchParams({ code, state });
        return route.fulfill({
          contentType: 'text/html',
          body: '<script>location.replace(' + JSON.stringify(target) + ')</script>',
        });
      }
      if (url.hostname === 'app.sandbox.midtrans.com')
        return route.fulfill({ contentType: 'text/html', body: 'Halaman bayar tiruan' });
      outside.push(url.origin);
      return route.abort();
    });
    await context.route('**/api/v1/billing/orders', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (body.data?.redirect_url)
        body.data.redirect_url = 'https://app.sandbox.midtrans.com/snap/v4/' + body.data.order_id;
      return route.fulfill({ response, json: body });
    });
    context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)));
    return { context, page: await context.newPage(), outside };
  }
  const saved = async (page) => {
    await page.waitForSelector('#saveStatus:is([data-state=saved],[data-state=failed])');
    assert.equal(
      await page.getAttribute('#saveStatus', 'data-state'),
      'saved',
      await page.textContent('#saveMessage'),
    );
  };
  async function login(page, email, register) {
    await page.waitForSelector('#accountForm:not([hidden]) #accountEmail');
    if (register) await page.click('#accountToggle');
    await page.fill('#accountEmail', email);
    await page.fill('#accountPassword', password);
    await page.click('#accountSubmit');
    if (register) {
      await page.getByText(/Akun dibuat/).waitFor();
      await login(page, email);
    }
  }
  const act = (page, name, value) =>
    page.click(
      '#storageDialog [data-act="' + name + '"]' + (value ? '[data-value="' + value + '"]' : ''),
    );
  const message = (page, text) => page.locator('#storageMessage', { hasText: text }).waitFor();
  const close = (page) => page.click('#storageDialog .icon-btn');
  const shot = (page, name) => shots && page.screenshot({ path: shots + '/' + name + '.png' });
  async function storage(page, view) {
    await page.click('#profileButton');
    await page.click('#profileStorage');
    if (view) await act(page, 'view', view);
    await page.waitForSelector('#storageDialog:not([aria-busy]) #storageBody > *');
  }
  async function upload(page, files, choose) {
    await page.click('#uploadAlbum');
    if (choose) await choose();
    const chooser = page.waitForEvent('filechooser');
    await page.click('#uploadTargetConfirm');
    await (await chooser).setFiles(files);
  }
  async function paste(page, name) {
    await page.click('.topnav [data-view=inbox]');
    await page.locator('.archive-card', { hasText: name }).locator('.photo-card-preview').click();
    await page.click('#photoPreviewPaste');
    await page.click('#confirmPlacement');
    await saved(page);
  }
  const loaded = (page, count) =>
    page.waitForFunction((n) => {
      const images = [...document.querySelectorAll('#book .item-photo img')];
      return images.length === n && images.every((img) => img.complete && img.naturalWidth > 0);
    }, count);
  const layout = (page) =>
    page.$$eval('#book .item-photo', (items) => items.map((item) => item.getAttribute('style')));
  const userId = async (email) => (await db('life_archive.users').where({ email }).first('id')).id;

  const { context, page, outside } = await open();
  // Setiap langkah melanjutkan keadaan langkah sebelumnya, jadi kegagalan pertama menghentikan sisanya.
  let broken = false;
  const step = (name, work) =>
    t.test(name, { skip: broken && 'Langkah sebelumnya gagal' }, async () => {
      try {
        await work();
      } catch (error) {
        broken = true;
        await shot(page, 'gagal');
        throw error;
      }
    });
  const email = 'alur@example.org';

  await step(
    'Akun baru memilih Drive, lalu foto pertama masuk Ruang Tunggu dan jurnal',
    async () => {
      await page.goto(base);
      await login(page, email, true);
      await page.waitForSelector('#storageChoice:not([hidden])');
      await shot(page, 'pilihan-pertama');
      await page.click('#chooseDrive');
      await message(page, /terhubung dan menjadi tujuan/);
      await page.waitForSelector('#storageBody >> text=n•••@example.org');
      await close(page);
      await page.fill('#firstName', 'Perjalanan');
      await page.locator('#firstJournal .green').click();
      await saved(page);
      await page.click('.topnav [data-view=inbox]');
      await upload(page, await picture('Danau.jpg', '#3a6a8a'));
      await page.locator('.archive-card', { hasText: 'Danau.jpg' }).waitFor();
      await saved(page);
      assert.equal(await page.textContent('#inboxCount'), '1');
      await paste(page, 'Danau.jpg');
      await loaded(page, 1);
      const kept = [...google.files.values()].filter((file) => file.bytes);
      assert.equal(kept.length, 3);
      assert.equal(cloud.objects.size, 0);
    },
  );

  await step('Berlangganan Plus, memilih Cloud, foto berikutnya masuk Cloud', async () => {
    await storage(page, 'plan');
    await shot(page, 'paket');
    await act(page, 'quote', 'plus');
    await page.waitForSelector('.storage-quote');
    assert.match(await page.textContent('.storage-quote'), /tidak ada tagihan otomatis/);
    await shot(page, 'ringkasan-bayar');
    const pay = context.waitForEvent('page');
    await act(page, 'pay', 'plus');
    await message(page, /halaman Midtrans/);
    await (await pay).close();
    // Kembali dari halaman bayar tanpa konfirmasi tidak mengaktifkan apa pun.
    const [order] = await db('life_archive.payment_orders').select('order_id', 'status');
    await act(page, 'refresh', order.order_id);
    await message(page, /belum dikonfirmasi/);
    midtrans.set(order.order_id, 'settlement');
    await act(page, 'refresh', order.order_id);
    await message(page, /Paket Plus aktif/);
    await act(page, 'view', 'overview');
    await act(page, 'choose', 'gcs');
    await message(page, /Foto lama tidak dipindahkan/);
    await shot(page, 'penyimpanan');
    await close(page);
    await page.click('.topnav [data-view=inbox]');
    await upload(page, await picture('Bukit.jpg', '#8a6a3a'));
    await page.locator('.archive-card', { hasText: 'Bukit.jpg' }).waitFor();
    await saved(page);
    await paste(page, 'Bukit.jpg');
    await loaded(page, 2);
    assert.equal(cloud.objects.size, 3);
    assert.equal([...google.files.values()].filter((file) => file.bytes).length, 3);
  });

  await step('Kedua foto muncul sesudah muat ulang dan masuk kembali', async () => {
    const before = await layout(page);
    await page.reload();
    await saved(page);
    await loaded(page, 2);
    await page.click('#profileButton');
    await page.click('#logout');
    await login(page, email);
    await saved(page);
    await loaded(page, 2);
    assert.deepEqual(await layout(page), before);
    await shot(page, 'jurnal-campuran');
  });

  await step('Pemindahan mempertahankan letak, potongan, dan ID', async () => {
    const before = await layout(page);
    const ids = await page.$$eval('#book .item-photo img', (list) =>
      list.map((i) => i.dataset.media),
    );
    await storage(page, 'move');
    await act(page, 'preview-job');
    await page.waitForSelector('[data-act=start-job]:not([disabled])');
    await shot(page, 'pemindahan');
    await act(page, 'start-job');
    await message(page, /boleh menutup/);
    while (await platform.jobs.step());
    await page.locator('#storageBody', { hasText: '1 dari 1 foto pindah' }).waitFor();
    await close(page);
    await page.reload();
    await saved(page);
    await loaded(page, 2);
    assert.deepEqual(await layout(page), before);
    assert.deepEqual(
      await page.$$eval('#book .item-photo img', (list) => list.map((i) => i.dataset.media)),
      ids,
    );
    assert.equal(cloud.objects.size, 6);
    assert.equal([...google.files.values()].filter((file) => file.trashed).length, 0);
  });

  await step('Memutus Drive tidak merusak foto Cloud, jurnal, atau penyimpanan', async () => {
    await page.click('.topnav [data-view=inbox]');
    await upload(page, await picture('Pantai.jpg', '#4a8a7a'), () =>
      page.selectOption('#uploadStorage', 'google_drive'),
    );
    await page.locator('.archive-card', { hasText: 'Pantai.jpg' }).waitFor();
    await saved(page);
    await paste(page, 'Pantai.jpg');
    await loaded(page, 3);
    await storage(page);
    await act(page, 'disconnect');
    await shot(page, 'konfirmasi-putus');
    await act(page, 'confirm');
    await message(page, /diputuskan/);
    await close(page);
    await page.reload();
    await saved(page);
    await page.waitForSelector('#book .item-photo img[data-state=failed]');
    assert.equal(await page.locator('#book .item-photo img[data-state=ready]').count(), 2);
    assert.equal(await page.locator('#book .item-photo').count(), 3);
    await shot(page, 'drive-terputus');
    // Cadangan menyebut gambar yang tidak terbaca dan tidak pernah mengaku lengkap.
    await page.click('#backup');
    await page.click('#backupDownload');
    await page.waitForSelector('#backupIncomplete:not([hidden])');
    const pending = page.waitForEvent('download');
    await page.click('#backupPartial');
    const file = await pending;
    assert.match(file.suggestedFilename(), /tidak-lengkap/);
    const partial = readBackup(await readFile(await file.path(), 'utf8'));
    assert.equal(partial.missing, 1);
    assert.equal(partial.state.photos.length, 3);
    await page.keyboard.press('Escape');
    await storage(page);
    await act(page, 'connect');
    await message(page, /terhubung/);
    await close(page);
    await page.reload();
    await saved(page);
    await loaded(page, 3);
  });

  await step('Cadangan lintas penyimpanan lengkap dan pulih di pratinjau offline', async () => {
    await page.click('#backup');
    const pending = page.waitForEvent('download');
    await page.click('#backupDownload');
    const raw = await readFile(await (await pending).path(), 'utf8');
    assert.doesNotMatch(raw, /jejak-media|storage\.googleapis|objects\/|akses-|segar-|"preview"/);
    const { state, missing } = readBackup(raw);
    assert.equal(missing, 0);
    for (const photo of state.photos) {
      const info = await sharp(Buffer.from(photo.data.split(',')[1], 'base64')).metadata();
      assert.equal(info.width, 2400);
    }
    // Compile once before navigation so its timeout measures loading, not the build.
    const offlineHtml = compile();
    const local = await context.newPage();
    await local.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: offlineHtml }),
    );
    await local.goto('http://pratinjau.example/');
    await saved(local);
    await local.setInputFiles('#restore', {
      name: 'arsip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(raw),
    });
    await local.click('#restoreConfirm');
    await saved(local);
    await loaded(local, 3);
    await local.close();
  });

  await step(
    'Batch menunjukkan progres, kegagalan sebagian, dan hanya mengulang yang gagal',
    async () => {
      await page.keyboard.press('Escape');
      await page.click('.topnav [data-view=inbox]');
      const id = await userId(email);
      const count = () => db('life_archive.photos').where({ user_id: id }).count('* as n').first();
      const before = Number((await count()).n);
      let blocked = 0;
      await page.route('**/api/v1/media/photo', async (route) => {
        if (route.request().postDataBuffer().length === 3 * 1 && blocked) return route.continue();
        if (blocked++ === 1)
          return route.fulfill({
            status: 422,
            json: {
              success: false,
              error: { code: 'FILE_UNSUPPORTED', message: 'Berkas uji ditolak.' },
            },
          });
        return route.continue();
      });
      const batch = await Promise.all(
        ['#111111', '#222222', '#333333', '#444444'].map((c, i) =>
          picture('Batch ' + (i + 1) + '.jpg', c, [900, 600]),
        ),
      );
      await upload(page, batch);
      await page.waitForSelector('#uploadProblemDialog[open]');
      await shot(page, 'gagal-sebagian');
      assert.equal(await page.locator('#uploadProblemList li').count(), 1);
      await saved(page);
      assert.equal(Number((await count()).n), before + 3);
      await page.click('#uploadProblemRetry');
      await page.waitForFunction(
        (n) => document.querySelectorAll('.archive-card').length === n,
        before + 4,
      );
      await saved(page);
      assert.equal(Number((await count()).n), before + 4);
      await page.unroute('**/api/v1/media/photo');
    },
  );

  await step(
    'Batal menyimpan yang selesai dan kuota penuh menghentikan batch dengan jalan keluar',
    async () => {
      const batch = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          picture('Batal ' + i + '.jpg', { r: 20 * i, g: 90, b: 120 }, [700, 500]),
        ),
      );
      const gate = Promise.withResolvers();
      let seen = 0;
      await page.route('**/api/v1/media/photo', async (route) => {
        if (++seen > 2) await gate.promise;
        await route.continue().catch(() => {});
      });
      await upload(page, batch);
      await page.waitForFunction(() =>
        document.querySelector('#importStatus').textContent.includes('2 / 6'),
      );
      await page.click('#importCancel');
      gate.resolve();
      await page.waitForSelector('#uploadProblemDialog[open]');
      assert.match(await page.textContent('#uploadProblemMessage'), /dihentikan/);
      await page.click('#uploadProblemDialog .icon-btn');
      await saved(page);
      assert.equal(await page.locator('.archive-card', { hasText: 'Batal' }).count(), 2);
      await page.unroute('**/api/v1/media/photo');
      const id = await userId(email);
      await db('life_archive.user_subscriptions').where({ user_id: id }).update({ cloud_bytes: 1 });
      await upload(page, batch.slice(3));
      await page.waitForSelector('#uploadProblemDialog[open]');
      assert.match(await page.textContent('#uploadProblemMessage'), /Kuota JEJAK Cloud/);
      await shot(page, 'kuota-penuh');
      await page.click('#uploadProblemStorage');
      await page.waitForSelector('#storageDialog[open]');
      await close(page);
      await db('life_archive.user_subscriptions')
        .where({ user_id: id })
        .update({ cloud_bytes: 25_000_000_000 });
    },
  );

  await step('Lepas dari album, dari arsip, dan ke sampah adalah tindakan berbeda', async () => {
    const id = await userId(email);
    const total = () => page.locator('.archive-card').count();
    const before = await total();
    await page
      .locator('.archive-card', { hasText: 'Danau.jpg' })
      .locator('.photo-card-preview')
      .click();
    await page.click('#photoPreviewRelease');
    assert.match(await page.textContent('#releaseUsage'), /Jurnal Perjalanan, halaman/);
    assert.equal(await page.isVisible('#releaseAlbumChoice'), false);
    await page.check('[name=release][value=archive]');
    assert.equal(await page.isDisabled('#releaseApply'), true);
    await page.check('#releaseConfirm');
    await shot(page, 'lepaskan-foto');
    await page.click('#releaseApply');
    await saved(page);
    assert.equal(await total(), before - 1);
    await page.click('#archiveUndoSingle');
    await saved(page);
    assert.equal(await total(), before);
    await page.click('.topnav [data-view=journal]');
    await loaded(page, 3);
    await page.click('.topnav [data-view=inbox]');
    await page
      .locator('.archive-card', { hasText: 'Batal' })
      .first()
      .locator('.photo-card-preview')
      .click();
    await page.click('#photoPreviewRelease');
    await page.check('[name=release][value=trash]');
    await page.check('#releaseConfirm');
    await page.click('#releaseApply');
    await page.waitForSelector('#releaseDialog', { state: 'hidden' });
    assert.equal(await total(), before - 1);
    const trashed = await db(locations).where({ user_id: id, status: 'trashed' });
    assert.ok(trashed.length >= 3);
    await storage(page, 'files');
    await act(page, 'restore-file');
    await message(page, /dipulihkan/);
    await shot(page, 'berkas');
    await page.locator('[data-act=return-file]').first().click();
    await message(page, /Ruang Tunggu/);
    await close(page);
    assert.equal(await total(), before);
    await page.reload();
    await saved(page);
    await page.click('.topnav [data-view=inbox]');
    assert.equal(await total(), before);
  });

  await step('Foto pilihan Google Picker, isi yang berubah, dan tautan ulang', async () => {
    // Skrip Google diganti tiruan. Halaman pemilih, CSP, dan pengiriman hasilnya tetap yang asli.
    const choose = async (id, open) => {
      await context.route('https://apis.google.com/js/api.js', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body:
            'const chain=new Proxy(function(){},{get:(_,k)=>k==="setVisible"?()=>window.picked({action:"picked",docs:[{id:' +
            JSON.stringify(id) +
            '}]}):k==="setCallback"?(f)=>(window.picked=f,chain):()=>chain});' +
            'window.gapi={load:(_,o)=>o.callback()};' +
            'window.google={picker:{ViewId:{},Feature:{},Action:{PICKED:"picked",CANCEL:"cancel"},' +
            'DocsView:function(){return chain},PickerBuilder:function(){return chain}}};',
        }),
      );
      await open();
    };
    const pixels = async (color, size) => (await picture('x', color, size)).buffer;
    const chosen = google.addFile(await pixels('#805020', [900, 600]), 'image/jpeg', 'Tertaut.jpg');
    await page.click('#uploadAlbum');
    await choose(chosen, () => page.click('#uploadFromDrive'));
    const card = page.locator('.archive-card', { hasText: 'Tertaut.jpg' });
    await card.waitFor();
    await saved(page);
    const place = page.locator('#photoPlace:not([inert]) #photoPlaceText');
    const problem = (name) => page.click('[data-place-action=' + name + ']');
    await card.locator('.photo-card-preview').click();
    await page.locator('#photoPlaceText', { hasText: 'berkas tertaut milikmu' }).waitFor();
    const identity = () =>
      db('life_archive.photos as p')
        .join('life_archive.media_assets as m', 'm.id', 'p.media_asset_id')
        .where('p.name', 'Tertaut.jpg')
        .first('p.public_id as photo', 'm.storage_key as media');
    const before = await identity();

    google.files.get(chosen).bytes = await pixels('#208050', [900, 600]);
    await problem('check');
    await place.filter({ hasText: 'tidak menggantinya diam-diam' }).waitFor();
    await shot(page, 'drive-berubah');
    await problem('accept');
    await place.filter({ hasText: 'Berkas diperbarui' }).waitFor();

    google.files.delete(chosen);
    await problem('check');
    await place.filter({ hasText: 'tidak ditemukan' }).waitFor();
    const other = google.addFile(await pixels('#204080', [900, 600]), 'image/jpeg', 'Pindah.jpg');
    await choose(other, () => problem('relink'));
    await place.filter({ hasText: 'Berkas diperbarui' }).waitFor();
    assert.deepEqual(await identity(), before);
    assert.equal(google.files.get(other).trashed, false);
    await page.keyboard.press('Escape');
  });

  await step(
    'Baca langsung dari Cloud memakai CORS, kanvas aman, dan kembali ke proxy',
    async () => {
      const direct = [];
      let cors = true;
      await context.route('**/api/v1/media/*/url', async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        if (body.data?.url) {
          const link = new URL(body.data.url);
          body.data.url = 'https://storage.googleapis.com' + link.pathname + link.search;
        }
        return route.fulfill({ response, json: body });
      });
      await context.route('https://storage.googleapis.com/**', async (route) => {
        direct.push(route.request().url());
        const name = decodeURIComponent(new URL(route.request().url()).pathname).replace(
          /^\/[^/]+\//,
          '',
        );
        const object = cloud.objects.get(name);
        return route.fulfill({
          contentType: object.type,
          body: object.bytes,
          headers: cors ? { 'access-control-allow-origin': '*' } : {},
        });
      });
      await page.click('.topnav [data-view=journal]');
      await page.waitForSelector('#book');
      await page.waitForTimeout(300);
      await page.reload();
      await saved(page);
      await page.waitForFunction(
        () => document.querySelector('#saveStatus').dataset.state === 'saved',
      );
      await page.click('.topnav [data-view=inbox]');
      await page.waitForFunction(
        () => document.querySelectorAll('.archive-card img[data-state=ready]').length > 4,
      );
      assert.ok(direct.length > 0, 'gambar Cloud dibaca langsung');
      // Gambar menjadi blob milik halaman, jadi kanvas stiker dan sampul tidak tercemar.
      const clean = await page.evaluate(() => {
        const img = document.querySelector('.archive-card img[data-state=ready]');
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 8;
        canvas.getContext('2d').drawImage(img, 0, 0, 8, 8);
        return canvas.toDataURL().startsWith('data:image/png');
      });
      assert.ok(clean);
      cors = false;
      await page.reload();
      await saved(page);
      await page.click('.topnav [data-view=inbox]');
      await page.waitForFunction(() => {
        const images = [...document.querySelectorAll('.archive-card img')];
        return images.length > 4 && images.every((img) => img.dataset.state === 'ready');
      });
    },
  );

  await step('Layar sempit, fokus, dan papan ketik', async () => {
    const small = await open({ width: 360, height: 800 });
    await small.page.goto(base);
    await login(small.page, email);
    await saved(small.page);
    await small.page.click('#navMenu');
    await small.page.click('#menuStorage');
    await small.page.waitForSelector('#storageDialog:not([aria-busy]) .storage-card');
    const wide = await small.page.evaluate(() => {
      const dialog = document.querySelector('#storageDialog');
      return dialog.scrollWidth - dialog.clientWidth;
    });
    assert.ok(wide <= 0, 'dialog tidak bergeser mendatar');
    for (const view of ['overview', 'plan', 'move', 'files']) {
      await act(small.page, 'view', view);
      await small.page.waitForSelector('#storageDialog:not([aria-busy])');
      await shot(small.page, 'sempit-' + view);
    }
    await small.page.focus('#storageTabs [data-value=plan]');
    await small.page.keyboard.press('Enter');
    await small.page.waitForSelector('#storageTabs [data-value=plan][aria-current=page]');
    await small.page.waitForSelector('#storageDialog:not([aria-busy])');
    assert.equal(await small.page.evaluate(() => document.activeElement.dataset.value), 'plan');
    await small.page.keyboard.press('Escape');
    assert.equal(await small.page.isVisible('#storageDialog'), false);
    await small.context.close();
  });

  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
});
