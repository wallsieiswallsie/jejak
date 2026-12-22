import assert from 'node:assert/strict';
import test from 'node:test';
import { readPort } from '../scripts/config.cjs';
import { profileUpdate } from '../src/server/account/profile/validation.js';
import { createServer } from '../src/server/account/server.js';
import { startApi } from '../src/server/account/start.js';

function fixture(t, check = async () => {}) {
  const raw = t.mock.fn(() => ({ timeout: check }));
  const server = createServer({ db: { raw }, origin: '' });
  t.after(() => server.stop());
  return { server, raw };
}

function expectError(response, status, code) {
  assert.equal(response.statusCode, status);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.match(response.headers['content-type'], /^application\/json/);
  assert.deepEqual(response.result, {
    success: false,
    error: { code, message: response.result.error.message },
  });
  assert.ok(response.result.error.message);
  assert.ok(!response.payload.includes('internal-detail'));
}

test('Health tidak membuka port atau mengakses database', async (t) => {
  const { server, raw } = fixture(t);
  const response = await server.inject('/api/v1/health');
  assert.equal(server.listener.listening, false);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.result, { success: true, data: { status: 'ok' } });
  assert.equal(raw.mock.callCount(), 0);
});

test('Readiness menyembunyikan kegagalan dan memeriksa ulang setelah pulih', async (t) => {
  let available = false;
  const { server, raw } = fixture(t, async () => {
    if (!available) throw new Error('internal-detail');
  });
  expectError(await server.inject('/api/v1/ready'), 503, 'SERVICE_UNAVAILABLE');
  assert.equal((await server.inject('/api/v1/health')).statusCode, 200);
  available = true;
  const response = await server.inject('/api/v1/ready');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.result, { success: true, data: { status: 'ready' } });
  assert.equal(raw.mock.callCount(), 2);
});

test('Pemeriksaan readiness yang bersamaan berbagi satu kueri', async (t) => {
  const { server, raw } = fixture(t, () => new Promise((resolve) => setImmediate(resolve)));
  const results = await Promise.all([
    server.inject('/api/v1/ready'),
    server.inject('/api/v1/ready'),
  ]);
  assert.deepEqual(
    results.map((r) => r.statusCode),
    [200, 200],
  );
  assert.equal(raw.mock.callCount(), 1);
});

test('Probe menolak parameter dan isi permintaan sebelum mengakses database', async (t) => {
  const { server, raw } = fixture(t);
  for (const url of ['/api/v1/health', '/api/v1/ready']) {
    expectError(await server.inject(url + '?key=internal-detail'), 400, 'BAD_REQUEST');
    expectError(await server.inject({ method: 'GET', url, payload: '{}' }), 400, 'BAD_REQUEST');
  }
  assert.equal(raw.mock.callCount(), 0);
});

test('Server akun tidak menyajikan arsip lokal, HTML, live reload atau konfigurasi', async (t) => {
  const { server, raw } = fixture(t);
  for (const url of [
    '/api/archive',
    '/api/v1/archive',
    '/',
    '/preview.html',
    '/changes',
    '/.env',
  ]) {
    expectError(await server.inject(url), 404, 'NOT_FOUND');
  }
  for (const method of ['GET', 'PUT']) {
    const headers = { 'x-jejak': 'archive', host: '127.0.0.1:4173' };
    const response = await server.inject({ url: '/api/archive', method, headers });
    expectError(response, 404, 'NOT_FOUND');
  }
  assert.equal(raw.mock.callCount(), 0);
});

