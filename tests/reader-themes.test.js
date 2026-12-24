import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { root } from '../scripts/compile.js';
import {
  coverPlane,
  dropRoute,
  inPolygon,
  inViewport,
  onPlane,
  panoramaLoop,
  wanderRoute,
} from '../src/reader/theme-geometry.js';
import { createMotion } from '../src/reader/theme-motion.js';
import {
  createThemeSwitcher,
  resolveTheme,
  readTheme,
  saveTheme,
  rememberImages,
} from '../src/reader/theme-switcher.js';

const glass = [
  [0, 0],
  [0.248, 0],
  [0.09, 0.62],
  [0, 0.62],
];
const deferred = () => {
  let settle;
  const promise = new Promise((resolve, reject) => (settle = { resolve, reject }));
  return { promise, ...settle };
};
const settled = () => new Promise((resolve) => setImmediate(resolve));

function switcher() {
  const log = [],
    jobs = {};
  const themes = createThemeSwitcher({
    load: (id) => (jobs[id] = deferred()).promise,
    mount: (id) => log.push(id),
    clear: () => log.push('polos'),
  });
  return { log, jobs, themes };
}

test('Tema tidak dikenal kembali ke Taman', () => {
  const themes = { garden: {}, 'rain-cafe': {} };
  assert.equal(resolveTheme(themes, 'rain-cafe'), 'rain-cafe');
  for (const id of ['', 'hilang', 'toString', '__proto__', undefined])
    assert.equal(resolveTheme(themes, id), 'garden');
});

test('Hanya pilihan tema terakhir yang dipasang', async () => {
  const { log, jobs, themes } = switcher();
  themes.request('garden');
  themes.request('rain-cafe');
  themes.request('sunset-train');
  jobs['sunset-train'].resolve({});
  await settled();
  jobs.garden.resolve({});
  jobs['rain-cafe'].reject(new Error('rusak'));
  await settled();
  assert.deepEqual(log, ['sunset-train']);
});

test('Hasil dekode setelah keluar diabaikan dan latar rusak menjadi pembaca polos', async () => {
  const { log, jobs, themes } = switcher();
  themes.request('garden');
  themes.release();
  jobs.garden.resolve({});
  await settled();
  assert.deepEqual(log, ['polos']);
  themes.request('rain-cafe');
  jobs['rain-cafe'].reject(new Error('rusak'));
  await settled();
  themes.request('garden');
  jobs.garden.resolve({});
  await settled();
  assert.deepEqual(log, ['polos', 'polos', 'garden']);
});

test('Bidang foto menutup layar dan menjaga titik acuan pada objeknya', () => {
  const ratio = 1672 / 941;
  for (const [width, height] of [
    [1200, 800],
    [1366, 768],
    [1920, 1080],
    [2560, 1080],
  ]) {
    for (const focus of [0, 0.2, 0.5]) {
      const plane = coverPlane({ width, height }, ratio, focus);
      assert.ok(plane.left <= 0 && plane.top <= 0);
      assert.ok(plane.left + plane.width >= width - 1e-6);
      assert.ok(plane.top + plane.height >= height - 1e-6);
      assert.ok(Math.abs(plane.width / plane.height - ratio) < 1e-9);
    }
    const left = coverPlane({ width, height }, ratio, 0);
    assert.ok(inViewport({ width, height }, onPlane(left, [0.073, 0.775])));
  }
  const cropped = coverPlane({ width: 1200, height: 1000 }, ratio, 0.5);
  assert.equal(inViewport({ width: 1200, height: 1000 }, onPlane(cropped, [0.02, 0.5])), false);
});

test('Tetes hujan mulai dan berakhir di kaca', () => {
  const plane = coverPlane({ width: 1440, height: 900 }, 1672 / 941, 0);
  for (let i = 0; i < 300; i++) {
    const drop = dropRoute(glass, plane, () => true);
    assert.ok(drop);
    for (const y of [drop.y, drop.y + drop.fall])
      assert.ok(inPolygon(glass, [drop.x / plane.width, y / plane.height]));
  }
  assert.equal(
    dropRoute(glass, plane, () => false),
    null,
  );
});

test('Kunang-kunang tetap di zonanya dan berhenti bila tidak ada ruang', () => {
  const zone = { left: 1230, right: 1440, top: 100, bottom: 880 };
  for (let i = 0; i < 200; i++) {
    const points = wanderRoute(zone, () => true);
    if (!points) continue;
    for (const { x, y } of points)
      assert.ok(x >= zone.left && x <= zone.right && y >= zone.top && y <= zone.bottom);
  }
  assert.equal(
    wanderRoute(zone, () => false),
    null,
  );
});

