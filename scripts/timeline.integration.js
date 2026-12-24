import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import sharp from 'sharp';
import { importBackup } from '../src/model/backup.js';
import { defaultState } from '../src/model/defaults.js';
import { output } from './compile.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const executablePath = process.env.JEJAK_TEST_CHROME;
const withoutGpu = ['--disable-gpu', '--disable-software-rasterizer'];
const withGpu = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

// Halaman selalu luring dan mencatat jaringan, galat serta setiap pembacaan lokasi.
async function open(t, { args, viewport, context: options = {} }) {
  const browser = await chromium.launch({ executablePath, args });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport,
    timezoneId: 'Asia/Jakarta',
    locale: 'id-ID',
    offline: true,
    ...options,
  });
  context.setDefaultTimeout(15000);
  await context.addInitScript(() => {
    window.locationReads = 0;
    for (const name of ['getCurrentPosition', 'watchPosition']) {
      const read = Geolocation.prototype[name];
      Geolocation.prototype[name] = function (...values) {
        window.locationReads++;
        return read.apply(this, values);
      };
    }
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => /^(https?|wss?):/.test(r.url()) && problems.push(r.url()));
  await page.goto(pathToFileURL(output).href);
  await saved(page);
  return { page, context, problems };
}
const saved = (page) => page.waitForSelector('#saveStatus[data-state=saved]');
const act = (page, name, id) =>
  page
    .locator(`[data-earth="${name}"]${id ? `[data-id="${id}"]` : ''}`)
    .first()
    .click();
const summary = (page) => page.locator('.earth-period small').textContent();
const pins = (page) => page.locator('.earth-pin').count();
const enter = (page) => page.evaluate(() => document.querySelector('[data-view=timeline]').click());
const leave = (page, view = 'albums') =>
  page.evaluate((v) => document.querySelector(`[data-view=${v}]`).click(), view);
const clock = async (page) => {
  const [m, s] = (await page.textContent('#tourClock')).split(' / ')[0].split(':').map(Number);
  return m * 60 + s;
};
// Kamera diam bila posisi pin tidak berubah selama beberapa frame.
const settled = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        let last = '',
          same = 0;
        const look = () => {
          const now = [...document.querySelectorAll('.earth-pin')]
            .map((el) => el.style.transform)
            .join();
          same = now === last ? same + 1 : 0;
          last = now;
          if (same > 8) resolve();
          else requestAnimationFrame(look);
        };
        look();
      }),
  );
async function backup(page) {
  await page.evaluate(() => document.getElementById('backup').click());
  const pending = page.waitForEvent('download');
  await page.click('#backupDownload');
  const text = await readFile(await (await pending).path(), 'utf8');
  await page.keyboard.press('Escape');
  return importBackup(text);
}
const card = (page, name) =>
  page.locator('.tour-card.active:visible h2', { hasText: name }).waitFor();
const stored = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('jejak-life-archive-v1');
        open.onsuccess = () => {
          const read = open.result.transaction('archive').objectStore('archive').get('current');
          read.onsuccess = () => resolve(read.result);
        };
      }),
  );
async function close(page) {
  if (await page.locator('#earthPanel').isVisible()) await act(page, 'closePanel');
}
const json = (value) => ({
  name: 'berkas.json',
  mimeType: 'application/json',
  buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
});

