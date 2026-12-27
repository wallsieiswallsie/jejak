import assert from 'node:assert/strict';
import test from 'node:test';
import { getSelected, insertAndSelect } from '../src/editor/selection.ts';
import { copyState, fitPage, planPhotos, validateBackup } from '../src/model/core.js';
import { defaultState } from '../src/model/defaults.js';
import { customStickerItem } from '../src/model/items.js';
import { spread, stickerAssets } from '../src/model/queries.ts';
import { session } from '../src/model/session.ts';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { SamplePhoto } from '../src/photos/markup.js';

test('Jurnal contoh dapat dicadangkan dan disalin secara independen', () => {
  const demo = defaultState();
  const restored = JSON.parse(JSON.stringify(demo));
  assert.ok(validateBackup(restored));
  const copy = copyState(restored);
  copy.journals[0].spreads[0].items[0].text = 'Revisi';
  copy.photos[0].name = 'Baru';
  assert.deepEqual(restored, demo);
  restored.photos = [];
  assert.equal(validateBackup(restored), false);
});

test('Penempatan beberapa foto menjaga isi jurnal sebelumnya', () => {
  const journal = defaultState().journals[0];
  const before = structuredClone(journal);
  const firstFree = journal.spreads.length * 2;
  const plan = planPhotos(journal, 0, 5);
  assert.deepEqual(
    plan.slots.map((slot) => slot.leaf),
    [firstFree, firstFree, firstFree + 1, firstFree + 1, firstFree + 2],
  );
  assert.equal(plan.extra, 2);
  assert.deepEqual(journal, before);
});

test('Stiker pribadi bisa ditempel dua kali dengan pilihan dan ID terpisah', (t) => {
  const before = { ...session };
  t.after(() => Object.assign(session, before));
  session.state = defaultState();
  stickerAssets().push({ id: 's', name: 'Contoh', data: 'data:image/png;base64,YQ==' });
  const first = customStickerItem(0, 's');
  const second = customStickerItem(1, 's');
  insertAndSelect(first);
  insertAndSelect(second);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(
    spread()
      .items.slice(-2)
      .map((it) => [it.page, it.stickerId]),
    [
      [0, 's'],
      [1, 's'],
    ],
  );
  assert.deepEqual(getSelected(), [second]);
  assert.equal(session.panel, 'element');
  assert.ok(validateBackup(session.state));
});

test('Ukuran halaman menyesuaikan satu atau dua halaman di layar', () => {
  assert.equal(fitPage(500, 1000, 2), 250);
  assert.equal(fitPage(500, 1000, 1), 500);
  assert.equal(fitPage(500, 400, 1), 304);
});

test('Nama foto ditampilkan sebagai teks biasa', () => {
  const html = renderToStaticMarkup(createElement(SamplePhoto, { name: '" <judul> &', sample: 0 }));
  assert.ok(html.includes('&quot; &lt;judul&gt; &amp;'));
  assert.ok(!html.includes('<judul>'));
});
