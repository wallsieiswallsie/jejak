// Mengukur pembukaan awal arsip akun berisi banyak foto pada satu salinan kode.
// Pemakaian: node scripts/gallery-benchmark.js [folder kode] [jumlah foto]
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { memoryStorage } from './storage-harness.js';
import { seedGallery } from './seed-gallery.js';

const root = resolve(process.argv[2] ?? '.');
const count = Number(process.argv[3] ?? 1000);
const from = (file) => import(pathToFileURL(resolve(root, file)).href);
const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const { compile } = await from('scripts/compile.js');
const { temporaryDatabase } = await from('scripts/temporary-postgres.js');
const { createServer } = await from('src/server/account/server.js');

const cleanups = [];
const db = await temporaryDatabase({ after: (work) => cleanups.unshift(work), diagnostic() {} });
await db.migrate.latest();
const storage = memoryStorage();
const api = createServer({ db, storage, html: compile({ account: true }), origin: '' });
await api.start();
const url = api.info.uri;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(Number(process.env.JEJAK_TEST_TIMEOUT ?? 90000));
  await page.goto(url);
  const headers = { 'x-jejak': 'account' };
  const login = { email: 'ukur@example.org', password: 'Kata sandi uji sintetis 123' };
  const call = (path, data) => context.request.post(url + '/api/v1/' + path, { data, headers });
  await call('auth/register', login);
  const { data: session } = await (await call('auth/login', login)).json();
  const { id } = await db('life_archive.users').where({ public_id: session.userId }).first('id');
  await seedGallery(db, storage, id, count);
  await context.request.post(url + '/api/v1/journals', {
    data: { name: 'Ukur' },
    headers: { ...headers, 'x-jejak-session': session.sessionId },
  });
  const sizes = new Map([...storage.files].map(([key, bytes]) => [key.split('/').pop(), bytes]));
  const originals = new Set(
    (
      await db('life_archive.photos as p')
        .join('life_archive.media_assets as a', 'a.id', 'p.media_asset_id')
        .pluck('a.storage_key')
    ).map((key) => key.split('/').pop()),
  );
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 10,
    downloadThroughput: 100e6 / 8,
    uploadThroughput: 20e6 / 8,
  });
  const seen = new Map();
  const total = { original: [0, 0], turunan: [0, 0], metadata: [0, 0] };
  cdp.on('Network.requestWillBeSent', ({ requestId, request }) =>
    seen.set(requestId, new URL(request.url).pathname),
  );
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    const path = seen.get(requestId) ?? '';
    if (!path.startsWith('/api/v1/')) return;
    const media = path.split('/api/v1/media/')[1];
    const kind = !media ? 'metadata' : originals.has(media) ? 'original' : 'turunan';
    total[kind][0]++;
    total[kind][1] += encodedDataLength;
  });
  const copy = () => JSON.parse(JSON.stringify(total));
  const started = performance.now();
  const since = () => Math.round(performance.now() - started);
  await page.goto(url);
  await page.waitForSelector('#saveStatus[data-state=saved]');
  const ready = since();
  const atReady = copy();
  await page.click('.topnav [data-view=inbox]');
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('.archive-card img')].filter(
      (img) => img.getBoundingClientRect().top < innerHeight,
    );
    return images.length >= 10 && images.every((img) => img.complete && img.naturalWidth);
  });
  const gallery = since();
  const atGallery = copy();
  await page.waitForFunction(
    (n) => document.querySelector('#inboxCount').textContent === n,
    String(count),
  );
  const complete = since();
  await page.waitForTimeout(1000);
  console.log(
    JSON.stringify(
      {
        foto: count,
        ukuranArsipMB: Math.round([...sizes.values()].reduce((n, b) => n + b.length, 0) / 1e6),
        jurnalSiapMs: ready,
        galeriTerlihatMs: gallery,
        daftarLengkapMs: complete,
        saatJurnalSiap: atReady,
        saatGaleriTerlihat: atGallery,
        akhir: total,
        kartuDiDom: await page.locator('.archive-card').count(),
      },
      null,
      1,
    ),
  );
} catch (error) {
  console.error((await browser.contexts()[0].pages()[0].locator('body').innerText()).slice(0, 300));
  throw error;
} finally {
  await browser.close();
  await api.stop();
  await db.destroy();
  for (const work of cleanups) await work();
}
