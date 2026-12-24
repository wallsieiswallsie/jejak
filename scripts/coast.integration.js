import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { output, root } from './compile.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const surf = '#readerScenery canvas.scene-surf';

// Instrument the browser in a fresh profile only. No counters or test hooks in the preview.
function monitor(failure) {
  localStorage.setItem('jejak-reader-theme', 'morning-coast');
  const pending = new Set();
  const stats = (window.surfStats = { draws: 0, listeners: 0, contexts: 0, phase: 0, pending: 0 });
  const request = window.requestAnimationFrame,
    cancel = window.cancelAnimationFrame;
  window.requestAnimationFrame = (callback) => {
    const id = request((t) => {
      pending.delete(id);
      stats.pending = pending.size;
      callback(t);
    });
    pending.add(id);
    stats.pending = pending.size;
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    pending.delete(id);
    stats.pending = pending.size;
    cancel(id);
  };
  const proto = HTMLCanvasElement.prototype;
  for (const method of ['addEventListener', 'removeEventListener']) {
    const original = proto[method];
    proto[method] = function (type, ...args) {
      if (type === 'webglcontextlost') stats.listeners += method === 'addEventListener' ? 1 : -1;
      return original.call(this, type, ...args);
    };
  }
  const get = proto.getContext;
  proto.getContext = function (type, ...args) {
    if (type !== 'webgl2' || !this.matches('.scene-surf')) return get.call(this, type, ...args);
    stats.contexts++;
    if (failure === 'unsupported') return null;
    const gl = get.call(this, type, ...args);
    if (failure === 'init')
      gl.createTexture = () => {
        throw new Error('Simulasi gagal inisialisasi');
      };
    const draw = gl.drawArrays.bind(gl);
    const bind = gl.bindFramebuffer.bind(gl);
    let onScreen = true;
    gl.bindFramebuffer = (target, buffer) => {
      onScreen = !buffer;
      return bind(target, buffer);
    };
    const uniform = gl.uniform1f.bind(gl);
    gl.drawArrays = (...values) => {
      // Simulation passes draw off screen. Only finished frames count.
      if (onScreen) stats.draws++;
      return draw(...values);
    };
    gl.uniform1f = (location, value) => {
      stats.phase = value;
      return uniform(location, value);
    };
    return gl;
  };
}

test('Pesisir Pagi berjalan offline, mengikuti mode baca dan membersihkan WebGL', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.JEJAK_TEST_CHROME });
  t.after(() => browser.close());
  const issues = [];
  async function open(failure) {
    const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => issues.push(e.message));
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) issues.push(m.text().slice(0, 200));
    });
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) issues.push('Permintaan eksternal');
    });
    await page.addInitScript(monitor, failure);
    await page.goto(pathToFileURL(output).href);
    await page.click('#reader');
    await page.waitForSelector('.scene-morning-coast');
    return page;
  }
  const page = await open();
  const stats = () => page.evaluate(() => window.surfStats);
  const session = await page.context().newCDPSession(page);
  async function globalListeners() {
    const counts = [];
    for (const expression of ['window', 'document']) {
      const { result } = await session.send('Runtime.evaluate', { expression });
      const { listeners } = await session.send('DOMDebugger.getEventListeners', {
        objectId: result.objectId,
      });
      counts.push(
        listeners.filter(({ type }) => ['resize', 'visibilitychange'].includes(type)).length,
      );
      await session.send('Runtime.releaseObject', { objectId: result.objectId });
    }
    return counts;
  }
  const active = async () => {
    await page.waitForSelector(surf);
    assert.equal(await page.locator('#readerScenery canvas').count(), 1);
    assert.equal((await stats()).listeners, 1);
  };
  const clean = async () => {
    await page.waitForFunction(() => !window.surfStats.pending && !window.surfStats.listeners);
    assert.equal(await page.locator('#readerScenery canvas').count(), 0);
  };
  await active();
  const originalListeners = await globalListeners();
  assert.deepEqual(
    await page
      .locator(surf)
      .evaluate((c) => [
        c.ariaHidden,
        getComputedStyle(c).pointerEvents,
        !!c.closest('#readerStage'),
      ]),
    ['true', 'none', false],
  );
  await page.waitForTimeout(650);
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
  ]) {
    const oldPhase = (await stats()).phase;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    const before = await stats();
    assert.ok(before.phase >= oldPhase);
    const start = Date.now();
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(1000);
      if (process.env.JEJAK_COAST_SHOTS) {
        await page.screenshot({
          path: resolve(process.env.JEJAK_COAST_SHOTS, width + '-' + i + '.png'),
          clip:
            i === 0
              ? undefined
              : { x: 0, y: 0, width: Math.round(width * 0.23), height: Math.round(height * 0.7) },
        });
      }
    }
    const after = await stats();
    assert.ok(after.phase > before.phase && after.draws > before.draws);
    assert.equal(after.contexts, 1);
    const size = await page.locator(surf).evaluate((c) => [c.width, c.height]);
    console.log(
      width,
      height,
      size,
      'FPS',
      (((after.draws - before.draws) * 1000) / (Date.now() - start)).toFixed(1),
    );
  }
  for (const button of ['#readerNext', '#readerPrev']) {
    const before = await stats();
    const label = await page.textContent('#readerPosition');
    await page.click(button);
    await page.waitForSelector('#readerStage.turning');
    await page.waitForFunction(
      (old) => document.querySelector('#readerPosition').textContent !== old,
      label,
    );
    assert.equal((await stats()).contexts, 1);
    assert.ok((await stats()).phase > before.phase);
  }
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const paused = await stats();
  await page.waitForTimeout(500);
  assert.equal((await stats()).draws, paused.draws);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction((n) => window.surfStats.draws > n, paused.draws);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForSelector('.scene-sea');
  await clean();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await active();
  await page.setViewportSize({ width: 390, height: 844 });
  await clean();
  assert.equal(await page.isVisible('#readerThemeButton'), false);
  assert.equal(await page.isVisible('#readerStage.single'), true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await active();
  for (const theme of ['rain-cafe', 'morning-coast']) {
    await page.click('#readerThemeButton');
    await page.click('[value="' + theme + '"]');
    await page.click('#readerThemeButton');
    await page.waitForSelector('.scene-' + theme);
    if (theme === 'rain-cafe') await clean();
    else await active();
  }
  for (let i = 0; i < 5; i++) {
    await page.click('#leaveReader');
    await clean();
    await page.click('#reader');
    await active();
    await page.waitForTimeout(300);
    assert.equal((await stats()).pending, 1);
    assert.deepEqual(await globalListeners(), originalListeners);
  }
  await page
    .locator(surf)
    .evaluate((c) => c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.waitForSelector('.scene-sea');
  await clean();
  await page.click('#leaveReader');
  await clean();
  await page.close();
  for (const failure of ['init', 'unsupported']) {
    const fallback = await open(failure);
    await fallback.waitForSelector('.scene-sea');
    assert.equal(await fallback.locator(surf).count(), 0);
    assert.equal(await fallback.evaluate(() => window.surfStats.listeners), 0);
    await fallback.close();
  }
  assert.deepEqual(issues, []);
});

