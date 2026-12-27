import { closeDialog, focus, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import type { Journal, Photo, Place, Visit } from '../model/archive.ts';
import { change, undo } from '../model/history.ts';
import { validPoint } from '../model/journey.js';
import { session } from '../model/session.ts';
import { dateKey, validDate } from '../shared/dates.js';
import { uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.ts';
import { mergePlaces, putPlace, putVisit } from './commands.js';
import { zones } from './panel.js';
import { parseCoordinate, suggestPlaces } from './places.js';
import { drawChrome, flyTo, openPlace, selection, ui } from './stage.js';
import { dateText, toInstant, visitDate, wallClock } from './time.js';
import { placeSpan } from './tour.js';
import type { Nearby } from './views.ts';

export interface VisitFields {
  place: string;
  name: string;
  region: string;
  lat: string;
  lon: string;
  date: string;
  start: string;
  end: string;
  nextDay: boolean;
  endDate: string;
  zone: string;
  note: string;
  merge: string;
}
export interface VisitForm {
  version: number;
  mode: 'visit' | 'place';
  visit?: Visit;
  place?: Place;
  hint: string;
  places: [string, string][];
  zones: [string, string][];
  others: [string, string][];
  fields: VisitFields;
  photos: ReadonlySet<string>;
  journals: ReadonlySet<string>;
  photoRows: Photo[];
  journalRows: Pick<Journal, 'id' | 'name'>[];
}
interface Problem {
  error: string;
  field?: keyof VisitFields;
}
// Isi awal dialog. Isian yang sedang diketik milik React Hook Form.
export const visitForm = signal<VisitForm | null>(null);
let version = 0;

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name, 'id');
const blank: VisitFields = {
  place: '',
  name: '',
  region: '',
  lat: '',
  lon: '',
  date: '',
  start: '',
  end: '',
  nextDay: false,
  endDate: '',
  zone: '',
  note: '',
  merge: '',
};
function open(form: Omit<VisitForm, 'version'>) {
  visitForm.publish({ ...form, version: ++version });
  showDialog('visitDialog');
}

export function nearbyPlaces({ lat, lon, name }: VisitFields, accuracy: number): Nearby[] {
  const at = { lat: parseCoordinate(lat), lon: parseCoordinate(lon) };
  if (!validPoint(at.lat, at.lon)) return [];
  return suggestPlaces(session.state.places, { ...at, name: name.trim(), accuracy }).slice(0, 3);
}

export function openVisit({
  visit: visitId,
  place: placeId = '',
}: Partial<Record<'visit' | 'place', string>> = {}) {
  if (ui.sample) return notify('Tutup perjalanan contoh dulu untuk mengubah arsipmu.');
  const visit = session.state.visits.find((v) => v.id === visitId);
  const zone = visit ? visit.zone : ui.zone;
  const selectedZone = zone ?? (visit?.precision === 'date' ? ui.zone : null);
  const available = zones(selectedZone) as [string, string][];
  if (visit && !zone && visit.precision === 'time') available.unshift(['', 'Belum diketahui']);
  const shown = zone ?? ui.zone;
  const start = visit?.precision === 'time' ? wallClock(Date.parse(visit.start), shown) : null;
  const end = visit?.end ? wallClock(Date.parse(visit.end), shown) : null;
  const photos = new Set(visit?.photos);
  const journals = new Set(visit?.journals);
  open({
    mode: 'visit',
    visit,
    hint: 'Tentukan lokasi: pilih titik di peta, pakai lokasi perangkat, atau isi koordinat.',
    places: [
      ['', 'Tempat baru…'],
      ...[...session.state.places]
        .sort(byName)
        .map((p): [string, string] => [p.id, p.name + (p.region ? ' · ' + p.region : '')]),
    ],
    zones: available,
    others: [],
    fields: {
      ...blank,
      place: visit?.place ?? placeId,
      zone: selectedZone ?? available[0][0],
      date: start?.date ?? visit?.start ?? (ui.range.kind === 'day' ? ui.range.from : dateKey()),
      start: start?.time ?? '',
      end: end?.time ?? '',
      nextDay: !!end && end.date !== start?.date,
      endDate: end?.date ?? '',
      note: visit?.note ?? '',
    },
    photos,
    journals,
    photoRows: session.state.photos.filter((p) => !p.isDemo).map((p) => ({ ...p })),
    journalRows: session.state.journals
      .filter((j) => !j.isDemo || journals.has(j.id))
      .map(({ id, name }) => ({ id, name })),
  });
}

export function openPlaceEditor(id: string) {
  const place = session.state.places.find((p) => p.id === id);
  if (ui.sample || !place) return;
  const visits = session.state.visits.filter((v) => v.place === id).length;
  const rest = session.state.places.filter((p) => p.id !== id);
  const near = new Map<string, number>(
    suggestPlaces(rest, { ...place, accuracy: 200 }).map((s: Nearby) => [s.place.id, s.meters]),
  );
  const far = (p: Place) => near.get(p.id) ?? Infinity;
  rest.sort((a, b) => (far(a) === far(b) ? 0 : far(a) - far(b)) || byName(a, b));
  open({
    mode: 'place',
    place,
    hint:
      visits > 1
        ? `Tempat ini dipakai ${visits} kunjungan. Perubahan nama dan titik berlaku untuk semuanya. Untuk satu kunjungan saja, tutup lalu pilih Pisahkan.`
        : 'Perubahan berlaku untuk satu kunjungan di tempat ini.',
    places: [],
    zones: [],
    others: rest.map((p) => [
      p.id,
      p.name + (near.has(p.id) ? ' (' + Math.round(far(p)) + ' m)' : ''),
    ]),
    fields: {
      ...blank,
      name: place.name,
      region: place.region,
      lat: String(place.lat),
      lon: String(place.lon),
    },
    photos: new Set(),
    journals: new Set(),
    photoRows: [],
    journalRows: [],
  });
}

function readPlace(form: VisitForm, fields: VisitFields): Place | Problem {
  const name = fields.name.trim(),
    lat = parseCoordinate(fields.lat),
    lon = parseCoordinate(fields.lon);
  if (!name) return { error: 'Beri nama tempat ini.', field: 'name' };
  if (!(Math.abs(lat) <= 90))
    return { error: 'Lintang harus angka antara -90 dan 90.', field: 'lat' };
  if (!(Math.abs(lon) <= 180))
    return { error: 'Bujur harus angka antara -180 dan 180.', field: 'lon' };
  return {
    provider: null,
    providerId: null,
    ...form.place,
    id: form.place?.id ?? uid(),
    name,
    region: fields.region.trim(),
    lat,
    lon,
  };
}

const clock = ['date', 'start', 'end', 'endDate', 'zone', 'nextDay'] as const;
function readTime(
  form: VisitForm,
  fields: VisitFields,
): Pick<Visit, 'start' | 'end' | 'precision' | 'zone'> | Problem {
  // Tanpa perubahan jam, detik asli dari GPS atau impor dipertahankan.
  if (form.visit && clock.every((key) => fields[key] === form.fields[key])) {
    const { start, end, precision, zone } = form.visit;
    return { start, end, precision, zone };
  }
  const { date, start: from, end: to } = fields,
    zone = fields.zone || null;
  if (!validDate(date)) return { error: 'Pilih tanggal kunjungan.', field: 'date' };
  if (!from) {
    if (to) return { error: 'Isi jam datang dulu, atau kosongkan jam pulang.', field: 'start' };
    return { start: date, end: null, precision: 'date', zone: null };
  }
  const start = toInstant(date, from, zone ?? ui.zone);
  let end = null;
  if (to) {
    const last = fields.nextDay ? fields.endDate : date;
    if (!validDate(last)) return { error: 'Pilih tanggal pulang.', field: 'endDate' };
    end = toInstant(last, to, zone ?? ui.zone);
    if (end < start)
      return {
        error:
          'Jam pulang lebih awal dari jam datang. Centang Pulang pada tanggal lain bila melewati tengah malam.',
        field: 'end',
      };
  }
  return {
    start: new Date(start).toISOString(),
    end: end === null ? null : new Date(end).toISOString(),
    precision: 'time',
    zone,
  };
}

function savePlace(form: VisitForm, fields: VisitFields): Problem | void {
  const place = readPlace(form, fields);
  if ('error' in place) return place;
  const into = fields.merge;
  const next = into ? mergePlaces(session.state, place.id, into) : putPlace(session.state, place);
  closeDialog('visitDialog');
  change(() => Object.assign(session.state, next));
  openPlace(into || place.id);
  notify(into ? 'Tempat digabungkan.' : 'Tempat diperbarui.', undo);
}

export function saveVisit(
  form: VisitForm,
  fields: VisitFields,
  photos: ReadonlySet<string>,
  journals: ReadonlySet<string>,
): Problem | void {
  if (form.mode === 'place') return savePlace(form, fields);
  const place = fields.place ? null : readPlace(form, fields);
  if (place && 'error' in place) return place;
  const time = readTime(form, fields);
  if ('error' in time) return time;
  if (photos.size > 200) return { error: 'Paling banyak 200 foto untuk satu kunjungan.' };
  const visit: Visit = {
    source: 'manual',
    sourceId: null,
    ...form.visit,
    ...time,
    id: form.visit?.id ?? uid(),
    place: place?.id ?? fields.place,
    note: fields.note.trim(),
    photos: [...photos],
    journals: [...journals],
  };
  closeDialog('visitDialog');
  change(() => Object.assign(session.state, putVisit(session.state, visit, place)));
  // Kunjungan yang jatuh di luar filter tetap tersimpan, dan pengguna diberi tahu.
  if (selection().rows.some((row: { visit: Visit }) => row.visit.id === visit.id)) {
    openPlace(visit.place, visit.id);
    notify(form.visit ? 'Kunjungan diperbarui.' : 'Kunjungan ditambahkan.', undo);
  } else
    notify(
      'Kunjungan ' +
        dateText(visitDate(visit, ui.zone)) +
        ' tersimpan di luar periode yang tampil.',
      undo,
    );
}

// Dialog menutup selama memilih titik, isiannya tetap terpasang di React.
export function pickPoint(
  { lat, lon }: VisitFields,
  done: (at: { lat: number; lon: number } | null) => void,
) {
  closeDialog('visitDialog');
  const at = { lat: parseCoordinate(lat), lon: parseCoordinate(lon) };
  const known = validPoint(at.lat, at.lon);
  ui.pick = {
    at: known ? at : null,
    finish(chosen: { lat: number; lon: number } | null) {
      ui.pick = null;
      drawChrome();
      done(chosen);
      showDialog('visitDialog');
      focus('placePick');
    },
  };
  drawChrome();
  focus('earthSurface');
  // Koreksi dimulai dari titik yang sudah ada, pada skala jalan.
  if (known) flyTo({ ...at, span: placeSpan(at) });
}
