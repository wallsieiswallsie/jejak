import { clamp, distanceKm, pathBetween, wrapLon } from './geo.js';
import { ease, endOf } from './tour.js';

// Satu segmen per pasangan kunjungan berturutan. Setiap titik menyimpan kemajuan 0..1, sehingga
// garis pada waktu t adalah potongan geometri yang sama, bukan hasil dari frame sebelumnya.
const snap = 0.03; // km, setara akurasi GPS biasa

export function connector(a, b) {
  const steps = clamp(Math.ceil(distanceKm(a, b) / 120), 1, 160);
  const path = pathBetween(a, b);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const at = i === 0 ? a : i === steps ? b : path(i / steps);
    return [at.lat, at.lon];
  });
}

const spot = ([lat, lon]) => ({ lat, lon });
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + wrapLon(b[1] - a[1]) * u];

// Kemajuan sepanjang penghubung mengikuti panjang kumulatif di permukaan bumi.
function link(a, b, from, to) {
  const points = connector(a, b);
  const length = [0];
  for (let i = 1; i < points.length; i++)
    length.push(length[i - 1] + distanceKm(spot(points[i - 1]), spot(points[i])));
  const total = length.at(-1) || 1;
  return {
    kind: 'link',
    points,
    at: length.map((n) => from + ((to - from) * n) / total),
  };
}

// Sampel di antara akhir kunjungan pertama dan awal kunjungan kedua, dengan ujung yang diinterpolasi.
function clipPart(part, start, end) {
  if (part.at(-1)[0] <= start || part[0][0] >= end) return null;
  const out = [];
  const cut = (a, b, t) => [t, ...mix([a[1], a[2]], [b[1], b[2]], (t - a[0]) / (b[0] - a[0]))];
  part.forEach((p, i) => {
    const before = part[i - 1];
    if (before && before[0] < start && p[0] > start) out.push(cut(before, p, start));
    if (p[0] >= start && p[0] <= end) out.push([p[0], p[1], p[2]]);
    if (before && before[0] < end && p[0] > end) out.push(cut(before, p, end));
  });
  return out.length > 1 ? out : null;
}

// Rekaman lain pada hari yang sama tidak dipakai: waktunya harus berada di dalam segmen dan
// kedua ujungnya tidak boleh menjauh dari jalur antara dua tempat itu.
export function recordedParts(tracks, a, b, start, end) {
  if (!(end > start)) return [];
  const reach = distanceKm(a, b) * 1.5 + 1;
  return tracks
    .map((part) => clipPart(part, start, end))
    .filter(
      (part) =>
        part &&
        distanceKm(a, spot(part[0].slice(1))) + distanceKm(spot(part.at(-1).slice(1)), b) <= reach,
    )
    .sort((p, q) => p[0][0] - q[0][0]);
}

export function buildSegment(before, scene, tracks = []) {
  const a = before.row.place,
    b = scene.row.place;
  if (scene.apart || distanceKm(a, b) < 0.001) return null;
  const segment = {
    id: before.row.visit.id + '>' + scene.row.visit.id,
    from: a.id,
    to: b.id,
    loose: !!(before.row.orderUnknown || scene.row.orderUnknown),
  };
  const start = endOf(before.row),
    end = scene.row.at;
  const timed = before.row.visit.precision === 'time' && scene.row.visit.precision === 'time';
  const parts = timed ? recordedParts(tracks, a, b, start, end) : [];
  if (!parts.length) return { ...segment, recorded: false, pieces: [link(a, b, 0, 1)] };
  const progress = (ms) => (ms - start) / (end - start);
  const pieces = [];
  let at = a,
    clock = 0;
  // Bagian yang tidak terekam menjadi penghubung tersendiri, tidak disamarkan sebagai lintasan.
  const bridge = (to, until) => {
    if (distanceKm(at, to) > snap) pieces.push(link(at, to, clock, until));
    else return [[at.lat, at.lon]];
    return [];
  };
  for (const part of parts) {
    const first = spot(part[0].slice(1)),
      from = progress(part[0][0]);
    const lead = bridge(first, from);
    pieces.push({
      kind: 'recorded',
      points: [...lead, ...part.map((p) => [p[1], p[2]])],
      at: [...lead.map(() => Math.min(clock, from)), ...part.map((p) => progress(p[0]))],
    });
    at = spot(part.at(-1).slice(1));
    clock = progress(part.at(-1)[0]);
  }
  if (bridge(b, 1).length) {
    pieces.at(-1).points.push([b.lat, b.lon]);
    pieces.at(-1).at.push(1);
  }
  return { ...segment, recorded: true, pieces };
}