test('Bumi awal, contoh, filter dan pemutar tanpa WebGL', { timeout: 120000 }, async (t) => {
  const viewport = { width: 1440, height: 900 };
  const { page, problems } = await open(t, { args: withoutGpu, viewport });
  await enter(page);
  assert.equal(await page.locator('#archiveView').isVisible(), false);
  assert.equal(await pins(page), 0);
  assert.equal(await page.locator('#earthPanel').isVisible(), false);
  assert.deepEqual(await page.locator('#earthBar button').allTextContents(), [
    'Tampilkan kegiatan',
    'Foto per bulan',
  ]);
  await page.getByText('Perangkat ini memakai bumi 2D').waitFor();
  await act(page, 'show');
  await page.getByText('Belum ada kunjungan di arsip.').waitFor();
  await act(page, 'sample');
  assert.equal(await summary(page), 'Contoh · 3 tempat · 5 kunjungan');
  await settled(page);
  assert.equal(await page.locator('.earth-pin.cluster .pin-mark').textContent(), '3');
  await page.locator('.earth-pin.cluster').click();
  await page.waitForFunction(() => document.querySelectorAll('.earth-pin').length > 1);

  await act(page, 'places');
  await page.fill('#earthSearch', 'stasiun');
  assert.equal(await page.locator('#earthPlaces li').count(), 1);
  await page.locator('#earthPlaces button').click();
  await page.getByText('3 kunjungan dalam periode ini').waitFor();
  assert.equal(await page.locator('.earth-visit').count(), 3);
  // Titik fokus berada di area yang tidak tertutup panel.
  await settled(page);
  const pin = await page.locator('.earth-pin.active').boundingBox();
  const panel = await page.locator('#earthPanel').boundingBox();
  assert.ok(pin.x + pin.width < panel.x);

  await act(page, 'period');
  await act(page, 'month', '-1');
  while ((await page.locator('.earth-calendar-head').textContent()).includes('Mei 2026') === false)
    await act(page, 'month', '-1');
  assert.equal(await page.locator('.earth-day.busy').count(), 1);
  await act(page, 'day', '2026-05-12');
  assert.equal(await summary(page), 'Contoh · 3 tempat · 4 kunjungan');
  await act(page, 'play');
  for (const [i, name] of [
    'Stasiun Bandung',
    'Jalan Braga',
    'Gedung Merdeka',
    'Stasiun Bandung',
  ].entries()) {
    if (i) await act(page, 'next');
    await card(page, name);
  }
  await act(page, 'previous');
  await card(page, 'Gedung Merdeka');

  // Drag menjeda tur, waktu tidak berjalan, dan lanjut hanya sesudah diminta.
  await act(page, 'restart');
  await page.waitForTimeout(400);
  await page.mouse.move(420, 600);
  await page.mouse.down();
  await page.mouse.move(520, 640, { steps: 4 });
  await page.mouse.up();
  await page.locator('.tour-play[aria-label=Putar]').waitFor();
  const paused = await clock(page);
  await page.waitForTimeout(1200);
  assert.equal(await clock(page), paused);
  await page.keyboard.press('Escape');
  await act(page, 'play');
  await page.locator('#earthSurface').focus();
  await page.keyboard.press(' ');
  await page.locator('.tour-play[aria-label=Putar]').waitFor();
  await page.keyboard.press('ArrowRight');
  await card(page, 'Jalan Braga');
  // Seek saat jeda tetap jeda. Geser saat diputar melanjutkan sesudah dilepas.
  const seek = (value, name) =>
    page.locator('#tourSeek').evaluate(
      (el, [value, name]) => {
        el.value = value;
        el.dispatchEvent(new Event(name, { bubbles: true }));
      },
      [value, name],
    );
  await seek(0, 'input');
  await seek(0, 'change');
  assert.equal(await page.locator('.tour-play[aria-label=Putar]').count(), 1);
  await page.selectOption('#tourSpeed', '4');
  await page.locator('#earthSurface').focus();
  await page.keyboard.press(' ');
  await page.locator('.tour-play[aria-label=Jeda]').waitFor();
  // Tab tersembunyi menahan jam virtual tanpa melompati kunjungan.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  const hidden = await clock(page);
  await page.waitForTimeout(1200);
  assert.equal(await clock(page), hidden);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('.tour-play[aria-label="Putar ulang"]').waitFor();
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.tour-play[aria-label="Putar ulang"]').count(), 1);
  await page.keyboard.press('Escape');

  await act(page, 'period');
  await act(page, 'allTime');
  await act(page, 'play');
  await page.selectOption('#tourSpeed', '1');
  for (let i = 0; i < 3; i++) await act(page, 'next');
  await page.locator('#earthGap', { hasText: '3 bulan kemudian' }).waitFor();
  await page.locator('.tour-card.active', { hasText: '15 Agustus 2026' }).waitFor();
  assert.equal(await page.locator('.tour-card.active .photo-art').count(), 0, 'tanpa foto Mei');
  await page.keyboard.press('Escape');
  await act(page, 'menu');
  await act(page, 'leaveSample');
  await page.getByText('Belum ada kunjungan di arsip.').waitFor();
  const state = await backup(page);
  assert.deepEqual([state.places, state.visits, state.tracks], [[], [], []]);
  assert.equal(await page.evaluate(() => window.locationReads), 0);
  assert.deepEqual(problems, []);
});

