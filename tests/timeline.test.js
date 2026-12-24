import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportBackup, importBackup } from '../src/model/backup.js';
import { copyState, validateBackup } from '../src/model/core.js';
import { defaultState } from '../src/model/defaults.js';
import { dropMissingLinks, validTrack, validVisit } from '../src/model/journey.js';
import { matchesMigration, migrationState, migrationSummary } from '../src/model/migration.js';
import { createCamera } from '../src/timeline/camera.js';
import { clusterPins } from '../src/timeline/cluster.js';
import {
  mergePlaces,
  putPlace,
  putVisit,
  removeVisit,
  splitVisit,
} from '../src/timeline/commands.js';
import {
  allTime,
  clipTracks,
  dayRange,
  monthRange,
  selectVisits,
  summaryText,
} from '../src/timeline/filter.js';
import {
  distanceKm,
  fitView,
  globeProjection,
  localProjection,
  pathBetween,
  toLatLon,
  toVector,
  wrapLon,
} from '../src/timeline/geo.js';
import { planImport, readTimeline, timelineSegments } from '../src/timeline/google.js';
import { cleanMetadata } from '../src/timeline/photo-metadata.js';
import { parseCoordinate, parsePair, suggestPlaces } from '../src/timeline/places.js';
import { createRecorder } from '../src/timeline/record.js';
import { sampleJourney } from '../src/timeline/sample.js';
import { detectStays } from '../src/timeline/stays.js';
import { gapText, toInstant, validZone, visitTime } from '../src/timeline/time.js';
import { buildTour, evaluate, stopTime } from '../src/timeline/tour.js';

