import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { compile } from './compile.js';
import { seedGallery } from './seed-gallery.js';
import { memoryStorage } from './storage-harness.js';
import { temporaryDatabase } from './temporary-postgres.js';
import { createServer } from '../src/server/account/server.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const count = 1000;

test('Arsip 1.000 foto berhalaman tidak kehilangan data', { timeout: 120000 }, async (t) => {
  const db = await temporaryDatabase(t);
  await db.migrate.latest();
  const storage = memoryStorage();
  const api = createServer({ db, storage, html: compile({ account: true }), origin: '' });
  await api.start();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(async () => {
    await browser.close();
    await api.stop();
    await db.destroy();
  });
  const url = api.info.uri;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  const errors = [];
  const media = [];
  const removed = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (/\/api\/v1\/media\//.test(request.url())) media.push(request.url().split('/').pop());
    if (request.method() === 'DELETE') removed.push(request.url());
  });
  await page.goto(url);
  const headers = { 'x-jejak': 'account' };
  const login = { email: 'banyak@example.org', password: 'Kata sandi uji sintetis 123' };
  const call = (path, data) => context.request.post(url + '/api/v1/' + path, { data, headers });
  await call('auth/register', login);
  const { data: session } = await (await call('auth/login', login)).json();
  headers['x-jejak-session'] = session.sessionId;
  await call('journals', { name: 'Tetap' });
  const { id } = await db('life_archive.users').where({ public_id: session.userId }).first('id');
  await seedGallery(db, storage, id, count);
  const rows = () =>
    db('life_archive.photos')
      .where({ user_id: id })
      .orderBy('position')
      .select('public_id', 'position', 'name', 'photo_date', 'album_id');
  let expected = await rows();
  const originals = new Set(
    (
      await db('life_archive.photos as p')
        .join('life_archive.media_assets as a', 'a.id', 'p.media_asset_id')
        .pluck('a.storage_key')
    ).map((key) => key.split('/').pop()),
  );

  const saved = () => page.waitForSelector('#saveStatus[data-state=saved]');
  const total = (n) =>
    page.waitForFunction((v) => document.querySelector('#inboxCount').textContent === v, String(n));
  const opened = async () => {
    await page.goto(url);
    await saved();
    await page.click('.topnav [data-view=inbox]');
  };
  // Mengganti judul satu foto lalu membandingkan seluruh isi dan urutan di server.
  async function retitle(card, name) {
    const id = await card.locator('.photo-card-preview').getAttribute('data-preview-photo');
    await card.locator('.photo-card-preview').click();
    await page.fill('#photoName', name);
    const patched = page.waitForResponse((r) => r.request().method() === 'PATCH');
    await page.click('#photoNameSave');
    assert.equal((await patched).status(), 200);
    await page.keyboard.press('Escape');
    await saved();
    expected = expected.map((row) => (row.public_id === id ? { ...row, name } : row));
    assert.deepEqual(await rows(), expected);
  }
  const first = () => page.locator('.archive-card').first();
  const later = '**/api/v1/photos?*cursor=*';

  await t.test('Membuka galeri tidak membaca berkas asli', async () => {
    await opened();
    await total(count);
    await page.waitForSelector('.archive-card img[data-state=ready]');
    assert.ok(media.length > 0 && media.length < 60, String(media.length));
    assert.ok(media.every((id) => !originals.has(id)));
  });

  await t.test('Judul diubah saat halaman berikutnya belum tiba', async () => {
    const gate = Promise.withResolvers();
    await page.route(later, async (route) => {
      await gate.promise;
      await route.continue();
    });
    await opened();
    assert.match(await page.textContent('#inboxCount'), /^30\+$/);
    assert.equal(await page.isVisible('#archiveLoading'), true);
    await retitle(first(), 'Judul baru.jpg');
    gate.resolve();
    await total(count);
    // Undo memakai salinan lama, tetapi foto yang dimuat sesudahnya tetap ada.
    await page.click('#archiveUndoSingle');
    await saved();
    await total(count);
    expected = await rows();
    assert.equal(expected.length, count);
    assert.ok(expected.every((row) => row.name !== 'Judul baru.jpg'));
    await page.unroute(later);
  });

  await t.test('Judul diubah saat filter aktif', async () => {
    await opened();
    await total(count);
    await page.fill('#archiveSearch', '0777');
    assert.equal(await page.locator('.archive-card').count(), 1);
    await retitle(first(), 'Hasil saringan.jpg');
  });

  await t.test('Halaman gagal dimuat tidak dianggap penghapusan', async () => {
    await page.route(later, (route) => route.fulfill({ status: 500, json: {} }));
    await opened();
    await page.waitForSelector('#archiveLoadRetry:not([hidden])');
    await retitle(first(), 'Saat gagal.jpg');
    await page.unroute(later);
    await page.click('#archiveLoadRetry');
    await total(count);
  });

  await t.test('Media luring tidak mengubah arsip', async () => {
    await page.route('**/api/v1/media/*', (route) => route.abort());
    await opened();
    await total(count);
    await page.waitForSelector('.archive-card img[data-state=failed]');
    await retitle(first(), 'Media luring.jpg');
    await page.unroute('**/api/v1/media/*');
  });

  await t.test('Kartu di luar layar dilepas dan foto terakhir tetap terjangkau', async () => {
    await opened();
    await total(count);
    media.length = 0;
    await page.evaluate(async () => {
      for (let i = 0; i < 12; i++) {
        scrollTo(0, document.documentElement.scrollHeight);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    });
    await page.locator('.archive-card').last().scrollIntoViewIfNeeded();
    await page.getByText('Foto 0001.jpg', { exact: true }).waitFor();
    assert.ok((await page.locator('.archive-card').count()) <= 300);
    await page.waitForFunction(() => {
      const last = [...document.querySelectorAll('.archive-card img')].at(-1);
      return last.dataset.state === 'ready';
    });
    assert.ok(media.length < 400, 'gulir cepat tidak memuat semua foto: ' + media.length);
  });

  assert.deepEqual(await rows(), expected);
  assert.deepEqual(removed, []);
  assert.deepEqual(errors, []);
});
