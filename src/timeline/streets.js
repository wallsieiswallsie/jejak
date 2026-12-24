import source from '../assets/streets/bandung.js';
import { clamp } from './geo.js';
import { isometric } from './mercator.js';

// Peta jalan luring. Geometrinya potongan OpenStreetMap yang disusun scripts/geo/streets.py, dan
// urutan jenis di bawah ini harus sama dengan LINES dan AREAS di skrip itu.
export const lineKinds = [
  'rail',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'street',
  'lane',
  'service',
  'walk',
  'river',
  'drain',
];
export const areaKinds = ['park', 'water', 'railway', 'platform', 'landmark'];
const rad = Math.PI / 180;
export const mapFont = '"DM Sans", "Segoe UI", system-ui, sans-serif';

// Lebar di layar (px) pada resolusi 0,5; 1; 2; 4; 8 dan 16 meter per piksel. `from` = resolusi paling
// kasar yang masih menggambar jenis itu, supaya gang tidak menumpuk pada tampilan kota.
const roads = {
  trunk: { widths: [26, 17, 11, 7, 4.5, 3], fill: '#f6cf86', edge: '#cf9f55', from: 60 },
  primary: { widths: [24, 15, 10, 6.5, 4, 2.6], fill: '#fbe0a0', edge: '#d4ae66', from: 40 },
  secondary: { widths: [20, 13, 8.5, 5.5, 3.2, 2], fill: '#fdeec2', edge: '#d3bd85', from: 24 },
  tertiary: { widths: [17, 11, 7.5, 4.6, 2.6, 1.5], fill: '#ffffff', edge: '#c9c5b2', from: 16 },
  street: { widths: [13, 8.5, 5.6, 3.2, 1.6, 0.8], fill: '#ffffff', edge: '#cfccbd', from: 10 },
  lane: { widths: [8, 5, 3.2, 1.8, 0.8, 0.4], fill: '#ffffff', edge: '#d6d3c5', from: 6 },
  service: { widths: [7, 4.4, 2.8, 1.5, 0.7, 0.3], fill: '#fdfcf6', edge: '#d8d5c8', from: 5 },
  walk: { widths: [5, 3.2, 2.2, 1.4, 0.7, 0.3], fill: '#f6ead7', edge: '#d9c9ae', from: 5 },
};
const order = ['walk', 'service', 'lane', 'street', 'tertiary', 'secondary', 'primary', 'trunk'];
export const streetColors = {
  land: '#f2efe6',
  park: '#cfe3bd',
  water: '#a9d0e0',
  railway: '#e2ded9',
  platform: '#cfcac6',
  landmark: '#dfd2bd',
  landmarkEdge: '#b7a383',
  rail: '#77736f',
};

export function widthAt(widths, resolution) {
  const at = clamp(Math.log2(resolution / 0.5), 0, widths.length - 1);
  const i = Math.min(widths.length - 2, Math.floor(at));
  return widths[i] + (widths[i + 1] - widths[i]) * (at - i);
}

