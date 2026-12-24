import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { crossesCard, layoutCards, leader } from '../src/timeline/annotate.js';
import { mergePlaces, putPlace, putVisit, splitVisit } from '../src/timeline/commands.js';
import { allTime, dayRange, selectVisits } from '../src/timeline/filter.js';
import { distanceKm, globeProjection } from '../src/timeline/geo.js';
import { photoLabel, visitPhotos } from '../src/timeline/photo-pick.js';
import { visibleRuns } from '../src/timeline/plan.js';
import {
  createRoute,
  cutSegment,
  recordedParts,
  routeRegions,
  travelled,
} from '../src/timeline/route.js';
import { sampleJourney } from '../src/timeline/sample.js';
import { buildTour, evaluate, settle, stopTime } from '../src/timeline/tour.js';

const wib = 'Asia/Jakarta';
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/tour-photos.json', import.meta.url), 'utf8'),
);
const open = (data, range = allTime) => {
  const value = selectVisits(data, range, wib);
  const tour = buildTour(value.rows);
  return { tour, route: createRoute(tour, value.tracks), value };
};
const spot = ([lat, lon]) => ({ lat, lon });
const near = (a, b, km = 0.001) => assert.ok(distanceKm(a, b) < km, JSON.stringify([a, b]));
const bend = (tour, i, u) => {
  const { start, arrive } = tour.scenes[i];
  return evaluate(tour, start + (arrive - start) * u);
};

test('12 Mei: tiga segmen, tiga tempat, empat kunjungan dan garis tumbuh dari A', () => {
  const { tour, route, value } = open(sampleJourney(), dayRange('2026-05-12'));
  assert.deepEqual([value.places.length, value.rows.length, value.tracks.length], [3, 4, 0]);
  const segments = [1, 2, 3].map(route.segment);
  assert.deepEqual(
    segments.map((s) => s.id),
    ['contoh-1>contoh-2', 'contoh-2>contoh-3', 'contoh-3>contoh-4'],
  );
  assert.equal(route.segment(0), null);
  assert.equal(route.segment(4), null);
  const [a, b] = [tour.scenes[0].row.place, tour.scenes[1].row.place];
  let last = 0;
  for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const { done, active } = route.at(bend(tour, 1, u));
    assert.equal(done.length, 0);
    near(spot(active.pieces[0].points[0]), a);
    const length = distanceKm(a, spot(active.head));
    assert.ok(length > last && length < distanceKm(a, b), 'hanya bagian yang sudah ditempuh');
    last = length;
  }
  near(spot(route.at(bend(tour, 1, 0.5)).active.head), {
    lat: (a.lat + b.lat) / 2,
    lon: (a.lon + b.lon) / 2,
  });
  const there = route.at(evaluate(tour, stopTime(tour, 1)));
  assert.equal(there.active, null);
  near(spot(there.done[0].pieces.at(-1).points.at(-1)), b);
  // Seek mundur: keadaan pada waktu yang sama selalu sama, tanpa sisa garis.
  const before = JSON.stringify(route.at(bend(tour, 2, 0.4)));
  route.at(evaluate(tour, tour.duration));
  assert.equal(JSON.stringify(route.at(bend(tour, 2, 0.4))), before);
  assert.deepEqual(route.at(evaluate(tour, 0)), { done: [], active: null });
});

test('Tujuan belum dianggap dikunjungi sebelum tiba dan kunjungan ulang tidak membuat garis nol', () => {
  const { tour, route } = open(sampleJourney());
  const moving = bend(tour, 1, 0.99);
  assert.equal(route.seen('contoh-stasiun', moving), true);
  assert.equal(route.seen('contoh-braga', moving), false);
  assert.equal(route.seen('contoh-braga', evaluate(tour, stopTime(tour, 1))), true);
  assert.equal(route.segment(4), null, 'stasiun ke stasiun');
  assert.equal(route.at(evaluate(tour, tour.duration)).done.length, 3);
});

