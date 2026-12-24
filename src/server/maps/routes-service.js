const endpoint = 'https://routes.googleapis.com/directions/v2:computeRoutes';
export const travelModes = ['DRIVE', 'WALK', 'BICYCLE', 'TWO_WHEELER'];
export const maxKilometers = 500;
const window = 60000;

export class RouteError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function decodePolyline(text) {
  const points = [];
  let at = 0,
    lat = 0,
    lon = 0;
  const next = () => {
    let value = 0,
      shift = 0,
      byte;
    do {
      byte = text.charCodeAt(at++) - 63;
      if (!(byte >= 0) || shift > 30) throw new RouteError(502, 'Balasan rute tidak terbaca.');
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (at < text.length) {
    lat += next();
    lon += next();
    points.push([lat / 1e5, lon / 1e5]);
  }
  return points;
}

const kilometers = (a, b) => {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};

// Hanya dua titik dan satu moda yang diterima. Bidang lain ditolak supaya layanan ini tidak menjadi
// proxy umum ke Google.
export function readRouteRequest(body) {
  const only = (value, keys) =>
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
  const spot = (value) =>
    only(value, ['lat', 'lon']) &&
    typeof value.lat === 'number' &&
    typeof value.lon === 'number' &&
    Math.abs(value.lat) <= 90 &&
    Math.abs(value.lon) <= 180;
  if (
    !only(body, ['from', 'to', 'mode']) ||
    !spot(body.from) ||
    !spot(body.to) ||
    !travelModes.includes(body.mode)
  )
    throw new RouteError(400, 'Permintaan rute tidak valid.');
  if (kilometers(body.from, body.to) > maxKilometers)
    throw new RouteError(400, 'Jarak kedua titik terlalu jauh.');
  return body;
}

export function createRouteService({ key, request = fetch, limit = 30, now = Date.now }) {
  const calls = new Map();
  return async function compute(body, caller = '') {
    if (!key) throw new RouteError(404, 'Perkiraan rute tidak diaktifkan.');
    const { from, to, mode } = readRouteRequest(body);
    for (const [id, times] of calls) if (times.at(-1) < now() - window) calls.delete(id);
    const recent = (calls.get(caller) ?? []).filter((time) => time > now() - window);
    if (recent.length >= limit) throw new RouteError(429, 'Terlalu banyak permintaan rute.');
    calls.set(caller, [...recent, now()]);
    const waypoint = ({ lat, lon }) => ({
      location: { latLng: { latitude: lat, longitude: lon } },
    });
    let response;
    try {
      response = await request(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: waypoint(from),
          destination: waypoint(to),
          travelMode: mode,
        }),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new RouteError(502, 'Layanan rute tidak terjangkau.');
    }
    // Isi galat penyedia tidak diteruskan, karena dapat memuat rincian proyek cloud.
    if (!response.ok) throw new RouteError(502, 'Layanan rute menolak permintaan.');
    const encoded = (await response.json())?.routes?.[0]?.polyline?.encodedPolyline;
    if (!encoded) throw new RouteError(404, 'Tidak ada rute di antara kedua titik.');
    return decodePolyline(encoded);
  };
}
