import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { mapsPolicy, withNonce } from '../src/server/maps/config.js';
import { createMapsApi, mapsPaths } from '../src/server/maps/local.js';
import { compile, output } from './compile.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const executablePath = process.env.JEJAK_TEST_CHROME;
const sdk = await readFile(new URL('../tests/fixtures/maps-sdk.js', import.meta.url), 'utf8');

async function browse(t, url, { viewport = { width: 1440, height: 900 }, scale = 1, answer } = {}) {
  const browser = await chromium.launch({
    executablePath,
    args: ['--disable-gpu', '--disable-software-rasterizer'],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    timezoneId: 'Asia/Jakarta',
    locale: 'id-ID',
    reducedMotion: 'reduce',
  });
  context.setDefaultTimeout(15000);
  const outside = [];
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
    outside.push(route.request().url());
    return answer ? answer(route) : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('#saveStatus[data-state=saved]');
  return { page, context, outside, errors };
}
const act = (page, name, id) =>
  page
    .locator(`[data-earth="${name}"]${id ? `[data-id="${id}"]` : ''}`)
    .first()
    .click();
const enter = (page) => page.evaluate(() => document.querySelector('[data-view=timeline]').click());
const frames = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let n = 6;
        const next = () => (n-- ? requestAnimationFrame(next) : done());
        next();
      }),
  );
async function seek(page, value) {
  await page.locator('#tourSeek').evaluate((el, value) => {
    el.value = value;
    for (const name of ['input', 'change']) el.dispatchEvent(new Event(name, { bubbles: true }));
  }, value);
  await frames(page);
}
async function sample(page) {
  await enter(page);
  await act(page, 'show');
  await act(page, 'sample');
}
async function tour(page, at = 9999) {
  await act(page, 'play');
  await act(page, 'toggle');
  await seek(page, at);
}
const overlaps = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// Warna jalan utama dan rel di setiap kuadran kanvas latar, dibaca dari piksel yang tergambar.
const streetInk = (page) =>
  page.evaluate(() => {
    const canvas = document.getElementById('earthBase');
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    const count = [0, 0, 0, 0];
    let water = 0;
    for (let y = 0; y < height; y += 2)
      for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (r > 235 && b < 200 && r - b > 45) count[(x > width / 2) + 2 * (y > height / 2)]++;
        if (Math.abs(r - 169) + Math.abs(g - 208) + Math.abs(b - 224) < 12) water++;
      }
    return { roads: Math.min(...count), water };
  });

test(
  'Berkas mandiri: jalan Bandung tampil luring sampai akhir perjalanan',
  { timeout: 120000 },
  async (t) => {
    const { page, outside, errors } = await browse(t, pathToFileURL(output).href);
    await sample(page);
    await tour(page, 0);
    for (const at of [0, 5, 9999]) {
      await seek(page, at);
      const ink = await streetInk(page);
      assert.ok(ink.roads > 300 && ink.water > 100, JSON.stringify(ink));
    }
    assert.match(await page.textContent('#earthScale'), /^(200|500) m$|^1 km$/);
    assert.equal(await page.textContent('#earthLocalText'), '');
    const link = page.locator('#earthCredit a');
    assert.equal(await link.getAttribute('href'), 'https://www.openstreetmap.org/copyright');
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await frames(page);
      const credit = await page.locator('#earthCredit').boundingBox();
      assert.ok(credit.y + credit.height <= viewport.height + 1);
      assert.ok(!overlaps(credit, await page.locator('#earthBar').boundingBox()));
      for (const card of await page.locator('.tour-card:visible').all())
        assert.ok(!overlaps(credit, await card.boundingBox()));
    }
    assert.equal(await page.locator('#earthLayers button').count(), 0, 'tanpa pilihan peta daring');
    assert.deepEqual([outside, errors], [[], []]);
  },
);

