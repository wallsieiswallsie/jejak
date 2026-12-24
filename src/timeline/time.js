const months = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
export const monthName = (n) => months[n - 1];

export const commonZones = [
  ['Asia/Jakarta', 'WIB'],
  ['Asia/Makassar', 'WITA'],
  ['Asia/Jayapura', 'WIT'],
];
const short = new Map([
  ...commonZones,
  ['Asia/Pontianak', 'WIB'],
  ['UTC', 'UTC'],
  ['Etc/UTC', 'UTC'],
]);
const formats = new Map();
const offsetPattern = /^([+-])(\d{2}):(\d{2})$/;

function formatter(zone) {
  if (!formats.has(zone))
    formats.set(
      zone,
      new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  return formats.get(zone);
}

export function validZone(zone) {
  if (typeof zone !== 'string' || zone.length > 64) return false;
  const m = offsetPattern.exec(zone);
  if (m) return Number(m[2]) <= 14 && Number(m[3]) < 60;
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(zone)) return false;
  try {
    formatter(zone);
    return true;
  } catch {
    return false;
  }
}

export function offsetMinutes(ms, zone) {
  const m = offsetPattern.exec(zone);
  if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
  const p = Object.fromEntries(
    formatter(zone)
      .formatToParts(ms)
      .map((x) => [x.type, +x.value]),
  );
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((local - Math.floor(ms / 1000) * 1000) / 60000);
}

// Jam dinding ke instan UTC. Jam yang dilompati pergantian musim digeser ke jam sah berikutnya.
export function toInstant(date, time, zone) {
  const wall = Date.parse(date + 'T' + (time.length === 5 ? time + ':00' : time) + 'Z');
  let ms = wall - offsetMinutes(wall, zone) * 60000;
  ms = wall - offsetMinutes(ms, zone) * 60000;
  return ms;
}

export function wallClock(ms, zone) {
  const iso = new Date(ms + offsetMinutes(ms, zone) * 60000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export const addDays = (date, n) =>
  new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export function zoneLabel(zone, ms = Date.now()) {
  if (!zone) return 'zona belum diketahui';
  if (short.has(zone)) return short.get(zone);
  const n = offsetMinutes(ms, zone);
  const a = Math.abs(n);
  const m = a % 60;
  return (
    'UTC' + (n < 0 ? '−' : '+') + Math.floor(a / 60) + (m ? '.' + String(m).padStart(2, '0') : '')
  );
}

export function dateText(date) {
  const [y, m, d] = date.split('-').map(Number);
  return d + ' ' + months[m - 1] + ' ' + y;
}

const clock = (time) => time.replace(':', '.');

// Zona filter hanya dipakai untuk menampilkan data yang zona asalnya tidak diketahui.
export function visitTime(visit, fallbackZone) {
  if (visit.precision === 'date')
    return { date: dateText(visit.start), time: 'Jam tidak diketahui' };
  const zone = visit.zone ?? fallbackZone;
  const start = Date.parse(visit.start);
  const a = wallClock(start, zone);
  let time = clock(a.time);
  if (visit.end) {
    const b = wallClock(Date.parse(visit.end), zone);
    time += '–' + clock(b.time) + (b.date === a.date ? '' : ' (' + dateText(b.date) + ')');
  }
  return {
    date: dateText(a.date),
    time: time + ' ' + zoneLabel(zone, start) + (visit.zone ? '' : ' · zona asal belum diketahui'),
  };
}

export function visitDate(visit, fallbackZone) {
  return visit.precision === 'date'
    ? visit.start
    : wallClock(Date.parse(visit.start), visit.zone ?? fallbackZone).date;
}

export function durationText(visit) {
  if (visit.precision === 'date' || !visit.end) return '';
  const total = Math.round((Date.parse(visit.end) - Date.parse(visit.start)) / 60000);
  const h = Math.floor(total / 60),
    m = total % 60;
  if (h >= 48) return Math.round(h / 24) + ' hari';
  return [h && h + ' jam', (m || !h) && m + ' menit'].filter(Boolean).join(' ');
}

export function gapText(ms) {
  const days = Math.round(ms / 86400000);
  if (days < 1) return '';
  if (days < 14) return days + ' hari kemudian';
  if (days < 60) return Math.round(days / 7) + ' minggu kemudian';
  if (days < 730) return Math.round(days / 30.44) + ' bulan kemudian';
  return Math.round(days / 365.25) + ' tahun kemudian';
}

export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
