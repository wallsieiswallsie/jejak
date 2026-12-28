import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, onLeaf, rescope, validArt, convex } from '../src/model/editorial.js';
import { validateItems, readStyle } from '../src/server/account/journals/validation.js';
import { defaultState } from '../src/model/defaults.js';
import { copyItems } from '../src/model/items.js';
import { exportBackup, importBackup } from '../src/model/backup.js';
import { planPhotos } from '../src/model/core.js';
const panorama = {
  id: 'one',
  type: 'photo',
  photo: 'demo1',
  scope: 'spread',
  page: 0,
  x: 21,
  y: 14,
  w: 63,
  art: { glyph: 'A', band: true },
};
test('Proyeksi dan invers melintasi lipatan tanpa menggandakan sumber', () => {
  const i = { ...panorama };
  assert.equal(project(i, 0).x, 42);
  assert.equal(project(i, 1).x, -58);
  assert.equal(project(i, 1).w, 126);
  assert.ok([0, 1].every((s) => onLeaf(i, s)));
  const p = { page: 1, x: 12, w: 72 };
  rescope(p, 'spread');
  assert.equal(p.x, 56);
  assert.equal(onLeaf(p, 0), false);
  rescope(p, 1);
  assert.deepEqual(p, { page: 1, x: 12, w: 72 });
  assert.equal(planPhotos({ spreads: [{ items: [i] }] }, 1, 2).starts, 2);
});
test('Kontrak editor, salinan, cadangan v5, penolakan data aktif dan siklus', () => {
  const state = defaultState(),
    items = (state.journals[0].spreads[0].items = [
      panorama,
      {
        id: 'two',
        page: 0,
        x: 30,
        y: 40,
        w: 20,
        type: 'shape',
        shape: 'rect',
        art: { target: 'one', anchor: [25, 75] },
      },
    ]);
  validateItems(items);
  assert.deepEqual(readStyle('photo', { art: panorama.art, scope: 'spread', url: 'bad' }), {
    art: panorama.art,
    scope: 'spread',
  });
  assert.equal(JSON.parse(exportBackup(state)).version, 5);
  assert.deepEqual(importBackup(exportBackup(state)), state);
  const [copy, line] = copyItems(items);
  assert.notEqual(copy.id, 'one');
  assert.equal(line.art.target, copy.id);
  assert.equal(copy.photo, 'demo1');
  assert.equal(copyItems([items[1]])[0].art.target, undefined);
  for (const art of [
    {
      points: [
        [2, NaN],
        [0, 0],
      ],
    },
    { glyph: '<svg/>' },
    { style: 'url(x)' },
    { points: Array(257).fill([0, 0]) },
    {
      quad: [
        [0, 0],
        [0, 100],
        [100, 100],
        [100, 0],
      ],
    },
    { target: 'one' },
    { __unknown: true },
  ]) {
    assert.throws(() => validateItems([{ ...panorama, art }]));
  }
  assert.ok(
    convex([
      [0, 0],
      [100, 0],
      [95, 90],
      [0, 100],
    ]),
  );
  assert.equal(validArt({ angle: Infinity }), false);
  assert.equal(
    validArt({
      points: [
        [0, 0],
        [100, 100],
      ],
      handles: [
        [
          [1, 1],
          [1, 1],
        ],
      ],
    }),
    false,
  );
  assert.throws(() =>
    validateItems(
      ['a', 'b']
        .map((id, i) => ({
          ...panorama,
          type: 'text',
          photo: undefined,
          id,
          art: { next: i ? 'a' : 'b' },
        }))
        .map(({ photo, ...rest }) => rest),
    ),
  );
});
