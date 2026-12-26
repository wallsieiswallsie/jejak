import { keyring } from './secrets.js';

const some = (values) => values.some((value) => value?.trim());

function complete(env, names, feature) {
  const values = names.map((name) => env[name]?.trim());
  if (!some(values)) return null;
  // Konfigurasi setengah jadi lebih berbahaya daripada fitur yang mati.
  if (values.some((value) => !value)) throw new Error('Konfigurasi ' + feature + ' belum lengkap.');
  return values;
}

function flag(env, name, fallback = false) {
  const value = env[name]?.trim();
  if (!value) return fallback;
  if (!['true', 'false'].includes(value)) throw new Error('Periksa ' + name + '.');
  return value === 'true';
}

function secureUrl(value, name, env) {
  const url = new URL(value);
  const dev = !['production', 'docker'].includes(env.NODE_ENV);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(dev && loopback && url.protocol === 'http:'))
    throw new Error('Gunakan HTTPS untuk ' + name + '.');
  return url;
}

export function storageConfig(env = process.env) {
  const config = { google: null, gcs: null, midtrans: null };
  const google = complete(
    env,
    ['JEJAK_GOOGLE_CLIENT_ID', 'JEJAK_GOOGLE_CLIENT_SECRET', 'JEJAK_GOOGLE_REDIRECT_URI'],
    'Google Drive',
  );
  if (google) {
    const [clientId, clientSecret, redirectUri] = google;
    const url = secureUrl(redirectUri, 'JEJAK_GOOGLE_REDIRECT_URI', env);
    if (url.pathname !== '/api/v1/storage/drive/callback' || url.search || url.hash)
      throw new Error(
        'JEJAK_GOOGLE_REDIRECT_URI harus berakhir di /api/v1/storage/drive/callback.',
      );
    if (!env.JEJAK_TOKEN_KEYS?.trim()) throw new Error('Isi JEJAK_TOKEN_KEYS untuk Google Drive.');
    const picker = complete(
      env,
      ['JEJAK_GOOGLE_PICKER_KEY', 'JEJAK_GOOGLE_PROJECT_NUMBER'],
      'Google Picker',
    );
    if (picker && !/^\d+$/.test(picker[1])) throw new Error('Periksa JEJAK_GOOGLE_PROJECT_NUMBER.');
    config.google = {
      clientId,
      clientSecret,
      redirectUri,
      keys: keyring(env.JEJAK_TOKEN_KEYS),
      picker: picker && { key: picker[0], appId: picker[1] },
    };
  }
  const bucket = env.JEJAK_GCS_BUCKET?.trim();
  if (bucket) {
    if (!/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(bucket))
      throw new Error('Periksa JEJAK_GCS_BUCKET.');
    config.gcs = {
      bucket,
      projectId: env.JEJAK_GCS_PROJECT_ID?.trim() || undefined,
      keyFilename: env.JEJAK_GCS_KEY_FILE?.trim() || undefined,
      signedReads: flag(env, 'JEJAK_GCS_SIGNED_READS'),
    };
  }
  const midtrans = complete(
    env,
    ['JEJAK_MIDTRANS_SERVER_KEY', 'JEJAK_MIDTRANS_MERCHANT_ID'],
    'Midtrans',
  );
  if (midtrans) {
    const environment = env.JEJAK_MIDTRANS_ENV?.trim() || 'sandbox';
    if (!['sandbox', 'production'].includes(environment))
      throw new Error('Periksa JEJAK_MIDTRANS_ENV.');
    if (environment === 'production' && !['production', 'docker'].includes(env.NODE_ENV))
      throw new Error('Midtrans produksi hanya untuk NODE_ENV produksi.');
    const [serverKey, merchantId] = midtrans;
    // Sejak 28 Oktober 2026 Midtrans memisahkan kunci tanda tangan dari Server Key.
    const signatureKeys = (env.JEJAK_MIDTRANS_SIGNATURE_KEYS || serverKey)
      .split(',')
      .map((key) => key.trim())
      .filter(Boolean);
    config.midtrans = { environment, serverKey, merchantId, signatureKeys };
  }
  const days = Number(env.JEJAK_CLOUD_GRACE_DAYS || 30);
  if (!Number.isInteger(days) || days < 0 || days > 3650)
    throw new Error('Periksa JEJAK_CLOUD_GRACE_DAYS.');
  config.graceDays = days;
  const trash = Number(env.JEJAK_TRASH_DAYS || 30);
  if (!Number.isInteger(trash) || trash < 1 || trash > 3650)
    throw new Error('Periksa JEJAK_TRASH_DAYS.');
  config.trashDays = trash;
  const uploads = env.JEJAK_SERVER_UPLOADS?.trim() || 'auto';
  if (!['auto', 'true', 'false'].includes(uploads))
    throw new Error('Periksa JEJAK_SERVER_UPLOADS.');
  // auto mempertahankan perilaku lama hanya selama Drive dan Cloud belum tersedia.
  config.serverUploads = uploads === 'auto' ? !config.google && !config.gcs : uploads === 'true';
  const worker = env.JEJAK_WORKER?.trim() || 'inline';
  if (!['inline', 'external'].includes(worker)) throw new Error('Periksa JEJAK_WORKER.');
  config.inlineWorker = worker === 'inline';
  return config;
}
