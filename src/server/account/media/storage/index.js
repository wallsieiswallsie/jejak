import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localStorage } from './local.js';
import { s3Storage } from './s3.js';

const project = fileURLToPath(new URL('../../../../../', import.meta.url));

// Driver utama menerima unggahan server. Driver lain, bila dikonfigurasi, hanya membaca media lama.
export function createStorages(env = process.env) {
  const main = createStorage(env);
  const others = {};
  if (main.provider === 's3' && env.JEJAK_MEDIA_DIR)
    others.local = createStorage({ ...env, JEJAK_MEDIA_DRIVER: 'local' });
  if (main.provider === 'local' && env.JEJAK_S3_BUCKET)
    others.s3 = createStorage({ ...env, JEJAK_MEDIA_DRIVER: 's3' });
  return { main, others };
}

export function createStorage(env = process.env) {
  const mode = env.NODE_ENV || 'development';
  const dev = ['development', 'test'].includes(mode);
  const driver = env.JEJAK_MEDIA_DRIVER || (dev && 'local');
  if (driver === 'local') {
    const directory = env.JEJAK_MEDIA_DIR || (dev && join(homedir(), '.jejak', 'media', mode));
    if (!directory || !isAbsolute(directory)) throw new Error('Periksa JEJAK_MEDIA_DIR.');
    const path = relative(project, directory);
    if (!isAbsolute(path) && !path.startsWith('..' + sep)) {
      throw new Error('Direktori media harus berada di luar proyek.');
    }
    return localStorage(directory);
  }
  if (driver !== 's3') throw new Error('Periksa JEJAK_MEDIA_DRIVER.');
  const {
    JEJAK_S3_ENDPOINT: endpoint,
    JEJAK_S3_REGION: region,
    JEJAK_S3_BUCKET: bucket,
    JEJAK_S3_ACCESS_KEY_ID: accessKeyId,
    JEJAK_S3_SECRET_ACCESS_KEY: secretAccessKey,
    JEJAK_S3_SESSION_TOKEN: sessionToken,
  } = env;
  if (
    !endpoint ||
    !region ||
    !accessKeyId ||
    !secretAccessKey ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket || '')
  ) {
    throw new Error('Konfigurasi S3 belum lengkap.');
  }
  const url = new URL(endpoint);
  const loopback = dev && url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== endpoint || (url.protocol !== 'https:' && !loopback)) {
    throw new Error('Periksa origin HTTPS S3.');
  }
  return s3Storage(
    { endpoint, region, credentials: { accessKeyId, secretAccessKey, sessionToken } },
    bucket,
  );
}
