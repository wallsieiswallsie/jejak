import assert from 'node:assert/strict';
import test from 'node:test';
import { accountStore } from '../src/storage/account/store.js';
import { apiClient } from '../src/storage/account/client.js';
import { compile } from '../scripts/compile.js';

test('Build akun hanya menyertakan UI dan API browser', () => {
  const html = compile({ account: true });
  assert.match(html, /data-storage="account"/);
  assert.match(html, /id="accountGate"/);
  assert.match(html, /\/api\/v1\//);
  assert.doesNotMatch(
    html,
    /jejak_session|DATABASE_URL|process\.env|JEJAK_(API|MEDIA|S3)_|@aws-sdk/,
  );
});

test('Klien meneruskan prasyarat sesi, cookie same-origin dan byte media', async (t) => {
  let expired;
  const api = apiClient('sesi-uji', (id) => (expired = id));
  const bytes = new Blob(['sintetis'], { type: 'image/png' });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/v1/media/photo');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers['X-Jejak'], 'account');
    assert.equal(options.headers['X-Jejak-Session'], 'sesi-uji');
    assert.equal(options.headers['Content-Type'], 'image/png');
    assert.equal(options.body, bytes);
    return Response.json({ success: false, error: { code: 'UNAUTHORIZED' } }, { status: 401 });
  });
  await assert.rejects(api('media/photo', 'POST', bytes), { status: 401, code: 'UNAUTHORIZED' });
  assert.equal(expired, 'sesi-uji');
});

test('Perubahan setelah baca, kegagalan parsial dan retry hanya menyimpan spread yang berubah', async () => {
  const item = {
    type: 'text',
    id: 't',
    page: 0,
    x: 10,
    y: 15,
    w: 60,
    rot: 0,
    hidden: false,
    locked: false,
    text: 'awal',
  };
  const spreads = ['a', 'b'].map((id) => ({
    public_id: id,
    title: id,
    pageOverrides: {},
    items: [{ ...item }],
  }));
  const journal = { public_id: 'j', name: 'Uji', revision: 3, spreads };
  const calls = [];
  const store = accountStore(async (path, method, body) => {
    if (!method || method === 'GET')
      return { journals: [journal], 'journals/j': journal }[path] ?? [];
    calls.push([path, method, body.revision]);
    if (calls.length === 2) throw new TypeError('offline');
    const spread = spreads.find((s) => path.endsWith('/' + s.public_id));
    return { revision: body.revision + 1, spread: { ...spread, items: body.items } };
  });
  const state = await store.read();
  await store.write(state);
  assert.equal(calls.length, 0);
  const [a, b] = state.journals[0].spreads;
  a.items[0].text = 'satu';
  b.items[0].text = 'dua';
  const first = store.write(state);
  b.items[0].text = 'terbaru';
  await assert.rejects(first, /offline/);
  await store.write(state);
  await store.write(state);
  assert.deepEqual(calls, [
    ['journals/j/spreads/a', 'PATCH', 3],
    ['journals/j/spreads/b', 'PATCH', 4],
    ['journals/j/spreads/b', 'PATCH', 4],
  ]);
});

test('Respons pembuatan jurnal yang hilang tidak menghasilkan kiriman ganda', async () => {
  let attempts = 0;
  const store = accountStore(async (path, method) => {
    if (!method)
      return path === 'journals' && attempts ? [{ public_id: 'server', revision: 1 }] : [];
    attempts++;
    throw new TypeError('offline');
  });
  const state = await store.read();
  state.journals.push({
    id: 'lokal',
    name: 'Judul',
    spreads: [{ id: 'sp', title: 'Satu', items: [] }],
  });
  await assert.rejects(store.write(state), /offline/);
  await assert.rejects(store.write(state), { status: 409 });
  assert.equal(attempts, 1);
});
