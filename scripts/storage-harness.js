import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { JWT } from 'google-auth-library';
import sharp from 'sharp';
import { midtransGateway } from '../src/server/account/billing/midtrans.js';
import { createServer } from '../src/server/account/server.js';
import { storageConfig } from '../src/server/account/storage/config.js';
import { gcsStorage } from '../src/server/account/storage/gcs.js';
import { googleOAuth } from '../src/server/account/storage/google.js';
import { fakeGcs, fakeGoogle, fakeMidtrans } from './fake-services.js';
import { temporaryDatabase } from './temporary-postgres.js';

export const origin = 'https://jejak.example';
const bucket = 'jejak-uji';

export function memoryStorage() {
  const files = new Map();
  return {
    provider: 'local',
    files,
    async put(key, bytes) {
      if (files.has(key)) throw new Error('Objek sudah ada.');
      files.set(key, bytes);
      return { key, version: null };
    },
    async get(key) {
      if (!files.has(key)) throw new Error('Objek tidak ada.');
      return files.get(key);
    },
    async stat(key) {
      if (!files.has(key)) throw Object.assign(new Error('Objek tidak ada.'), { code: 'ENOENT' });
      return { size: files.get(key).length, version: null };
    },
    async remove(key) {
      files.delete(key);
    },
    async *list() {
      for (const key of files.keys()) yield { key, modified: new Date(0) };
    },
  };
}

// Klaster PostgreSQL sekali pakai dan layanan tiruan loopback. Tidak ada kredensial nyata.
export async function storageHarness(t, { env = {}, server = {} } = {}) {
  const db = await temporaryDatabase(t);
  await db.migrate.latest();
  await db.seed.run();
  const google = await fakeGoogle(t);
  const cloud = await fakeGcs(t, bucket);
  const keys = { serverKey: 'kunci-uji', merchantId: 'M-UJI' };
  const midtrans = await fakeMidtrans(t, keys);
  const clock = { offset: 0 };
  const now = () => new Date(Date.now() + clock.offset);
  const config = storageConfig({
    JEJAK_GOOGLE_CLIENT_ID: 'klien-uji',
    JEJAK_GOOGLE_CLIENT_SECRET: 'rahasia-klien-uji',
    JEJAK_GOOGLE_REDIRECT_URI: origin + '/api/v1/storage/drive/callback',
    JEJAK_GOOGLE_PICKER_KEY: 'kunci-picker',
    JEJAK_GOOGLE_PROJECT_NUMBER: '12345',
    JEJAK_TOKEN_KEYS: 'v1:' + randomBytes(32).toString('base64'),
    JEJAK_GCS_BUCKET: bucket,
    JEJAK_GCS_SIGNED_READS: 'true',
    JEJAK_MIDTRANS_SERVER_KEY: keys.serverKey,
    JEJAK_MIDTRANS_MERCHANT_ID: keys.merchantId,
    JEJAK_WORKER: 'external',
    ...env,
  });
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  // Token sintetis mencegah SDK meminta token ke Google. Penandatanganan memakai kunci di atas.
  const authClient = new JWT({ email: 'uji@example.org', key: privateKey });
  authClient.setCredentials({ access_token: 'uji', expiry_date: Date.now() + 86400000 });
  const storage = memoryStorage();
  const overrides = {
    oauth: googleOAuth({ ...config.google, endpoints: google.endpoints }),
    driveOptions: { origin: google.origin },
    cloud: gcsStorage({
      ...config.gcs,
      projectId: 'uji',
      apiEndpoint: cloud.origin,
      authClient,
      credentials: { client_email: 'uji@example.org', private_key: privateKey },
    }),
    gateway: midtransGateway({ ...config.midtrans, origins: [midtrans.origin, midtrans.origin] }),
    now,
  };
  const options = { db, storage, config, overrides, origin, ...server };
  const api = createServer(options);
  t.after(async () => {
    await api.stop();
    await db.destroy();
  });

  async function account(email) {
    const body = { email, password: 'Kata sandi sintetis 123456' };
    const user = client(api);
    await user.post('/auth/register', body, 201);
    const response = await user.raw('POST', '/auth/login', body);
    user.headers.cookie = response.headers['set-cookie'][0].split(';')[0];
    user.session = response.result.data;
    user.id = (await db('life_archive.users').where({ public_id: user.session.userId }).first()).id;
    return user;
  }

  return { db, api, google, cloud, midtrans, clock, now, storage, config, account, options };
}

export function client(api) {
  const headers = { host: 'jejak.example', 'x-jejak': 'account' };
  const raw = (method, path, payload, extra) =>
    api.inject({ method, url: '/api/v1' + path, payload, headers: { ...headers, ...extra } });
  async function send(method, path, payload, status = 200, extra) {
    const response = await raw(method, path, payload, extra);
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.payload);
    return status >= 400 ? response.result.error.code : response.result.data;
  }
  return {
    api,
    headers,
    raw,
    get: (path, status) => send('GET', path, undefined, status),
    post: (path, payload, status, extra) => send('POST', path, payload, status, extra),
    patch: (path, payload, status) => send('PATCH', path, payload, status),
    remove: (path, status) => send('DELETE', path, undefined, status),
    upload: (kind, bytes, { status = 201, destination, key = randomUUID(), mime } = {}) =>
      send('POST', '/media/' + kind, bytes, status, {
        'content-type': mime ?? 'image/png',
        'x-jejak-upload-key': key,
        ...(destination && { 'x-jejak-destination': destination }),
      }),
    async photo(images, fields = {}) {
      return send(
        'POST',
        '/photos',
        {
          name: 'Foto uji',
          photo_date: '2026-05-04',
          media_asset_id: images.original.id,
          thumbnail_asset_id: images.thumbnail.id,
          ...fields,
        },
        201,
      );
    },
  };
}

export async function connectDrive(user, google) {
  const { url } = await user.post('/storage/drive/connect');
  const { code, state } = google.consent(url);
  return user.post('/storage/drive/complete', { code, state });
}

let seed = 0;
export function image(width = 48, height = 32, { alpha = false } = {}) {
  // Setiap gambar berbeda, jadi pengenal berbasis isi tidak bertabrakan.
  seed++;
  const background = { r: seed % 256, g: (seed * 7) % 256, b: (seed * 31) % 256, alpha: 0.5 };
  if (!alpha) background.alpha = 1;
  return sharp({ create: { width, height, channels: alpha ? 4 : 3, background } })
    .png()
    .toBuffer();
}

export async function pay({ midtrans }, user, plan) {
  const order = await user.post('/billing/orders', { plan });
  const note = midtrans.set(order.order_id, 'settlement');
  await user.post('/billing/midtrans/notification', note);
  return { order, note };
}