test('Kunjungan manual, relasi, impor dan pemulihan', { timeout: 120000 }, async (t) => {
  const viewport = { width: 1366, height: 768 };
  const { page, context, problems } = await open(t, { args: withoutGpu, viewport });
  await enter(page);
  await act(page, 'show');
  await act(page, 'add');
  await page.click('#visitSave');
  await page.getByText('Beri nama tempat ini.').waitFor();
  await page.fill('#placeName', 'Kafe <b>Senja</b>');
  await page.fill('#placeLat', '-6.9186, 107.6098');
  await page.locator('#placeLat').blur();
  assert.equal(await page.inputValue('#placeLon'), '107.609800');
  await page.fill('#visitDate', '2026-05-12');
  await page.fill('#visitEnd', '10:00');
  await page.click('#visitSave');
  await page.getByText('Isi jam datang dulu').waitFor();
  await page.fill('#visitEnd', '');
  await page.click('#visitSave');
  await page.getByText('Jam tidak diketahui').waitFor();
  assert.equal(await page.locator('#earthPanel b').count(), 0, 'nama tidak menjadi HTML');

  // Ubah menjadi berjam, melewati tengah malam, dalam WIT.
  await act(page, 'edit');
  await page.fill('#visitStart', '23:30');
  await page.fill('#visitEnd', '00:15');
  await page.selectOption('#visitZone', 'Asia/Jayapura');
  await page.click('#visitSave');
  await page.getByText('Jam pulang lebih awal').waitFor();
  await page.check('#visitNextDay');
  await page.fill('#visitEndDate', '2026-05-13');
  await page.locator('#visitJournals').evaluate((el) => (el.closest('details').open = true));
  await page.click('#visitSave');
  await page.getByText('23.30–00.15 (13 Mei 2026) WIT').waitFor();

  // Pilih titik di bumi: dialog kembali dengan isian yang sama.
  await act(page, 'closePanel');
  await act(page, 'add');
  await page.fill('#placeName', 'Titik pilihan');
  await page.click('#placePick');
  await page.mouse.click(600, 380);
  await page.locator('#earthPick .green:enabled').click();
  assert.equal(await page.inputValue('#placeName'), 'Titik pilihan');
  assert.match(await page.inputValue('#placeLat'), /^-?\d+\.\d{6}$/);
  await page.fill('#visitStart', '08:00');
  await page.click('#visitSave');
  await page.locator('#earthPanelTitle', { hasText: 'Titik pilihan' }).waitFor();

  // Impor: batal, rusak, format lain, lalu simpan dua kali.
  const file = JSON.parse(
    await readFile(new URL('../tests/fixtures/timeline.json', import.meta.url), 'utf8'),
  );
  const choose = async (value) => {
    await close(page);
    await act(page, 'menu');
    await act(page, 'import');
    await page.setInputFiles('#timelineFile', json(value));
  };
  for (const [value, message] of [
    ['{ rusak', 'rusak atau bukan JSON'],
    [{ timelineObjects: [] }, 'Takeout lama'],
    [{ apa: 1 }, 'bukan ekspor Timeline'],
  ]) {
    await choose(value);
    await page.getByText(message).waitFor();
    await page.click('#reviewClose');
  }
  await choose(file);
  await page.getByText('kunjungan baru').waitFor();
  await page.locator('#reviewActions button', { hasText: 'Batal' }).click();
  let state = await backup(page);
  assert.equal(state.visits.length, 2);
  await choose(file);
  await page.locator('#reviewActions .green', { hasText: 'Impor' }).click();
  await saved(page);
  await choose(file);
  await page.locator('#importCounts', { hasText: '3sudah ada, dilewati' }).waitFor();
  await page.locator('#reviewActions .green').click();
  await page.getByText('Tidak ada data baru pada rentang ini.').waitFor();
  await page.click('#reviewClose');

  // Metadata foto dengan izin terpisah. Tidak ada durasi yang ditebak.
  const image = await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#7a9a6a' },
  })
    .jpeg()
    .withExif({
      IFD2: { DateTimeOriginal: '2026:05:12 09:20:00', OffsetTimeOriginal: '+07:00' },
      IFD3: {
        GPSLatitudeRef: 'S',
        GPSLatitude: '6/1 55/1 4/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '107/1 36/1 34/1',
      },
    })
    .toBuffer();
  await act(page, 'menu');
  await act(page, 'photosMeta');
  await page.setInputFiles('#metadataFile', [
    { name: 'braga.jpg', mimeType: 'image/jpeg', buffer: image },
    { name: 'tanpa.jpg', mimeType: 'image/jpeg', buffer: await sharp(image).jpeg().toBuffer() },
  ]);
  await page.getByText('1 foto punya lokasi, 1 tidak').waitFor();
  await page.selectOption('[name=target0]', '');
  await page.fill('[name=name0]', 'Mural Braga');
  await page.locator('#reviewActions .green').click();
  await page.getByText('1 foto ditautkan').waitFor();
  await saved(page);

  await page.reload();
  await saved(page);
  state = await backup(page);
  assert.equal(state.visits.length, 6);
  assert.equal(state.tracks.length, 1);
  const moment = state.visits.find((v) => v.source === 'photo');
  assert.equal(moment.start, '2026-05-12T02:20:00.000Z');
  assert.equal(moment.end, null);
  assert.deepEqual(
    state.photos.filter((p) => !p.isDemo).map((p) => p.id),
    moment.photos,
  );

  // Hapus kunjungan: foto tetap ada, urungkan memulihkannya.
  await enter(page);
  await act(page, 'show');
  await act(page, 'places');
  await page.locator('#earthPlaces button', { hasText: 'Mural Braga' }).click();
  await page.locator('.earth-photos [data-preview-photo]').click();
  await page.locator('#photoPreviewDialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#earthPanelTitle', { hasText: 'Mural Braga' }).waitFor();
  await act(page, 'remove');
  await saved(page);
  const less = await stored(page);
  assert.deepEqual([less.visits.length, less.photos.length], [5, state.photos.length]);
  await page.locator('#toast button').click();
  await saved(page);
  assert.equal((await backup(page)).visits.length, 6);

  // Foto per bulan memakai tampilan lama yang utuh.
  await close(page);
  await act(page, 'menu');
  await act(page, 'months');
  assert.equal(await page.locator('#archiveView').isVisible(), true);
  assert.equal(await page.locator('#timelineView').isVisible(), false);
  await page.click('#timelineBack');
  assert.equal(await page.locator('#timelineView').isVisible(), true);

  // Izin lokasi hanya diminta sesudah tindakan, lalu ditolak dengan jelas.
  assert.equal(await page.evaluate(() => window.locationReads), 0);
  await act(page, 'add');
  await page.click('#placeHere');
  await page.getByText('Izin lokasi ditolak').waitFor();
  assert.equal(await page.evaluate(() => window.locationReads), 1);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -6.9147, longitude: 107.6025, accuracy: 9 });
  await page.click('#placeHere');
  await page.getByText('Akurasi lokasi ±9 m').waitFor();
  await page.click('#visitCancel');
  await act(page, 'menu');
  await act(page, 'record');
  await page.locator('#reviewActions .green').click();
  await page.locator('#recordBadge', { hasText: '1 titik' }).waitFor();
  await context.setGeolocation({ latitude: -6.9148, longitude: 107.6026, accuracy: 9 });
  await page.locator('#recordBadge', { hasText: '2 titik' }).waitFor();
  await page.click('[data-record=pause]');
  await page.locator('#recordBadge', { hasText: 'dijeda' }).waitFor();
  await page.click('[data-record=stop]');
  await page.getByText('Tidak ada singgah lebih dari lima menit').waitFor();
  await page.locator('#reviewActions .green').click();
  await saved(page);
  const full = await backup(page);
  assert.equal(full.tracks.length, 2);

  // Cadangan lama mengganti arsip tanpa sisa, lalu cadangan baru memulihkan semuanya.
  const { places, visits, tracks, ...old } = defaultState();
  assert.ok(places && visits && tracks);
  for (const [version, value] of [
    [3, old],
    [4, full],
  ]) {
    await page.setInputFiles('#restore', json({ version, state: value }));
    await page.click('#restoreConfirm');
    await saved(page);
    const now = await backup(page);
    // leafSide selalu dicatat ulang saat menyimpan.
    const expected = version === 4 ? full : { ...old, places: [], visits: [], tracks: [] };
    assert.deepEqual(now, { ...expected, leafSide: now.leafSide });
  }
  await page.setInputFiles('#restore', json({ version: 4, state: { ...full, places: [] } }));
  await page.getByText('Cadangan tidak valid').waitFor();
  assert.deepEqual((await backup(page)).visits, full.visits);
  assert.deepEqual(problems, []);
});

