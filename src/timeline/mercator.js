// Web Mercator, dipakai bersama oleh peta jalan luring dan peta daring. Satuan bidang adalah radian:
// x = bujur dan y = lintang isometrik, jadi satu dunia selebar 2π.
const rad = Math.PI / 180;
const tile = 256;
export const mercatorLimit = 85.05112878;

const clampLat = (lat) => Math.max(-mercatorLimit, Math.min(mercatorLimit, lat));
export const isometric = (lat) => Math.asinh(Math.tan(clampLat(lat) * rad));
export const fromIsometric = (y) => Math.atan(Math.sinh(y)) / rad;
const wrap = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

// `k` = piksel CSS per radian Mercator, dan (x, y) = letak titik `origin` di panggung.
export function mercatorPlane(origin, k, x, y) {
  const y0 = isometric(origin.lat);
  return {
    kind: 'local',
    k,
    // Koordinat layar dari titik yang sudah berupa radian Mercator, untuk geometri yang disiapkan.
    left: x - origin.lon * rad * k,
    top: y + y0 * k,
    project(lat, lon) {
      const d = wrap(lon - origin.lon) * rad;
      return {
        x: x + d * k,
        y: y - (isometric(lat) - y0) * k,
        visible: Math.abs(lat) < mercatorLimit && Math.abs(d) < 2.6,
      };
    },
    unproject(px, py) {
      const lon = (px - x) / k;
      if (Math.abs(lon) > Math.PI) return null;
      return { lat: fromIsometric(y0 - (py - y) / k), lon: wrap(origin.lon + lon / rad) };
    },
  };
}

export const zoomOf = (k) => Math.log2((k * 2 * Math.PI) / tile);
export const scaleOfZoom = (zoom) => (tile * 2 ** zoom) / (2 * Math.PI);

// Titik peta yang harus dipasang di tengah wadah (width × height) supaya `view` tetap jatuh di (x, y).
export function centerFor(view, k, x, y, width, height) {
  return mercatorPlane(view, k, x, y).unproject(width / 2, height / 2) ?? view;
}

// Transformasi sebenarnya dari SDK: dua titik kontrol cukup karena peta selalu menghadap utara dan
// tidak miring. `measure` mengembalikan piksel relatif wadah untuk {lat, lon}.
export function planeFrom(measure, view, reach = 0.004) {
  const lat = Math.max(-80, Math.min(80, view.lat));
  const a = { lat, lon: view.lon };
  const b = { lat: lat + (lat > 0 ? -reach : reach), lon: wrap(view.lon + reach) };
  const p = measure(a),
    q = measure(b);
  if (!p || !q) return null;
  const k = (q.x - p.x) / (reach * rad);
  const vertical = (p.y - q.y) / (isometric(b.lat) - isometric(a.lat));
  // Skala tegak dan datar harus sama. Bila tidak, peta sedang miring, berputar atau belum siap.
  if (!(k > 0) || Math.abs(vertical / k - 1) > 0.02) return null;
  return mercatorPlane(a, k, p.x, p.y);
}
