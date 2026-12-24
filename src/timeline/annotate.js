import { clamp } from './geo.js';

// Tata letak kartu foto di sekitar titik peta. Fungsi murni: masukan yang sama selalu memberi
// posisi yang sama. Titik peta tidak pernah digeser demi kartu.
const sides = [
  ['kanan', 1, 0],
  ['kiri', -1, 0],
  ['atas-kanan', 1, -1],
  ['atas-kiri', -1, -1],
  ['atas', 0, -1],
  ['bawah-kanan', 1, 1],
  ['bawah-kiri', -1, 1],
  ['bawah', 0, 1],
];

const overlap = (a, b, pad = 0) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + pad) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + pad);
const holds = (r, p, pad = 0) =>
  p.x > r.x - pad && p.x < r.x + r.w + pad && p.y > r.y - pad && p.y < r.y + r.h + pad;

// Dari tepi lingkaran ke titik terdekat pada sisi kartu, sehingga garis tidak pernah masuk ke foto.
export function leader(node, card, radius) {
  const inset = Math.min(16, card.w / 4, card.h / 4);
  const inX = node.x > card.x && node.x < card.x + card.w;
  const inY = node.y > card.y && node.y < card.y + card.h;
  if (inX && inY) return null;
  const to = {
    x: inX
      ? clamp(node.x, card.x + inset, card.x + card.w - inset)
      : clamp(node.x, card.x, card.x + card.w),
    y: inX
      ? clamp(node.y, card.y, card.y + card.h)
      : clamp(node.y, card.y + inset, card.y + card.h - inset),
  };
  const d = Math.hypot(to.x - node.x, to.y - node.y);
  if (d <= radius) return null;
  const k = radius / d;
  return { from: { x: node.x + (to.x - node.x) * k, y: node.y + (to.y - node.y) * k }, to };
}

const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export const crosses = (p, q) =>
  turn(p.from, p.to, q.from) * turn(p.from, p.to, q.to) < 0 &&
  turn(q.from, q.to, p.from) * turn(q.from, q.to, p.to) < 0;
export function crossesCard(line, r) {
  const a = { x: r.x, y: r.y },
    b = { x: r.x + r.w, y: r.y },
    c = { x: r.x + r.w, y: r.y + r.h },
    d = { x: r.x, y: r.y + r.h };
  return (
    holds(r, line.to) ||
    [
      [a, b],
      [b, c],
      [c, d],
      [d, a],
    ].some(([from, to]) => crosses(line, { from, to }))
  );
}

// items: { id, x, y, w, h, main } menurut prioritas. area: batas bebas kontrol.
// Hasil: Map id ke { dx, dy, w, h, side } relatif terhadap titiknya.
export function layoutCards(
  items,
  { area, blocks = [], nodes = [], path = [] },
  before = new Map(),
) {
  const placed = [];
  const out = new Map();
  for (const item of items) {
    const old = before.get(item.id);
    let best = null;
    // Kartu lama mengecil lebih dahulu, lalu disembunyikan bila tetap tidak ada ruang.
    for (const scale of item.main ? [1] : [1, 0.8]) {
      const w = Math.round(item.w * scale),
        h = Math.round(item.h * scale);
      sides.forEach(([side, sx, sy], order) => {
        for (const gap of [40, 76, 128]) {
          const reach = sx && sy ? gap * 0.75 : gap;
          let x = sx > 0 ? item.x + reach : sx < 0 ? item.x - reach - w : item.x - w / 2;
          let y =
            sy > 0 ? item.y + reach : sy < 0 ? item.y - reach - h : item.y - h / 2 - (sx ? 10 : 0);
          // Geser sepanjang sisi agar tetap di dalam area, tanpa menutup titiknya sendiri.
          const cx = clamp(x, area.x, Math.max(area.x, area.x + area.w - w)),
            cy = clamp(y, area.y, Math.max(area.y, area.y + area.h - h));
          const shift = Math.abs(cx - x) + Math.abs(cy - y);
          x = cx;
          y = cy;
          const card = { x, y, w, h };
          if (holds(card, item, 14)) continue;
          const line = leader(item, card, 9);
          if (!line) continue;
          let cost = order * 3 + gap * 0.35 + shift * 0.5 + (1 - scale) * 120;
          if (old?.side === side) cost -= 60;
          const hit = [...placed.map((p) => p.card), ...blocks].reduce(
            (n, r) => n + overlap(card, r, 8),
            0,
          );
          const cut =
            placed.filter((p) => crossesCard(line, p.card) || crossesCard(p.line, card)).length +
            blocks.filter((r) => crossesCard(line, r)).length;
          if ((hit || cut) && !item.main) continue;
          cost += hit + cut * 900;
          cost += placed.filter((p) => crosses(line, p.line)).length * 160;
          cost += nodes.filter((n) => holds(card, n, 10)).length * (item.main ? 260 : 130);
          cost += path.filter((n) => holds(card, n, 4)).length * (item.main ? 16 : 30);
          if (!best || cost < best.cost) best = { cost, side, card, line };
        }
      });
      if (best) break;
    }
    if (!best) continue;
    placed.push(best);
    const { card, side } = best;
    out.set(item.id, { dx: card.x - item.x, dy: card.y - item.y, w: card.w, h: card.h, side });
  }
  return out;
}

export const visibleShare = (card, area) => overlap(card, area) / (card.w * card.h);
export const coveredShare = (card, others) =>
  others.reduce((n, other) => Math.max(n, overlap(card, other)), 0) / (card.w * card.h);
