// Data rekaan untuk "Coba perjalanan contoh" dan pengujian. Tidak pernah disimpan ke arsip.
// Waktu, urutan, catatan dan foto hanya ilustrasi. Ketiga titiknya nyata, dibaca dari OpenStreetMap
// (ODbL) lewat Overture Maps 2026-12-16.0 pada 23 Desember 2026:
// - Stasiun Bandung: tengah bangunan pintu selatan, way 257227462, yang menghadap Jalan Stasiun Barat.
// - Jalan Braga: titik di sumbu jalan, way 1434393601, dekat halte Gang Cikapundung.
// - Gedung Merdeka: titik di dalam bangunan, way 166968558, di sudut Jalan Asia Afrika.
const place = (id, name, lat, lon) => ({
  id,
  name,
  region: 'Bandung, Jawa Barat',
  lat,
  lon,
  provider: null,
  providerId: null,
});
const visit = (id, placeId, start, end, note = '', photos = []) => ({
  id,
  place: placeId,
  start: new Date(start + ':00+07:00').toISOString(),
  end: new Date(end + ':00+07:00').toISOString(),
  precision: 'time',
  zone: 'Asia/Jakarta',
  source: 'manual',
  sourceId: null,
  note,
  photos,
  journals: [],
});

export function sampleJourney(photos = []) {
  return {
    places: [
      place('contoh-stasiun', 'Stasiun Bandung', -6.914611, 107.602093),
      place('contoh-braga', 'Jalan Braga', -6.917795, 107.609419),
      place('contoh-merdeka', 'Gedung Merdeka', -6.920957, 107.609236),
    ],
    visits: [
      visit(
        'contoh-1',
        'contoh-stasiun',
        '2026-05-12T08:00',
        '2026-05-12T08:25',
        'Kereta pagi tiba tepat waktu.',
        photos.slice(0, 1),
      ),
      visit(
        'contoh-2',
        'contoh-braga',
        '2026-05-12T09:00',
        '2026-05-12T10:00',
        '',
        photos.slice(2, 3),
      ),
      visit(
        'contoh-3',
        'contoh-merdeka',
        '2026-05-12T10:15',
        '2026-05-12T11:00',
        'Berteduh sebentar saat hujan.',
        photos.slice(1, 2),
      ),
      visit(
        'contoh-4',
        'contoh-stasiun',
        '2026-05-12T17:00',
        '2026-05-12T17:20',
        '',
        photos.slice(3, 4),
      ),
      visit(
        'contoh-5',
        'contoh-stasiun',
        '2026-08-15T07:30',
        '2026-08-15T08:00',
        'Kembali lagi, tiga bulan kemudian.',
      ),
    ],
    tracks: [],
  };
}
