import { clamp, distanceKm, pathBetween } from './geo.js';
import { dateText, gapText } from './time.js';

export const ease = (u) => u * u * u * (u * (u * 6 - 15) + 10); // kecepatan dan percepatan nol di ujung
const near = 4; // km, batas satu lingkungan
const day = 86400000;
// Di atas dua minggu, dua kunjungan bukan lagi satu perjalanan dan tidak dihubungkan garis.
const apart = 14 * day;
const outro = 1.8;
export const settle = 0.6; // detik sesudah tiba sampai kartu tampil penuh

// Titik dengan sedikit angka desimal hanya menunjuk kota atau kawasan, jadi bingkainya selebar itu.
// Titik teliti memakai skala lingkungan, kira-kira zoom 15 sampai 16 pada layar laptop.
export function placeSpan({ lat, lon }) {
  const digits = Math.max(...[lat, lon].map((n) => (String(n).split('.')[1] ?? '').length));
  return digits <= 1 ? 30 : digits === 2 ? 9 : 1.6;
}

// Cakupan pemberhentian bergantung pada tetangga yang masih di lingkungan yang sama, bukan pada
// nomor urut. Kedua tetangga ikut terlihat bila jaraknya sebanding. Tetangga yang jauh tidak
// menahan kamera: perjalanan antarkota naik dulu, lalu turun sampai jalan di tujuan terbaca.
function stopSpan(row, others) {
  const own = placeSpan(row.place);
  const distances = others.filter(Boolean).map((o) => distanceKm(row.place, o.place));
  const close = distances.filter((d) => d > 0.005 && d < near);
  if (!close.length) return own;
  return Math.max(
    own > 1.6 ? own : 0,
    clamp(Math.min(Math.max(...close) * 2.6, Math.min(...close) * 22), 0.8, 6),
  );
}

export function endOf(row) {
  return row.visit.end
    ? Date.parse(row.visit.end)
    : row.at + (row.visit.precision === 'date' ? day : 0);
}

// Semua segmen dihitung di muka. evaluate(t) tidak menyimpan keadaan, jadi seek mundur aman.
// `summary` adalah kamera yang membingkai seluruh jalur sesudah kunjungan terakhir.
export function buildTour(rows, summary = null) {
  const spans = [];
  rows.forEach((row, i) => {
    let a = i - 1,
      b = i + 1;
    // Lewati kunjungan beruntun di tempat yang sama saat mencari tetangga.
    while (rows[a] && distanceKm(rows[a].place, row.place) <= 0.005) a--;
    while (rows[b] && distanceKm(rows[b].place, row.place) <= 0.005) b++;
    spans.push(stopSpan(row, [rows[a], rows[b]]));
  });
  const scenes = [];
  let t = 0;
  rows.forEach((row, i) => {
    const previous = rows[i - 1];
    const camera = { lat: clamp(row.place.lat, -80, 80), lon: row.place.lon, span: spans[i] };
    const scene = { row, camera, from: null, start: t, gap: '', km: 0 };
    if (previous) {
      const wait = row.at - endOf(previous);
      scene.gap =
        wait >= day ? gapText(wait) : row.date !== previous.date ? dateText(row.date) : '';
      scene.apart = wait >= apart;
      scene.km = distanceKm(previous.place, row.place);
      scene.from = scenes[i - 1].camera;
      const zoom = Math.abs(Math.log(scene.from.span / camera.span));
      let travel =
        scene.km < 0.005
          ? 0.6
          : scene.km < near
            ? 0.6 + 0.6 * clamp(Math.log10(1 + scene.km * 4) / 2.6 + zoom / 8, 0, 1)
            : 1.5 + 1.5 * clamp(Math.log10(scene.km / near) / 2.6, 0, 1);
      if (scene.gap) travel = Math.max(travel, 1.8); // cukup waktu untuk membaca penanda jeda
      scene.path = pathBetween(scene.from, camera);
      scene.peak = Math.max(scene.from.span, camera.span, Math.min(scene.km * 1.7, 13000));
      t += travel;
    }
    scene.arrive = t;
    t += clamp(2.4 + (row.visit.note ? 0.8 : 0) + (row.visit.photos.length ? 0.5 : 0), 2, 4);
    scene.end = t;
    scenes.push(scene);
  });
  const last = scenes.at(-1);
  if (!last || !summary) return { scenes, end: null, duration: Math.ceil(t * 100) / 100 };
  // Bingkai penutup adalah bagian dari waktu virtual, jadi jeda dan seek berlaku sama.
  const end = { from: last.camera, camera: summary, start: t };
  end.path = pathBetween(end.from, end.camera);
  end.peak = Math.max(end.from.span, summary.span);
  return { scenes, end, duration: Math.ceil((t + outro) * 100) / 100 };
}

function cameraOn(scene, u) {
  if (u >= 1 || !scene.from) return scene.camera;
  const e = ease(u);
  const a = Math.log(scene.from.span),
    b = Math.log(scene.camera.span);
  const hump = Math.sin(Math.PI * u) ** 2;
  const lift = Math.max(0, Math.log(scene.peak) - (a + (b - a) * 0.5));
  return { ...scene.path(e), span: Math.exp(a + (b - a) * e + lift * hump) };
}

export function sceneAt(tour, t) {
  let lo = 0,
    hi = tour.scenes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tour.scenes[mid].start <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function evaluate(tour, time) {
  if (!tour.scenes.length) return null;
  const t = clamp(time, 0, tour.duration);
  const index = sceneAt(tour, t);
  const scene = tour.scenes[index];
  const travel = scene.arrive - scene.start;
  const u = travel ? clamp((t - scene.start) / travel, 0, 1) : 1;
  const row = scene.row;
  const previous = tour.scenes[index - 1]?.row;
  // Waktu arsip hanya menentukan bagian lintasan terekam yang sudah boleh digambar.
  const from = previous ? endOf(previous) : row.at;
  const moment =
    u < 1
      ? from + (Math.max(row.at, from) - from) * u
      : row.at +
        (endOf(row) - row.at) * clamp((t - scene.arrive) / (scene.end - scene.arrive), 0, 1);
  const closing = tour.end ? clamp((t - tour.end.start) / outro, 0, 1) : 0;
  return {
    index,
    travel: u,
    since: Math.max(0, t - scene.arrive),
    closing,
    arrived: u >= 1,
    camera: closing ? cameraOn(tour.end, closing) : cameraOn(scene, u),
    row,
    gap: u < 1 ? scene.gap : '',
    moment,
    ended: t >= tour.duration,
  };
}

// Tombol sebelumnya/berikutnya mendarat tepat di awal jeda sebuah kunjungan.
export const stopTime = (tour, index) =>
  tour.scenes[clamp(index, 0, tour.scenes.length - 1)]?.arrive ?? 0;
