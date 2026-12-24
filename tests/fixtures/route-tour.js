// Baris tur sintetis: satu kunjungan 30 menit per tempat, berjarak dua jam, pada hari yang sama.
export function buildRouteFixture(points) {
  const first = Date.parse('2026-03-02T01:00:00Z');
  const rows = points.map(([id, lat, lon], i) => {
    const at = first + i * 7200000;
    return {
      at,
      date: '2026-03-02',
      place: { id, name: id, region: '', lat, lon, provider: null, providerId: null },
      visit: {
        id: 'v' + id,
        place: id,
        start: new Date(at).toISOString(),
        end: new Date(at + 1800000).toISOString(),
        precision: 'time',
        zone: 'Asia/Jakarta',
        source: 'manual',
        sourceId: null,
        note: '',
        photos: [],
        journals: [],
      },
    };
  });
  return { rows, a: rows[0].place, b: rows[1].place };
}