// Warna garis utama di kanvas pada titik `u` di antara dua pin, bukan sekadar keberadaan elemen.
const inked = (page, from, to, u) =>
  page.evaluate(
    ([from, to, u]) => {
      const at = (name) => {
        const el = [...document.querySelectorAll('.earth-pin')].find((el) =>
          el.ariaLabel.startsWith(name),
        );
        return new DOMMatrix(el.style.transform);
      };
      const a = at(from),
        b = at(to);
      const canvas = document.getElementById('earthPlan');
      const ratio = canvas.width / canvas.clientWidth;
      const x = (a.e + (b.e - a.e) * u) * ratio,
        y = (a.f + (b.f - a.f) * u) * ratio;
      const { data } = canvas.getContext('2d').getImageData(x - 14, y - 14, 28, 28);
      let n = 0;
      for (let i = 0; i < data.length; i += 4)
        if (
          Math.abs(data[i] - 190) + Math.abs(data[i + 1] - 211) + Math.abs(data[i + 2] - 107) <
          60
        )
          n++;
      return n > 20;
    },
    [from, to, u],
  );
const inkAnywhere = (page, color = [190, 211, 107], box = null) =>
  page.evaluate(
    ([[r, g, b], box]) => {
      const canvas = document.getElementById('earthPlan');
      const ratio = canvas.width / canvas.clientWidth;
      const area = box?.map((v) => v * ratio) ?? [0, 0, canvas.width, canvas.height];
      const { data } = canvas.getContext('2d').getImageData(...area);
      let n = 0;
      for (let i = 0; i < data.length; i += 4)
        if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 30) n++;
      return n;
    },
    [color, box],
  );
