import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { compile, root } from '../scripts/compile.js';
import { resolutionOf, streetState } from '../src/timeline/base-map.js';
import { distanceKm, localProjection, planeScale, wrapLon } from '../src/timeline/geo.js';
import {
  centerFor,
  fromIsometric,
  isometric,
  mercatorPlane,
  planeFrom,
  scaleOfZoom,
  zoomOf,
} from '../src/timeline/mercator.js';
import { scaleBar } from '../src/timeline/plan.js';
import { buildRouteFixture } from './fixtures/route-tour.js';
import { createRoute, estimateKey, routePairs } from '../src/timeline/route.js';
import { sampleJourney } from '../src/timeline/sample.js';
import {
  areaKinds,
  decodeStreets,
  lineKinds,
  streetInfo,
  streetsCover,
  widthAt,
} from '../src/timeline/streets.js';
import { buildTour, placeSpan } from '../src/timeline/tour.js';

const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≈ ${b}`);
const frames = [
  { width: 1440, height: 840, x: 536, y: 394 }, // panel terbuka
  { width: 1920, height: 1020, x: 960, y: 484 },
  { width: 390, height: 780, x: 195, y: 172 },
];
const world = [
  ['Bandung', -6.914611, 107.602093],
  ['Reykjavik', 64.1466, -21.9426],
  ['Ushuaia', -54.8019, -68.303],
  ['Suva', -18.1416, 178.4419],
  ['Samoa', -13.8333, -171.7667],
];

// Rumus dunia piksel dari dokumentasi Google, ditulis terpisah dari kode yang diuji.
const googlePixel = (lat, lng, zoom) => {
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  const size = 256 * 2 ** zoom;
  return [size * (0.5 + lng / 360), size * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI))];
};

test('Bidang jalan sama dengan rumus piksel Google pada titik kontrol di beberapa belahan bumi', () => {
  for (const [name, lat, lon] of world)
    for (const frame of frames)
      for (const span of [0.6, 2, 25]) {
        const view = { lat, lon, span };
        const k = planeScale(view, frame);
        const zoom = zoomOf(k);
        near(scaleOfZoom(zoom), k, k * 1e-9);
        const center = centerFor(view, k, frame.x, frame.y, frame.width, frame.height);
        const [cx, cy] = googlePixel(center.lat, center.lon, zoom);
        const plane = localProjection(view, frame);
        const d = (span / 111) * 0.3;
        for (const [a, b] of [
          [0, 0],
          [d, d],
          [-d, d],
          [d * 0.5, -d],
        ]) {
          const at = { lat: lat + a, lon: lon + b };
          const [x, y] = googlePixel(at.lat, at.lon, zoom);
          const p = plane.project(at.lat, wrapLon(at.lon));
          // Peta Google memusatkan `center` di tengah wadah. JEJAK menaruh target di frame.x, frame.y.
          near(p.x, frame.width / 2 + x - cx, 0.01);
          near(p.y, frame.height / 2 + y - cy, 0.01);
          const back = plane.unproject(p.x, p.y);
          assert.ok(distanceKm(back, at) < 1e-6, name);
        }
        const target = plane.project(lat, lon);
        near(target.x, frame.x, 1e-6);
        near(target.y, frame.y, 1e-6);
      }
  near(fromIsometric(isometric(-6.9)), -6.9, 1e-12);
});

test('Garis tanggal tidak memutus bidang, dan titik di luar jangkauan Mercator tidak digambar', () => {
  const plane = mercatorPlane({ lat: -17, lon: 179.9 }, 50000, 500, 400);
  const east = plane.project(-17, -179.9);
  near(east.x - 500, ((0.2 * Math.PI) / 180) * 50000, 1e-6);
  near(plane.unproject(east.x, east.y).lon, -179.9, 1e-9);
  assert.equal(plane.project(88, 10).visible, false);
});

test('Proyeksi dibaca dari SDK, dan peta miring atau belum siap ditolak', () => {
  const real = mercatorPlane({ lat: -6.9, lon: 107.6 }, 800000, 312.5, 401.25);
  const view = { lat: -6.91, lon: 107.61, span: 2 };
  const plane = planeFrom(({ lat, lon }) => real.project(lat, lon), view);
  for (const [lat, lon] of [
    [-6.914611, 107.602093],
    [-6.917795, 107.609419],
    [-6.920957, 107.609236],
    [-6.85, 107.7],
  ]) {
    const a = real.project(lat, lon),
      b = plane.project(lat, lon);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01);
  }
  assert.equal(
    planeFrom(() => null, view),
    null,
  );
  const tilted = ({ lat, lon }) => {
    const p = real.project(lat, lon);
    return { x: p.x, y: p.y * 0.8 };
  };
  assert.equal(planeFrom(tilted, view), null);
});

test('Skala yang tertulis sama dengan jarak sebenarnya di layar', () => {
  for (const [, lat, lon] of world)
    for (const frame of frames) {
      const view = { lat, lon, span: 2.2 };
      const plane = localProjection(view, frame);
      const bar = scaleBar(resolutionOf(plane, lat));
      const a = plane.unproject(frame.x - bar.width / 2, frame.y),
        b = plane.unproject(frame.x + bar.width / 2, frame.y);
      near(distanceKm(a, b) / bar.km, 1, 0.002);
      assert.match(bar.text, /^(\d+ m|[\d,.]+ km)$/);
    }
});

test('Data jalan Bandung lengkap, di dalam batas, dan rel serta Jalan Braga berada di tempatnya', () => {
  const { lines, areas, bounds } = decodeStreets();
  assert.ok(lines.length > 5000 && areas.length > 100);
  assert.deepEqual(
    [...new Set(lines.map((l) => l.kind))].sort(),
    [...lineKinds].sort(),
    'semua jenis terpakai',
  );
  assert.ok(areas.every((a) => areaKinds.includes(a.kind)));
  const [south, west, north, east] = bounds;
  for (const { points } of [...lines, ...areas])
    for (let i = 0; i < points.length; i += 2) {
      assert.ok(points[i] >= south - 1e-5 && points[i] <= north + 1e-5);
      assert.ok(points[i + 1] >= west - 1e-5 && points[i + 1] <= east + 1e-5);
    }
  const names = new Set(lines.map((l) => l.name));
  for (const name of [
    'Jalan Braga',
    'Jalan Asia Afrika',
    'Jalan Kebon Kawung',
    'Sungai Cikapundung',
  ])
    assert.ok(
      [...names].some((n) => n.includes(name.replace('Sungai ', ''))),
      name,
    );
  const landmarks = areas.filter((a) => a.kind === 'landmark').map((a) => a.name);
  assert.ok(landmarks.includes('Gedung Merdeka') && landmarks.includes('Stasiun Bandung Selatan'));

  // Jarak titik contoh ke geometri yang dirujuk, dalam meter.
  const meters = (place, list) => {
    let best = Infinity;
    const c = Math.cos((place.lat * Math.PI) / 180) * 111320;
    for (const { points } of list)
      for (let i = 2; i < points.length; i += 2) {
        const ax = (points[i - 1] - place.lon) * c,
          ay = (points[i - 2] - place.lat) * 110574;
        const dx = (points[i + 1] - points[i - 1]) * c,
          dy = (points[i] - points[i - 2]) * 110574;
        const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(ax + dx * u, ay + dy * u));
      }
    return best;
  };
  const [station, braga, merdeka] = sampleJourney().places;
  assert.ok(
    meters(
      braga,
      lines.filter((l) => l.name === 'Jalan Braga'),
    ) < 3,
  );
  assert.ok(
    meters(
      station,
      areas.filter((a) => a.name === 'Stasiun Bandung Selatan'),
    ) < 40,
  );
  assert.ok(
    meters(
      merdeka,
      areas.filter((a) => a.name === 'Gedung Merdeka'),
    ) < 40,
  );
  assert.ok(sampleJourney().places.every((p) => streetsCover(p.lat, p.lon)));
});

test('Cakupan luring disebut apa adanya', () => {
  const frame = frames[1];
  const at = (lat, lon, span) => {
    const view = { lat, lon, span };
    return streetState(view, frame, resolutionOf(localProjection(view, frame), lat));
  };
  assert.equal(at(-6.917, 107.606, 2), 'penuh');
  assert.equal(at(-6.937, 107.606, 2), 'tepi');
  assert.equal(at(-6.2, 106.8, 2), 'luar');
  assert.equal(at(-6.917, 107.606, 300), 'jauh');
  assert.equal(widthAt([10, 6, 2], 0.5), 10);
  assert.equal(widthAt([10, 6, 2], 1), 6);
  assert.equal(widthAt([10, 6, 2], 99), 2);
});

test('Tempat tunggal dan pemberhentian antarkota turun sampai skala jalan', () => {
  assert.ok(placeSpan({ lat: -6.9146, lon: 107.6021 }) < 2.5);
  assert.ok(placeSpan({ lat: -6.91, lon: 107.6 }) > 5, 'presisi kota');
  const { rows } = buildRouteFixture([
    ['a', -6.914611, 107.602093],
    ['b', -7.79712, 110.37053], // Yogyakarta
    ['c', 64.14661, -21.94262],
  ]);
  const { scenes } = buildTour(rows);
  for (const scene of scenes) assert.ok(scene.camera.span < 2.5, 'skala jalan');
  // Di antaranya kamera naik lebih dulu supaya arah perjalanan terbaca.
  assert.ok(scenes[1].peak > 400 && scenes[2].peak > 9000);
});

test('Perkiraan rute terpisah dari rekaman dan hanya tampil bila diminta', () => {
  const { rows, a, b } = buildRouteFixture([
    ['a', -6.914611, 107.602093],
    ['b', -6.920957, 107.609236],
  ]);
  const tour = buildTour(rows);
  assert.deepEqual(routePairs(tour, []), [{ from: a, to: b }]);
  const estimates = new Map([
    [
      estimateKey(a, b),
      [
        [-6.9155, 107.603],
        [-6.919, 107.608],
      ],
    ],
  ]);
  const route = createRoute(tour, [], { estimates });
  const state = { index: 1, arrived: false, travel: 0.5 };
  const plain = route.at(state).active;
  assert.deepEqual(
    plain.pieces.map((p) => p.kind),
    ['link'],
  );
  const shown = route.at(state, { estimated: true }).active;
  assert.deepEqual(
    shown.pieces.map((p) => p.kind),
    ['estimate'],
  );
  assert.ok(shown.head && shown.recorded === false);
  // Lintasan GPS yang sudah ada tidak diganti perkiraan.
  const start = Date.parse(rows[0].visit.end),
    end = rows[1].at;
  const track = [0, 0.5, 1].map((u) => [
    start + (end - start) * u,
    a.lat + (b.lat - a.lat) * u,
    a.lon + (b.lon - a.lon) * u,
  ]);
  assert.deepEqual(routePairs(tour, [track]), []);
  const recorded = createRoute(tour, [track], { estimates }).at(
    { index: 1, arrived: true, travel: 1 },
    { estimated: true },
  );
  assert.deepEqual(
    recorded.done[0].pieces.map((p) => p.kind),
    ['recorded'],
  );
  // Titik yang dikoreksi tidak memakai rute lama.
  const moved = buildRouteFixture([
    ['a', -6.9, 107.6],
    ['b', -6.920957, 107.609236],
  ]);
  const other = createRoute(buildTour(moved.rows), [], { estimates });
  assert.deepEqual(
    other.at(state, { estimated: true }).active.pieces.map((p) => p.kind),
    ['link'],
  );
});

test('Berkas mandiri memuat OpenStreetMap beserta atribusinya, tanpa kode penyedia daring', () => {
  const html = compile();
  assert.match(html, /openstreetmap\.org\/copyright/);
  assert.match(html, /OpenStreetMap contributors/);
  assert.doesNotMatch(html, /googleapis|gm_authFailure|JEJAK_MAPS|JEJAK_ROUTES|\/api\/maps/);
  const online = compile({ online: true });
  assert.match(online, /maps\.googleapis\.com/);
  assert.doesNotMatch(online, /JEJAK_MAPS|JEJAK_ROUTES|routes\.googleapis\.com/);
  const source = readFileSync(resolve(root, 'src/assets/streets/bandung.js'), 'utf8');
  assert.match(source, /ODbL 1\.0/);
  assert.match(streetInfo.updated, /^\d{4}-\d{2}-\d{2}$/);
});
