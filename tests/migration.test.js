import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultState } from '../src/model/defaults.js';
import { migrationState, matchesMigration } from '../src/model/migration.js';
import { readExistingArchive } from '../src/storage/indexed-db.js';

test('Deteksi IndexedDB tidak membuat arsip, termasuk saat enumerasi tidak didukung', async () => {
  assert.equal(await readExistingArchive({ databases: async () => [] }), undefined);
  let aborted = false;
  const empty = await readExistingArchive({
    open(name) {
      assert.equal(name, 'jejak-life-archive-v1');
      const request = {
        transaction: {
          abort() {
            aborted = true;
            queueMicrotask(() => request.onerror());
          },
        },
      };
      queueMicrotask(() => request.onupgradeneeded());
      return request;
    },
  });
  assert.equal(aborted, true);
  assert.equal(empty, undefined);
});

test('Pembaca arsip hanya membuka current secara readonly dan menutup koneksi', async () => {
  let closed = false;
  const state = defaultState();
  function read(result) {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  }
  const db = {
    version: 1,
    objectStoreNames: { contains: (key) => key === 'archive' },
    transaction(store, mode) {
      assert.equal(store, 'archive');
      assert.equal(mode, 'readonly');
      return {
        objectStore(name) {
          assert.equal(name, 'archive');
          return {
            get(key) {
              assert.equal(key, 'current');
              return read(state);
            },
          };
        },
      };
    },
    close() {
      closed = true;
    },
  };
  const factory = { open: () => read(db) };
  assert.equal(await readExistingArchive(factory), state);
  assert.ok(closed);
  db.version = 2;
  await assert.rejects(readExistingArchive(factory), /Skema/);
});

test('Normalisasi v2 menjaga sumber dan pemeriksaan hasil mendeteksi perubahan layer atau gaya', () => {
  const input = { version: 2, state: defaultState() };
  const before = structuredClone(input);
  const normalized = migrationState(input);
  assert.deepEqual(input, before);
  assert.deepEqual(normalized.stickers, []);
  assert.ok(matchesMigration(normalized, input.state));
  const items = input.state.journals[0].spreads[0].items;
  items.reverse();
  assert.equal(matchesMigration(normalized, input.state), false);
  items.reverse();
  items[0].color = '#000';
  assert.equal(matchesMigration(normalized, input.state), false);
});