// Garis penunjuk diperiksa di celah antara titik aktif dan sisi kartunya.
async function leaderSeen(page) {
  const stage = await page.locator('#earthStage').boundingBox();
  const pin = await page.locator('.earth-pin.active').boundingBox();
  const box = await page.locator('.tour-card.active').boundingBox();
  const x = pin.x + 22,
    y = pin.y + 22;
  const to = {
    x: Math.max(box.x, Math.min(x, box.x + box.width)),
    y: Math.max(box.y, Math.min(y, box.y + box.height)),
  };
  const middle = [(x + to.x) / 2 - stage.x - 6, (y + to.y) / 2 - stage.y - 6, 12, 12];
  return (await inkAnywhere(page, [102, 117, 60], middle)) > 3;
}
const seekTo = async (page, value) => {
  await page.locator('#tourSeek').evaluate((el, value) => {
    el.value = value;
    for (const name of ['input', 'change']) el.dispatchEvent(new Event(name, { bubbles: true }));
  }, value);
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
};
const arrivals = (page) =>
  page.evaluate(() => {
    const max = Number(document.getElementById('tourSeek').max);
    return [...document.querySelectorAll('.tour-marks i')].map(
      (el) => (parseFloat(el.style.left) / 100) * max,
    );
  });
const cards = (page) =>
  page
    .locator('.tour-card')
    .evaluateAll((list) =>
      list
        .filter((el) => el.style.visibility !== 'hidden' && el.style.opacity > 0.5)
        .map((el) => el.dataset.visit),
    );

