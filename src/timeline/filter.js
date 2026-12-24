import { addDays, dateText, monthName, toInstant, wallClock } from './time.js';

// range: { kind: 'all' } atau { kind, from, to, fromTime?, toTime? } dengan tanggal inklusif.
export const allTime = { kind: 'all' };

export function dayRange(date) {
  return { kind: 'day', from: date, to: date };
}
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? y + 1 + '-01' : y + '-' + String(m + 1).padStart(2, '0');
  return { kind: 'month', from: month + '-01', to: addDays(next + '-01', -1) };
}
export function yearRange(year) {
  return { kind: 'year', from: year + '-01-01', to: year + '-12-31' };
}

export function rangeText(range) {
  if (range.kind === 'all') return 'Semua waktu';
  if (range.kind === 'month')
    return monthName(Number(range.from.slice(5, 7))) + ' ' + range.from.slice(0, 4);
  if (range.kind === 'year') return range.from.slice(0, 4);
  const at = (date, time) => dateText(date) + (time ? ', ' + time.replace(':', '.') : '');
  if (range.from === range.to && !range.fromTime && !range.toTime) return dateText(range.from);
  return at(range.from, range.fromTime) + ' – ' + at(range.to, range.toTime);
}

// Interval setengah terbuka [awal, akhir) dalam zona filter.
export function interval(range, zone) {
  if (range.kind === 'all') return { start: -Infinity, end: Infinity };
  return {
    start: toInstant(range.from, range.fromTime || '00:00', zone),
    end: range.toTime
      ? toInstant(range.to, range.toTime, zone)
      : toInstant(addDays(range.to, 1), '00:00', zone),
  };
}

function position(visit, zone) {
  return visit.precision === 'date'
    ? toInstant(visit.start, '00:00', zone)
    : Date.parse(visit.start);
}

// 'ya' = pasti beririsan, 'ragu' = tanggal cocok tetapi jamnya tidak dapat dipastikan.
function matches(visit, range, { start, end }) {
  if (range.kind === 'all') return 'ya';
  if (visit.precision === 'date') {
    if (visit.start < range.from || visit.start > range.to) return null;
    const edge =
      (range.fromTime && visit.start === range.from) || (range.toTime && visit.start === range.to);
    return edge ? 'ragu' : 'ya';
  }
  const a = Date.parse(visit.start),
    b = visit.end ? Date.parse(visit.end) : a;
  if (a === b) return a >= start && a < end ? 'ya' : null;
  return a < end && b > start ? 'ya' : null;
}

export function selectVisits(data, range, zone, timed = {}) {
  const limits = { ...interval(range, zone), ...timed };
  const places = new Map(data.places.map((p) => [p.id, p]));
  const rows = [],
    uncertain = [];
  for (const visit of data.visits) {
    const place = places.get(visit.place);
    if (!place) continue;
    const result = matches(visit, range, limits);
    if (!result) continue;
    (result === 'ya' ? rows : uncertain).push({ visit, place, at: position(visit, zone) });
  }
  const order = (a, b) =>
    a.at - b.at ||
    (a.visit.end ?? '').localeCompare(b.visit.end ?? '') ||
    (a.visit.id < b.visit.id ? -1 : 1);
  rows.sort(order);
  uncertain.sort(order);
  // Urutan tidak pasti bila kunjungan tanpa jam berbagi hari dengan kunjungan lain.
  const days = new Map();
  for (const row of rows) {
    row.date = row.visit.precision === 'date' ? row.visit.start : wallClock(row.at, zone).date;
    const day = days.get(row.date) ?? { n: 0, loose: false };
    day.n++;
    day.loose ||= row.visit.precision === 'date';
    days.set(row.date, day);
  }
  for (const row of rows) {
    const day = days.get(row.date);
    row.orderUnknown = day.loose && day.n > 1;
  }
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.place.id)) groups.set(row.place.id, { place: row.place, visits: [] });
    groups.get(row.place.id).visits.push(row.visit);
  }
  return {
    rows,
    uncertain,
    places: [...groups.values()],
    days: new Set(days.keys()),
    limits,
    tracks: clipTracks(data.tracks, limits),
  };
}

export const summaryText = ({ places, rows }) =>
  places.length + ' tempat · ' + rows.length + ' kunjungan';

// Jeda lebih dari sepuluh menit tidak disambung. Titik di luar filter tidak dipakai.
export const trackGap = 10 * 60000;
export function clipTracks(tracks, { start, end }) {
  const out = [];
  for (const track of tracks) {
    let part = [];
    for (const point of track.points) {
      const inside = point[0] >= start && point[0] < end;
      if (!inside || (part.length && point[0] - part.at(-1)[0] > trackGap)) {
        if (part.length > 1) out.push(part);
        part = [];
      }
      if (inside) part.push(point);
    }
    if (part.length > 1) out.push(part);
  }
  return out;
}
