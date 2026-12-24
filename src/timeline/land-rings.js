import encoded from '../assets/earth/land.js';

// Daratan didekode sekali saat Linimasa pertama dibuka. Setiap cincin: [lat, lon, ...] dan kotaknya.
let rings;
export function landRings() {
  if (rings) return rings;
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  let at = 0;
  const next = () => {
    let value = 0,
      shift = 0,
      byte;
    do {
      byte = bytes[at++];
      value += (byte & 127) * 2 ** shift;
      shift += 7;
    } while (byte & 128);
    return value % 2 ? -(value + 1) / 2 : value / 2;
  };
  rings = [];
  while (at < bytes.length) {
    const n = next();
    const points = new Float32Array(n * 2);
    let x = 0,
      y = 0;
    const box = [90, 180, -90, -180];
    for (let i = 0; i < n; i++) {
      x += next();
      y += next();
      const lat = (points[i * 2] = y / 100),
        lon = (points[i * 2 + 1] = x / 100);
      box[0] = Math.min(box[0], lat);
      box[1] = Math.min(box[1], lon);
      box[2] = Math.max(box[2], lat);
      box[3] = Math.max(box[3], lon);
    }
    rings.push({ points, box, size: Math.max(box[2] - box[0], box[3] - box[1]) });
  }
  return rings;
}