test('Garis tumbuh dan foto sumber selama tur', { timeout: 120000 }, async (t) => {
  const viewport = { width: 1440, height: 900 };
  const { page, problems } = await open(t, { args: withoutGpu, viewport });
  await enter(page);
  await act(page, 'show');
  await act(page, 'sample');
  await act(page, 'period');
  while (!(await page.locator('.earth-calendar-head').textContent()).includes('Mei 2026'))
    await act(page, 'month', '-1');
  await act(page, 'day', '2026-05-12');
  await act(page, 'menu');
  assert.equal(await page.locator('[data-earth=links]').getAttribute('aria-pressed'), 'false');
  await act(page, 'closePanel');
  await act(page, 'play');
  const [a, b] = ['Stasiun Bandung', 'Jalan Braga'];
  await card(page, a);
  await act(page, 'toggle');
  const stops = await arrivals(page);
  const middle = stops[1] - 0.45;
  for (const speed of ['0.5', '4']) {
    await page.selectOption('#tourSpeed', speed);
    // Pemutaran nyata dihentikan di antara A dan B, bukan hanya seek.
    await seekTo(page, stops[1] - 1.05);
    await act(page, 'toggle');
    await page.waitForFunction(
      (t) => Number(document.getElementById('tourSeek').value) > t,
      stops[1] - 0.95,
    );
    await act(page, 'toggle');
    const frozen = await page.locator('#tourSeek').inputValue();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('#tourSeek').inputValue(), frozen, 'jeda membekukan waktu');
    await seekTo(page, middle);
    await settled(page);
    assert.equal(await inked(page, a, b, 0.25), true, 'bagian yang ditempuh tampak');
    assert.equal(await inked(page, a, b, 0.88), false, 'sisa garis belum tampak');
    assert.equal(await page.locator('.earth-pin.active').count(), 0, 'tujuan belum disorot');
    assert.equal((await cards(page)).includes('contoh-2'), false);
    await seekTo(page, stops[1] + 1);
    await card(page, b);
    assert.equal(await leaderSeen(page), true, 'garis penunjuk sampai ke kartu');
    assert.equal(await inked(page, a, b, 0.88), true);
    assert.deepEqual((await cards(page)).sort(), ['contoh-1', 'contoh-2']);
    await seekTo(page, stops[0] + 1);
    assert.equal(await inked(page, a, b, 0.25), false, 'seek mundur menghapus garis');
    assert.deepEqual(await cards(page), ['contoh-1']);
  }
  const photoOf = (id) =>
    page.locator(`[data-visit="${id}"] [data-preview-photo]`).getAttribute('data-preview-photo');
  const first = await photoOf('contoh-1');
  await seekTo(page, 99);
  await page.locator('#tourEnd:visible [data-earth=summary]').waitFor();
  assert.deepEqual((await cards(page)).sort(), ['contoh-1', 'contoh-2', 'contoh-3', 'contoh-4']);
  assert.notEqual(await photoOf('contoh-4'), first, 'kunjungan ulang memakai fotonya sendiri');
  assert.equal(await page.locator('.earth-pin').count(), 3);
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.waitForTimeout(200);
  assert.equal(await inked(page, a, b, 0.5), true, 'garis mengikuti pin sesudah ukuran berubah');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.tour-card').count(), 0);
  await settled(page);
  assert.equal(await inkAnywhere(page), 0, 'anotasi tur dibersihkan');
  await act(page, 'closePanel').catch(() => {});
  await act(page, 'menu');
  assert.equal(await page.locator('[data-earth=links]').getAttribute('aria-pressed'), 'false');
  await act(page, 'leaveSample');

  // Arsip sintetis: foto sumber di urutan kedua, banyak foto, tanpa foto, dan kunjungan ulang.
  const { places, visits, photos } = JSON.parse(
    await readFile(new URL('../tests/fixtures/tour-photos.json', import.meta.url), 'utf8'),
  );
  const state = { ...defaultState(), places, visits };
  for (const { id, name, color } of photos) {
    const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: color } })
      .png()
      .toBuffer();
    state.photos.push({
      id,
      name,
      data: 'data:image/png;base64,' + png.toString('base64'),
      album: '',
      date: '2026-05-12',
      fileDate: '2026-05-12',
      dateSource: 'file',
      isDemo: false,
    });
  }
  await page.setInputFiles('#restore', json({ version: 4, state }));
  await page.click('#restoreConfirm');
  await saved(page);
  await leave(page);
  await enter(page);
  await act(page, 'show');
  await act(page, 'play');
  await page.locator('.tour-kind', { hasText: 'Foto sumber' }).waitFor();
  const shot = page.locator('.tour-card.active [data-preview-photo]');
  assert.equal(await shot.getAttribute('data-preview-photo'), 'f2');
  assert.match(
    await page.locator('.tour-card.active .tour-file').textContent(),
    /dua\.png · Ruang Tunggu/,
  );
  await page.locator('.tour-more', { hasText: '1/3' }).click();
  await page.locator('.tour-kind', { hasText: 'Foto kunjungan' }).waitFor();
  assert.equal(await page.locator('.tour-play').getAttribute('aria-label'), 'Putar');
  await page.locator('.tour-more', { hasText: '2/3' }).click();
  // Pratinjau membuka foto yang tepat, lalu waktu, pin dan fokus kembali seperti semula.
  const pose = () =>
    page.evaluate(() => [
      document.getElementById('tourSeek').value,
      document.querySelector('.earth-pin.active').style.transform,
    ]);
  await settled(page);
  const before = await pose();
  await shot.click();
  await page
    .locator('#photoPreviewDialog[open] #photoPreviewName', { hasText: 'tiga.png' })
    .waitFor();
  await page.keyboard.press('Escape');
  assert.deepEqual(await pose(), before);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.previewPhoto), 'f3');
  assert.equal(await page.locator('.tour-play').getAttribute('aria-label'), 'Putar');
  await act(page, 'next');
  await card(page, 'Pasar contoh');
  assert.equal(
    await page.locator('.tour-card.active .tour-shot').count(),
    0,
    'tanpa bingkai kosong',
  );
  assert.equal(await inked(page, 'Taman contoh', 'Pasar contoh', 0.6), true);
  await act(page, 'next');
  await card(page, 'Taman contoh');
  assert.equal(await shot.getAttribute('data-preview-photo'), 'f4');
  // Berkas foto rusak: bingkainya dilepas, tidak diganti foto lain.
  await shot.locator('img').evaluate((el) => (el.src = 'data:image/png;base64,AA'));
  await page.waitForFunction(() => !document.querySelector('.tour-card.active .tour-shot'));
  assert.deepEqual(problems, []);
});

