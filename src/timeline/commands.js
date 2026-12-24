import { copyJourney } from '../model/journey.js';
import { distanceKm } from './geo.js';

// Perintah murni: menerima arsip, mengembalikan daftar baru. Baris lama tidak pernah diubah.
const replace = (rows, row) =>
  rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];

// Sesudah waktu atau titiknya dikoreksi, foto tetap tertaut tetapi bukan lagi sumber datanya.
const sameSpot = 0.3; // km, sama dengan jarak saran tempat untuk foto
const corrected = (visit) =>
  visit.source === 'photo' ? { ...visit, source: 'manual', sourceId: null } : visit;
const movedFar = (a, b) => !!a && !!b && distanceKm(a, b) > sameSpot;

export function putVisit(data, visit, place) {
  const next = copyJourney(data);
  const old = next.visits.find((v) => v.id === visit.id);
  const spot = (id) => next.places.find((p) => p.id === id);
  const before = old && spot(old.place);
  if (place) next.places = replace(next.places, place);
  if (old && (old.start !== visit.start || movedFar(before, spot(visit.place))))
    visit = corrected(visit);
  next.visits = replace(next.visits, visit);
  return old && old.place !== visit.place ? dropEmptyPlace(next, old.place) : next;
}

function dropEmptyPlace(data, id) {
  if (!data.visits.some((v) => v.place === id))
    data.places = data.places.filter((p) => p.id !== id);
  return data;
}

// Foto dan jurnal tetap ada. Tempat ikut hilang hanya bila tidak punya kunjungan lagi.
export function removeVisit(data, id) {
  const next = copyJourney(data);
  const visit = next.visits.find((v) => v.id === id);
  next.visits = next.visits.filter((v) => v.id !== id);
  return visit ? dropEmptyPlace(next, visit.place) : next;
}

export function mergePlaces(data, from, into) {
  const next = copyJourney(data);
  if (from === into || !next.places.some((p) => p.id === into)) return next;
  const a = next.places.find((p) => p.id === from),
    b = next.places.find((p) => p.id === into);
  const far = movedFar(a, b);
  next.visits = next.visits.map((v) =>
    v.place === from ? { ...(far ? corrected(v) : v), place: into } : v,
  );
  next.places = next.places
    .filter((p) => p.id !== from)
    .map((p) =>
      // Identitas penyedia dipertahankan agar impor ulang mengenali tempat gabungan.
      p.id === into && !b.provider && a.provider
        ? { ...p, provider: a.provider, providerId: a.providerId }
        : p,
    );
  return next;
}

export function splitVisit(data, visitId, place) {
  const visit = data.visits.find((v) => v.id === visitId);
  return visit ? putVisit(data, { ...visit, place: place.id }, place) : copyJourney(data);
}

export function putPlace(data, place) {
  const next = copyJourney(data);
  const old = next.places.find((p) => p.id === place.id);
  if (movedFar(old, place))
    next.visits = next.visits.map((v) => (v.place === place.id ? corrected(v) : v));
  next.places = replace(next.places, place);
  return next;
}