test('Putaran panorama kembali tepat satu salinan', () => {
  const { step, from, to, duration } = panoramaLoop(2800, 280, 45);
  assert.equal(from - to, step);
  assert.equal(step, 2520);
  assert.equal(duration, 56000);
  assert.ok(from <= -280 && to < from);
});

test('Membersihkan adegan membatalkan semua animasi dan pengulangannya', () => {
  const created = [];
  const element = {
    animate() {
      const animation = { state: 'running' };
      for (const [name, state] of [
        ['pause', 'paused'],
        ['play', 'running'],
        ['cancel', 'cancelled'],
      ])
        animation[name] = () => (animation.state = state);
      created.push(animation);
      return animation;
    },
  };
  const motion = createMotion();
  motion.run(element, [], {});
  motion.repeat(element, () => ({ frames: [], options: {} }));
  created[1].onfinish();
  assert.equal(created.length, 3);
  assert.equal(motion.size, 2);
  motion.pause();
  assert.deepEqual(
    [created[0], created[2]].map(({ state }) => state),
    ['paused', 'paused'],
  );
  motion.play();
  assert.equal(created[2].state, 'running');
  motion.clear();
  assert.equal(motion.size, 0);
  assert.equal(created[2].state, 'cancelled');
  assert.equal(created[2].onfinish, null);
});

test('Setiap tema punya adegan dan hanya satu pengelola', () => {
  const read = (file) => readFileSync(resolve(root, 'src/reader', file), 'utf8');
  const ids = [...read('theme-assets.js').matchAll(/^ {2}'?([a-z-]+)'?: \{/gm)].map(([, id]) => id);
  assert.equal(ids.length, 6);
  const builders = read('theme-scenes.js').split('export const sceneBuilders')[1];
  for (const id of ids.slice(1)) assert.ok(builders.includes("'" + id + "'"), id);
  assert.ok(!/matchMedia|addEventListener/.test(read('garden.js') + read('theme-scenes.js')));
});

test('Pilihan lokal hanya menyimpan ID yang dipilih dan tahan terhadap penyimpanan yang diblokir', () => {
  const themes = { garden: {}, 'rain-cafe': {} };
  const values = new Map(),
    storage = () => ({
      getItem: (key) => values.get(key),
      setItem: (key, id) => values.set(key, id),
    });
  assert.equal(readTheme(themes, storage), 'garden');
  saveTheme('rain-cafe', storage);
  assert.deepEqual([...values], [['jejak-reader-theme', 'rain-cafe']]);
  assert.equal(readTheme(themes, storage), 'rain-cafe');
  for (const bad of ['', '__proto__', 'hilang', '{"id":1}']) {
    values.set('jejak-reader-theme', bad);
    assert.equal(readTheme(themes, storage), 'garden');
  }
  const fail = () => {
    throw new Error('diblokir');
  };
  for (const blocked of [fail, () => ({ getItem: fail, setItem: fail })]) {
    assert.equal(readTheme(themes, blocked), 'garden');
    assert.doesNotThrow(() => saveTheme('rain-cafe', blocked));
  }
});
test('Hanya dua adegan lengkap yang paling baru dipasang disimpan', () => {
  const cache = new Map(),
    assets = { base: {}, layer: {} };
  for (const id of ['a', 'b', 'a', 'c']) rememberImages(cache, id, assets, assets);
  rememberImages(cache, 'd', assets, { base: {} });
  assert.deepEqual([...cache.keys()], ['a', 'c']);
  assert.equal(cache.get('a'), assets);
});
test('Ukuran dan panjang lintasan mengikuti kelompok tetes', () => {
  const plane = coverPlane({ width: 1920, height: 1080 }, 1672 / 941);
  for (const [size, fall] of [
    [
      [3, 6],
      [10, 36],
    ],
    [
      [7, 10],
      [35, 100],
    ],
    [
      [11, 15],
      [90, 200],
    ],
    [
      [6, 13],
      [35, 110],
    ],
  ]) {
    for (let i = 0; i < 80; i++) {
      const drop = dropRoute(
        glass,
        plane,
        () => true,
        Math.random,
        size[0] === 6 ? undefined : { size, fall },
      );
      assert.ok(drop.size >= size[0] && drop.size <= size[1]);
      assert.ok(drop.fall >= fall[0] && drop.fall <= fall[1]);
    }
  }
});
