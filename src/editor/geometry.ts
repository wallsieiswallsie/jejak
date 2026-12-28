import type { Art, Point, Item } from '../model/archive.ts';
export const box: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];
export const oval: Point[] = Array.from({ length: 48 }, (_, i) => [
  50 + 50 * Math.cos((i * Math.PI) / 24),
  50 + 50 * Math.sin((i * Math.PI) / 24),
]);
export const outlines: Record<string, Point[]> = {
  Persegi: box,
  'Persegi panjang': [...box],
  Lingkaran: oval,
  Oval: [...oval],
  Segitiga: [
    [50, 0],
    [100, 100],
    [0, 100],
  ],
  Trapesium: [
    [15, 0],
    [85, 0],
    [100, 100],
    [0, 100],
  ],
  Poligon: [
    [25, 0],
    [75, 0],
    [100, 50],
    [75, 100],
    [25, 100],
    [0, 50],
  ],
  Blob: [
    [8, 28],
    [46, 3],
    [95, 19],
    [87, 72],
    [40, 97],
    [4, 78],
  ],
  Kuas: [
    [2, 6],
    [90, 1],
    [76, 7],
    [99, 8],
    [89, 14],
    [99, 21],
    [88, 29],
    [99, 30],
    [91, 47],
    [98, 63],
    [88, 76],
    [94, 88],
    [64, 96],
    [70, 90],
    [4, 99],
    [15, 91],
    [0, 84],
    [6, 67],
    [1, 50],
    [9, 49],
  ],
  Sobekan: [
    ...Array.from({ length: 35 }, (_, i): Point => [
      (i * 100) / 34,
      3 + Math.sin(i * 42) * 2 + Math.cos(i * 7),
    ]),
    [100, 100],
    [0, 100],
  ],
  Siluet: [
    [50, 0],
    [66, 10],
    [76, 28],
    [90, 34],
    [98, 54],
    [89, 72],
    [62, 84],
    [57, 100],
    [44, 100],
    [46, 82],
    [16, 73],
    [4, 61],
    [17, 35],
    [35, 30],
  ],
  Kamera: [
    [0, 23],
    [26, 23],
    [33, 5],
    [62, 5],
    [70, 23],
    [100, 23],
    [100, 95],
    [0, 95],
  ],
};
// Catmull–Rom to cubic Bézier; both mask and scan lines use the sampled shape.
export function contour(a: Art): Point[] {
  const p = a.points || box,
    n = p.length;
  if ((!a.smooth && !a.handles) || n < 2) return p;
  const at = (i: number) => p[a.open ? Math.max(0, Math.min(n - 1, i)) : (i + n) % n];
  const out: Point[] = [];
  for (let i = 0; i < n - Number(!!a.open); i++) {
    const [u, v, w, z] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < 10; j++) {
      const t = j / 10;
      const left = a.handles?.[i],
        right = a.handles?.[(i + 1) % n];
      const coord = (k: number) =>
        v[k] * (1 - t) ** 3 +
        3 * (v[k] + (left ? left[1][k] : a.smooth ? (w[k] - u[k]) / 6 : 0)) * t * (1 - t) ** 2 +
        3 * (w[k] + (right ? right[0][k] : a.smooth ? -(z[k] - v[k]) / 6 : 0)) * t * t * (1 - t) +
        w[k] * t ** 3;
      out.push([coord(0), coord(1)]);
    }
  }
  if (a.open) out.push(p[n - 1]);
  return out;
}
export const path = (p: Point[], open = false) =>
  'M' + p.map(([x, y]) => x.toFixed(3) + ' ' + y.toFixed(3)).join('L') + (open ? '' : 'Z');