const wib = 'Asia/Jakarta';
const place = (id, lat, lon, more = {}) => ({
  id,
  name: id,
  region: '',
  lat,
  lon,
  provider: null,
  providerId: null,
  ...more,
});
const visit = (id, placeId, start, end = null, more = {}) => ({
  id,
  place: placeId,
  start,
  end,
  precision: 'time',
  zone: wib,
  source: 'manual',
  sourceId: null,
  note: '',
  photos: [],
  journals: [],
  ...more,
});
const at = (text) => new Date(text + ':00+07:00').toISOString();
const near = (a, b, tolerance) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} harus dekat dengan ${b}`);

/* ---------- Geografi ---------- */
const frame = { width: 1000, height: 800, x: 480, y: 390 };

test('Titik kontrol, vektor dan kedua proyeksi memakai satu konvensi', () => {
  const points = [
    [-6.1754, 106.8272], // Jakarta
    [-0.8762, 131.2558], // Sorong
    [51.4779, 0], // Greenwich
    [-17, 179.9],
    [-17, -179.9],
  ];
  const [x, , z] = toVector(0, 90);
  near(x, 0, 1e-12);
  near(z, -1, 1e-12);
  for (const [lat, lon] of points) {
    const back = toLatLon(toVector(lat, lon));
    near(back.lat, lat, 1e-9);
    near(wrapLon(back.lon - lon), 0, 1e-9);
    for (const make of [globeProjection, localProjection]) {
      const view = { lat: lat + 0.4, lon: lon - 0.3, span: 900 };
      const projection = make(view, frame);
      const p = projection.project(lat, lon);
      assert.equal(p.visible, true);
      const again = projection.unproject(p.x, p.y);
      near(again.lat, lat, 1e-6);
      near(wrapLon(again.lon - lon), 0, 1e-6);
      const center = projection.project(view.lat, view.lon);
      near(center.x, frame.x, 1e-6);
      near(center.y, frame.y, 1e-6);
      // Utara di atas, timur di kanan.
      assert.ok(projection.project(view.lat + 1, view.lon).y < center.y);
      assert.ok(projection.project(view.lat, view.lon + 1).x > center.x);
    }
  }
  const view = { lat: -2, lon: 118, span: 12000 };
  assert.equal(globeProjection(view, frame).project(2, -62).visible, false);
  assert.equal(globeProjection(view, frame).project(40, -74).visible, false);
});

test('Bumi dan denah lokal berhimpit saat berganti tampilan', () => {
  const view = { lat: -6.9, lon: 107.6, span: 800 };
  const a = globeProjection(view, frame),
    b = localProjection(view, frame);
  for (const [lat, lon] of [
    [-6.5, 107.2],
    [-7.8, 108.9],
    [-5.4, 106.1],
  ]) {
    const p = a.project(lat, lon),
      q = b.project(lat, lon);
    assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 16);
  }
});

test('Jalur kamera aman di garis tanggal, titik identik, antipode dan kutub', () => {
  const across = pathBetween({ lat: -17, lon: 179 }, { lat: -17, lon: -179 });
  for (let i = 0; i <= 10; i++) assert.ok(Math.abs(across(i / 10).lon) > 178.9);
  const same = pathBetween({ lat: 1, lon: 2 }, { lat: 1, lon: 2 })(0.5);
  near(same.lat, 1, 1e-9);
  near(same.lon, 2, 1e-9);
  for (const [a, b] of [
    [
      { lat: -2, lon: 118 },
      { lat: 2, lon: -62 },
    ],
    [
      { lat: 65, lon: 20 },
      { lat: 66, lon: -160 },
    ],
  ]) {
    const path = pathBetween(a, b);
    let last = path(0);
    for (let i = 1; i <= 100; i++) {
      const p = path(i / 100);
      assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) < 80);
      assert.ok(Math.abs(wrapLon(p.lon - last.lon)) < 4, 'bujur tidak melompat');
      last = p;
    }
    near(last.lat, b.lat, 1e-6);
  }
});

test('Cakupan melihat semua tempat termasuk di sekitar garis tanggal', () => {
  const home = { lat: 4, lon: 114, span: 17000 };
  const view = fitView([place('a', -17, 178), place('b', -14, -172)], frame, home);
  assert.ok(Math.abs(view.lon) > 175);
  assert.ok(view.span < 3000);
  assert.deepEqual(fitView([], frame, home), home);
});

/* ---------- Waktu dan filter ---------- */
test('Zona Indonesia, lompatan jam musim dan tanggal tanpa jam', () => {
  const iso = new Date(toInstant('2026-05-12', '09:15', 'Asia/Jayapura')).toISOString();
  assert.equal(iso, '2026-05-12T00:15:00.000Z');
  assert.equal(
    visitTime(visit('v', 'p', iso, null, { zone: 'Asia/Jayapura' }), wib).time,
    '09.15 WIT',
  );
  assert.match(visitTime(visit('v', 'p', iso, null, { zone: null }), wib).time, /zona asal belum/);
  const day = visit('v', 'p', '2026-05-12', null, { precision: 'date', zone: null });
  assert.deepEqual(visitTime(day, wib), { date: '12 Mei 2026', time: 'Jam tidak diketahui' });
  assert.equal(validVisit(day), true);
  assert.equal(validVisit({ ...day, zone: wib }), false);
  // Jam yang hilang saat New York maju satu jam tetap menghasilkan instan yang sah.
  assert.ok(Number.isFinite(toInstant('2026-03-08', '02:30', 'America/New_York')));
  assert.equal(validZone('Asia/Makassar'), true);
  assert.equal(validZone('+07:00'), true);
  for (const bad of ['', 'Mars/Base', '+25:00', '../etc', null])
    assert.equal(validZone(bad), false);
});

const sample = sampleJourney(['a', 'b', 'c']);

test('Data contoh: semua waktu, 12 Mei dan Agustus', () => {
  const all = selectVisits(sample, allTime, wib);
  assert.equal(summaryText(all), '3 tempat · 5 kunjungan');
  assert.equal(all.places.find((g) => g.place.name === 'Stasiun Bandung').visits.length, 3);
  const may = selectVisits(sample, dayRange('2026-05-12'), wib);
  assert.equal(summaryText(may), '3 tempat · 4 kunjungan');
  assert.deepEqual(
    may.rows.map((r) => r.place.name),
    ['Stasiun Bandung', 'Jalan Braga', 'Gedung Merdeka', 'Stasiun Bandung'],
  );
  const august = selectVisits(sample, monthRange('2026-08'), wib);
  assert.equal(summaryText(august), '1 tempat · 1 kunjungan');
  assert.deepEqual(august.rows[0].visit.photos, []);
  assert.deepEqual(august.tracks, []);
  // Mengganti filter bolak-balik selalu kembali ke jumlah yang sama.
  assert.equal(summaryText(selectVisits(sample, allTime, wib)), '3 tempat · 5 kunjungan');
});

test('Tengah malam, momen, batas setengah terbuka dan zona filter', () => {
  const data = {
    places: [place('p', 0, 0), place('q', 1, 1)],
    visits: [
      visit('malam', 'p', at('2026-05-12T23:30'), at('2026-05-13T00:30')),
      visit('momen', 'q', at('2026-05-13T00:00')),
      visit('usai', 'q', at('2026-05-11T22:00'), at('2026-05-12T00:00')),
      visit('tanggal', 'p', '2026-05-12', null, { precision: 'date', zone: null }),
    ],
    tracks: [],
  };
  const ids = (range, zone = wib) =>
    selectVisits(data, range, zone)
      .rows.map((r) => r.visit.id)
      .sort();
  assert.deepEqual(ids(dayRange('2026-05-12')), ['malam', 'tanggal']);
  assert.deepEqual(ids(dayRange('2026-05-13')), ['malam', 'momen']);
  assert.deepEqual(ids(dayRange('2026-05-11')), ['usai']);
  // 00.00 WIB masih tanggal 12 di UTC.
  assert.ok(ids(dayRange('2026-05-12'), 'UTC').includes('momen'));
  const hours = { kind: 'custom', from: '2026-05-12', to: '2026-05-12', fromTime: '09:00' };
  const partial = selectVisits(data, hours, wib);
  assert.deepEqual(
    partial.uncertain.map((r) => r.visit.id),
    ['tanggal'],
  );
  assert.deepEqual(
    partial.rows.map((r) => r.visit.id),
    ['malam'],
  );
  assert.ok(selectVisits(data, allTime, wib).rows.find((r) => r.visit.id === 'malam').orderUnknown);
});

test('Lintasan terpotong pada jeda dan batas filter', () => {
  const t = Date.parse('2026-05-12T01:00:00Z');
  const points = [0, 1, 2, 30, 31, 32].map((m) => [t + m * 60000, m / 1000, 0, 5]);
  const track = { id: 't', source: 'gps', sourceId: null, points };
  assert.equal(validTrack(track), true);
  assert.equal(validTrack({ ...track, points: [points[1], points[0]] }), false);
  const clip = (start, end) => clipTracks([track], { start, end }).map((p) => p.length);
  assert.deepEqual(clip(-Infinity, Infinity), [3, 3]);
  assert.deepEqual(clip(t, t + 31.5 * 60000), [3, 2]);
});

/* ---------- Cluster ---------- */
test('Cluster menghitung tempat, tidak menutupi tempat aktif dan tidak menyatukan yang terpisah', () => {
  const item = (x, y, solo = false) => ({ x, y, solo, group: { place: { id: x + ',' + y } } });
  const total = (list) => list.reduce((n, c) => n + c.items.length, 0);
  const close = clusterPins([item(100, 100), item(104, 101), item(400, 100)]);
  assert.equal(close.length, 2);
  assert.equal(total(close), 3);
  const active = clusterPins([item(100, 100, true), item(104, 101), item(106, 101)]);
  assert.equal(active.find((c) => c.solo).items.length, 1);
  assert.equal(total(active), 3);
});

/* ---------- Pemutar ---------- */
const tourOf = (range = allTime, data = sample) => buildTour(selectVisits(data, range, wib).rows);

test('Tur berurutan, seek mundur deterministik dan akhir ditahan', () => {
  const tour = tourOf(dayRange('2026-05-12'));
  assert.deepEqual(
    tour.scenes.map((s) => s.row.place.name),
    ['Stasiun Bandung', 'Jalan Braga', 'Gedung Merdeka', 'Stasiun Bandung'],
  );
  const times = Array.from({ length: 200 }, (_, i) => (i / 199) * tour.duration);
  const forward = times.map((t) => evaluate(tour, t));
  const backward = [...times].reverse().map((t) => evaluate(tour, t));
  assert.deepEqual(forward, backward.reverse());
  assert.equal(evaluate(tour, tour.duration + 99).ended, true);
  assert.equal(evaluate(tour, tour.duration + 99).index, 3);
  assert.equal(evaluate(tour, 0).arrived, true);
  assert.equal(evaluate(tour, stopTime(tour, 2)).row.place.name, 'Gedung Merdeka');
  for (const s of tour.scenes) {
    assert.ok(s.end - s.arrive >= 2 && s.end - s.arrive <= 4);
    if (s.from && s.km > 0.005) assert.ok(s.arrive - s.start >= 0.6 && s.arrive - s.start <= 1.2);
  }
});

test('Jeda tiga bulan dipadatkan dan kunjungan ulang tidak membuat penerbangan palsu', () => {
  const tour = tourOf();
  const last = tour.scenes.at(-1);
  assert.equal(last.gap, '3 bulan kemudian');
  assert.equal(last.km, 0);
  assert.ok(tour.duration < 30);
  const middle = evaluate(tour, (last.start + last.arrive) / 2);
  near(middle.camera.lat, last.camera.lat, 1e-6);
  assert.equal(gapText(3600000), '');
  assert.equal(tourOf(monthRange('2026-08')).scenes.length, 1);
  assert.equal(evaluate(tourOf(monthRange('2026-01')), 0), null);
});

test('Kamera tur halus, tidak menembus bumi dan memakai arah terdekat di garis tanggal', () => {
  const data = {
    places: [
      place('fiji', -17.8, 178),
      place('samoa', -13.8, -171.8),
      place('sorong', -0.9, 131.3),
    ],
    visits: [
      visit('1', 'fiji', at('2026-01-01T08:00')),
      visit('2', 'samoa', at('2026-01-02T08:00')),
      visit('3', 'sorong', at('2026-01-03T08:00')),
    ],
    tracks: [],
  };
  const tour = tourOf(allTime, data);
  let last = evaluate(tour, 0).camera,
    speed = 0;
  for (let t = 0; t < tour.duration; t += 1 / 60) {
    const c = evaluate(tour, t).camera;
    const step = Math.abs(wrapLon(c.lon - last.lon));
    assert.ok(step < 2.5, 'tidak ada putaran 358 derajat');
    assert.ok(Math.abs(step - speed) < 0.25, 'kecepatan tidak melonjak');
    assert.ok(c.span >= 0.18);
    speed = step;
    last = c;
  }
  const far = tour.scenes[2];
  assert.ok(far.arrive - far.start >= 1.5 && far.arrive - far.start <= 3);
});

test('Kamera: satu pemegang, terbang selesai tepat dan gerak dikurangi langsung tiba', () => {
  const camera = createCamera({ lat: 0, lon: 170, span: 9000 });
  camera.fly({ lat: 10, lon: -170, span: 50 });
  assert.equal(camera.owner, 'flight');
  for (let i = 0; i < 400 && camera.moving; i++) camera.step(1 / 60);
  assert.equal(camera.owner, 'user');
  assert.ok(camera.near({ lat: 10, lon: -170, span: 50 }));
  camera.fly({ lat: 0, lon: 0, span: 100 }, { reduced: true, then: 'tour' });
  assert.equal(camera.owner, 'tour');
  assert.equal(camera.moving, false);
});

/* ---------- Arsip ---------- */
const archive = () => {
  const state = defaultState();
  const photo = state.photos[0].id;
  Object.assign(state, sampleJourney([photo]));
  state.visits[1] = { ...state.visits[1], journals: [state.journals[0].id] };
  return state;
};

test('Cadangan memulihkan perjalanan dan menolak data rusak', () => {
  const state = archive();
  assert.equal(validateBackup(state), true);
  assert.deepEqual(importBackup(exportBackup(state)), state);
  const broken = [
    (s) => (s.places[0] = { ...s.places[0], lat: 91 }),
    (s) => (s.visits[0] = { ...s.visits[0], place: 'hilang' }),
    (s) => (s.visits[0] = { ...s.visits[0], photos: ['hilang'] }),
    (s) => (s.visits[0] = { ...s.visits[0], end: '2020-01-01T00:00:00.000Z' }),
    (s) => (s.visits[0] = { ...s.visits[0], asing: 1 }),
    (s) => s.visits.push(s.visits[0]),
    (s) => (s.tracks = [{ id: 't', source: 'gps', sourceId: null, points: [[1, 0, 0, 1]] }]),
    (s) => (s.places = {}),
  ];
  for (const damage of broken) {
    const copy = copyState(state);
    damage(copy);
    assert.equal(validateBackup(copy), false);
  }
});

test('Migrasi akun mempertahankan perjalanan dan sidik jari arsip lama', () => {
  const state = archive();
  const normal = migrationState({ version: 4, state });
  assert.equal(normal.visits.length, 5);
  assert.equal(migrationSummary(normal).visits, 5);
  assert.equal(matchesMigration(normal, copyState(state)), true);
  const { places, visits, tracks, ...old } = defaultState();
  assert.ok(places && visits && tracks);
  assert.equal('visits' in migrationState({ version: 3, state: old }), false);
});

test('Hapus, gabung dan pisah tidak merusak foto, jurnal atau kunjungan lain', () => {
  const state = archive();
  const before = structuredClone(state);
  const less = removeVisit(state, 'contoh-2');
  assert.equal(less.visits.length, 4);
  assert.equal(
    less.places.some((p) => p.id === 'contoh-braga'),
    false,
  );
  assert.equal(removeVisit(state, 'contoh-1').places.length, 3);
  const merged = mergePlaces(state, 'contoh-merdeka', 'contoh-braga');
  assert.equal(merged.visits.filter((v) => v.place === 'contoh-braga').length, 2);
  const split = splitVisit(state, 'contoh-4', place('baru', -6.91, 107.6));
  assert.equal(split.visits.filter((v) => v.place === 'contoh-stasiun').length, 2);
  assert.equal(putPlace(state, { ...state.places[0], name: 'X' }).places[0].name, 'X');
  assert.equal(
    putVisit(state, visit('n', 'baru', at('2026-01-01T01:00')), place('baru', 0, 0)).places.length,
    4,
  );
  assert.deepEqual(state, before, 'perintah tidak mengubah masukannya');
  state.photos.shift();
  dropMissingLinks(state);
  assert.deepEqual(state.visits[0].photos, []);
});

/* ---------- Sumber data ---------- */
test('Saran tempat mengikuti jarak dan nama tanpa menggabungkan sendiri', () => {
  const places = [place('kafe', -6.9186, 107.6098), place('sebelah', -6.91865, 107.60985)];
  const found = suggestPlaces(places, { lat: -6.91861, lon: 107.6098, name: ' Sebelah ' });
  assert.deepEqual(
    found.map((s) => s.place.id),
    ['sebelah', 'kafe'],
  );
  assert.deepEqual(suggestPlaces(places, { lat: -6.93, lon: 107.6 }), []);
  assert.deepEqual(parsePair('-6.9147°, 107.6025°'), { lat: -6.9147, lon: 107.6025 });
  assert.deepEqual(parsePair('geo:-6.9,107.6'), { lat: -6.9, lon: 107.6 });
  for (const bad of ['91, 0', '0, 181', 'a, b', '', null, '1,2,3'])
    assert.equal(parsePair(bad), null);
  assert.equal(parseCoordinate('-6,5'), -6.5);
  assert.ok(Number.isNaN(parseCoordinate('6e3')));
});

let counter = 0;
const uid = () => 'id' + ++counter;
const segments = JSON.parse(readFileSync(new URL('./fixtures/timeline.json', import.meta.url)));

test('Impor Google: hitungan, impor ulang dan koreksi tetap utuh', async () => {
  const parsed = await readTimeline(segments);
  assert.equal(parsed.format, 'Android');
  const empty = { places: [], visits: [], tracks: [] };
  const plan = planImport(empty, parsed, { zone: wib, uid });
  assert.deepEqual(plan.counts, {
    places: 2,
    newPlaces: 2,
    visits: 3,
    tracks: 1,
    duplicates: 0,
    ambiguous: 0,
    unknownZone: 1,
    failed: 3,
  });
  assert.equal(plan.next.visits[0].zone, '+07:00');
  const state = { ...defaultState(), ...plan.next };
  assert.equal(validateBackup(state), true);
  // Nama dan waktu yang sudah dikoreksi tidak tertimpa.
  state.places[0] = { ...state.places[0], name: 'Rumah nenek' };
  state.visits[0] = { ...state.visits[0], note: 'dikoreksi' };
  const again = planImport(state, parsed, { zone: wib, uid });
  assert.equal(again.counts.visits, 0);
  assert.equal(again.counts.tracks, 0);
  assert.equal(again.counts.duplicates, 3);
  assert.deepEqual(again.next.places, state.places);
  assert.deepEqual(again.next.visits, state.visits);
  const part = planImport(empty, parsed, { zone: wib, uid, range: { from: '2026-05-13' } });
  assert.equal(part.counts.visits, 1);
});

test('Impor Google: tempat berdekatan ditawarkan, bukan disatukan', async () => {
  const parsed = await readTimeline(segments);
  const data = { places: [place('lama', -6.91472, 107.60251)], visits: [], tracks: [] };
  const plan = planImport(data, parsed, { zone: wib, uid });
  assert.equal(plan.counts.ambiguous, 1);
  assert.equal(plan.next.places.length, 3);
  const key = plan.ambiguous[0].key;
  const chosen = planImport(data, parsed, { zone: wib, uid, choices: { [key]: 'lama' } });
  assert.equal(chosen.next.places.length, 2);
  assert.equal(chosen.next.visits.filter((v) => v.place === 'lama').length, 2);
});

test('Impor Google: varian iPhone, format asing dan pembatalan', async () => {
  const phone = [
    {
      startTime: '2026-05-12T08:00:00.000+07:00',
      endTime: '2026-05-12T08:25:00.000+07:00',
      visit: { topCandidate: { placeID: 'x', placeLocation: 'geo:-6.9147,107.6025' } },
    },
    {
      startTime: '2026-05-12T08:25:00.000+07:00',
      endTime: '2026-05-12T09:00:00.000+07:00',
      timelinePath: [
        { point: 'geo:-6.9147,107.6025', durationMinutesOffsetFromStartTime: '0' },
        { point: 'geo:-6.9160,107.6050', durationMinutesOffsetFromStartTime: '6' },
      ],
    },
  ];
  const parsed = await readTimeline(phone);
  assert.deepEqual([parsed.format, parsed.visits.length, parsed.points.length], ['iPhone', 1, 2]);
  for (const bad of [{}, null, [], { timelineObjects: [] }, { locations: [] }, 'teks'])
    assert.throws(() => timelineSegments(bad), /belum didukung|bukan ekspor/);
  const abort = new AbortController();
  const many = {
    semanticSegments: Array.from({ length: 5000 }, () => segments.semanticSegments[0]),
  };
  const reading = readTimeline(many, { signal: abort.signal });
  abort.abort();
  await assert.rejects(reading, { name: 'AbortError' });
});

test('Metadata foto hanya meneruskan GPS, waktu dan offset yang sah', () => {
  const raw = {
    latitude: -6.9147,
    longitude: 107.6025,
    DateTimeOriginal: '2026:05:12 08:05:09',
    OffsetTimeOriginal: '+07:00',
    SerialNumber: 'rahasia',
  };
  assert.deepEqual(cleanMetadata(raw), {
    lat: -6.9147,
    lon: 107.6025,
    date: '2026-05-12',
    time: '08:05:09',
    zone: '+07:00',
  });
  const none = { lat: null, lon: null, date: null, time: null, zone: null };
  assert.deepEqual(cleanMetadata(undefined), none);
  assert.deepEqual(
    cleanMetadata({ latitude: 0, longitude: 0, DateTimeOriginal: '0000:00:00 00:00:00' }),
    none,
  );
});

test('Dugaan singgah tahan drift dan lompatan, serta tidak menebak selama jeda', () => {
  const t = Date.parse('2026-05-12T01:00:00Z');
  const step = (minutes, lat, lon, acc = 12) => [t + minutes * 60000, lat, lon, acc];
  const drift = Array.from({ length: 12 }, (_, i) =>
    step(i, -6.9147 + ((i % 3) - 1) * 0.00012, 107.6025 + ((i % 2) - 0.5) * 0.0002),
  );
  drift[5] = step(5, -6.92, 107.61, 40); // lompatan sesaat
  const [stay, ...rest] = detectStays([drift]);
  assert.equal(rest.length, 0);
  assert.equal((stay.end - stay.start) / 60000, 11);
  assert.ok(distanceKm(stay, { lat: -6.9147, lon: 107.6025 }) < 0.03);
  assert.deepEqual(
    detectStays([[step(0, 0, 0), step(1, 0, 0), step(60, 0, 0), step(61, 0, 0)]]),
    [],
  );
  assert.deepEqual(
    detectStays([Array.from({ length: 10 }, (_, i) => step(i, -6.9 + i * 0.002, 107.6))]),
    [],
  );
});

test('Perekam: izin ditolak, akurasi buruk, tab tersembunyi dan berhenti', () => {
  let ok, fail;
  const cleared = [];
  const geo = {
    watchPosition: (a, b) => ((ok = a), (fail = b), 7),
    clearWatch: (id) => cleared.push(id),
  };
  const recorder = createRecorder(() => {}, geo);
  assert.equal(recorder.watching, false);
  recorder.start();
  const send = (timestamp, accuracy = 10) =>
    ok({ coords: { latitude: 1, longitude: 2, accuracy }, timestamp });
  send(1000);
  send(1000); // stempel waktu berulang
  send(2000, 500);
  send(3000);
  recorder.hide();
  send(9000);
  assert.equal(recorder.state.ignored, 2);
  assert.deepEqual(
    recorder.stop().map((p) => p.length),
    [2, 1],
  );
  assert.deepEqual(cleared, [7]);
  recorder.start();
  fail({ code: 1 });
  assert.equal(recorder.state.status, 'paused');
  assert.equal(recorder.watching, false);
  assert.match(recorder.state.error, /ditolak/);
  const none = createRecorder(() => {}, undefined);
  none.start();
  assert.equal(none.state.status, 'off');
});