export function decodeStreets(data = source) {
  const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
  let at = 0;
  const next = () => {
    let value = 0,
      shift = 0,
      byte;
    do {
      byte = bytes[at++];
      value += (byte & 127) * 2 ** shift;
      shift += 7;
    } while (byte & 128);
    return value;
  };
  const signed = () => {
    const n = next();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  const [south, west] = data.bounds;
  const lines = [],
    areas = [];
  let list = lines,
    kinds = lineKinds;
  while (at < bytes.length) {
    const kind = next();
    if (kind === 127) {
      list = areas;
      kinds = areaKinds;
      continue;
    }
    const name = data.names[next()];
    const count = next();
    const points = new Float64Array(count * 2); // lat, lon
    let x = 0,
      y = 0;
    for (let i = 0; i < count; i++) {
      x += signed();
      y += signed();
      points[i * 2] = south + y * data.unit;
      points[i * 2 + 1] = west + x * data.unit;
    }
    list.push({ kind: kinds[kind], name, points });
  }
  return { lines, areas, bounds: data.bounds };
}

export const streetInfo = { bounds: source.bounds, updated: source.updated };
export function streetsCover(lat, lon, margin = 0) {
  const [south, west, north, east] = source.bounds;
  return lat > south - margin && lat < north + margin && lon > west - margin && lon < east + margin;
}

// Semua koordinat disimpan relatif terhadap sudut barat laut dalam satuan 1e-7 radian Mercator,
// cukup teliti untuk Path2D dan cukup kecil untuk transformasi kanvas.
const grain = 1e-7;
const columns = 10,
  lanes = 7;

function prepare() {
  const { lines, areas, bounds } = decodeStreets();
  const [south, west, north, east] = bounds;
  const x0 = west * rad,
    y0 = isometric(north);
  const place = (lat, lon) => [(lon * rad - x0) / grain, (y0 - isometric(lat)) / grain];
  const flat = (points) => {
    const out = new Float64Array(points.length);
    for (let i = 0; i < points.length; i += 2)
      [out[i], out[i + 1]] = place(points[i], points[i + 1]);
    return out;
  };
  // Geometri dibagi menurut petak supaya bagian kota di luar layar tidak ikut digambar.
  const [w, h] = place(south, east);
  const cells = new Map();
  const add = (key, xy, close) => {
    const middle = (xy.length >> 2) * 2;
    const id =
      clamp(Math.floor((xy[middle] / w) * columns), 0, columns - 1) +
      columns * clamp(Math.floor((xy[middle + 1] / h) * lanes), 0, lanes - 1);
    if (!cells.has(id))
      cells.set(id, { paths: {}, box: [Infinity, Infinity, -Infinity, -Infinity] });
    const { paths, box } = cells.get(id);
    for (let i = 0; i < xy.length; i += 2) {
      box[0] = Math.min(box[0], xy[i]);
      box[1] = Math.min(box[1], xy[i + 1]);
      box[2] = Math.max(box[2], xy[i]);
      box[3] = Math.max(box[3], xy[i + 1]);
    }
    const path = (paths[key] ??= new Path2D());
    path.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) path.lineTo(xy[i], xy[i + 1]);
    if (close) path.closePath();
  };
  const labels = [];
  for (const { kind, name, points } of lines) {
    const xy = flat(points);
    add(kind, xy);
    if (name && kind !== 'drain') labels.push(...anchors(xy, name, kind));
  }
  for (const { kind, name, points } of areas) {
    const xy = flat(points);
    add(kind, xy, true);
    if (name) labels.push(spot(xy, name, kind));
  }
  const rank = (label) => ranks.indexOf(label.kind);
  labels.sort((a, b) => rank(a) - rank(b) || b.room - a.room || a.name.localeCompare(b.name));
  return { cells: [...cells.values()], labels, x0, y0, w, h };
}

const ranks = [
  'landmark',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'rail',
  'river',
  'park',
  'street',
  'walk',
  'lane',
  'service',
  'water',
];

function spot(xy, name, kind) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (let i = 0; i < xy.length; i += 2) {
    left = Math.min(left, xy[i]);
    right = Math.max(right, xy[i]);
    top = Math.min(top, xy[i + 1]);
    bottom = Math.max(bottom, xy[i + 1]);
  }
  return { name, kind, x: (left + right) / 2, y: (top + bottom) / 2, turn: 0, room: right - left };
}

// Calon letak nama jalan: bagian yang cukup lurus, di tengah ruas dan di seperempatnya. Letaknya
// tertambat pada peta sehingga nama tidak bergeser ketika kamera bergerak.
function anchors(xy, name, kind) {
  const length = [0];
  for (let i = 2; i < xy.length; i += 2)
    length.push(length.at(-1) + Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]));
  const total = length.at(-1);
  const point = (d) => {
    let i = 1;
    while (i < length.length - 1 && length[i] < d) i++;
    const u = clamp((d - length[i - 1]) / (length[i] - length[i - 1] || 1), 0, 1);
    return [
      xy[i * 2 - 2] + (xy[i * 2] - xy[i * 2 - 2]) * u,
      xy[i * 2 - 1] + (xy[i * 2 + 1] - xy[i * 2 - 1]) * u,
    ];
  };
  const out = [];
  for (const [middle, share] of [
    [0.5, 1],
    [0.5, 0.5],
    [0.25, 0.4],
    [0.75, 0.4],
    [0.12, 0.2],
    [0.38, 0.2],
    [0.62, 0.2],
    [0.88, 0.2],
  ]) {
    const span = total * share;
    const a = point(total * middle - span / 2),
      b = point(total * middle + span / 2),
      c = point(total * middle);
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const bend = Math.abs(
      ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (chord || 1),
    );
    if (chord < span * 0.97 || bend > chord * 0.05) continue;
    let turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (turn > Math.PI / 2) turn -= Math.PI;
    if (turn <= -Math.PI / 2) turn += Math.PI;
    out.push({ name, kind, x: c[0], y: c[1], turn, room: chord });
  }
  return out;
}

const textSizes = { trunk: 13, primary: 12.5, secondary: 12, tertiary: 11.5, landmark: 12 };
const reach = {
  landmark: 7,
  trunk: 24,
  primary: 18,
  secondary: 12,
  tertiary: 7,
  rail: 4,
  river: 6,
  park: 4,
  street: 2.6,
  walk: 2,
  lane: 1.4,
  service: 1.2,
  water: 2,
};