export function mask(a: Art, width?: number, height?: number) {
  const shape = (pts: Point[], color: string) =>
    '<path fill-rule="evenodd" d="' +
    path(pts) +
    '" fill="' +
    color +
    '" stroke="' +
    (a.expand && a.expand < 0 ? 'black' : color) +
    '" stroke-width="' +
    2 * Math.abs(a.expand || 0) +
    '"/>';
  let body = shape(contour(a), 'white');
  if (a.second) {
    const other = shape(a.second, 'white');
    if (a.op === 'intersect')
      body = '<mask id="b">' + other + '</mask><g mask="url(#b)">' + body + '</g>';
    else if (a.op === 'exclude')
      body =
        '<path fill="white" fill-rule="evenodd" d="' + path(contour(a)) + path(a.second) + '"/>';
    else body += shape(a.second, a.op === 'subtract' ? 'black' : 'white');
  }
  if (a.glyph)
    body =
      '<text x="1" y="86" font-size="101" font-weight="900" font-family="' +
      (a.face || 'serif') +
      '" textLength="' +
      (a.band ? 24 : 97) +
      '" lengthAdjust="spacingAndGlyphs" fill="white">' +
      a.glyph.replace(/[<>&]/g, '') +
      '</text>' +
      (a.band ? '<rect x="27" width="73" height="100" fill="white"/>' : '');
  for (const [restore, width, pts] of a.strokes ?? []) {
    const color = restore ? 'white' : 'black';
    body +=
      '<path d="' +
      path(pts, !!width) +
      '" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
      width +
      '" stroke="' +
      color +
      '" fill="' +
      (width ? 'none' : color) +
      '"/>';
  }
  const rect = '<rect width="100" height="100" fill="white"/>';
  if (a.invert)
    body =
      '<mask id="inv">' +
      body +
      '</mask>' +
      rect +
      '<rect width="100" height="100" mask="url(#inv)"/>';
  const svg =
    '<svg ' +
    (width && height ? 'width="' + width + '" height="' + height + '" ' : '') +
    'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><mask id="m">' +
    body +
    '</mask><g style="filter:blur(' +
    (a.feather || 0) +
    'px)"><g mask="url(#m)">' +
    rect +
    '</g></g></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
// Homography from the unit square. Convert the projective row to CSS pixel units.
export function perspective(q: Point[], w: number, h: number) {
  const [[x, y], [r, s], [u, v], [l, b]] = q.map((p) => p.map((t) => t / 100));
  const det = (r - u) * (b - v) - (l - u) * (s - v);
  if (!det || !w || !h) return 'none';
  const g = ((x - r + u - l) * (b - v) - (l - u) * (y - s + v - b)) / det,
    k = ((r - u) * (y - s + v - b) - (x - r + u - l) * (s - v)) / det;
  return (
    'matrix3d(' +
    [
      r * (1 + g) - x,
      ((s * (1 + g) - y) * h) / w,
      0,
      g / w,
      ((l * (1 + k) - x) * w) / h,
      b * (1 + k) - y,
      0,
      k / h,
      0,
      0,
      1,
      0,
      x * w,
      y * h,
      0,
      1,
    ].join(',') +
    ')'
  );
}
export function bounds(it: Item) {
  const w = it.w * (it.scope === 'spread' ? 2 : 1),
    x = it.x * (it.scope === 'spread' ? 2 : 1) + (it.scope === 'spread' ? 0 : 100 * it.page);
  const h =
    it.h ??
    (w * 0.76) /
      (it.type === 'photo' ? it.photoRatio || 1.35 : it.type === 'shape' ? it.ratio || 1.6 : 1);
  return { x, y: it.y, w, h };
}
export function local(it: Item, [a, b]: Point): Point {
  const { x, y, w, h } = bounds(it),
    r = ((it.rot || 0) * Math.PI) / 180,
    dx = (a / 100 - 0.5) * w,
    dy = ((b / 100 - 0.5) * h) / 0.76;
  return [
    x + w / 2 + dx * Math.cos(r) - dy * Math.sin(r),
    y + h / 2 + 0.76 * (dx * Math.sin(r) + dy * Math.cos(r)),
  ];
}
export function attach(items: Item[]) {
  const ids = new Map(items.map((it) => [it.id, it]));
  for (const it of items) {
    const a = it.art;
    if (!a) continue;
    if (a.next && !ids.has(a.next)) delete a.next;
    if (!a.target) continue;
    const target = ids.get(a.target);
    if (!target) {
      delete a.target;
      continue;
    }
    const [x, y] = local(target, a.anchor || [50, 50]),
      r = bounds(it);
    it.x =
      (x - r.w / 2 - (it.scope === 'spread' ? 0 : it.page * 100)) / (it.scope === 'spread' ? 2 : 1);
    it.y = y - r.h / 2;
  }
}