test('Batas JSON dan exception berlaku pada rute tambahan khusus tes', async (t) => {
  const { server } = fixture(t);
  const route = { method: 'POST', path: '/test' };
  const handler = t.mock.fn(() => {
    throw new Error('internal-detail');
  });
  server.route({ ...route, options: { auth: false }, handler });
  const post = (payload, type = 'application/json') =>
    server.inject({
      method: 'POST',
      url: route.path,
      payload,
      headers: { 'content-type': type, 'x-jejak': 'account' },
    });
  expectError(await post('{'), 400, 'BAD_REQUEST');
  expectError(await post('{}', 'text/plain'), 415, 'UNSUPPORTED_MEDIA_TYPE');
  expectError(await post({ text: 'x'.repeat(1024 * 1024) }), 413, 'PAYLOAD_TOO_LARGE');
  assert.equal(handler.mock.callCount(), 0);
  expectError(await post('{}'), 500, 'INTERNAL_ERROR');
  assert.equal(handler.mock.callCount(), 1);
});

test('Sesi wajib secara default, termasuk pada rute fitur baru', async (t) => {
  const { server, raw } = fixture(t);
  server.route({ method: 'GET', path: '/private', handler: () => 'internal-detail' });
  for (const url of ['/private', '/api/v1/auth/session', '/api/v1/auth/sessions']) {
    expectError(await server.inject(url), 401, 'UNAUTHORIZED');
    expectError(
      await server.inject({ url, headers: { cookie: 'jejak_session=invalid' } }),
      401,
      'UNAUTHORIZED',
    );
  }
  assert.equal(raw.mock.callCount(), 0);
});

test('Profil memerlukan sesi aktif dan PATCH memerlukan header aplikasi', async (t) => {
  const { server } = fixture(t);
  const url = '/api/v1/me';
  const payload = { display_name: 'Ayu' };
  for (const headers of [{}, { cookie: 'jejak_session=invalid' }]) {
    expectError(await server.inject({ url, headers }), 401, 'UNAUTHORIZED');
    expectError(
      await server.inject({
        method: 'PATCH',
        url,
        payload,
        headers: { ...headers, 'x-jejak': 'account' },
      }),
      401,
      'UNAUTHORIZED',
    );
  }
  for (const headers of [{}, { 'x-jejak': 'account', origin: 'https://external.example' }]) {
    expectError(await server.inject({ method: 'PATCH', url, payload, headers }), 403, 'FORBIDDEN');
  }
});

test('Profil hanya menerima display_name JSON yang valid', async (t) => {
  const { server } = fixture(t);
  const patch = (payload, type = 'application/json') =>
    server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      auth: { strategy: 'session', credentials: { userId: 1 } },
      headers: { 'x-jejak': 'account', 'content-type': type },
      payload,
    });
  for (const payload of ['null', '{}', '[]', '"Nama"', '{', { displayName: 'Ayu' }]) {
    expectError(await patch(payload), 400, 'BAD_REQUEST');
  }
  for (const display_name of [
    null,
    false,
    42,
    ['Nama'],
    {},
    '',
    '  \u00a0',
    '---',
    '\u0301',
    '\u3164',
    'A\nB',
    '\tA',
    'A\0B',
    'A\u202eB',
    'A\u200bB',
    'A\ud800',
    '<b>Nama</b>',
    '𐐀'.repeat(101),
  ]) {
    expectError(await patch({ display_name }), 400, 'BAD_REQUEST');
  }
  for (const field of [
    'id',
    'public_id',
    'user_id',
    'userId',
    'role',
    'is_admin',
    'permissions',
    'email',
    'password',
    'password_hash',
    'created_at',
    'updated_at',
    'extra',
  ]) {
    expectError(await patch({ display_name: 'Ayu', [field]: 'x' }), 400, 'BAD_REQUEST');
  }
  expectError(await patch('{}', 'text/plain'), 415, 'UNSUPPORTED_MEDIA_TYPE');
  expectError(await patch({ display_name: 'x'.repeat(4096) }), 413, 'PAYLOAD_TOO_LARGE');
});

test('Nama menggunakan NFC, spasi tunggal dan batas 100 titik kode Unicode', () => {
  for (const [input, expected] of [
    ['李', '李'],
    ['  Jose\u0301\u00a0  D’Ávila  ', 'José D’Ávila'],
    ["O'Connor-Smith", "O'Connor-Smith"],
    ['नैना أحمد ٢', 'नैना أحمد ٢'],
    ['𐐀'.repeat(100), '𐐀'.repeat(100)],
    ['e\u0301'.repeat(100), 'é'.repeat(100)],
  ]) {
    assert.deepEqual(profileUpdate({ display_name: input }), { display_name: expected });
  }
});