test(
  'Tempat tunggal, luar cakupan dan titik dari peta yang tetap sesudah dimuat ulang',
  { timeout: 120000 },
  async (t) => {
    const { page, outside, errors } = await browse(t, pathToFileURL(output).href);
    await enter(page);
    await act(page, 'show');
    await act(page, 'add');
    await page.fill('#placeName', 'Titik peta');
    await page.fill('#placeLat', '-6.9180, 107.6090');
    await page.locator('#placeLat').blur();
    await page.click('#placePick');
    await frames(page);
    assert.equal(await page.getAttribute('#earthStage', 'data-view'), 'sekitar');
    const box = await page.locator('#earthSurface').boundingBox();
    await page.mouse.click(box.x + box.width / 2 + 90, box.y + box.height / 2 - 140);
    const chosen = (await page.textContent('#earthPickText')).match(/-?\d+\.\d+/g).map(Number);
    await act(page, 'pickDone');
    const kept = [await page.inputValue('#placeLat'), await page.inputValue('#placeLon')];
    assert.ok(Math.abs(kept[0] - chosen[0]) < 1e-5 && Math.abs(kept[1] - chosen[1]) < 1e-5);
    await page.click('#visitSave');
    await frames(page);
    // Satu tempat tanpa tetangga langsung turun ke skala jalan.
    assert.equal(await page.getAttribute('#earthStage', 'data-view'), 'sekitar');
    assert.ok((await streetInk(page)).roads > 300);
    assert.match(await page.textContent('.earth-spot'), /Lokasi kunjungan: -6\.9\d+, 107\.6\d+/);
    await page.waitForSelector('#saveStatus[data-state=saved]');
    await page.reload();
    await page.waitForSelector('#saveStatus[data-state=saved]');
    await enter(page);
    await act(page, 'show');
    await act(page, 'places');
    await page.locator('#earthPlaces button').click();
    await act(page, 'editPlace');
    assert.deepEqual(
      [await page.inputValue('#placeLat'), await page.inputValue('#placeLon')].map(Number),
      kept.map(Number),
    );
    // Kota lain: tidak ada salinan Bandung, hanya batas cakupan yang jujur.
    await page.fill('#placeLat', '-33.856800');
    await page.fill('#placeLon', '151.215300');
    await page.click('#visitSave');
    await frames(page);
    assert.equal((await streetInk(page)).roads, 0);
    assert.match(
      await page.textContent('#earthLocalText'),
      /Belum ada jalan luring di sini.*versi server/,
    );
    assert.equal(await page.locator('#earthCredit').isVisible(), false);
    assert.deepEqual([outside, errors], [[], []]);
  },
);

