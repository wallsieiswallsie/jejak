import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer as probePort } from 'node:net';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import sharp from 'sharp';
import { output } from './compile.js';
import { compileWeb } from './web.js';
import { temporaryDatabase } from './temporary-postgres.js';
import { createServer } from '../src/server/account/server.js';
import { importBackup } from '../src/model/backup.js';
import { matchesMigration, migrationState } from '../src/model/migration.js';
import { defaultState } from '../src/model/defaults.js';
import { syntheticArchive } from './migration.integration.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const saved = async (page) => {
  await page.waitForSelector('#saveStatus:is([data-state=saved],[data-state=failed])');
  assert.equal(
    await page.getAttribute('#saveStatus', 'data-state'),
    'saved',
    await page.textContent('#saveMessage'),
  );
};
async function login(page, email, register = false) {
  const password = 'Kata sandi uji sintetis 123';
  await page.waitForSelector('#accountEmail');
  if (register) await page.click('#accountToggle');
  await page.fill('#accountEmail', email);
  await page.fill('#accountPassword', password);
  await page.click('#accountSubmit');
  if (register) {
    await page.getByText(/Akun dibuat/).waitFor();
    await login(page, email);
  }
}
async function backup(page, button = '#backupDownload') {
  if (button === '#backupDownload') await page.click('#backup');
  const pending = page.waitForEvent('download');
  await page.click(button);
  const raw = await readFile(await (await pending).path(), 'utf8');
  assert.equal(JSON.parse(raw).version, 4);
  return importBackup(raw);
}
async function rename(page, name) {
  await page.click('#renameJournal');
  await page.fill('#entryName', name);
  await page.locator('#entryForm [type=submit]').click();
}

async function checkLocal(browser, browserOnly, data) {
  const probe = probePort().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  const server = spawn(
    process.execPath,
    ['scripts/dev.js', ...(browserOnly ? ['--browser'] : [])],
    {
      windowsHide: true,
      env: { ...process.env, JEJAK_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  const page = await browser.newPage();
  try {
    for await (const chunk of server.stdout) {
      if (chunk.toString().includes('JEJAK tersedia')) break;
    }
    const writes = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT') writes.push(r.postData());
      if (browserOnly && r.url().includes('/api/')) writes.push('unexpected');
    });
    await page.goto('http://127.0.0.1:' + port);
    await saved(page);
    const label = browserOnly ? 'Tersimpan di browser ini' : 'Tersimpan di PostgreSQL';
    assert.equal(await page.textContent('#saveStatus'), label);
    await page.setInputFiles('#restore', {
      name: 'arsip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 3, state: data })),
    });
    await page.click('#restoreConfirm');
    await saved(page);
    await rename(page, label);
    await saved(page);
    await page.reload();
    await saved(page);
    assert.equal(await page.textContent('#journalTitle'), label);
    assert.deepEqual((await backup(page)).photos, data.photos);
    if (browserOnly) assert.deepEqual(writes, []);
    else {
      assert.ok(writes.some((w) => w.includes('data:image/')));
      assert.ok(!writes.at(-1).includes('data:image/'));
    }
    console.log(label, 'OK');
  } finally {
    server.kill();
    await page.close();
  }
}

async function checkAccountImport(browser, url, version) {
  const page = await browser.newPage({
    viewport: { width: version === 2 ? 390 : 1280, height: 840 },
  });
  try {
    const source = version === 2 ? defaultState() : await syntheticArchive();
    const input = { version, state: source };
    let submissions = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/migration')) submissions++;
    });
    await page.goto(url);
    await login(page, 'import-' + version + '@example.com', true);
    await page.waitForSelector('#firstJournal');
    if (version === 3) {
      await page.evaluate(
        (state) =>
          new Promise((resolve, reject) => {
            const req = indexedDB.open('jejak-life-archive-v1', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('archive');
            req.onsuccess = () => {
              const tx = req.result.transaction('archive', 'readwrite');
              tx.objectStore('archive').put(state, 'current');
              tx.oncomplete = () => {
                req.result.close();
                resolve();
              };
              tx.onabort = () => reject(tx.error);
            };
          }),
        source,
      );
    }
    await page.click('#startMigration');
    if (version === 2) {
      await page.getByText(/Tidak ada arsip di alamat/).waitFor();
      assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
      for (const data of ['{', JSON.stringify(input)]) {
        await page.setInputFiles('#migrationFile', {
          name: 'uji.json',
          mimeType: 'application/json',
          buffer: Buffer.from(data),
        });
        if (data === '{') await page.getByText(/Cadangan tidak valid/).waitFor();
      }
    }
    await page.waitForSelector('#migrationConfirm');
    assert.deepEqual(await backup(page, '#migrationDownload'), source);
    assert.equal(submissions, 0);
    if (version === 3) {
      await page.route(
        '**/api/v1/migration',
        async (route) => {
          const committed = await route.fetch();
          assert.equal(committed.status(), 200);
          await route.abort('failed');
        },
        { times: 1 },
      );
      await page.click('#migrationConfirm');
      await page.getByText(/Coba lagi dengan sumber/).waitFor();
    }
    await page.click('#migrationConfirm');
    await page.getByText('Arsip berhasil disalin', { exact: true }).waitFor();
    await page.click('#migrationOpen');
    await saved(page);
    await page.reload();
    await saved(page);
    if (version === 2) await page.setViewportSize({ width: 1300, height: 850 });
    const exported = await backup(page);
    assert.ok(matchesMigration(migrationState(input), exported));
    assert.deepEqual(
      exported.journals.map((j) => j.id),
      source.journals.map((j) => j.id),
    );
    assert.equal(exported.active, source.active);
    assert.equal(exported.spread, source.spread);
    if (version === 3) {
      assert.equal(exported.leafSide, 1);
      assert.deepEqual(
        exported.journals[1].spreads[1].items,
        source.journals[1].spreads[1].items.map((item) => ({
          locked: false,
          hidden: false,
          ...item,
        })),
      );
      assert.equal(exported.albums[0].parentId, 'daily');
      assert.equal(exported.albums[2].coverImage, source.albums[2].coverImage);
      assert.equal(exported.photos[0].data, source.photos[0].data);
      assert.equal(exported.stickers[0].data, source.stickers[0].data);
      const original = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const req = indexedDB.open('jejak-life-archive-v1');
            req.onsuccess = () => {
              const get = req.result
                .transaction('archive', 'readonly')
                .objectStore('archive')
                .get('current');
              get.onsuccess = () => {
                req.result.close();
                resolve(get.result);
              };
            };
          }),
      );
      assert.deepEqual(original, source);
      assert.equal(submissions, 2);
    }
    console.log('Migrasi, reload dan ekspor ulang v' + version + ' OK');
  } finally {
    await page.close();
  }
}

