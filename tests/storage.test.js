import assert from 'node:assert/strict';
import test from 'node:test';
import { exportBackup, importBackup } from '../src/model/backup.js';
import { defaultState } from '../src/model/defaults.js';
import { session, storage } from '../src/model/session.js';
import { bindStorageArchive, save, start } from '../src/storage/archive.js';

test('Cadangan v2, v3 dan v4 dapat diekspor ulang. Versi asing dan referensi rusak ditolak', () => {
  const state = defaultState();
  for (const version of [2, 3, 4]) {
    const restored = importBackup(JSON.stringify({ version, state }));
    assert.deepEqual(JSON.parse(exportBackup(restored)), { version: 4, state });
  }
  assert.throws(() => importBackup(JSON.stringify({ version: 5, state })));
  // Arsip lama tanpa koleksi perjalanan dipulihkan dengan koleksi kosong.
  const { places, visits, tracks, ...old } = state;
  assert.deepEqual([places, visits, tracks], [[], [], []]);
  assert.deepEqual(importBackup(JSON.stringify({ version: 3, state: old })), state);
  state.photos.pop();
  assert.throws(() => importBackup(exportBackup(state)));
});

function setupServerView(t) {
  const elements = new Map();
  function getElementById(id) {
    if (!elements.has(id)) elements.set(id, { dataset: {} });
    return elements.get(id);
  }
  globalThis.document = {
    body: { dataset: { storage: 'postgres' }, classList: { add() {}, remove() {} } },
    getElementById,
  };
  globalThis.window = new EventTarget();
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  storage.loadingArchive = true;
  storage.readFailed = false;
  bindStorageArchive();
  return getElementById;
}

test('Perubahan beruntun dikirim dengan revisi terbaru dan status menunggu konfirmasi', async (t) => {
  const element = setupServerView(t);
  const writes = [];
  const first = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (_, { method, body }) => {
    if (method === 'GET') return Response.json({ revision: 5, state: defaultState() });
    writes.push(JSON.parse(body));
    if (writes.length === 1) return first.promise;
    return Response.json({ revision: 7 });
  });
  await start(() => {});
  const saving = save();
  session.state.journals[0].name = 'Terbaru';
  save();
  assert.equal(writes.length, 1);
  assert.equal(element('saveStatus').dataset.state, 'saving');
  first.resolve(Response.json({ revision: 6 }));
  await saving;
  assert.deepEqual(
    writes.map((w) => w.revision),
    [5, 6],
  );
  assert.equal(writes[1].state.journals[0].name, 'Terbaru');
  assert.equal(element('saveStatus').textContent, 'Tersimpan di PostgreSQL');
});

test('Gagal baca dan coba lagi tidak menimpa arsip server dengan isi sesi', async (t) => {
  const element = setupServerView(t);
  const methods = [];
  t.mock.method(globalThis, 'fetch', async (_, { method }) => {
    methods.push(method);
    if (methods.length === 1) return new Response(null, { status: 503 });
    return Response.json({ revision: 1, state: defaultState() });
  });
  await start(() => {});
  await save();
  await element('retrySave').onclick();
  await save();
  assert.deepEqual(methods, ['GET', 'GET']);
  assert.equal(element('saveStatus').textContent, 'Mode sesi');
  assert.equal(element('saveWarning').hidden, false);
});
