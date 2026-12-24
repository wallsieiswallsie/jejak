import { validDate } from '../shared/valid-date.js';
import { validZone } from '../timeline/time.js';

// Tempat, kunjungan dan lintasan adalah fakta arsip. Kamera, filter, cluster dan pemutar tidak.
export const journeyKeys = ['places', 'visits', 'tracks'];
export const journeyLimits = {
  places: 10000,
  visits: 20000,
  tracks: 5000,
  trackPoints: 5000,
  points: 200000,
  photos: 200,
  journals: 50,
};
export const visitSources = ['manual', 'gps', 'photo', 'google'];

const text = (v, max) =>
  typeof v === 'string' &&
  v.length <= max &&
  v.isWellFormed() &&
  !/[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
const id = (v) => text(v, 255) && v.trim() !== '' && !v.includes('/') && v !== '.' && v !== '..';
const optionalId = (v) => v === null || (text(v, 255) && v !== '');
const exactly = (row, keys) =>
  !!row &&
  typeof row === 'object' &&
  !Array.isArray(row) &&
  Object.keys(row).length === keys.length &&
  keys.every((k) => Object.hasOwn(row, k));
export const validPoint = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

export function validInstant(value) {
  if (typeof value !== 'string' || value.length !== 24) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

const placeFields = ['id', 'name', 'region', 'lat', 'lon', 'provider', 'providerId'];
export function validPlace(p) {
  return (
    exactly(p, placeFields) &&
    id(p.id) &&
    text(p.name, 120) &&
    p.name.trim() !== '' &&
    text(p.region, 120) &&
    validPoint(p.lat, p.lon) &&
    [null, 'google'].includes(p.provider) &&
    optionalId(p.providerId) &&
    (p.provider === null) === (p.providerId === null)
  );
}

const visitFields = [
  'id',
  'place',
  'start',
  'end',
  'precision',
  'zone',
  'source',
  'sourceId',
  'note',
  'photos',
  'journals',
];
const links = (list, max) =>
  Array.isArray(list) && list.length <= max && list.every(id) && new Set(list).size === list.length;
export function validVisit(v) {
  if (
    !exactly(v, visitFields) ||
    !id(v.id) ||
    !id(v.place) ||
    !visitSources.includes(v.source) ||
    !optionalId(v.sourceId) ||
    !text(v.note, 2000) ||
    !links(v.photos, journeyLimits.photos) ||
    !links(v.journals, journeyLimits.journals)
  )
    return false;
  if (v.precision === 'date') return validDate(v.start) && v.end === null && v.zone === null;
  return (
    v.precision === 'time' &&
    validInstant(v.start) &&
    (v.end === null || (validInstant(v.end) && v.end >= v.start)) &&
    (v.zone === null || validZone(v.zone))
  );
}

export function validTrack(t) {
  return (
    exactly(t, ['id', 'source', 'sourceId', 'points']) &&
    id(t.id) &&
    ['gps', 'google'].includes(t.source) &&
    optionalId(t.sourceId) &&
    Array.isArray(t.points) &&
    t.points.length > 1 &&
    t.points.length <= journeyLimits.trackPoints &&
    t.points.every(
      (p, i) =>
        Array.isArray(p) &&
        p.length === 4 &&
        Number.isSafeInteger(p[0]) &&
        p[0] >= 0 &&
        p[0] < 253402300800000 &&
        (!i || p[0] > t.points[i - 1][0]) &&
        validPoint(p[1], p[2]) &&
        (p[3] === null || (Number.isFinite(p[3]) && p[3] >= 0)),
    )
  );
}

const unique = (rows) => new Set(rows.map((row) => row.id)).size === rows.length;
export function validJourney(state) {
  const { places = [], visits = [], tracks = [] } = state;
  if (![places, visits, tracks].every(Array.isArray)) return false;
  if (
    places.length > journeyLimits.places ||
    visits.length > journeyLimits.visits ||
    tracks.length > journeyLimits.tracks ||
    !places.every(validPlace) ||
    !visits.every(validVisit) ||
    !tracks.every(validTrack) ||
    ![places, visits, tracks].every(unique) ||
    tracks.reduce((n, t) => n + t.points.length, 0) > journeyLimits.points
  )
    return false;
  const known = {
    place: new Set(places.map((p) => p.id)),
    photo: new Set(state.photos.map((p) => p.id)),
    journal: new Set(state.journals.map((j) => j.id)),
  };
  return visits.every(
    (v) =>
      known.place.has(v.place) &&
      v.photos.every((p) => known.photo.has(p)) &&
      v.journals.every((j) => known.journal.has(j)),
  );
}

// Baris dianggap tetap: setiap koreksi mengganti objeknya, jadi riwayat undo cukup menyalin daftar.
export const copyJourney = (state) =>
  Object.fromEntries(journeyKeys.map((key) => [key, [...(state[key] ?? [])]]));

// Menghapus jurnal atau mengurungkan impor foto tidak boleh meninggalkan tautan kosong.
export function dropMissingLinks(state) {
  if (!state.visits?.length) return;
  const photos = new Set(state.photos.map((p) => p.id)),
    journals = new Set(state.journals.map((j) => j.id));
  state.visits = state.visits.map((v) =>
    v.photos.every((p) => photos.has(p)) && v.journals.every((j) => journals.has(j))
      ? v
      : {
          ...v,
          photos: v.photos.filter((p) => photos.has(p)),
          journals: v.journals.filter((j) => journals.has(j)),
        },
  );
}