test('CSRF menolak permintaan tulis lintas origin dan tanpa header aplikasi', async (t) => {
  const { server, raw } = fixture(t);
  for (const path of ['login', 'register', 'logout', 'sessions/id']) {
    const method = path.startsWith('sessions/') ? 'DELETE' : 'POST';
    for (const headers of [
      {},
      { 'x-jejak': 'archive' },
      { 'x-jejak': 'account', origin: 'null' },
      { 'x-jejak': 'account', origin: 'http://127.0.0.1:4173' },
      { 'x-jejak': 'account', host: 'external.example', origin: 'https://external.example' },
      { 'x-jejak': 'account', 'sec-fetch-site': 'cross-site' },
    ]) {
      const response = await server.inject({ method, url: '/api/v1/auth/' + path, headers });
      expectError(response, 403, 'FORBIDDEN');
      assert.equal(response.headers['access-control-allow-origin'], undefined);
    }
  }
  assert.equal(raw.mock.callCount(), 0);
  for (const origin of ['http://jejak.example', 'https://jejak.example/path']) {
    assert.throws(() => createServer({ db: {}, origin }), /HTTPS/);
  }
});

test('Kredensial dibatasi ke email dan password JSON yang valid', async (t) => {
  const { server, raw } = fixture(t);
  const email = 'user@example.org';
  const password = 'a'.repeat(15);
  for (const path of ['login', 'register']) {
    const post = (payload, type = 'application/json') =>
      server.inject({
        method: 'POST',
        url: '/api/v1/auth/' + path,
        payload,
        headers: { 'x-jejak': 'account', 'content-type': type },
      });
    for (const value of [
      {},
      { email },
      { email, password: 1 },
      { email, password: ' '.repeat(20) },
      { email, password: 'x'.repeat(14) },
      { email, password: 'x'.repeat(129) },
      { email: 'invalid', password },
      { email: [email], password },
      { email, password, user_id: 1 },
    ])
      expectError(await post(value), 400, 'BAD_REQUEST');
    expectError(await post('{}', 'text/plain'), 415, 'UNSUPPORTED_MEDIA_TYPE');
    expectError(await post({ email, password: 'x'.repeat(4096) }), 413, 'PAYLOAD_TOO_LARGE');
  }
  assert.equal(raw.mock.callCount(), 0);
});

test('Proses menutup listener sebelum pool, satu kali, termasuk jika port terpakai', async (t) => {
  const destroy = t.mock.fn(async () => {
    assert.equal(server.listener.listening, false);
  });
  const { server, stop } = await startApi({ db: { destroy }, port: 0 });
  t.after(stop);
  assert.equal(server.info.address, '127.0.0.1');
  const failed = { destroy: t.mock.fn() };
  await assert.rejects(startApi({ db: failed, port: server.info.port }), { code: 'EADDRINUSE' });
  assert.equal(failed.destroy.mock.callCount(), 1);
  assert.equal(destroy.mock.callCount(), 0);
  await Promise.all([stop(), stop()]);
  assert.equal(destroy.mock.callCount(), 1);
});

test('Konfigurasi port akun memeriksa rentang secara terpisah', () => {
  const name = 'JEJAK_API_PORT';
  const original = process.env[name];
  try {
    delete process.env[name];
    assert.equal(readPort(name, 4174), 4174);
    process.env[name] = '5000';
    assert.equal(readPort(name, 4174), 5000);
    for (const invalid of ['0', '65536', '1.5', 'invalid']) {
      process.env[name] = invalid;
      assert.throws(() => readPort(name, 4174), /JEJAK_API_PORT/);
    }
  } finally {
    if (original === undefined) delete process.env[name];
    else process.env[name] = original;
  }
});
