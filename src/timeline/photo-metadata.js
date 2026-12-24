import { parse } from '../vendor/exifr.js';
import { validPoint } from '../model/journey.js';
import { validDate } from '../shared/dates.js';
import { validZone } from './time.js';

const picked = ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'OffsetTime'];

// Hanya GPS, waktu pengambilan dan offset yang dibaca. Metadata lain tidak keluar dari fungsi ini.
export async function readMetadata(blob) {
  const raw = await parse(await blob.arrayBuffer(), {
    tiff: true,
    exif: true,
    gps: true,
    xmp: false,
    icc: false,
    iptc: false,
    jfif: false,
    ihdr: false,
    makerNote: false,
    userComment: false,
    reviveValues: false,
  });
  return cleanMetadata(raw);
}

export function cleanMetadata(raw) {
  const values = Object.fromEntries(picked.map((k) => [k, raw?.[k]]));
  const time = String(values.DateTimeOriginal ?? values.CreateDate ?? '');
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(time);
  const date = m && m[1] + '-' + m[2] + '-' + m[3];
  const good = date && validDate(date) && m[4] < 24 && m[5] < 60 && m[6] < 60;
  const offset = String(values.OffsetTimeOriginal ?? values.OffsetTime ?? '').trim();
  const lat = raw?.latitude,
    lon = raw?.longitude;
  // 0,0 adalah nilai kosong yang lazim ditulis kamera, bukan lokasi.
  const gps = validPoint(lat, lon) && (lat !== 0 || lon !== 0);
  return {
    lat: gps ? Number(lat.toFixed(6)) : null,
    lon: gps ? Number(lon.toFixed(6)) : null,
    date: good ? date : null,
    time: good ? m[4] + ':' + m[5] + ':' + m[6] : null,
    zone: /^[+-]\d{2}:\d{2}$/.test(offset) && validZone(offset) ? offset : null,
  };
}
