import { mercatorPlane } from './mercator.js';

// Satu konvensi untuk tekstur, mesh, pin dan kamera: bujur 0 di +X, 90° BT di -Z, utara di +Y.
// Arah ini sama dengan UV bawaan SphereGeometry untuk peta equirectangular 180° BB–180° BT.
export const earthRadius = 6371.0088;
const rad = Math.PI / 180;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function toVector(lat, lon) {
  const c = Math.cos(lat * rad);
  return [c * Math.cos(lon * rad), Math.sin(lat * rad), -c * Math.sin(lon * rad)];
}

export function toLatLon([x, y, z]) {
  return { lat: Math.atan2(y, Math.hypot(x, z)) / rad, lon: wrapLon(Math.atan2(-z, x) / rad) };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Haversine tetap teliti untuk dua kafe yang berjarak beberapa meter.
export function angleBetween(a, b) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin((wrapLon(b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const distanceKm = (a, b) => angleBetween(a, b) * earthRadius;

// Jalur kamera antara dua titik. Lingkaran besar dipakai bila aman. Jalur yang melintas dekat
// kutub atau antipodal memakai lintang/bujur terpendek supaya utara tidak berputar mendadak.
export function pathBetween(a, b) {
  const theta = angleBetween(a, b);
  const dLon = wrapLon(b.lon - a.lon);
  const flat = (u) => ({ lat: a.lat + (b.lat - a.lat) * u, lon: wrapLon(a.lon + dLon * u) });
  if (theta < 0.02) return flat;
  const p = toVector(a.lat, a.lon),
    q = toVector(b.lat, b.lon),
    s = Math.sin(theta);
  const great = (u) => {
    const m = Math.sin((1 - u) * theta) / s,
      n = Math.sin(u * theta) / s;
    return toLatLon([p[0] * m + q[0] * n, p[1] * m + q[1] * n, p[2] * m + q[2] * n]);
  };
  if (theta > Math.PI - 0.12) return flat;
  for (let i = 1; i < 16; i++) if (Math.abs(great(i / 16).lat) > 72) return flat;
  return great;
}

const halfFov = (14 * Math.PI) / 180;
export const fieldOfView = 28;
// Daratan sedikit di atas laut. Pin berdiri di permukaan daratan yang sama.
export const surface = 1.012;
export const globeLimits = { min: 620, max: 26000 };
export const spanLimits = { min: 0.18, max: 26000 };

// view: { lat, lon, span }, span = kilometer yang tercakup sisi terpendek panggung di titik pusat.
// frame: { width, height, x, y }, x/y = pusat visual sesudah dikurangi area panel.
export function lens(view, frame) {
  const focal = frame.height / 2 / Math.tan(halfFov);
  const scale = (Math.min(frame.width, frame.height) * earthRadius) / view.span; // px per radian
  return { focal, scale, distance: 1 + focal / scale };
}

export function globeRadius(view, frame) {
  const { focal, distance } = lens(view, frame);
  return focal / Math.sqrt(distance * distance - 1);
}

export function spanForRadius(radius, frame) {
  const focal = frame.height / 2 / Math.tan(halfFov);
  const distance = Math.sqrt(1 + (focal / radius) ** 2);
  return (Math.min(frame.width, frame.height) * earthRadius * (distance - 1)) / focal;
}

export function basis(view) {
  const a = view.lat * rad,
    o = view.lon * rad;
  return {
    center: toVector(view.lat, view.lon),
    east: [-Math.sin(o), 0, -Math.cos(o)],
    north: [-Math.sin(a) * Math.cos(o), Math.cos(a), Math.sin(a) * Math.sin(o)],
  };
}

export function globeProjection(view, frame) {
  const { focal, distance } = lens(view, frame);
  const { center, east, north } = basis(view);
  return {
    kind: 'globe',
    project(lat, lon, radius = surface) {
      const p = toVector(lat, lon);
      const z = dot(p, center) * radius;
      const depth = distance - z;
      return {
        x: frame.x + (focal * dot(p, east) * radius) / depth,
        y: frame.y - (focal * dot(p, north) * radius) / depth,
        // Titik terlihat bila berada di sisi kamera dari cakrawala, bukan sekadar belahan depan.
        visible: z > radius * radius * (1 / distance) * 1.004,
      };
    },
    unproject(px, py) {
      const x = (px - frame.x) / focal,
        y = (frame.y - py) / focal;
      const a = x * x + y * y + 1;
      const h = distance * distance - a * (distance * distance - surface * surface);
      if (h < 0) return null;
      const t = (distance - Math.sqrt(h)) / a;
      return toLatLon(center.map((c, i) => c * (distance - t) + (east[i] * x + north[i] * y) * t));
    },
  };
}

// Bidang sekitar memakai Web Mercator, proyeksi yang sama dengan peta jalan. Skala di titik pusat
// sama dengan skala bumi pada `span` yang sama, jadi perpindahan tampilan tidak mengubah ukuran.
export const planeScale = (view, frame) => lens(view, frame).scale * Math.cos(view.lat * rad);
export const localProjection = (view, frame) =>
  mercatorPlane(view, planeScale(view, frame), frame.x, frame.y);

// Cakupan kamera untuk sekumpulan tempat. Pusat dihitung sebagai arah rata-rata pada bola.
export function fitView(points, frame, home, { min = 1.2, pad = 1.5 } = {}) {
  if (!points.length) return { ...home };
  const sum = [0, 0, 0];
  for (const p of points) toVector(p.lat, p.lon).forEach((v, i) => (sum[i] += v));
  const spread = Math.hypot(...sum) / points.length;
  const center = spread < 0.15 ? { lat: 0, lon: points[0].lon } : toLatLon(sum);
  center.lat = clamp(center.lat, -78, 78);
  const reach = Math.max(...points.map((p) => distanceKm(center, p)));
  const span = clamp(reach * 2 * pad, min, home.span);
  return { ...center, span };
}