// Penghubung memakai easing kamera. Lintasan terekam memakai waktu sampel apa adanya.
export const travelled = (segment, u) => (segment.recorded ? clamp(u, 0, 1) : ease(clamp(u, 0, 1)));

export function cutSegment(segment, progress) {
  if (progress <= 0) return { pieces: [], head: null };
  if (progress >= 1) return { pieces: segment.pieces, head: null };
  const pieces = [];
  let head = null;
  for (const piece of segment.pieces) {
    if (piece.at[0] > progress) break;
    let n = piece.at.findIndex((at) => at > progress);
    if (n < 0) {
      pieces.push(piece);
      head = piece.points.at(-1);
      continue;
    }
    n = Math.max(1, n);
    const a = piece.at[n - 1],
      b = piece.at[n];
    head = mix(
      piece.points[n - 1],
      piece.points[n],
      b > a ? clamp((progress - a) / (b - a), 0, 1) : 1,
    );
    pieces.push({ kind: piece.kind, points: [...piece.points.slice(0, n), head] });
    break;
  }
  return { pieces, head };
}

// Bentuk jalan dari layanan rute. Titiknya perkiraan, jadi jenisnya sendiri dan bukan 'recorded'.
export const estimateKey = (a, b) => [a.lat, a.lon, b.lat, b.lon].join();
function buildEstimate(segment, a, b, points) {
  if (!segment || segment.recorded || !(points?.length > 1)) return null;
  const line = [[a.lat, a.lon], ...points, [b.lat, b.lon]];
  const length = [0];
  for (let i = 1; i < line.length; i++)
    length.push(length[i - 1] + distanceKm(spot(line[i - 1]), spot(line[i])));
  const total = length.at(-1) || 1;
  return {
    ...segment,
    pieces: [{ kind: 'estimate', points: line, at: length.map((n) => n / total) }],
  };
}

// Pasangan kunjungan yang boleh diperkirakan: berurutan, tidak terekam dan masih satu perjalanan.
export function routePairs(tour, tracks, farthest = 500) {
  return tour.scenes.flatMap((scene, i) => {
    const before = tour.scenes[i - 1];
    const segment = before && buildSegment(before, scene, tracks);
    if (!segment || segment.recorded || scene.km > farthest || scene.km < 0.05) return [];
    return [{ from: before.row.place, to: scene.row.place }];
  });
}

// Geometri dihitung saat pertama kali diperlukan lalu disimpan selama tur ini terbuka.
export function createRoute(tour, tracks, { limit = 300, estimates = new Map() } = {}) {
  const guesses = new Map();
  const guess = (i) => {
    if (!estimates.size || i < 1) return null;
    const a = tour.scenes[i - 1].row.place,
      b = tour.scenes[i].row.place;
    const points = estimates.get(estimateKey(a, b));
    if (!points) return null;
    if (guesses.get(i)?.points !== points)
      guesses.set(i, { points, segment: buildEstimate(segment(i), a, b, points) });
    return guesses.get(i).segment;
  };
  const cache = new Map();
  const segment = (i) => {
    if (i < 1 || i >= tour.scenes.length) return null;
    if (!cache.has(i)) cache.set(i, buildSegment(tour.scenes[i - 1], tour.scenes[i], tracks));
    return cache.get(i);
  };
  const first = new Map();
  tour.scenes.forEach((scene, i) => {
    if (!first.has(scene.row.place.id)) first.set(scene.row.place.id, i);
  });
  return {
    segment,
    // Tempat dianggap dikunjungi hanya sesudah tiba.
    seen: (place, state) => first.get(place) <= (state.arrived ? state.index : state.index - 1),
    at(state, { estimated = false } = {}) {
      const shape = (i) => (estimated && guess(i)) || segment(i);
      const done = [];
      const last = state.arrived ? state.index : state.index - 1;
      for (let i = Math.max(1, last - limit + 1); i <= last; i++)
        if (segment(i)) done.push(shape(i));
      const active = state.arrived ? null : shape(state.index);
      return {
        done,
        active: active && { ...active, ...cutSegment(active, travelled(active, state.travel)) },
      };
    },
  };
}

// Wilayah untuk rangkuman: jalur yang tidak muat pada satu sisi bumi dibagi menurut kedekatan.
export function routeRegions(places, reach = 2500) {
  const regions = [];
  for (const place of places) {
    const near = regions.find((r) => r.places.some((p) => distanceKm(p, place) < reach));
    const fits = near && near.places.every((p) => distanceKm(p, place) < reach * 2.2);
    if (fits) near.places.push(place);
    else regions.push({ name: place.region || place.name, places: [place] });
  }
  return regions;
}
