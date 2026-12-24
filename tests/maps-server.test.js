import assert from 'node:assert/strict';
import { createServer as createHttp } from 'node:http';
import test from 'node:test';
import { createServer } from '../src/server/account/server.js';
import { mapsConfig, mapsPolicy, publicMaps, withNonce } from '../src/server/maps/config.js';
import { createMapsApi, mapsPaths } from '../src/server/maps/local.js';
import {
  createRouteService,
  decodePolyline,
  readRouteRequest,
} from '../src/server/maps/routes-service.js';

const config = { browserKey: 'kunci-browser-uji', mapId: 'peta-uji', routesKey: 'rahasia-uji' };
const trip = {
  from: { lat: -6.914611, lon: 107.602093 },
  to: { lat: -6.920957, lon: 107.609236 },
  mode: 'WALK',
};
const answer = (body, ok = true) => ({ ok, json: async () => body });
const encoded = '_p~iF~ps|U_ulLnnqC_mqNvxq`@'; // contoh dari dokumentasi format polyline

test('Hanya kunci browser yang keluar dari server, dan kosong berarti peta daring mati', () => {
  assert.deepEqual(mapsConfig({ JEJAK_MAPS_BROWSER_KEY: ' a ', JEJAK_ROUTES_SERVER_KEY: 'b' }), {
    browserKey: 'a',
    mapId: '',
    routesKey: 'b',
  });
  assert.deepEqual(publicMaps(config), {
    key: 'kunci-browser-uji',
    mapId: 'peta-uji',
    routes: true,
  });
  assert.ok(!JSON.stringify(publicMaps(config)).includes('rahasia'));
  assert.deepEqual(publicMaps(mapsConfig({})), { key: '', mapId: '', routes: false });
});

test('CSP peta memakai nonce dan tidak membuka semua asal', () => {
  const policy = mapsPolicy('abc');
  assert.match(policy, /script-src 'nonce-abc' 'strict-dynamic'/);
  assert.doesNotMatch(policy, /(^|\s)\*(\s|;|$)|'unsafe-inline'/);
  assert.match(policy, /connect-src 'self' https:\/\/\*\.googleapis\.com/);
  assert.equal(withNonce('<script>\n1</script>', 'abc'), '<script nonce="abc">\n1</script>');
});

test('Permintaan rute hanya dua titik dan satu moda, dengan field mask minimal', async () => {
  const sent = [];
  const compute = createRouteService({
    key: 'rahasia-uji',
    request: async (url, options) => {
      sent.push([url, options]);
      return answer({ routes: [{ polyline: { encodedPolyline: encoded } }] });
    },
  });
  assert.deepEqual(await compute(trip), [
    [38.5, -120.2],
    [40.7, -120.95],
    [43.252, -126.453],
  ]);
  const [url, options] = sent[0];
  assert.equal(url, 'https://routes.googleapis.com/directions/v2:computeRoutes');
  assert.equal(options.headers['X-Goog-FieldMask'], 'routes.polyline.encodedPolyline');
  assert.deepEqual(JSON.parse(options.body), {
    origin: { location: { latLng: { latitude: -6.914611, longitude: 107.602093 } } },
    destination: { location: { latLng: { latitude: -6.920957, longitude: 107.609236 } } },
    travelMode: 'WALK',
  });
  for (const body of [
    null,
    [],
    { ...trip, mode: 'TERBANG' },
    { ...trip, note: 'jurnal' },
    { ...trip, from: { lat: 91, lon: 0 } },
    { ...trip, from: { lat: '1', lon: 0 } },
    { ...trip, from: { lat: 1, lon: 2, name: 'Rumah' } },
    { ...trip, to: { lat: 40, lon: 107 } },
  ])
    assert.throws(() => readRouteRequest(body), { status: 400 });
  assert.throws(() => decodePolyline('_'), { status: 502 });
});

test('Batas per menit, layanan mati dan galat penyedia tidak membocorkan rincian', async () => {
  let clock = 0;
  const compute = createRouteService({
    key: 'k',
    limit: 2,
    now: () => clock,
    request: async () => answer({ routes: [{ polyline: { encodedPolyline: encoded } }] }),
  });
  await compute(trip, 'a');
  await compute(trip, 'a');
  await assert.rejects(compute(trip, 'a'), { status: 429 });
  await compute(trip, 'b');
  clock = 61000;
  await compute(trip, 'a');
  await assert.rejects(createRouteService({ key: '' })(trip), { status: 404 });
  const refused = createRouteService({
    key: 'k',
    request: async () => answer({ error: { message: 'proyek 123 rahasia' } }, false),
  });
  await assert.rejects(refused(trip), (error) => {
    assert.equal(error.status, 502);
    assert.doesNotMatch(error.message, /rahasia|123/);
    return true;
  });
  const down = createRouteService({
    key: 'k',
    request: async () => {
      throw new Error('ENOTFOUND');
    },
  });
  await assert.rejects(down(trip), { status: 502 });
});

test('Server lokal memeriksa host, origin, metode dan header sebelum melayani peta', async (t) => {
  const calls = [];
  const api = createMapsApi(config, {
    request: async (...args) => {
      calls.push(args);
      return answer({ routes: [{ polyline: { encodedPolyline: encoded } }] });
    },
  });
  const server = createHttp((req, res) =>
    mapsPaths.includes(req.url) ? api(req, res) : res.writeHead(404).end(),
  );
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const read = await fetch(base + '/api/maps');
  const text = await read.text();
  assert.ok(text.includes('kunci-browser-uji') && !text.includes('rahasia-uji'));
  const post = (headers, body = JSON.stringify(trip)) =>
    fetch(base + '/api/maps/route', { method: 'POST', headers, body });
  const good = { 'Content-Type': 'application/json', 'X-Jejak': 'archive' };
  assert.equal((await post({ 'Content-Type': 'application/json' })).status, 403);
  assert.equal((await post({ ...good, Origin: 'https://contoh.test' })).status, 403);
  assert.equal((await post(good, '{')).status, 400);
  assert.equal((await post(good, JSON.stringify('x'.repeat(3000)))).status, 413);
  assert.equal(calls.length, 0);
  const ok = await post(good);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).points.length, 3);
  assert.equal((await fetch(base + '/api/maps/route')).status, 405);
});

test('Mode akun: CSP lama tanpa kunci, CSP bernonce dengan kunci, dan peta memerlukan sesi', async () => {
  const html = '<!doctype html><script>\n1</script>';
  const plain = createServer({ db: {}, origin: '', html, maps: mapsConfig({}) });
  const before = await plain.inject('/');
  assert.equal(
    before.headers['content-security-policy'],
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'; img-src data: blob:",
  );
  assert.equal(before.payload, html);
  const api = createServer({ db: {}, origin: '', html, maps: config });
  const [one, two] = [await api.inject('/'), await api.inject('/')];
  const nonce = /nonce="([^"]+)"/.exec(one.payload)[1];
  assert.ok(one.headers['content-security-policy'].includes(`'nonce-${nonce}'`));
  assert.ok(!two.payload.includes(nonce), 'nonce baru setiap permintaan');
  assert.ok(!one.payload.includes('kunci-browser-uji'));
  assert.equal((await api.inject('/api/v1/maps')).statusCode, 401);
  const post = await api.inject({
    method: 'POST',
    url: '/api/v1/maps/route',
    payload: trip,
  });
  assert.equal(post.statusCode, 403);
});
