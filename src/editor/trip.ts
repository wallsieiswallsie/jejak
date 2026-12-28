import type { Archive, Art, Point } from '../model/archive.ts';
export const fields: Record<string, string> = {
  date: 'Tanggal',
  place: 'Tempat',
  coordinates: 'Koordinat presisi',
  duration: 'Durasi',
  count: 'Jumlah foto',
  distance: 'Jarak',
  chapter: 'Bab',
  day: 'Hari ke-',
  trip: 'Asal dan tujuan',
};
function km([x, y]: Point, [a, b]: Point) {
  const r = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.min(
          1,
          Math.sin(((y - b) * r) / 2) ** 2 +
            Math.cos(y * r) * Math.cos(b * r) * Math.sin(((x - a) * r) / 2) ** 2,
        ),
      ),
    )
  );
}
export function trip(s: Archive, a: Art, chapter: number) {
  const places = new Map(s.places.map((p) => [p.id, p]));
  const within = (date: string) => (!a.from || date >= a.from) && (!a.to || date <= a.to);
  const visits = s.visits
    .filter(
      (v) =>
        within(v.start.slice(0, 10)) &&
        (!a.place || places.get(v.place)?.name === a.place) &&
        places.has(v.place),
    )
    .sort((x, y) => x.start.localeCompare(y.start));
  const stops = visits.map((v) => places.get(v.place)!);
  const coords = stops.map((p): Point => [p.lon, p.lat]);
  const lines =
    a.route === 'gps'
      ? s.tracks
          .filter((t) => t.source === 'gps')
          .map((t) =>
            t.points
              .filter((p) => within(new Date(p[0]).toISOString().slice(0, 10)))
              .map(([, lat, lon]): Point => [lon, lat]),
          )
          .filter((x) => x.length > 1)
      : [coords];
  const all = lines.flat();
  const minX = all.reduce((m, p) => Math.min(m, p[0]), 180),
    minY = all.reduce((m, p) => Math.min(m, p[1]), 90),
    maxX = all.reduce((m, p) => Math.max(m, p[0]), -180),
    maxY = all.reduce((m, p) => Math.max(m, p[1]), -90);
  const cos = Math.cos(((maxY + minY) * Math.PI) / 360),
    scale = ((a.zoom || 1) * 67) / Math.max((maxX - minX) * cos, maxY - minY, 0.00001);
  const route = lines.map((line) =>
    line
      .filter((_, i) => i % Math.ceil(line.length / 500) === 0 || i === line.length - 1)
      .map(([x, y]): Point => [
        50 + (x - (minX + maxX) / 2) * cos * scale,
        44 - (y - (minY + maxY) / 2) * scale,
      ]),
  );
  const first = visits[0],
    end = visits.at(-1),
    last = stops.at(-1),
    date = first?.start.slice(0, 10);
  const values: Record<string, string | undefined> = {
    chapter: 'BAB ' + String(chapter).padStart(2, '0'),
    date,
    place: stops[0]?.name,
    coordinates: coords.length
      ? coords[0][1].toFixed(5) + ', ' + coords[0][0].toFixed(5)
      : undefined,
    count: first ? new Set(visits.flatMap((v) => v.photos)).size + ' foto' : undefined,
    day: first
      ? 'Hari ke-' +
        (1 +
          Math.round(
            (Date.parse(date) -
              Math.min(...s.visits.map((v) => Date.parse(v.start.slice(0, 10))))) /
              86400000,
          ))
      : undefined,
    trip: last ? stops[0].name + ' → ' + last.name : undefined,
    duration:
      first?.precision === 'time' && end?.precision === 'time' && (end.end || first !== end)
        ? Math.round((Date.parse(end.end || end.start) - Date.parse(first.start)) / 60000) +
          ' menit'
        : undefined,
    distance:
      all.length > 1
        ? lines
            .reduce((sum, l) => sum + l.reduce((d, p, i) => d + (i ? km(p, l[i - 1]) : 0), 0), 0)
            .toFixed(1) + ' km'
        : undefined,
  };
  return {
    route,
    value: values[a.auto || ''],
    labels: stops.map((p) => p.name),
    pins: visits.map((v) => v.photos[0]),
  };
}
