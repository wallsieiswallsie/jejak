import type { Art, Point, Item } from '../model/archive.ts';
import { bounds, local, contour } from './geometry.ts';
import { fontFamilies } from '../fonts/catalog.js';
type Span = [number, number];
export function intervals(p: Point[], y: number): Span[] {
  const marks: number[] = [];
  p.forEach(([x1, y1], i) => {
    const [x2, y2] = p[(i + 1) % p.length];
    if (y1 > y !== y2 > y) marks.push(x1 + ((x2 - x1) * (y - y1)) / (y2 - y1));
  });
  marks.sort((a, b) => a - b);
  return marks.flatMap((x, i): Span[] => (i % 2 ? [[marks[i - 1], x]] : []));
}
const intersect = (a: Span[], b: Span[]) =>
  a.flatMap(([l, r]) =>
    b.map(([x, y]): Span => [Math.max(l, x), Math.min(r, y)]).filter(([x, y]) => x < y),
  );
export function cut(a: Span[], b: Span[]) {
  for (const [x, y] of b)
    a = a.flatMap(([l, r]): Span[] =>
      x >= r || y <= l
        ? [[l, r]]
        : ([
            [l, x],
            [y, r],
          ].filter(([p, q]) => q > p) as Span[]),
    );
  return a;
}
export type Run = { x: number; y: number; w: number; text: string; justify: boolean };
export type Layout = { runs: Run[]; rest: string };
const cache = new Map<string, Layout>();
export function resetFonts() {
  cache.clear();
}
const splitter = new Intl.Segmenter('id', { granularity: 'grapheme' });
export function layout(
  it: Item,
  text: string,
  others: Item[],
  measure?: (s: string) => number,
): Layout {
  const a: Art = it.art || {},
    b = bounds(it),
    width = b.w * 10,
    height = (b.h * 10) / 0.76;
  const obstacles = others
    .filter(
      (o) => o !== it && !o.hidden && o.art?.wrap && !['front', 'behind'].includes(o.art.wrap),
    )
    .map((o) => {
      const gap = o.art!.gap ?? 2;
      const [left, right, top, bottom] = [
        o.art!.gapLeft,
        o.art!.gapRight,
        o.art!.gapTop,
        o.art!.gapBottom,
      ].map((v) => (v ?? gap) * 10);
      const pts = contour(o.art!.wrap === 'box' ? {} : o.art!)
        .map((p) => local(o, p))
        .map(([x, y]): Point => [(x - b.x) * 10, ((y - b.y) * 10) / 0.76]);
      return {
        gap: Math.max(left, right, top, bottom),
        left,
        right,
        top,
        bottom,
        pts,
        mode: o.art!.wrap,
      };
    })
    .filter(
      ({ gap, pts }) =>
        pts.some(([x]) => x >= -gap) &&
        pts.some(([x]) => x <= width + gap) &&
        pts.some(([, y]) => y >= -gap) &&
        pts.some(([, y]) => y <= height + gap),
    );
  const key = JSON.stringify([it, text, obstacles]);
  if (!measure && cache.has(key)) return cache.get(key)!;
  const font = Math.max(20, Math.min(300, (it.size || 4) * 10)),
    step = font * Math.max(0.8, it.lineHeight || 1.18),
    pad = (a.pad ?? 2) * 10;
  const ctx = measure ? null : document.createElement('canvas').getContext('2d')!;
  if (ctx) {
    ctx.font =
      (it.italic ? 'italic ' : '') +
      (it.bold ? 'bold ' : '') +
      font +
      'px ' +
      (fontFamilies[it.font || 'serif'] || 'serif');
    ctx.letterSpacing = (it.spacing || 0) * 0.01 * font + 'px';
  }
  const size = measure ?? ((s: string) => ctx!.measureText(s).width);
  const px = (p: Point[]): Point[] => p.map(([x, y]) => [(x * width) / 100, (y * height) / 100]);
  const polygon = px(contour(a)),
    hole = a.second && px(a.second),
    runs: Run[] = [];
  let at = 0,
    first = true;
  const cols = Number(a.columns || 1);
  for (let c = 0; c < cols && at < text.length; c++)
    for (
      let y = pad + ((a.startY || 0) * height) / 100;
      y + step <= Math.min(3000, height - pad) && at < text.length && runs.length < 2500;
      y += step
    ) {
      let available: Span[] = [[(c * width) / cols + pad, ((c + 1) * width) / cols - pad]];
      for (const row of [
        y,
        y + step * 0.5,
        y + step - 0.01,
        ...polygon.map((p) => p[1]).filter((v) => v > y && v < y + step),
      ]) {
        let strip = intervals(polygon, row);
        if (hole) {
          const extra = intervals(hole, row);
          strip =
            a.op === 'intersect'
              ? intersect(strip, extra)
              : a.op === 'union'
                ? [...strip, ...cut(extra, strip)].sort((x, y) => x[0] - y[0])
                : a.op === 'exclude'
                  ? [...cut(strip, extra), ...cut(extra, strip)].sort((x, y) => x[0] - y[0])
                  : cut(strip, extra);
        }
        available = intersect(
          available,
          strip.map(([l, r]) => [l + pad, r - pad]),
        );
      }
      for (const { mode, left, right, top, bottom, pts } of obstacles) {
        const ys = pts.map((p) => p[1]);
        if (Math.min(...ys) > y + step + top || Math.max(...ys) < y - bottom) continue;
        if (mode === 'top') {
          available = [];
          break;
        }
        const hits = [
          Math.max(y - bottom, Math.min(...ys)),
          y + step / 2,
          Math.min(y + step + top, Math.max(...ys) - 0.001),
        ]
          .flatMap((row) => intervals(pts, row))
          .map(([l, r]): Span => [l - left, r + right]);
        if (hits.length)
          available = cut(
            available,
            mode === 'through'
              ? hits
              : [[Math.min(...hits.map((h) => h[0])), Math.max(...hits.map((h) => h[1]))]],
          );
      }
      for (let [l, r] of available) {
        if (r - l < font * 2 && available.length > 1) continue;
        if (at >= text.length) break;
        if (first) l += (a.indent || 0) * 10;
        const room = r - l;
        if (room <= 0) continue;
        let line = '';
        for (const token of text.slice(at, at + 4096).match(/[^\s]+|[^\S\n]+|\n/gu) ?? []) {
          if (token === '\n') break;
          if (size(line + token) <= room) {
            line += token;
            continue;
          }
          if (!line && size(token) > width / cols - 2 * pad)
            for (const { segment } of splitter.segment(token)) {
              if (size(line + segment) > room) break;
              line += segment;
            }
          break;
        }
        at += line.length;
        const br = text[at] === '\n';
        if (line.trim())
          runs.push({
            x: (l / width) * 100,
            y: (y / height) * 100,
            w: (room / width) * 100,
            text: line.trimEnd(),
            justify: !br && at < text.length,
          });
        if (line) first = false;
        if (br) {
          at++;
          y += (a.paragraph || 0) * font;
          first = true;
          break;
        }
      }
    }
  const result = { runs, rest: text.slice(at) };
  if (!measure) {
    if (cache.size > 128) cache.clear();
    cache.set(key, result);
  }
  return result;
}
export function story(it: Item, items: Item[]): Layout {
  const chain = [it];
  while (chain.length < 65) {
    const prev = items.find((x) => x.art?.next === chain[0].id);
    if (!prev || chain.includes(prev)) break;
    chain.unshift(prev);
  }
  let result: Layout = { runs: [], rest: '' };
  for (const box of chain)
    result = layout(box, result.rest + ('text' in box ? box.text : ''), items);
  return result;
}
