import { test, expect, afterEach } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { Nodes } from '../src/editor/Nodes.tsx';
import { cut, intervals, layout } from '../src/editor/flow.ts';
import { box, mask, attach, local, contour, perspective } from '../src/editor/geometry.ts';
import { design, names } from '../src/editor/templates.ts';
import { validateItems } from '../src/server/account/journals/validation.js';
import { flood } from '../src/stickers/flood.ts';
import { textItem } from '../src/model/items.js';
afterEach(cleanup);
test('Alat simpul berganti antara perspektif dan kuas', () => {
  render(<Nodes art={{}} photo />);
  fireEvent.change(screen.getByLabelText('Alat'), { target: { value: 'quad' } });
  expect(screen.getByText('Reset perspektif')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Alat'), { target: { value: 'erase' } });
  expect(screen.getByLabelText('Diameter')).toBeTruthy();
});
test('Kontur, lubang, paragraf, grapheme dan overflow terbatas', () => {
  expect(cut(intervals(box, 50), [[30, 60]])).toEqual([
    [0, 30],
    [60, 100],
  ]);
  expect(
    contour({
      points: [
        [0, 0],
        [100, 0],
      ],
      open: true,
      handles: [
        [
          [0, 0],
          [10, 60],
        ],
        [
          [-10, 60],
          [0, 0],
        ],
      ],
    })[5],
  ).toEqual([50, 45]);
  expect(perspective(box, 400, 300)).toBe('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)');
  expect(mask({ points: box, second: box, op: 'exclude' })).toContain('evenodd');
  const t = textItem(0, 5, 5, 40, '', 4, 'serif');
  t.h = 15;
  t.art = { mode: 'flow', pad: 0 };
  const text = '🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿🌿';
  const result = layout(t, text, [], (s) => Array.from(s).length * 100);
  expect(result.rest.length).toBeGreaterThan(0);
  expect(result.runs.map((x) => x.text).join('') + result.rest).toEqual(text);
  expect(result.runs.every((x) => x.text.isWellFormed())).toBeTruthy();
});
test('Lima buku dan sepuluh kolase memenuhi skema server tanpa mengubah foto', () => {
  for (const [i] of names.entries())
    for (const count of [0, 1, 4, 24]) {
      const s = design(i, Array(count).fill('demo1'));
      attach(s.items);
      validateItems(JSON.parse(JSON.stringify(s.items)));
      expect(JSON.stringify(s).length).toBeLessThan(1024 * 1024);
    }
  const s = design(0, ['demo1']);
  attach(s.items);
  const a = s.items.find((x) => x.art?.target)!;
  const prev = a.x;
  const p = s.items.find((x) => x.id === a.art!.target)!;
  p.x += 4;
  attach(s.items);
  expect(a.x).toBeCloseTo(prev + 4);
  expect(local(p, [50, 50])[0]).toBeCloseTo(108);
  s.items = s.items.filter((x) => x !== p);
  attach(s.items);
  expect(a.art?.target).toBeUndefined();
});
test('Seleksi lokal tidak menyeberangi penghalang', () => {
  const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
  flood({ data, width: 3, height: 1 } as ImageData, 10, [0, 0]);
  expect([data[3], data[7], data[11]]).toEqual([0, 255, 255]);
});
