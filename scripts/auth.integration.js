import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { createServer } from '../src/server/account/server.js';
import { checkMedia } from './media.integration.js';

const password = () => randomBytes(24).toString('base64url');

export async function checkAuth(t, db) {
  const origin = 'https://jejak.example';
  const api = createServer({ db, origin });
  t.after(() => api.stop());
  const prefix = '/api/v1/auth';
  const headers = { host: 'jejak.example', origin, 'x-jejak': 'account' };
  const request = (method, url, cookie, payload) =>
    api.inject({
      method,
      url,
      headers: cookie ? { ...headers, cookie } : headers,
      payload,
    });
  const send = (method, path, cookie, payload) => request(method, prefix + path, cookie, payload);
  const me = '/api/v1/me';
  const getProfile = (cookie) => request('GET', me, cookie);
  const updateProfile = (cookie, payload) => request('PATCH', me, cookie, payload);
  const register = (data) => send('POST', '/register', null, data);
  const login = (data, cookie) => send('POST', '/login', cookie, data);
  const session = (cookie) => send('GET', '/session', cookie);
  const cookieFor = (response) => {
    assert.equal(response.statusCode, 200);
    const [header] = response.headers['set-cookie'];
    for (const attr of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/api/v1', 'Max-Age=86400']) {
      assert.ok(header.includes(attr), attr);
    }
    const cookie = header.split(';')[0];
    assert.ok(!response.payload.includes(cookie.split('=')[1]));
    return cookie;
  };
  const a = { email: 'first@example.org', password: password() };
  const b = { email: 'second@example.org', password: password() };
  const users = () => db('life_archive.users').orderBy('email');
  const sessions = () => db('life_archive.sessions');

  await t.test('Registrasi serentak menormalkan email dan hanya menyimpan hash', async () => {
    const results = await Promise.all([
      register(a),
      register({ ...a, email: ' FIRST@Example.org ' }),
    ]);
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [201, 409]);
    assert.equal(results.find((r) => r.statusCode === 409).result.error.code, 'EMAIL_UNAVAILABLE');
    assert.equal((await register(b)).statusCode, 201);
    const rows = await users();
    assert.deepEqual(
      rows.map((row) => row.email),
      [a.email, b.email],
    );
    for (const row of rows) assert.ok(row.password_hash.startsWith('$argon2id$'));
    assert.ok(
      results.every((r) => !r.payload.includes(a.password) && !r.payload.includes('password_hash')),
    );
    await assert.rejects(users().where('email', a.email).update({ password_hash: null }), {
      code: '23514',
    });
  });

  const loginA = await login({ ...a, email: a.email.toUpperCase() });
  const loginB = await login(b);
  const first = cookieFor(loginA);
  const second = cookieFor(loginB);
  const [alice, bob] = await users();
  const idB = loginB.result.data.sessionId;

  await t.test('Media privat dua akun', (t) =>
    checkMedia(t, db, { origin, headers, first, second, alice }),
  );

  await t.test('Identitas dari cookie, token acak hanya disimpan sebagai digest', async () => {
    const token = first.split('=')[1];
    const row = await sessions().where('user_id', alice.id).first();
    assert.equal(row.token_hash, createHash('sha256').update(token).digest('hex'));
    assert.ok(!JSON.stringify(row).includes(token));
    assert.equal(row.expires_at - row.created_at, 86400000);
    const active = await session(first);
    assert.equal(active.result.data.userId, alice.public_id);
    assert.deepEqual(active.result.data, loginA.result.data);
    assert.equal((await session('jejak_session=' + password())).statusCode, 401);
    assert.equal(
      (await session('jejak_session=' + randomBytes(32).toString('base64url'))).statusCode,
      401,
    );
    assert.equal((await send('GET', '/session?user_id=' + bob.id, first)).statusCode, 400);
    assert.equal((await login({ ...a, user_id: bob.id })).statusCode, 400);
    assert.equal((await send('POST', '/logout', first, { user_id: bob.id })).statusCode, 400);
    assert.equal(
      (await api.inject({ method: 'POST', url: prefix + '/logout', headers: { cookie: first } }))
        .statusCode,
      403,
    );
    assert.equal((await session(first)).statusCode, 200);
  });

  await t.test(
    'Profil menolak pemilihan akun dan perubahan field lain tanpa menulis data',
    async () => {
      const payload = { display_name: 'Nama baru' };
      for (const extra of [
        { id: bob.id },
        { user_id: bob.id },
        { public_id: bob.public_id },
        { role: 'admin' },
        { email: b.email },
        { password_hash: 'x' },
        { updated_at: new Date() },
      ]) {
        assert.equal((await updateProfile(first, { ...payload, ...extra })).statusCode, 400);
      }
      for (const method of ['GET', 'PATCH']) {
        const body = method === 'PATCH' ? payload : undefined;
        assert.equal(
          (await request(method, me + '?user_id=' + bob.id, first, body)).statusCode,
          400,
        );
        assert.equal(
          (await request(method, me + '/' + bob.public_id, first, body)).statusCode,
          404,
        );
      }
      assert.equal((await updateProfile(first, { display_name: '  ' })).statusCode, 400);
      assert.deepEqual(await users(), [alice, bob]);
    },
  );

  await t.test('Nama profil tersimpan di PostgreSQL dan terbaca pada sesi baru', async () => {
    function expectProfile(response, publicId, name) {
      assert.equal(response.statusCode, 200);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.deepEqual(response.result, {
        success: true,
        data: { public_id: publicId, display_name: name },
      });
    }
    const publicId = loginA.result.data.userId;
    expectProfile(await getProfile(first), publicId, null);
    const name = 'Zoé 李';
    const changed = await updateProfile(first, { display_name: '  Zoe\u0301\u3000 李  ' });
    expectProfile(changed, publicId, name);
    expectProfile(await getProfile(first), publicId, name);
    expectProfile(await getProfile(second), bob.public_id, null);
    const [saved, other] = await users();
    assert.deepEqual(other, bob);
    assert.ok(saved.updated_at > alice.updated_at);
    assert.deepEqual(saved, { ...alice, display_name: name, updated_at: saved.updated_at });
    const fresh = cookieFor(await login(a));
    expectProfile(await getProfile(fresh), publicId, name);
    assert.equal((await send('POST', '/logout', fresh)).statusCode, 200);
    assert.equal((await getProfile(fresh)).statusCode, 401);
    assert.equal((await updateProfile(fresh, { display_name: 'X' })).statusCode, 401);
    expectProfile(await getProfile(first), publicId, name);
  });

  await t.test('Akun lain tidak dapat melihat atau mencabut sesi', async () => {
    const list = await send('GET', '/sessions', first);
    assert.deepEqual(
      list.result.data.map((row) => row.sessionId),
      [loginA.result.data.sessionId],
    );
    assert.equal((await send('DELETE', '/sessions/' + idB, first)).statusCode, 404);
    assert.equal((await send('DELETE', '/sessions/invalid', first)).statusCode, 400);
    assert.equal((await session(second)).result.data.userId, bob.public_id);
    const third = cookieFor(await login(b, first));
    assert.equal((await session(first)).statusCode, 200);
    assert.equal((await send('DELETE', '/sessions/' + idB, third)).statusCode, 200);
    assert.equal((await session(second)).statusCode, 401);
    assert.equal((await session(third)).statusCode, 200);
  });

  await t.test('Baca dan ubah jurnal dibatasi pemilik meskipun user_id dipalsukan', async () => {
    const path = '/api/v1/journals/private';
    const journal = { public_id: 'private', position: 1, user_id: bob.id, name: 'B' };
    await db('life_archive.journals').insert(journal);
    const owner = cookieFor(await login(b));
    assert.equal((await request('GET', path, first)).statusCode, 404);
    assert.equal((await request('PATCH', path, first, { name: 'X', revision: 1 })).statusCode, 404);
    assert.equal((await request('GET', path, owner)).result.data.name, 'B');
    await db('life_archive.journals').insert({
      ...journal,
      position: 0,
      user_id: alice.id,
      name: 'A',
    });
    assert.equal(
      (await request('PATCH', path, first, { name: 'X', revision: 1, user_id: bob.id })).statusCode,
      400,
    );
    assert.equal(
      (await request('PATCH', path, first, { name: 'A2', revision: 1 })).statusCode,
      200,
    );
    assert.equal((await request('GET', path, first)).result.data.name, 'A2');
    assert.equal((await request('GET', path, owner)).result.data.name, 'B');
  });

  await t.test(
    'Login ulang mengganti sesi, logout dan kedaluwarsa mencegah pemakaian ulang',
    async () => {
      const next = cookieFor(await login(a, first));
      assert.ok(first !== next);
      assert.equal((await session(first)).statusCode, 401);
      const logout = await send('POST', '/logout', next);
      assert.equal(logout.statusCode, 200);
      assert.ok(logout.headers['set-cookie'][0].includes('Max-Age=0'));
      assert.equal((await session(next)).statusCode, 401);
      const stale = cookieFor(await login(a));
      await sessions().where('user_id', alice.id).update({ expires_at: db.fn.now() });
      assert.equal((await session(stale)).statusCode, 401);
      assert.equal((await getProfile(stale)).statusCode, 401);
      assert.equal((await updateProfile(stale, { display_name: 'X' })).statusCode, 401);
      assert.equal((await request('GET', '/api/v1/journals/private', stale)).statusCode, 401);
    },
  );

  await t.test(
    'Login gagal serentak dibatasi, lalu pulih setelah jendela waktu berakhir',
    async () => {
      const wrong = { ...a, password: password() };
      const unknown = await login({ ...wrong, email: 'unknown@example.org' });
      assert.equal(unknown.statusCode, 401);
      const failed = await Promise.all(Array.from({ length: 6 }, () => login(wrong)));
      assert.equal(failed.filter((r) => r.statusCode === 401).length, 5);
      assert.deepEqual(failed.find((r) => r.statusCode === 401).result, unknown.result);
      const blocked = await login({ ...a, email: a.email.toUpperCase() });
      assert.equal(blocked.statusCode, 429);
      assert.equal(blocked.result.error.code, 'TOO_MANY_REQUESTS');
      assert.ok(Number(blocked.headers['retry-after']) > 0);
      await db('life_archive.auth_limits').update({ expires_at: db.fn.now() });
      assert.equal((await login(a)).statusCode, 200);
    },
  );

  await t.test('Batas alamat koneksi berlaku lintas email dan proses Hapi', async () => {
    const secondApi = createServer({ db, origin });
    try {
      await db('life_archive.auth_limits').update({ attempts: 60 });
      const blocked = await secondApi.inject({
        method: 'POST',
        url: prefix + '/login',
        headers: { ...headers, 'x-forwarded-for': '192.0.2.10' },
        payload: b,
      });
      assert.equal(blocked.statusCode, 429);
      assert.equal((await session(second)).statusCode, 401);
      const allowed = await secondApi.inject({
        method: 'POST',
        url: prefix + '/login',
        headers,
        remoteAddress: '192.0.2.10',
        payload: b,
      });
      assert.equal((await session(cookieFor(allowed))).statusCode, 200);
    } finally {
      await secondApi.stop();
    }
  });
}