test('Bumi 3D di ponsel, konteks WebGL dan keluar masuk', { timeout: 120000 }, async (t) => {
  const { page, problems } = await open(t, {
    args: withGpu,
    viewport: { width: 360, height: 800 },
    context: { hasTouch: true, reducedMotion: 'reduce' },
  });
  await page.evaluate(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    window.contexts = [];
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const gl = get.call(this, type, ...rest);
      if (type === 'webgl2' && gl && !window.contexts.includes(gl)) window.contexts.push(gl);
      return gl;
    };
  });
  await enter(page);
  await page.waitForSelector('#earthGlobe.ready');
  for (const size of [
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    const button = await page.locator('[data-earth=show]').boundingBox();
    assert.ok(button.y + button.height < size.height && button.height >= 44);
    const surface = await page.locator('#earthSurface').boundingBox();
    assert.ok(surface.width > size.width * 0.78 && surface.width < size.width * 0.95);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  }
  for (let i = 0; i < 10; i++) {
    await leave(page);
    assert.equal(await page.locator('#timelineView').isVisible(), false);
    await enter(page);
    if (i % 3 === 0) await page.waitForSelector('#earthGlobe.ready');
  }
  await page.waitForSelector('#earthGlobe.ready');
  const alive = await page.evaluate(
    () => window.contexts.filter((gl) => !gl.isContextLost()).length,
  );
  assert.equal(alive, 1, 'hanya satu konteks WebGL hidup');
  await act(page, 'show');
  await act(page, 'sample');
  await page.locator('.earth-pin.cluster').waitFor();
  // Konteks hilang: bumi 2D mengambil alih dan kegiatan tetap dapat dipakai.
  await page.evaluate(() => {
    window.lose = window.contexts.find((gl) => !gl.isContextLost());
    window.lose = window.lose.getExtension('WEBGL_lose_context');
    window.lose.loseContext();
  });
  await page.waitForFunction(() => !document.querySelector('#earthGlobe.ready'));
  await act(page, 'places');
  await page.locator('#earthPlaces button', { hasText: 'Merdeka' }).click();
  assert.equal(await page.locator('.earth-visit').count(), 1);
  const target = await page.locator('.earth-pin.active').boundingBox();
  const panel = await page.locator('#earthPanel').boundingBox();
  assert.ok(target.y + target.height <= panel.y, 'pin di atas lembar bawah');
  assert.deepEqual(problems, []);
});