let ready;
// Menggambar jalan ke ctx pada bidang Mercator `plane`. `resolution` = meter per piksel di pusat.
export function drawStreets(ctx, plane, frame, resolution, ratio) {
  ready ??= prepare();
  const { cells, labels, x0, y0, w, h } = ready;
  const s = plane.k * grain;
  const left = plane.left + x0 * plane.k,
    top = plane.top - y0 * plane.k;
  if (left > frame.width || top > frame.height || left + w * s < 0 || top + h * s < 0) return false;
  const pad = 20;
  const seen = cells.filter(
    ({ box }) =>
      left + box[2] * s > -pad &&
      top + box[3] * s > -pad &&
      left + box[0] * s < frame.width + pad &&
      top + box[1] * s < frame.height + pad,
  );
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, w * s, h * s);
  ctx.clip();
  ctx.fillStyle = streetColors.land;
  ctx.fillRect(left, top, w * s, h * s);
  ctx.setTransform(ratio * s, 0, 0, ratio * s, ratio * left, ratio * top);
  ctx.lineJoin = ctx.lineCap = 'round';
  const fill = (key, color) => {
    ctx.fillStyle = color;
    for (const { paths } of seen) if (paths[key]) ctx.fill(paths[key]);
  };
  const line = (key, width, color, dash = []) => {
    if (width <= 0) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width / s;
    ctx.setLineDash(dash.map((n) => n / s));
    for (const { paths } of seen) if (paths[key]) ctx.stroke(paths[key]);
  };
  fill('railway', streetColors.railway);
  fill('park', streetColors.park);
  fill('water', streetColors.water);
  line('river', widthAt([9, 7, 5, 3.5, 2.4, 1.6], resolution), streetColors.water);
  if (resolution < 4) line('drain', widthAt([3, 2, 1.4, 0.8, 0, 0], resolution), '#bcd9e4');
  fill('platform', streetColors.platform);
  fill('landmark', streetColors.landmark);
  if (resolution < 5) line('landmark', 1, streetColors.landmarkEdge);
  const shown = order.filter((kind) => resolution <= roads[kind].from);
  // Seluruh tepi digambar sebelum badan jalan, jadi persimpangan menyatu.
  for (const kind of shown) {
    const width = widthAt(roads[kind].widths, resolution);
    if (width > 1.6) line(kind, width + 1.8, roads[kind].edge);
  }
  for (const kind of shown) {
    const width = widthAt(roads[kind].widths, resolution);
    line(kind, Math.max(0.8, width), width > 1.6 ? roads[kind].fill : roads[kind].edge);
  }
  const rail = widthAt([4.5, 3.6, 3, 2.4, 1.8, 1.4], resolution);
  ctx.lineCap = 'butt';
  line('rail', rail, streetColors.rail);
  if (rail > 2.2) line('rail', rail - 1.7, '#fffdf6', [7, 7]);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const taken = [];
  const used = new Map();
  for (const label of labels) {
    if (resolution > reach[label.kind]) continue;
    const x = left + label.x * s,
      y = top + label.y * s;
    if (x < 20 || y < 12 || x > frame.width - 20 || y > frame.height - 12) continue;
    const size = textSizes[label.kind] ?? 11;
    const spot = label.kind === 'landmark' || label.kind === 'park' || label.kind === 'water';
    ctx.font = `${label.kind === 'landmark' ? 600 : 500} ${size}px ${mapFont}`;
    label.width ??= ctx.measureText(label.name).width;
    if (spot ? label.kind !== 'landmark' && label.room * s < 26 : label.room * s < label.width + 12)
      continue;
    // Nama yang sama tidak diulang dalam jarak dekat.
    const before = used.get(label.name) ?? [];
    if (before.some((p) => Math.hypot(p.x - x, p.y - y) < 420)) continue;
    const discs = [];
    const n = Math.max(1, Math.ceil(label.width / size));
    for (let i = 0; i <= n; i++) {
      const d = (i / n - 0.5) * label.width;
      discs.push([x + Math.cos(label.turn) * d, y + Math.sin(label.turn) * d, size * 0.75]);
    }
    if (discs.some(([a, b, r]) => taken.some(([c, d, q]) => Math.hypot(a - c, b - d) < r + q)))
      continue;
    taken.push(...discs);
    used.set(label.name, [...before, { x, y }]);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(label.turn);
    ctx.strokeStyle = 'rgba(255, 253, 246, 0.92)';
    ctx.lineWidth = 3.5;
    ctx.strokeText(label.name, 0, 0);
    ctx.fillStyle =
      label.kind === 'river' || label.kind === 'water'
        ? '#2c6480'
        : label.kind === 'park'
          ? '#38663a'
          : label.kind === 'landmark'
            ? '#5b4526'
            : '#454b45';
    ctx.fillText(label.name, 0, 0);
    ctx.restore();
  }
  ctx.restore();
  // Batas cakupan digambar jujur: di luar garis ini tidak ada data jalan luring.
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(69, 75, 69, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(left, top, w * s, h * s);
  ctx.setLineDash([]);
  return true;
}