test('Simulasi air stabil, pecah, menyapu dan surut dengan perilaku berbeda', async (t) => {
  const { outputFiles } = buildSync({
    stdin: {
      contents:
        "export { createCoastRenderer } from '../src/reader/coast-gl.js';" +
        "export { coastWeather, shoreFrame } from '../src/reader/coast-waves.js';",
      resolveDir: resolve(root, 'scripts'),
    },
    bundle: true,
    format: 'iife',
    globalName: 'coast',
    write: false,
  });
  const browser = await chromium.launch({ executablePath: process.env.JEJAK_TEST_CHROME });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  const samples = await page.evaluate(async () => {
    const { createCoastRenderer, coastWeather, shoreFrame } = window.coast;
    const base = new OffscreenCanvas(256, 144),
      paint = base.getContext('2d');
    paint.fillStyle = '#e7cdae';
    paint.fillRect(0, 0, 256, 144);
    const renderer = createCoastRenderer({ base }, coastWeather, () => {}, 11),
      cell = 4,
      list = [];
    for (let frame = 0; frame < 24 * 30; frame++) {
      renderer.draw(80, 162, frame / 30);
      if (frame % 6) continue;
      const { width, height, data } = renderer.inspect();
      const now = { time: frame / 30, volume: 0, invalid: 0, fastest: 0, edge: 0, bore: 0 };
      const edges = [];
      for (let y = 20; y < height - 20; y++) {
        let edge = 0;
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4,
            depth = data[i];
          if (!(depth >= 0) || !Number.isFinite(data[i + 1] + data[i + 2])) now.invalid++;
          now.volume += depth;
          if (depth < 0.15) continue;
          edge = x;
          const speed = data[i + 1] / depth;
          now.fastest = Math.max(now.fastest, Math.hypot(speed, data[i + 2] / depth));
          const next = data[i + 4] > 0.15 ? data[i + 5] / data[i + 4] : speed;
          now.bore = Math.max(now.bore, (speed - next) / cell);
        }
        edges.push(shoreFrame.sea + edge * cell);
      }
      now.edge = edges.reduce((a, b) => a + b) / edges.length;
      now.uneven = Math.sqrt(
        edges.reduce((sum, edge) => sum + (edge - now.edge) ** 2, 0) / edges.length,
      );
      now.farthest = Math.max(...edges);
      list.push(now);
    }
    renderer.destroy();
    return list;
  });
  const first = samples[0].volume;
  for (const now of samples) {
    assert.equal(now.invalid, 0, 'Nilai rusak pada detik ' + now.time);
    assert.ok(now.fastest < 331, 'Arus terlalu cepat: ' + now.fastest);
    assert.ok(Math.abs(now.volume / first - 1) < 0.15, 'Volume bergeser: ' + now.volume / first);
    assert.ok(now.farthest < 172, 'Sapuan melewati pasir: ' + now.farthest);
  }
  const later = samples.filter(({ time }) => time > 3),
    edges = later.map(({ edge }) => edge),
    steps = edges.slice(1).map((edge, i) => edge - edges[i]);
  assert.ok(Math.max(...edges) - Math.min(...edges) > 40, 'Air tidak menyapu pasir');
  assert.ok(Math.max(...later.map(({ uneven }) => uneven)) > 8, 'Tepi air terlalu lurus');
  // Collapsing fronts: neighbouring cells collide far harder than any smooth swell can.
  assert.ok(Math.max(...later.map(({ bore }) => bore)) > 3, 'Tidak ada muka ombak yang pecah');
  // Uprush is a quick push, drainage takes longer.
  const rushing = steps.filter((step) => step > 1).length,
    draining = steps.filter((step) => step < -1).length;
  assert.ok(draining > rushing, 'Surut ' + draining + ', naik ' + rushing);
  assert.ok(Math.max(...steps) > -1.1 * Math.min(...steps), 'Sapuan tidak lebih cepat dari surut');
});
