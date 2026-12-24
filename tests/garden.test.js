import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { root } from '../scripts/compile.js';
import {
  dragonflyRoute,
  gardenZones,
  inZone,
  landingRoute,
  leavingRoute,
} from '../src/reader/garden-route.js';

const viewport = { width: 1280, height: 720 };
const book = { left: 259, right: 1021 };
const header = { bottom: 88 };
const zones = gardenZones(viewport, book, header);
const extremes = [() => 0, () => 0.5, () => 1];

test('Serangga hanya terbang di ruang kosong di samping buku', () => {
  const size = 44;
  const perch = { x: 150, y: 480 };
  assert.ok(inZone(zones.left, perch, size / 2));
  for (const random of extremes) {
    const paths = [
      landingRoute(zones.left, perch, size, -18, random),
      leavingRoute(zones.left, perch, size, -18, random),
    ];
    for (const point of paths.flat()) {
      assert.ok(point.x + size / 2 <= book.left - 44);
      assert.ok(point.y - size / 2 >= header.bottom);
    }
    const { points } = dragonflyRoute(zones.right, viewport.width, size, random);
    for (const point of points) {
      assert.ok(point.x - size / 2 >= book.right + 44);
      assert.ok(point.y - size / 2 >= header.bottom);
    }
  }
});

test('Kupu-kupu hinggap tepat di bunga dan rute berurutan', () => {
  const perch = { x: 150, y: 480 };
  const landing = landingRoute(zones.left, perch, 44, -18);
  const leaving = leavingRoute(zones.left, perch, 44, -18);
  assert.ok(Math.hypot(landing.at(-1).x - perch.x, landing.at(-1).y - perch.y) < 0.01);
  assert.ok(Math.abs(landing.at(-1).angle + 18) % 360 < 0.01);
  assert.deepEqual([leaving[0].x, leaving[0].y], [perch.x, perch.y]);
  for (const points of [landing, leaving, dragonflyRoute(zones.right, 1280, 44).points]) {
    assert.equal(points[0].offset, 0);
    assert.equal(points.at(-1).offset, 1);
    assert.ok(points.every((point, i) => !i || point.offset >= points[i - 1].offset));
  }
});

test('Ruang sempit tidak menerima serangga', () => {
  const narrow = gardenZones({ width: 1200, height: 800 }, { left: 158, right: 1041 }, header);
  assert.deepEqual(narrow, { left: null, right: null });
});

test('Setiap gambar taman dipakai tepat satu kali di build', () => {
  const folder = resolve(root, 'src/assets/garden');
  const files = existsSync(folder) ? readdirSync(folder) : [];
  const manifest = readFileSync(resolve(root, 'src/reader/garden-assets.js'), 'utf8');
  for (const file of files) assert.equal(manifest.split('/' + file).length, 2, file);
});
