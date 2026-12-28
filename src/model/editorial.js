// All horizontal coordinates are percentages of one leaf or of the unfolded sheet.
export function project(it, side) {
  return it.scope === 'spread' ? { ...it, x: it.x * 2 - side * 100, w: it.w * 2 } : it;
}
export function onLeaf(it, side) {
  if (it.scope !== 'spread') return it.page === side;
  const { x, w } = project(it, side);
  return !!it.rot || (x < 100 && x + w > 0);
}
export function rescope(it, target) {
  if (target === 'spread') {
    if (it.scope !== 'spread') {
      it.x = (it.x + 100 * it.page) / 2;
      it.w /= 2;
      it.scope = 'spread';
    }
  } else {
    if (it.scope === 'spread') {
      it.w = Math.min(100, it.w * 2);
      it.x = Math.max(0, Math.min(100 - it.w, it.x * 2 - 100 * target));
      delete it.scope;
    }
    it.page = target;
  }
}
const number = (a, b) => (v) => Number.isFinite(v) && v >= a && v <= b;
const flag = (v) => typeof v === 'boolean';
const one = (s) => (v) => typeof v === 'string' && s.split(' ').includes(v);
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(number(-100, 200));
const line = (p) => Array.isArray(p) && p.length >= 2 && p.length <= 256 && p.every(point);
export function convex(p) {
  return (
    line(p) &&
    p.length === 4 &&
    p.every(([x, y], i) => {
      let [u, v] = p[(i + 1) % 4],
        [a, b] = p[(i + 2) % 4];
      return (u - x) * (b - v) - (v - y) * (a - u) > 1;
    })
  );
}
const label = (v) =>
  typeof v === 'string' && v.length <= 100 && v.isWellFormed() && !/[<>&\x00-\x1f]/.test(v);
const color = (v) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v);
const range = number(0, 100);
const rules = {
  pins: flag,
  paperFill: color,
  startY: range,
  handles: (v) =>
    Array.isArray(v) &&
    v.length <= 256 &&
    v.every((x) => x === null || (Array.isArray(x) && x.length === 2 && x.every(point))),
  relief: one('emboss deboss curl burnt'),
  gapLeft: range,
  gapRight: range,
  gapTop: range,
  gapBottom: range,
  points: line,
  second: line,
  quad: convex,
  op: one('union subtract intersect exclude'),
  smooth: flag,
  open: flag,
  invert: flag,
  dashed: flag,
  arrow: flag,
  band: flag,
  glyph: label,
  face: one('serif sans-serif monospace'),
  angle: number(-360, 360),
  feather: number(0, 15),
  expand: number(-20, 20),
  edge: color,
  outline: number(0, 10),
  mode: one('flow path vertical'),
  pad: number(0, 25),
  indent: number(0, 50),
  paragraph: number(0, 10),
  columns: one('1 2 3'),
  reverse: flag,
  offset: range,
  baseline: number(-50, 50),
  drop: flag,
  gradient: color,
  wrap: one('box tight through top front behind'),
  gap: range,
  target: label,
  anchor: point,
  next: label,
  material: one('kraft linen recycled newspaper glass glossy antique crumpled watercolor ink'),
  scale: number(1, 100),
  strength: range,
  shadow: number(-30, 30),
  fold: range,
  blend: one('normal multiply screen overlay soft-light luminosity color'),
  brightness: number(-100, 100),
  contrast: number(-100, 100),
  exposure: number(-3, 3),
  saturation: number(-100, 100),
  temperature: number(-100, 100),
  tint: number(-100, 100),
  highlights: number(-100, 100),
  shadows: number(-100, 100),
  sharp: range,
  grain: range,
  blur: number(0, 15),
  vignette: range,
  duo: color,
  route: one('visits gps'),
  from: label,
  to: label,
  zoom: number(1, 10),
  place: label,
  auto: one('date place coordinates duration count distance chapter day trip'),
  slot: flag,
  strokes: (v) =>
    Array.isArray(v) &&
    v.length <= 48 &&
    v.every(
      (s) => Array.isArray(s) && s.length === 3 && flag(s[0]) && number(0, 50)(s[1]) && line(s[2]),
    ),
  wand: point,
  tolerance: number(0, 442),
  edges: flag,
};
export function validArt(a) {
  return (
    !!a &&
    typeof a === 'object' &&
    !Array.isArray(a) &&
    (!a.handles || a.handles.length === a.points?.length) &&
    Object.entries(a).every(([k, v]) => Object.hasOwn(rules, k) && rules[k](v))
  );
}
export function validLinks(items) {
  if (!Array.isArray(items) || items.some((it) => !it || typeof it !== 'object')) return false;
  const byId = new Map(items.map((it) => [it.id, it])),
    used = new Set();
  for (const it of items) {
    const { target, next } = it.art ?? {};
    if (target && (!byId.has(target) || byId.get(target).art?.target || target === it.id))
      return false;
    if (next) {
      if (
        it.type !== 'text' ||
        it.art?.mode !== 'flow' ||
        used.has(next) ||
        byId.get(next)?.type !== 'text' ||
        byId.get(next)?.art?.mode !== 'flow'
      )
        return false;
      used.add(next);
      let p = it;
      for (let n = 0; p?.art?.next; n++) {
        if (n >= 64) return false;
        p = byId.get(p.art.next);
      }
    }
  }
  return true;
}
export function linkCopies(items, map) {
  for (const it of items)
    for (const k of ['target', 'next'])
      if (it.art?.[k]) {
        const id = map.get(it.art[k]);
        if (id) it.art[k] = id;
        else delete it.art[k];
      }
  return items;
}