// Server lokal yang sama dengan `npm run preview`, dengan kunci uji dan SDK tiruan.
async function serve(t, { key = 'uji', routes = '' } = {}) {
  const html = compile({ online: true });
  const asked = [];
  const api = createMapsApi(
    { browserKey: key, mapId: '', routesKey: routes },
    {
      request: async (url, options) => {
        asked.push(JSON.parse(options.body));
        return {
          ok: true,
          json: async () => ({
            routes: [{ polyline: { encodedPolyline: 'zzni@sxunSbN_m@jT{E' } }],
          }),
        };
      },
    },
  );
  const server = createServer((req, res) => {
    if (mapsPaths.includes(req.url)) return api(req, res);
    if (req.url !== '/') return res.writeHead(404).end();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (key) res.setHeader('Content-Security-Policy', mapsPolicy('uji'));
    res.end(key ? withNonce(html, 'uji') : html);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return { url: 'http://127.0.0.1:' + server.address().port + '/', asked };
}
const fake = (route) =>
  route.request().url().startsWith('https://maps.googleapis.com/maps/api/js?')
    ? route.fulfill({ contentType: 'text/javascript', body: sdk })
    : route.abort();
const layer = (page, name) => page.locator(`[data-layer="${name}"]`);
async function allow(page) {
  await layer(page, 'peta').click();
  await page.locator('#mapConsent button[value=ya]').click();
  await page.waitForSelector('#earthStage[data-map=google]');
  await frames(page);
}
// Selisih terbesar antara pin JEJAK dan proyeksi SDK, dalam piksel CSS.
const drift = (page) =>
  page.evaluate(() => {
    const places = {
      'contoh-stasiun': [-6.914611, 107.602093],
      'contoh-braga': [-6.917795, 107.609419],
      'contoh-merdeka': [-6.920957, 107.609236],
    };
    const [map] = window.sdk.maps;
    const list = [...document.querySelectorAll('.earth-pin:not(.cluster)')].map((el) => {
      const at = new DOMMatrix(el.style.transform),
        want = map.where(...places[el.dataset.id]);
      return Math.hypot(at.e - want.x, at.f - want.y);
    });
    return { count: list.length, worst: Math.max(...list) };
  });

test(
  'Server tanpa kunci tetap memakai peta lokal dan tidak menghubungi Google',
  { timeout: 60000 },
  async (t) => {
    const { url } = await serve(t, { key: '' });
    const { page, outside, errors } = await browse(t, url);
    await sample(page);
    await tour(page);
    await page.getByText('Peta daring belum diatur di server.').waitFor();
    assert.ok((await streetInk(page)).roads > 300);
    assert.deepEqual([outside, errors], [[], []]);
  },
);

for (const [viewport, scale] of [
  [{ width: 1440, height: 900 }, 1],
  [{ width: 390, height: 844 }, 2],
])
  test(
    `Peta Google tiruan ${viewport.width}px: izin, satu Map, pin sejajar dan kembali ke bumi`,
    { timeout: 120000 },
    async (t) => {
      const { url, asked } = await serve(t, { routes: 'rahasia' });
      const { page, outside, errors } = await browse(t, url, { viewport, scale, answer: fake });
      await sample(page);
      await act(page, 'places');
      await page.fill('#earthSearch', 'Braga');
      await page.locator('#earthPlaces button').click();
      await layer(page, 'peta').waitFor();
      assert.deepEqual(outside, [], 'tidak ada permintaan sebelum izin');
      await layer(page, 'peta').click();
      await page.locator('#mapConsent').getByText('Tetap lokal').click();
      assert.deepEqual(outside, []);
      await allow(page);
      assert.equal(outside.length, 1);
      assert.doesNotMatch(
        outside[0],
        /107\.|6\.9|Braga|contoh/i,
        'data perjalanan tidak ikut di URL',
      );
      assert.equal(await page.evaluate(() => document.querySelector('script[src]').nonce), 'uji');

      const aligned = async (label) => {
        await frames(page);
        const { count, worst } = await drift(page);
        assert.ok(count > 0 && worst < 2, `${label}: ${count} pin, ${worst} px`);
      };
      await aligned('panel terbuka');
      await act(page, 'closePanel');
      await aligned('panel tertutup');
      const box = await page.locator('#earthSurface').boundingBox();
      const x = box.x + box.width / 2,
        y = box.y + box.height * 0.55;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 60, y + 40, { steps: 5 });
      await page.mouse.up();
      await aligned('geser');
      await page.mouse.wheel(0, -160);
      await aligned('perbesar');
      await page.mouse.wheel(0, 320);
      await aligned('perkecil');
      await page.setViewportSize({ width: viewport.width - 40, height: viewport.height - 60 });
      await aligned('ubah ukuran');
      await page.setViewportSize(viewport);

      await tour(page, 5);
      await aligned('tur');
      await seek(page, 2);
      await seek(page, 9999);
      await aligned('akhir');
      const legal = await page.locator('#sdkLegal').boundingBox();
      assert.ok(!overlaps(legal, await page.locator('#earthBar').boundingBox()));
      assert.equal(
        await page.evaluate(() => {
          const { x, y, width, height } = document
            .getElementById('sdkLegal')
            .getBoundingClientRect();
          return document.elementFromPoint(x + width / 2, y + height / 2).id;
        }),
        'sdkLegal',
        'tautan penyedia dapat diklik',
      );
      assert.equal(await page.locator('#earthCredit').isVisible(), false);

      // Kamera yang sama tidak dikirim ulang.
      const moves = await page.evaluate(() => window.sdk.moves);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => window.sdk.moves), moves);

      // Perkiraan rute hanya sesudah dikirim pengguna, dan tidak diulang saat seek.
      await page.keyboard.press('Escape');
      await act(page, 'menu');
      await act(page, 'estimate');
      assert.equal(asked.length, 0);
      await page.selectOption('#routeMode', 'WALK');
      await page.locator('#routeConsent button[value=kirim]').click();
      await page.locator('#routeConsent').waitFor({ state: 'hidden' });
      assert.equal(asked.length, 3);
      assert.deepEqual(Object.keys(asked[0]), ['origin', 'destination', 'travelMode']);
      await tour(page, 5);
      assert.match(await page.textContent('#tourLegend'), /Perkiraan rute/);
      await seek(page, 1);
      await seek(page, 9999);
      assert.equal(asked.length, 3);

      await page.keyboard.press('Escape');
      if (await page.locator('#earthPanel').isVisible()) await act(page, 'closePanel');
      await act(page, 'all');
      await page.waitForSelector('#earthStage[data-view=bumi]');
      assert.equal(await page.locator('#earthMap').isVisible(), false);
      // Di peta lokal, hasil Google tidak boleh tampil.
      await tour(page, 5);
      if (viewport.width > 760) {
        await layer(page, 'lokal').click();
        await frames(page);
        assert.doesNotMatch(await page.textContent('#tourLegend'), /Perkiraan rute/);
        assert.equal(await page.locator('#earthCredit').isVisible(), true);
      }
      assert.equal(await page.evaluate(() => window.sdk.maps.length), 1);
      assert.equal(outside.length, 1);
      assert.deepEqual(errors, []);
    },
  );

test(
  'Kunci ditolak dan jaringan putus kembali ke peta lokal dengan Coba lagi',
  { timeout: 60000 },
  async (t) => {
    const { url } = await serve(t);
    let online = false;
    const { page, outside, errors } = await browse(t, url, {
      answer: (route) => (online ? fake(route) : route.abort()),
    });
    await sample(page);
    await tour(page);
    await layer(page, 'peta').click();
    await page.locator('#mapConsent button[value=ya]').click();
    await page.getByText('Peta Google tidak dapat dimuat').waitFor();
    assert.ok((await streetInk(page)).roads > 300);
    assert.equal(await page.locator('#earthCredit').isVisible(), true);
    online = true;
    await layer(page, 'ulang').click();
    await page.waitForSelector('#earthStage[data-map=google]');
    assert.equal(outside.length, 2);
    await page.evaluate(() => window.gm_authFailure());
    await page.getByText('Google menolak permintaan peta').waitFor();
    await frames(page);
    assert.equal(await page.getAttribute('#earthStage', 'data-map'), null);
    assert.ok((await streetInk(page)).roads > 300);
    assert.deepEqual(errors, []);
  },
);
