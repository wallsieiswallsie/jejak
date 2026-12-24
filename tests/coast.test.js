import assert from 'node:assert/strict';
import test from 'node:test';
import { causticMesh, flowStep } from '../src/reader/coast-gl.js';
import { waterSize } from '../src/reader/coast.js';
import {
  coastWeather,
  createGusts,
  createRandom,
  createSwell,
  dispersion,
  rippleSpectrum,
  shoreFrame,
  waveSlots,
} from '../src/reader/coast-waves.js';
import { coverPlane } from '../src/reader/theme-geometry.js';

// Collects every wave that crosses the offshore edge, once each.
function arrivals(seed, seconds) {
  const swell = createSwell(coastWeather, createRandom(seed)),
    shape = new Float32Array(waveSlots * 4),
    bend = new Float32Array(waveSlots * 2),
    seen = new Map();
  for (let time = 0; time < seconds; time += 1 / 30) {
    swell.fill(time, shape, bend);
    for (let i = 0; i < waveSlots; i++) {
      assert.ok(i === 0 || shape[i * 4] > shape[i * 4 - 4], 'Ombak tidak berurutan');
      seen.set(shape[i * 4], { height: shape[i * 4 + 1], width: shape[i * 4 + 2] });
    }
  }
  return [...seen].map(([at, wave]) => ({ at, ...wave })).sort((a, b) => a.at - b.at);
}

test('Jalur simulasi tetap di dalam canvas dan di luar kain', () => {
  const { origin, landward, land, top, length } = shoreFrame;
  assert.ok(Math.abs(Math.hypot(...landward) - 1) < 1e-3);
  // Nothing is drawn beyond the landward edge, however far a wave runs up.
  for (let along = top; along <= top + length; along++) {
    const x = origin[0] + land * landward[0] - along * landward[1],
      y = origin[1] + land * landward[1] + along * landward[0];
    if (y < 0 || y > 1440 || x < 0) continue;
    assert.ok(x < 640 && y < 1296, 'Batas canvas pada y=' + y);
    assert.ok(x < 670 - 0.43 * y, 'Batas pasir pada y=' + y);
  }
  // The strip covers the whole sea corner and generates waves out of sight.
  for (const [x, y] of [
    [0, 0],
    [0, 1000],
    [404, 0],
  ]) {
    const across = (x - origin[0]) * landward[0] + (y - origin[1]) * landward[1],
      along = -(x - origin[0]) * landward[1] + (y - origin[1]) * landward[0];
    assert.ok(across > shoreFrame.sea + 92 && across < land);
    assert.ok(along > top && along < top + length);
  }
});

test('Ombak datang berkelompok dengan jeda dan kekuatan yang tidak berulang', () => {
  const waves = arrivals(4, 600);
  const gaps = waves.slice(1).map((wave, i) => wave.at - waves[i].at);
  assert.ok(gaps.every((gap) => gap >= 5 && gap <= 10.5));
  assert.ok(gaps.some((gap) => gap < 6) && gaps.some((gap) => gap > 8));
  const heights = waves.map(({ height }) => height),
    mean = heights.reduce((a, b) => a + b) / heights.length,
    spread = Math.sqrt(heights.reduce((sum, h) => sum + (h - mean) ** 2, 0) / heights.length);
  assert.ok(spread / mean > 0.12 && spread / mean < 0.35);
  // No run of four arrivals comes back with the same rhythm.
  const runs = gaps.slice(3).map((_, i) => gaps.slice(i, i + 4).map((gap) => gap.toFixed(1)) + '');
  assert.equal(new Set(runs).size, runs.length);
  assert.notDeepEqual(waves.slice(0, 5), arrivals(5, 600).slice(0, 5));
  assert.deepEqual(waves, arrivals(4, 600));
});

test('Riak mengikuti dispersi kedalaman terbatas', () => {
  const g = coastWeather.gravity;
  // Deep water tends to sqrt(g k), shallow water to k sqrt(g h).
  assert.ok(Math.abs(dispersion(1, 50, g) / Math.sqrt(g) - 1) < 1e-6);
  assert.ok(Math.abs(dispersion(0.001, 10, g) / (0.001 * Math.sqrt(g * 10)) - 1) < 1e-3);
  const { waves, sizes, count } = rippleSpectrum(coastWeather, createRandom(3));
  let steepness = 0;
  for (let i = 0; i < count; i++) {
    const k = Math.hypot(waves[i * 4], waves[i * 4 + 1]);
    assert.ok(Math.abs(waves[i * 4 + 2] / dispersion(k, 22, g) - 1) < 1e-4);
    steepness += (k * sizes[i * 2]) ** 2 / 2;
  }
  assert.ok(Math.sqrt(steepness) < 0.1, 'Permukaan terlalu curam');
});

test('Hembusan angin muncul bergantian lalu air tenang kembali', () => {
  const gusts = createGusts(coastWeather, createRandom(9)),
    gust = new Float32Array(3),
    starts = [];
  let calm = true,
    quiet = 0;
  for (let time = 0; time < 300; time += 1 / 30) {
    gusts.fill(time, gust);
    assert.ok(gust[2] >= 0 && gust[2] <= coastWeather.wind);
    if (gust[2] === 0) quiet++;
    if (calm && gust[2] > 0) starts.push(time);
    calm = gust[2] === 0;
  }
  assert.ok(quiet > 300, 'Tidak ada masa tenang');
  for (let i = 1; i < starts.length; i++) {
    const gap = starts[i] - starts[i - 1];
    assert.ok(gap > 5 && gap < 24, 'Jarak hembusan ' + gap);
  }
});

test('Langkah simulasi dan jala cahaya memenuhi batasnya', () => {
  // Fastest wave the solver allows: capped flow plus celerity over the deepest bed.
  assert.ok((330 + Math.sqrt(coastWeather.gravity * 45)) * flowStep < 4);
  const { grid, indices } = causticMesh();
  assert.equal(indices.length % 6, 0);
  assert.ok(indices.every((index) => index < grid[0] * grid[1]));
});

test('Resolusi pesisir mengikuti bidang foto dengan batas DPR dan jumlah piksel', () => {
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ]) {
    const box = coverPlane({ width, height }, 16 / 9);
    const [w, h] = waterSize(box, 3, 1);
    assert.deepEqual([w, h], waterSize(box, 1.5, 1));
    assert.ok(w * h <= 480000);
    assert.ok(Math.abs(w / h - 640 / 1296) < 0.003);
    const [low] = waterSize(box, 3, 0.6);
    assert.ok(low < w);
  }
});
