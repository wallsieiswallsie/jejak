import { distanceKm } from './geo.js';

const minute = 60000;
const meters = (a, b) => distanceKm(a, b) * 1000;

// Kandidat singgah dari potongan rekaman. Hasilnya dugaan yang harus dikonfirmasi pengguna.
// Drift diredam oleh pusat berbobot akurasi. Satu lompatan yang kembali diabaikan.
export function detectStays(
  parts,
  { radius = 50, seconds = 300, gap = 10 * minute, poor = 100 } = {},
) {
  const found = [];
  for (const part of parts) {
    const points = part
      .filter((p) => p[3] === null || p[3] <= poor)
      .map(([t, lat, lon, acc]) => ({ t, lat, lon, acc: Math.max(5, acc ?? 30) }));
    let stay = null,
      out = [];
    const start = (p) => ({
      lat: p.lat,
      lon: p.lon,
      weight: 1 / p.acc ** 2,
      from: p.t,
      to: p.t,
      n: 1,
      acc: p.acc,
    });
    const close = () => {
      if (stay && stay.to - stay.from >= seconds * 1000 && stay.n >= 3) found.push(stay);
    };
    for (const p of points) {
      if (!stay) {
        stay = start(p);
        continue;
      }
      if (p.t - Math.max(stay.to, out.at(-1)?.t ?? 0) > gap) {
        // Tidak ada data selama jeda panjang, jadi keberadaan di sana tidak diasumsikan.
        close();
        stay = start(p);
        out = [];
        continue;
      }
      if (meters(stay, p) <= Math.max(radius, Math.min(p.acc, radius * 1.5))) {
        const w = 1 / p.acc ** 2,
          sum = stay.weight + w;
        stay.lat += ((p.lat - stay.lat) * w) / sum;
        stay.lon += ((p.lon - stay.lon) * w) / sum;
        stay.weight = sum;
        stay.to = p.t;
        stay.n++;
        stay.acc = Math.min(stay.acc, p.acc);
        out = [];
        continue;
      }
      out.push(p);
      // Tiga titik beruntun di luar lingkaran berarti benar-benar pergi.
      if (out.length >= 3) {
        close();
        stay = out.reduce((s, q) => {
          if (!s || meters(s, q) > radius) return start(q);
          return { ...s, to: q.t, n: s.n + 1 };
        }, null);
        out = [];
      }
    }
    close();
  }
  return found.map(({ lat, lon, from, to, acc }) => ({
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    start: from,
    end: to,
    accuracy: Math.round(acc),
  }));
}
