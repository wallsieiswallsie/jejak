import { distanceKm } from './geo.js';

export const placeName = (name) =>
  name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id');

// Identitas yang sama dari penyedia yang sama adalah satu-satunya kecocokan otomatis.
export const sameProvider = (places, provider, providerId) =>
  provider && providerId
    ? places.find((p) => p.provider === provider && p.providerId === providerId)
    : undefined;

// Saran saja. Jangkauan mengikuti mutu lokasi, dan nama membantu mengurutkan, bukan memutuskan.
export function suggestPlaces(places, { lat, lon, name = '', accuracy = 0 }) {
  const reach = Math.min(300, Math.max(60, accuracy * 1.5));
  const key = placeName(name);
  return places
    .map((place) => {
      const meters = distanceKm(place, { lat, lon }) * 1000;
      return { place, meters, sameName: !!key && placeName(place.name) === key };
    })
    .filter((s) => s.meters <= (s.sameName ? 500 : reach))
    .sort((a, b) => b.sameName - a.sameName || a.meters - b.meters);
}

export function parseCoordinate(text) {
  const clean = String(text).trim().replace('−', '-').replace('°', '').trim();
  if (!/^[+-]?\d{1,3}([.,]\d+)?$/.test(clean)) return NaN;
  return Number(clean.replace(',', '.'));
}

// "-6.9147, 107.6025", juga dengan tanda derajat atau awalan geo:
export function parsePair(text) {
  if (typeof text !== 'string') return null;
  const m =
    /^(?:geo:)?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*$/.exec(
      text.replaceAll('−', '-'),
    );
  if (!m) return null;
  const lat = Number(m[1]),
    lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export const coordinateName = (lat, lon) =>
  'Tempat di ' + lat.toFixed(4).replace('.', ',') + '; ' + lon.toFixed(4).replace('.', ',');