test('Chrome — akun, arsip lokal dan pratinjau', async (t) => {
  const db = await temporaryDatabase(t);
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    env: Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !/^(JEJAK_|(TEST_)?DATABASE_)/i.test(key)),
    ),
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  context.setDefaultTimeout(25000);
  context.setDefaultNavigationTimeout(60000);
  const errors = [];
  context.on('page', (p) =>
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    }),
  );
  const page = await context.newPage();
  const files = new Map();
  const storage = {
    put: async (key, bytes) => files.set(key, bytes),
    get: async (key) => files.get(key),
    remove: async (key) => files.delete(key),
  };
  const api = createServer({ db, storage, html: await compileWeb({ account: true }), origin: '' });
  try {
    await db.migrate.latest();
    await api.start();
    const url = api.info.uri;
    await checkAccountImport(browser, url, 2);
    await checkAccountImport(browser, url, 3);
    const a = 'studio-a@example.com',
      b = 'studio-b@example.com';
    const writes = [];
    page.on('request', (r) => {
      if (r.method() !== 'GET' && !r.url().includes('/auth/'))
        writes.push({
          method: r.method(),
          path: new URL(r.url()).pathname,
          body: r.headers()['content-type'] === 'application/json' ? r.postData() : null,
        });
    });
    page.on('response', (r) => {
      if (r.status() >= 400 && r.status() !== 401)
        console.log(r.status(), new URL(r.url()).pathname);
    });
    await page.goto(url);
    await login(page, a, true);
    await page.waitForSelector('#firstJournal');
    assert.equal(writes.length, 0);
    await page.fill('#firstName', 'Kisah A');
    await page.locator('#firstJournal .green').click();
    await saved(page);
    assert.equal(await page.locator('#book .item').count(), 0);
    await page.click('#profileButton');
    await page.fill('#profileName', 'Awan Sintetis');
    await page.click('#profileForm .green');
    await page.getByText('Profil tersimpan.').waitFor();
    await page.keyboard.press('Escape');
    console.log('Registrasi, sesi, jurnal kosong, profil OK');
    await page.click('.topnav [data-view=albums]');
    await page.click('#createAlbum');
    await page.fill('#folderName', 'Album uji');
    await page.click('#folderSubmit');
    await saved(page);
    await page.click('[data-open-album]');
    const picture = {
      name: 'Pagi.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: { width: 160, height: 110, channels: 4, background: '#356a54' },
      })
        .png()
        .toBuffer(),
    };
    await page.click('#uploadAlbum');
    const picker = page.waitForEvent('filechooser');
    await page.click('#uploadTargetConfirm');
    await (await picker).setFiles(picture);
    await page.waitForSelector('[data-preview-photo]');
    await saved(page);
    await page.click('#archiveUndoSingle');
    await saved(page);
    await page.keyboard.press('Control+Shift+z');
    await page.waitForSelector('[data-preview-photo]');
    await saved(page);
    await page.click('#folderMini');
    await page.setInputFiles('#coverFile', picture);
    await page.getByText('Khusus sampul.', { exact: false }).waitFor();
    await page.click('#coverApply');
    await saved(page);
    await page.click('[data-preview-photo]');
    await page.fill('#photoDate', '2025-03-04');
    await page.click('#photoDateSave');
    await saved(page);
    await page.click('[data-preview-photo]');
    await page.click('#photoPreviewPaste');
    await page.click('#confirmPlacement');
    await saved(page);
    console.log('Album, unggah, undo dan redo foto, sampul, tanggal, penempatan OK');
    await page.keyboard.press('Escape');
    await page.click('#contextToolbar [data-action=stickerStudio]');
    await page.click('[data-sticker-mode=text]');
    await page.fill('#stickerText', 'Pagi');
    await page.click('#saveSticker');
    await page.waitForSelector('#book .item-customSticker');
    await saved(page);
    assert.equal(writes.filter((w) => w.path.includes('/media/')).length, 3);
    writes.length = 0;
    await page.keyboard.press('Escape');
    await page.click('#contextToolbar [data-add=text]');
    await saved(page);
    await page.fill('[data-field=text]', 'Pagi yang cerah');
    await page.keyboard.press('Tab');
    await saved(page);
    await page.click('#newSpread');
    await saved(page);
    await page.click('[data-action=toolbarUndo]');
    await saved(page);
    await page.click('[data-action=toolbarRedo]');
    await saved(page);
    await page.reload();
    await saved(page);
    assert.equal(await page.locator('#spreadList .spread-item').count(), 2);
    await page.waitForSelector('#book .item-photo img');
    await page.waitForSelector('#book .item-customSticker img');
    await page
      .getByText('Pagi yang cerah', { exact: true })
      .and(page.locator('#book .element-content'))
      .waitFor();
    await page.click('#profileButton');
    assert.equal(await page.inputValue('#profileName'), 'Awan Sintetis');
    await page.keyboard.press('Escape');
    console.log('Stiker, teks, spread, histori, reload OK');
    const release = Promise.withResolvers();
    await page.route(
      '**/journals/*/spreads/*',
      async (route) => {
        await release.promise;
        await route.continue();
      },
      { times: 1 },
    );
    await page.click('#book .item-text');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('#saveStatus[data-state=saving]');
    await page.keyboard.press('ArrowRight');
    release.resolve();
    await saved(page);
    await page.reload();
    await saved(page);
    assert.equal(
      await page
        .locator('#book .item-text')
        .evaluate((el) => el.style.getPropertyValue('--x').trim()),
      '11%',
    );
    assert.ok(writes.every((w) => !w.path.includes('/media/') && !w.body?.includes('data:image/')));
    await context.setOffline(true);
    await rename(page, 'Perubahan offline');
    await page.waitForSelector('#saveWarning');
    await context.setOffline(false);
    await page.click('#retrySave');
    await saved(page);
    await db('life_archive.sessions').delete();
    await rename(page, 'Sesudah sesi');
    await page.waitForSelector('#accountEmail');
    await login(page, a);
    await saved(page);
    await page.reload();
    await saved(page);
    assert.equal(await page.textContent('#journalTitle'), 'Sesudah sesi');
    console.log('Antrean, posisi, tanpa unggah ulang, jaringan putus, masuk ulang OK');
    const other = await context.newPage();
    await other.goto(url);
    await saved(other);
    await rename(page, 'Revisi baru');
    await saved(page);
    await rename(other, 'Revisi lama');
    await other.waitForSelector('#saveWarning');
    assert.equal(await other.isVisible('#retrySave'), false);
    const data = await backup(other, '#warningDownload');
    assert.equal(data.journals[0].name, 'Revisi lama');
    assert.match(data.photos[0].data, /^data:image\/png/);
    assert.match(data.albums[0].coverImage, /^data:image\/jpeg/);
    assert.match(data.stickers[0].data, /^data:image\/png/);
    await page.click('#profileButton');
    await page.click('#logout');
    await other.waitForSelector('#accountEmail');
    await login(page, b, true);
    await page.click('#startDemo');
    await saved(page);
    await page.reload();
    await saved(page);
    assert.match(await page.textContent('#journalTitle'), /Bandung/);
    assert.equal(await page.locator('#journalList .journal-item').count(), 1);
    await other.close();
    await page.click('#profileButton');
    await page.click('#logout');
    await login(page, a);
    await saved(page);
    assert.equal(await page.textContent('#journalTitle'), 'Revisi baru');
    console.log('Konflik, ekspor portabel, pergantian akun, demo opsional OK');
    await context.setOffline(true);
    await page.goto(pathToFileURL(output).href);
    await saved(page);
    await page.setInputFiles('#restore', {
      name: 'arsip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 3, state: data })),
    });
    await page.click('#restoreConfirm');
    await saved(page);
    await page.reload();
    await saved(page);
    assert.equal(await page.textContent('#journalTitle'), 'Revisi lama');
    assert.deepEqual(await backup(page), data);
    console.log('HTML offline, pemulihan dan ekspor ulang OK');
    await checkLocal(browser, true, data);
    await checkLocal(browser, false, data);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error((await page.locator('body').innerText()).slice(0, 500));
    throw error;
  } finally {
    await browser.close();
    await api.stop();
    await db.destroy();
  }
});
