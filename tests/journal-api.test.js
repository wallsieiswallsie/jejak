import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from '../src/server/account/server.js';
import { readStyle, validateItems } from '../src/server/account/journals/validation.js';
import { defaultState } from '../src/model/defaults.js';
import { copyItems } from '../src/model/items.js';
import { fontFamilies } from '../src/fonts/catalog.js';

const base = '/api/v1';
const spread = '/journals/a/spreads/b';
const item = { id: 'i', type: 'text', text: 'Cerita', x: 0, y: 0, w: 40, page: 0 };

test('Model Bandung, katalog font dan grup salinan kompatibel dengan API', () => {
  for (const sp of defaultState().journals[0].spreads) validateItems(sp.items);
  for (const font of Object.keys(fontFamilies)) validateItems([{ ...item, font }]);
  const source = [
    { ...item, group: 'constructor' },
    { ...item, id: 'b', group: 'constructor' },
  ];
  const copies = copyItems(source);
  assert.equal(copies[0].group, copies[1].group);
  assert.notEqual(copies[0].group, source[0].group);
  assert.notEqual(copies[0].id, source[0].id);
  assert.equal(source[0].id, 'i');
  assert.deepEqual(
    readStyle('photo', { photo: 'forged', cropX: 0, opacity: 105, color: 'url(x)', user_id: 1 }),
    { cropX: 0 },
  );
  for (const changes of [
    { x: Infinity },
    { y: NaN },
    { w: -1 },
    { rot: -Infinity },
    { text: '\ud800' },
  ])
    assert.throws(() => validateItems([{ ...item, ...changes }]));
});

test('Rute jurnal, spread dan stiker memakai sesi dan perlindungan tulis akun', async (t) => {
  const api = createServer({ db: {}, origin: '' });
  t.after(() => api.stop());
  for (const [path, methods] of [
    ['/journals', ['GET', 'POST']],
    ['/journals/a', ['GET', 'PATCH', 'DELETE']],
    ['/journals/a/spreads', ['POST']],
    [spread, ['GET', 'PATCH', 'DELETE']],
    [spread + '/duplicate', ['POST']],
    ['/stickers', ['GET', 'POST']],
    ['/stickers/s', ['GET', 'PATCH', 'DELETE']],
  ]) {
    for (const method of methods) {
      const url = base + path;
      assert.equal(
        (await api.inject({ method, url, headers: { 'x-jejak': 'account' } })).statusCode,
        401,
      );
      if (method !== 'GET') assert.equal((await api.inject({ method, url })).statusCode, 403);
    }
  }
});

test('Tolak revisi, gaya, referensi dan state UI yang tidak sah sebelum kueri', async (t) => {
  const api = createServer({ db: {}, origin: '' });
  t.after(() => api.stop());
  async function invalid(method, path, payload) {
    const res = await api.inject({
      method,
      url: base + path,
      payload,
      headers: { 'x-jejak': 'account' },
      auth: { strategy: 'session', credentials: { userId: 1 } },
    });
    assert.equal(res.statusCode, 400, path + ' ' + JSON.stringify(payload));
    assert.equal(res.result.error.code, 'BAD_REQUEST');
  }
  await invalid('GET', '/journals?user_id=2');
  for (const extra of [
    { name: ' ' },
    { cover: 'red' },
    { paper: 'other' },
    { pageColor: 'url(x)' },
    { is_demo: true },
    { user_id: 1 },
    { public_id: 'a' },
  ])
    await invalid('POST', '/journals', { name: 'Hari', ...extra });
  for (const revision of [0, -1, '1', 1.1, null, undefined]) {
    await invalid('PATCH', '/journals/a', { name: 'V', revision });
    await invalid('DELETE', spread, { revision });
    await invalid('POST', spread + '/duplicate', { revision });
    await invalid('PATCH', '/stickers/s', { archived: true, revision });
  }
  for (const extra of [
    { position: -1 },
    { position: 0.5 },
    { pageOverrides: { 2: {} } },
    { pageOverrides: { 1: { color: 'red' } } },
    { pageOverrides: { 0: { font: 'hand' } } },
    { pageOverrides: [] },
    { items: null },
    { items: [item, item] },
    { selectedIds: [] },
    { undoStack: [] },
    { redoStack: [] },
  ])
    await invalid('PATCH', spread, { revision: 1, ...extra });
  for (const extra of [
    { id: 1 },
    { page: 2 },
    { type: 'video' },
    { font: 'constructor' },
    { align: 'top' },
    { hidden: 1 },
    { locked: 'true' },
    { opacity: 101 },
    { x: '10' },
    { color: '#ff0000;display:none' },
    { stickerId: 's' },
    { photo: 'p' },
    { style: {} },
    { layer: 3 },
    { user_id: 1 },
    { type: 'photo' },
    { type: 'customSticker' },
    { type: 'shape', shape: 'bad' },
    { type: 'photo', photo: 'p', cropX: 101 },
    { type: 'photo', photo: 'p', photoZoom: 99 },
  ])
    await invalid('PATCH', spread, { revision: 1, items: [{ ...item, ...extra }] });
  await invalid('PATCH', '/stickers/s', { revision: 1, archived: 1 });
  await invalid('PATCH', '/stickers/s', { revision: 1, sticker_date: '2026-02-29' });
  await invalid('POST', '/stickers', { name: 'A', media_asset_id: 1 });
});
