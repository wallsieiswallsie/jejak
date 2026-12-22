import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { createServer } from '../src/server/account/server.js';
import { prepareImages } from '../src/server/account/media/images.js';
import { createStorage } from '../src/server/account/media/storage/index.js';
import { mediaKey, prefix } from '../src/server/account/media/storage/keys.js';
import { maxBytes } from '../src/server/account/media/validation.js';

function image(width = 64, height = 32) {
  return sharp({ create: { width, height, channels: 4, background: '#33557780' } });
}

test('Hapi menolak sesi, kueri, MIME, isi, ukuran dan dimensi yang tidak valid sebelum menulis', async (t) => {
  const transaction = t.mock.fn();
  const put = t.mock.fn();
  const server = createServer({ db: { transaction }, origin: '', storage: { put } });
  t.after(() => server.stop());
  const url = '/api/v1/media/photo';
  const auth = { strategy: 'session', credentials: { userId: 1 } };
  const png = await image().png().toBuffer();
  const jpeg = await image().jpeg().toBuffer();
  const post = (payload, mime, options = {}) =>
    server.inject({
      method: 'POST',
      url,
      payload,
      auth,
      headers: { 'content-type': mime, 'x-jejak': 'account' },
      ...options,
    });
  const corrupt = Buffer.from(png);
  corrupt[corrupt.indexOf('IDAT') + 5] ^= 1;
  for (const [payload, mime, status, options] of [
    [png, 'image/png', 401, { auth: undefined }],
    [png, 'image/png', 403, { headers: { 'content-type': 'image/png' } }],
    [png, 'image/png', 400, { url: url + '?user_id=1' }],
    [png, 'image/png', 400, { url: '/api/v1/media/other' }],
    [png, 'application/json', 415],
    [png, 'application/octet-stream', 415],
    [Buffer.from('<svg/>'), 'image/svg+xml', 415],
    [Buffer.alloc(0), 'image/png', 400],
    [Buffer.from('fake'), 'image/png', 400],
    [corrupt, 'image/png', 400],
    [png, 'image/jpeg', 400],
    [jpeg, 'image/png', 400],
    [
      Buffer.concat([jpeg.subarray(0, Math.floor(jpeg.length / 2)), jpeg.subarray(-2)]),
      'image/jpeg',
      400,
    ],
    [Buffer.concat([png, Buffer.from('extra')]), 'image/png', 400],
    [jpeg, 'image/jpeg', 415, { url: '/api/v1/media/sticker' }],
    [
      await image().removeAlpha().png().toBuffer(),
      'image/png',
      400,
      { url: '/api/v1/media/sticker' },
    ],
    [Buffer.alloc(maxBytes + 1), 'image/png', 413],
    [await image(8193, 1).png().toBuffer(), 'image/png', 400],
    [await image(5001, 5000).jpeg().toBuffer(), 'image/jpeg', 400],
  ]) {
    const response = await post(payload, mime, options);
    assert.equal(response.statusCode, status, mime + ' ' + payload.length + ' ' + response.payload);
    assert.equal(response.result.success, false);
  }
  assert.equal((await server.inject('/api/v1/media/' + randomUUID())).statusCode, 401);
  assert.equal((await server.inject({ url: '/api/v1/media/invalid', auth })).statusCode, 400);
  assert.equal(transaction.mock.callCount(), 0);
  assert.equal(put.mock.callCount(), 0);
});

test('JPEG berorientasi EXIF tetap utuh dan WebP beralfa tidak diperbesar', async () => {
  const jpeg = await image(720, 360).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const { original, thumbnail } = await prepareImages('photo', jpeg, 'image/jpeg');
  assert.deepEqual(original.bytes, jpeg);
  assert.deepEqual([thumbnail.width, thumbnail.height], [180, 360]);
  const webp = await image().webp().toBuffer();
  const sticker = await prepareImages('sticker', webp, 'image/webp');
  assert.deepEqual(sticker.original.bytes, webp);
  assert.equal(sticker.thumbnail.width, 64);
  assert.ok((await sharp(sticker.thumbnail.bytes).metadata()).hasAlpha);
});

