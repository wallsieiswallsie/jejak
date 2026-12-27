import { journeyLimits } from '../model/journey.js';
import { coordinateName, parsePair, sameProvider, suggestPlaces } from './places.js';
import { trackGap } from './filter.js';
import { addDays, toInstant, validZone } from './time.js';

export const importLimit = 80 * 1024 * 1024;
const labels = {
  HOME: 'Rumah',
  INFERRED_HOME: 'Rumah',
  WORK: 'Tempat kerja',
  INFERRED_WORK: 'Tempat kerja',
};

export class UnsupportedFormat extends Error {}

// Android: { semanticSegments: [...] }. iPhone: larik segmen. Takeout lama tidak didukung.
export function timelineSegments(data) {
  if (Array.isArray(data?.semanticSegments))
    return { format: 'Android', segments: data.semanticSegments };
  if (Array.isArray(data) && data.some((s) => s && typeof s === 'object' && 'startTime' in s))
    return { format: 'iPhone', segments: data };
  if (Array.isArray(data?.timelineObjects))
    throw new UnsupportedFormat(
      'Ini format Google Takeout lama (timelineObjects), yang belum didukung. Gunakan ekspor Timeline dari aplikasi Google Maps di ponsel.',
    );
  if (Array.isArray(data?.locations))
    throw new UnsupportedFormat(
      'Ini Records.json dari Google Takeout, yang hanya berisi titik mentah dan belum didukung.',
    );
  throw new UnsupportedFormat('Berkas JSON ini bukan ekspor Timeline yang dikenali.');
}

function instant(value, offsetMinutes) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const m = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.exec(value);
  if (!m) return null; // tanpa offset, jamnya tidak dapat dipastikan
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms < 0) return null;
  let zone = null;
  if (Number.isInteger(offsetMinutes) && Math.abs(offsetMinutes) <= 840) {
    const a = Math.abs(offsetMinutes);
    zone =
      (offsetMinutes < 0 ? '-' : '+') +
      String(Math.floor(a / 60)).padStart(2, '0') +
      ':' +
      String(a % 60).padStart(2, '0');
  } else if (m[1] !== 'Z') zone = m[1].length === 5 ? m[1].slice(0, 3) + ':' + m[1].slice(3) : m[1];
  return { ms, zone: zone && validZone(zone) ? zone : null };
}

function readVisit(segment) {
  const candidate = segment.visit?.topCandidate;
  const place = candidate?.placeLocation;
  const at = parsePair(typeof place === 'string' ? place : place?.latLng);
  const start = instant(segment.startTime, segment.startTimeTimezoneUtcOffsetMinutes);
  const end = instant(segment.endTime, segment.endTimeTimezoneUtcOffsetMinutes);
  if (!at || !start || !end || end.ms < start.ms) return null;
  const id = candidate.placeId ?? candidate.placeID;
  const providerId = typeof id === 'string' && id && id.length <= 200 ? id : null;
  return {
    ...at,
    start: start.ms,
    end: end.ms,
    zone: start.zone,
    providerId,
    label: labels[String(candidate.semanticType).toUpperCase().replaceAll(' ', '_')] ?? '',
    sourceId: start.ms + '|' + (providerId ?? at.lat + ',' + at.lon),
  };
}

function readPath(segment, points) {
  const base = instant(segment.startTime);
  let bad = 0;
  for (const p of segment.timelinePath) {
    const at = parsePair(p?.point);
    const offset = Number(p?.durationMinutesOffsetFromStartTime);
    const ms = p?.time
      ? instant(p.time)?.ms
      : base && p?.durationMinutesOffsetFromStartTime != null && Number.isFinite(offset)
        ? base.ms + offset * 60000
        : null;
    if (at && ms != null) points.push([Math.round(ms), at.lat, at.lon, null]);
    else bad++;
  }
  return bad;
}

// Diproses bertahap supaya halaman tetap responsif dan dapat dibatalkan.
/**
 * @param {any} data
 * @param {{ signal?: AbortSignal, progress?: (done: number) => void, batch?: number }} [options]
 */
export async function readTimeline(data, { signal, progress = () => {}, batch = 2000 } = {}) {
  const { format, segments } = timelineSegments(data);
  const visits = [],
    points = [];
  let failed = 0,
    skipped = 0;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s?.visit) {
      const visit = readVisit(s);
      if (visit) visits.push(visit);
      else failed++;
    } else if (Array.isArray(s?.timelinePath)) failed += readPath(s, points);
    else skipped++;
    if (i % batch === batch - 1) {
      progress(i / segments.length);
      await new Promise((resolve) => setTimeout(resolve));
      signal?.throwIfAborted();
    }
  }
  visits.sort((a, b) => a.start - b.start);
  points.sort((a, b) => a[0] - b[0]);
  return { format, visits, points, failed, skipped };
}