test('Jeda panjang tidak digambar sebagai perjalanan, pergantian tanggal diberi penanda', () => {
  const data = sampleJourney();
  const move = (id, start, end) => ({ ...data.visits.find((v) => v.id === id), start, end });
  const rows = (second) =>
    open({ ...data, visits: [move('contoh-1', '2026-05-12T10:00:00.000Z', null), second] });
  const late = rows(move('contoh-2', '2026-08-15T01:00:00.000Z', null));
  assert.equal(late.route.segment(1), null);
  assert.equal(late.tour.scenes[1].gap, '3 bulan kemudian');
  const next = rows(move('contoh-2', '2026-05-13T01:00:00.000Z', null));
  assert.equal(next.tour.scenes[1].gap, '13 Mei 2026');
  assert.ok(next.route.segment(1));
  const loose = open({
    ...data,
    visits: [
      move('contoh-1', '2026-05-12T01:00:00.000Z', null),
      { ...move('contoh-2', '2026-05-12', null), precision: 'date', zone: null },
    ],
  });
  assert.equal(loose.route.segment(1).loose, true);
});

/* ---------- Lintasan terekam ---------- */
const at = (time) => Date.parse('2026-05-12T' + time + ':00+07:00');
const walk = (from, to, a, b, n = 7) =>
  Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    return [
      at(from) + (at(to) - at(from)) * u,
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u,
      5,
    ];
  });
const [stasiun, braga] = sampleJourney().places.map((p) => [p.lat, p.lon]);
const track = (points) => ({ id: 't', source: 'gps', sourceId: null, points });

test('Lintasan GPS yang sesuai memakai waktu sampel dan garis solid tanpa jalur ganda', () => {
  // Berbelok lewat utara, jadi berbeda dari garis lurus.
  const corner = [stasiun[0] + 0.004, braga[1]];
  const points = [
    ...walk('08:25', '08:50', stasiun, corner),
    ...walk('08:50', '09:00', corner, braga).slice(1),
  ];
  const { tour, route } = open({ ...sampleJourney(), tracks: [track(points)] });
  const segment = route.segment(1);
  assert.deepEqual(
    segment.pieces.map((p) => p.kind),
    ['recorded'],
  );
  const { active } = route.at(bend(tour, 1, 25 / 35));
  near(spot(active.head), spot(corner), 0.002);
  assert.equal(travelled(segment, 0.25), 0.25);
  assert.equal(route.segment(2).recorded, false, 'lintasan lain tidak dipakai ulang');
});

test('Rekaman terpotong dipisahkan dan bagian kosong tetap ditandai sebagai penghubung', () => {
  const mid = (u) => stasiun.map((v, i) => v + (braga[i] - v) * u);
  const points = [
    ...walk('08:25', '08:32', stasiun, mid(0.2), 5),
    ...walk('08:48', '09:00', mid(0.7), braga, 5),
  ];
  const { route } = open({ ...sampleJourney(), tracks: [track(points)] });
  const segment = route.segment(1);
  assert.deepEqual(
    segment.pieces.map((p) => p.kind),
    ['recorded', 'link', 'recorded'],
  );
  const half = cutSegment(segment, 0.45);
  assert.deepEqual(
    half.pieces.map((p) => p.kind),
    ['recorded', 'link'],
  );
  for (const piece of segment.pieces)
    assert.ok(
      piece.at.every((n, i) => !i || n >= piece.at[i - 1]) &&
        piece.at.length === piece.points.length,
    );
});

test('Lintasan lain pada hari yang sama tidak dipakai', () => {
  const [a, b] = [spot(stasiun), spot(braga)];
  const far = walk('08:30', '08:50', [-6.2, 106.8], [-6.21, 106.82]).map((p) => p.slice(0, 3));
  assert.deepEqual(recordedParts([far], a, b, at('08:25'), at('09:00')), []);
  const later = walk('12:00', '13:00', stasiun, braga);
  assert.deepEqual(recordedParts([later], a, b, at('08:25'), at('09:00')), []);
});