async function adapterContract(storage) {
  const bytes = await image().png().toBuffer();
  const key = mediaKey(randomUUID());
  for (const bad of [
    '../photo',
    'data:image/png;base64,AAAA',
    'https://example.org/',
    prefix + '../x',
    key + '/foo',
    key + '?token=x',
  ]) {
    await assert.rejects(storage.put(bad, bytes, 'image/png'), /Kunci/);
    await assert.rejects(storage.get(bad, bytes.length), /Kunci/);
    await assert.rejects(storage.remove(bad), /Kunci/);
  }
  await storage.put(key, bytes, 'image/png');
  await assert.rejects(storage.put(key, Buffer.from('collision'), 'image/png'));
  assert.deepEqual(await storage.get(key, bytes.length), bytes);
  await assert.rejects(storage.get(key, bytes.length + 1));
  const objects = await Array.fromAsync(storage.list());
  assert.deepEqual(
    objects.map((o) => o.key),
    [key],
  );
  assert.ok(Number.isFinite(objects[0].modified.getTime()));
  await storage.remove(key);
  await storage.remove(key);
  await assert.rejects(storage.get(key, bytes.length));
  assert.deepEqual(await Array.fromAsync(storage.list()), []);
}

test('Adapter lokal privat memakai kunci ketat dan tulis eksklusif', async (t) => {
  assert.throws(() => createStorage({ JEJAK_MEDIA_DIR: process.cwd() }), /di luar proyek/);
  const dir = await mkdtemp(join(tmpdir(), 'jejak-storage-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await adapterContract(createStorage({ NODE_ENV: 'test', JEJAK_MEDIA_DIR: dir }));
});

test('SDK S3 ke server loopback dengan bucket dan kredensial sintetis', async (t) => {
  const objects = new Map();
  const calls = [];
  const server = httpServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://127.0.0.1');
    const key = pathname.slice('/media-test/'.length);
    calls.push({
      path: pathname,
      signed: !!req.headers.authorization,
      acl: req.headers['x-amz-acl'],
    });
    if (searchParams.has('list-type')) {
      if (searchParams.get('prefix') !== prefix) return res.writeHead(400).end();
      const contents = ['foreign', ...objects.keys()]
        .map(
          (k) =>
            `<Contents><Key>${k}</Key><LastModified>2026-01-01T00:00:00.000Z</LastModified></Contents>`,
        )
        .join('');
      return res
        .writeHead(200, { 'Content-Type': 'application/xml' })
        .end(`<ListBucketResult><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`);
    }
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (req.headers['if-none-match'] === '*' && objects.has(key)) return res.writeHead(412).end();
      objects.set(key, Buffer.concat(chunks));
      return res.writeHead(200).end();
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      return res.writeHead(204).end();
    }
    if (!objects.has(key)) return res.writeHead(404).end();
    res.setHeader('Content-Length', objects.get(key).length);
    res.end(objects.get(key));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const config = {
    NODE_ENV: 'test',
    JEJAK_MEDIA_DRIVER: 's3',
    JEJAK_S3_BUCKET: 'media-test',
    JEJAK_S3_REGION: 'us-east-1',
    JEJAK_S3_ENDPOINT: 'http://127.0.0.1:' + server.address().port,
    JEJAK_S3_ACCESS_KEY_ID: randomUUID(),
    JEJAK_S3_SECRET_ACCESS_KEY: randomUUID(),
  };
  assert.throws(() => createStorage({ ...config, NODE_ENV: 'production' }));
  assert.throws(() => createStorage({ ...config, JEJAK_S3_SECRET_ACCESS_KEY: '' }));
  assert.throws(() => createStorage({ ...config, JEJAK_S3_ENDPOINT: 'https://example.org/path' }));
  assert.throws(() => createStorage({ JEJAK_MEDIA_DRIVER: 'invalid' }));
  const storage = createStorage(config);
  t.after(() => storage.close());
  await adapterContract(storage);
  assert.ok(calls.every((c) => c.signed && !c.acl && c.path.startsWith('/media-test')));
});