const inside = (range, zone) => {
  const from = range.from ? toInstant(range.from, '00:00', zone) : -Infinity;
  const to = range.to ? toInstant(addDays(range.to, 1), '00:00', zone) : Infinity;
  return (start, end) => start < to && (end > from || start >= from);
};

function buildTracks(points, known, keep, uid) {
  const tracks = [];
  let part = [];
  const close = () => {
    if (part.length > 1) {
      const sourceId = 'jalur|' + part[0][0];
      if (!known.has(sourceId))
        tracks.push({ id: uid(), source: 'google', sourceId, points: part });
    }
    part = [];
  };
  for (const p of points) {
    if (!keep(p[0], p[0])) continue;
    const last = part.at(-1);
    if (last && p[0] <= last[0]) continue;
    // Jalur Google bersampel jarang. Lebih dari sepuluh menit tanpa titik tidak disambung.
    if (last && (p[0] - last[0] > trackGap || part.length >= journeyLimits.trackPoints)) close();
    part.push(p);
  }
  close();
  return tracks;
}

// Menyusun hasil tanpa mengubah arsip. Kunjungan yang sudah pernah diimpor dilewati apa adanya,
// jadi nama, waktu dan hubungan yang sudah dikoreksi tidak tertimpa.
export function planImport(data, parsed, { range = {}, zone, choices = {}, paths = true, uid }) {
  const places = data.places ?? [],
    known = new Set(
      (data.visits ?? []).filter((v) => v.source === 'google').map((v) => v.sourceId),
    );
  const keep = inside(range, zone);
  const added = new Map(); // kunci tempat pada berkas → tempat
  const fresh = [],
    visits = [],
    ambiguous = new Map();
  let duplicates = 0,
    unknownZone = 0;
  for (const v of parsed.visits) {
    if (!keep(v.start, v.end)) continue;
    if (known.has(v.sourceId)) {
      duplicates++;
      continue;
    }
    known.add(v.sourceId);
    const key = v.providerId ?? v.lat + ',' + v.lon;
    let place = sameProvider([...places, ...fresh], 'google', v.providerId) ?? added.get(key);
    if (!place) {
      const near = suggestPlaces(places, { ...v, name: v.label, accuracy: 50 });
      if (near.length) ambiguous.set(key, { key, label: v.label, lat: v.lat, lon: v.lon, near });
      place = near.find((s) => s.place.id === choices[key])?.place;
      if (!place) {
        place = {
          id: uid(),
          name: v.label || coordinateName(v.lat, v.lon),
          region: '',
          lat: v.lat,
          lon: v.lon,
          provider: v.providerId ? 'google' : null,
          providerId: v.providerId,
        };
        fresh.push(place);
      }
      added.set(key, place);
    }
    if (!v.zone) unknownZone++;
    visits.push({
      id: uid(),
      place: place.id,
      start: new Date(v.start).toISOString(),
      end: new Date(v.end).toISOString(),
      precision: 'time',
      zone: v.zone,
      source: 'google',
      sourceId: v.sourceId,
      note: '',
      photos: [],
      journals: [],
    });
  }
  const oldTracks = new Set(
    (data.tracks ?? []).filter((t) => t.source === 'google').map((t) => t.sourceId),
  );
  const tracks = paths ? buildTracks(parsed.points, oldTracks, keep, uid) : [];
  const total = (list) => list.reduce((n, t) => n + t.points.length, 0);
  const next = {
    places: [...places, ...fresh],
    visits: [...(data.visits ?? []), ...visits],
    tracks: [...(data.tracks ?? []), ...tracks],
  };
  const tooMany =
    next.places.length > journeyLimits.places ||
    next.visits.length > journeyLimits.visits ||
    next.tracks.length > journeyLimits.tracks ||
    total(next.tracks) > journeyLimits.points;
  return {
    next,
    tooMany,
    ambiguous: [...ambiguous.values()],
    counts: {
      places: new Set(visits.map((v) => v.place)).size,
      newPlaces: fresh.length,
      visits: visits.length,
      tracks: tracks.length,
      duplicates,
      ambiguous: ambiguous.size,
      unknownZone,
      failed: parsed.failed,
    },
  };
}