/* ---------- Cakrawala, garis tanggal dan layar ---------- */
test('Garis melewati bujur 180 tanpa melintasi layar dan terputus di balik bumi', () => {
  const place = (id, lat, lon) => ({ id, name: id, region: '', lat, lon });
  const visit = (id, day) => ({
    ...sampleJourney().visits[0],
    id,
    place: id,
    start: `2026-05-0${day}T01:00:00.000Z`,
    end: null,
  });
  const { route } = open({
    places: [place('fiji', -18, 178.4), place('apia', -13.8, -171.8), place('bogota', 4.7, -74.1)],
    visits: [visit('fiji', 1), visit('apia', 2), visit('bogota', 3)],
    tracks: [],
  });
  const frame = { width: 1000, height: 800, x: 500, y: 400 };
  const globe = globeProjection({ lat: -15, lon: 180, span: 9000 }, frame);
  const [run, ...rest] = visibleRuns(route.segment(1).pieces[0].points, globe.project, frame);
  assert.equal(rest.length, 0);
  assert.ok(run.points.every(([x], i) => !i || Math.abs(x - run.points[i - 1][0]) < 60));
  const back = globeProjection({ lat: 0, lon: 60, span: 9000 }, frame);
  assert.deepEqual(visibleRuns(route.segment(1).pieces[0].points, back.project, frame), []);
  assert.equal(routeRegions([place('a', -6.9, 107.6), place('b', -6.2, 106.8)]).length, 1);
  assert.equal(routeRegions([place('a', -6.9, 107.6), place('c', 4.7, -74.1)]).length, 2);
});

test('Potongan layar mempertahankan fase garis dan membuang bagian yang jauh', () => {
  const flat = (y, x) => ({ x, y, visible: true });
  const runs = visibleRuns(
    [
      [50, -1e7],
      [50, 1e7],
    ],
    flat,
    { width: 100, height: 100 },
    10,
  );
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].points, [
    [-10, 50],
    [110, 50],
  ]);
  assert.equal(runs[0].skip, 1e7 - 10);
});

/* ---------- Foto ---------- */
const photos = new Map(fixture.photos.map((p) => [p.id, p]));
const visitOf = (id) => fixture.visits.find((v) => v.id === id);

test('Foto sumber diutamakan walau urutan kedua, lainnya hanya foto kunjungan', () => {
  const source = visitPhotos(visitOf('sumber'), photos);
  assert.deepEqual(
    source.list.map((p) => p.id),
    ['f2', 'f1', 'f3'],
  );
  assert.equal(photoLabel(source.list[0], source.source), 'Foto sumber');
  assert.equal(photoLabel(source.list[1], source.source), 'Foto kunjungan');
  const manual = visitPhotos({ ...visitOf('sumber'), source: 'google' }, photos);
  assert.deepEqual([manual.source, manual.list[0].id], [null, 'f1']);
  // Sumber hilang atau tidak lagi tertaut: tidak diklaim dan tidak meminjam foto lain.
  const gone = visitPhotos(visitOf('sumber'), new Map([['f1', photos.get('f1')]]));
  assert.deepEqual([gone.source, gone.list.map((p) => p.id)], [null, ['f1']]);
  assert.equal(visitPhotos({ ...visitOf('sumber'), photos: ['f1'] }, photos).source, null);
  assert.deepEqual(visitPhotos(visitOf('kosong'), photos), { list: [], source: null });
  assert.equal(visitPhotos(visitOf('ulang'), photos).list[0].id, 'f4');
});