test(
  'Kembali dari jurnal, titik kembar, sisi belakang dan garis tanggal',
  { timeout: 120000 },
  async (t) => {
    const viewport = { width: 1440, height: 900 };
    const { page, problems } = await open(t, {
      args: withoutGpu,
      viewport,
      context: { reducedMotion: 'reduce' },
    });
    const place = (id, name, lat, lon) => ({
      id,
      name,
      region: '',
      lat,
      lon,
      provider: null,
      providerId: null,
    });
    const visit = (id, start, more = {}) => ({
      id: 'v-' + id,
      place: id,
      start,
      end: null,
      precision: 'time',
      zone: 'Asia/Jakarta',
      source: 'manual',
      sourceId: null,
      note: '',
      photos: [],
      journals: [],
      ...more,
    });
    const state = {
      ...defaultState(),
      places: [
        place('a', 'Lantai satu', -6.9, 107.6),
        place('b', 'Lantai dua', -6.9, 107.6),
        place('c', 'Bogota', 4.7, -74.1),
        place('d', 'Suva', -18.1, 178.4),
        place('e', 'Apia', -13.8, -171.8),
      ],
      visits: [
        visit('a', '2026-05-12T01:00:00.000Z', { journals: ['demoJournal'] }),
        visit('b', '2026-05-12', { precision: 'date', zone: null }),
        visit('c', '2025-03-01T10:00:00.000Z', { zone: '-05:00' }),
        visit('d', '2024-01-01T10:00:00.000Z', { zone: 'Pacific/Fiji' }),
        visit('e', '2024-01-05T10:00:00.000Z', { zone: 'Pacific/Apia' }),
      ],
    };
    await page.setInputFiles('#restore', json({ version: 4, state }));
    await page.click('#restoreConfirm');
    await saved(page);
    await enter(page);
    await act(page, 'show');
    await settled(page);
    const labels = () =>
      page.locator('.earth-pin').evaluateAll((list) => list.map((el) => el.ariaLabel).join('; '));

    // Dua sisi garis tanggal tampil berdekatan, Bogota di balik bumi tetap dapat dicari.
    await act(page, 'period');
    await act(page, 'year', '2024');
    await settled(page);
    const boxes = await page
      .locator('.earth-pin')
      .evaluateAll((list) => list.map((el) => el.getBoundingClientRect().x));
    assert.equal(boxes.length, 2);
    assert.ok(Math.abs(boxes[0] - boxes[1]) < 900);
    await act(page, 'allTime');
    await act(page, 'closePanel');
    await page.evaluate(() => document.querySelector('[data-earth=hide]')?.click());
    await act(page, 'menu');
    await act(page, 'hide');
    await act(page, 'show');
    await act(page, 'places');
    await page.locator('#earthPlaces button', { hasText: 'Lantai satu' }).click();
    await act(page, 'zoomOut');
    assert.doesNotMatch(await labels(), /Bogota/, 'pin di balik bumi tidak tembus');
    await act(page, 'places');
    await page.locator('#earthPlaces button', { hasText: 'Bogota' }).click();
    await settled(page);
    assert.match(await labels(), /Bogota/);
    assert.doesNotMatch(await labels(), /Lantai/);

    // Rentang berjam memisahkan kunjungan tanpa jam. Titik kembar menawarkan pilihan.
    await act(page, 'period');
    await page.fill('#earthRange [name=from]', '2026-05-12');
    await page.fill('#earthRange [name=to]', '2026-05-12');
    await page.locator('#earthRange button').click();
    assert.match(await summary(page), /2 tempat · 2 kunjungan/);
    await act(page, 'closePanel');
    await settled(page);
    await page.locator('.earth-pin.cluster').click();
    await page.getByText('2 tempat di titik ini').waitFor();
    await page.locator('#earthPanel .earth-row', { hasText: 'Lantai satu' }).click();
    await act(page, 'period');
    await page.fill('#earthRange [name=fromTime]', '07:00');
    await page.locator('#earthRange button').click();
    assert.match(await summary(page), /1 tempat · 1 kunjungan/);
    await act(page, 'places');
    await page.locator('.earth-uncertain', { hasText: 'Lantai dua' }).waitFor();

    // Jurnal dibuka, lalu filter, pilihan dan kamera kembali seperti semula.
    await page.locator('#earthPlaces button').click();
    await settled(page);
    const before = await page.locator('.earth-pin.active').getAttribute('style');
    await act(page, 'journal');
    assert.equal(await page.locator('#journalView').isVisible(), true);
    await page.click('#timelineReturn');
    await page.locator('#earthPanelTitle', { hasText: 'Lantai satu' }).waitFor();
    assert.match(await summary(page), /1 tempat · 1 kunjungan/);
    await settled(page);
    assert.equal(await page.locator('.earth-pin.active').getAttribute('style'), before);
    await leave(page, 'albums');
    await enter(page);
    assert.equal(await page.locator('#earthStage').getAttribute('data-mode'), 'idle');
    assert.deepEqual(problems, []);
  },
);