test('Koreksi waktu atau titik melepas klaim sumber, koreksi lain tidak', () => {
  const data = { places: fixture.places, visits: fixture.visits, tracks: [] };
  const visit = visitOf('sumber');
  const after = (next) => next.visits.find((v) => v.id === 'sumber');
  assert.equal(after(putVisit(data, { ...visit, note: 'baru' })).source, 'photo');
  const moved = after(putVisit(data, { ...visit, start: '2026-05-12T03:00:00.000Z' }));
  assert.deepEqual([moved.source, moved.sourceId, moved.photos], ['manual', null, visit.photos]);
  assert.equal(after(putVisit(data, { ...visit, place: 'jauh' })).source, 'manual');
  const place = fixture.places.find((p) => p.id === visit.place);
  assert.equal(after(putPlace(data, { ...place, name: 'Nama baru' })).source, 'photo');
  assert.equal(after(putPlace(data, { ...place, lat: place.lat + 0.02 })).source, 'manual');
  assert.equal(after(mergePlaces(data, visit.place, 'jauh')).source, 'manual');
  assert.equal(after(splitVisit(data, 'sumber', { ...place, id: 'baru' })).source, 'photo');
});

/* ---------- Tata letak ---------- */
test('Kartu tidak menutup titik, kartu lain atau garis penunjuk', () => {
  const area = { x: 12, y: 12, w: 1416, h: 700 };
  const spots = [
    [700, 380],
    [500, 300],
    [860, 460],
    [880, 480],
    [500, 300],
  ];
  const items = spots.map(([x, y], i) => ({
    id: i,
    x,
    y,
    w: i ? 124 : 224,
    h: i ? 110 : 250,
    main: !i,
  }));
  const nodes = spots.map(([x, y]) => ({ x, y }));
  const result = layoutCards(items, { area, nodes });
  assert.equal(result.size, 5);
  const cards = items.map((item) => {
    const c = result.get(item.id);
    const card = { x: item.x + c.dx, y: item.y + c.dy, w: c.w, h: c.h };
    return { card, line: leader(item, card, 9) };
  });
  cards.forEach(({ card, line }, i) => {
    assert.ok(card.x >= 12 && card.y >= 12 && card.x + card.w <= 1428 && card.y + card.h <= 712);
    assert.ok(
      nodes.every(
        (n) => !(n.x > card.x && n.x < card.x + card.w && n.y > card.y && n.y < card.y + card.h),
      ),
    );
    cards.forEach((other, k) => {
      if (k === i) return;
      const o = other.card;
      const apart =
        card.x + card.w <= o.x ||
        o.x + o.w <= card.x ||
        card.y + card.h <= o.y ||
        o.y + o.h <= card.y;
      assert.ok(apart, 'kartu tidak bertumpuk');
      assert.ok(!crossesCard(line, o), 'garis tidak melewati kartu lain');
    });
  });
  assert.deepEqual([...layoutCards(items, { area, nodes })], [...result], 'hasil tetap');
  // Sisi lama bertahan selama masih layak, dan ruang sempit menyembunyikan thumbnail lebih dulu.
  const nudged = items.map((item) => ({ ...item, x: item.x + 6 }));
  const again = layoutCards(nudged, { area, nodes: [] }, result);
  assert.equal(again.get(0).side, result.get(0).side);
  const tight = layoutCards(items, { area: { x: 560, y: 60, w: 300, h: 420 } });
  assert.ok(tight.has(0) && tight.size < 5);
});

test('Bingkai penutup adalah bagian dari waktu tur', () => {
  const { rows } = selectVisits(sampleJourney(), dayRange('2026-05-12'), wib);
  const view = { lat: -6.917, lon: 107.606, span: 2 };
  const tour = buildTour(rows, view);
  const last = evaluate(tour, tour.scenes.at(-1).end - 0.01);
  assert.equal(last.closing, 0);
  const end = evaluate(tour, tour.duration);
  assert.deepEqual([end.ended, end.closing, end.index], [true, 1, 3]);
  near(end.camera, view, 1e-6);
  assert.ok(settle < tour.scenes[0].end);
});
