import { createHash, randomUUID } from 'node:crypto';
import { Storage } from '@google-cloud/storage';
import isUUID from 'validator/lib/isUUID.js';
import { problem } from './errors.js';

const prefix = 'jejak-cloud/v1/';
const signedTtl = 5 * 60 * 1000;

export function cloudKey(owner) {
  // ID publik pemilik menjadi awalan. Nilainya dibuat server dan dipetakan ke karakter aman.
  const folder = createHash('sha256').update(owner).digest('hex').slice(0, 32);
  return prefix + folder + '/' + randomUUID();
}

export function managedCloudKey(key) {
  const [folder, id, ...rest] = String(key).slice(prefix.length).split('/');
  return (
    String(key).startsWith(prefix) &&
    /^[0-9a-f]{32}$/.test(folder) &&
    isUUID(id ?? '', '4') &&
    !rest.length
  );
}

function classify(error) {
  const status = Number(error?.code ?? error?.status);
  if (status === 404) return problem('MEDIA_MISSING', error);
  if (status === 429) return problem('PROVIDER_LIMIT', error);
  return problem('PROVIDER_DOWN', error);
}

export function gcsStorage({
  bucket: name,
  projectId,
  keyFilename,
  apiEndpoint,
  signedReads,
  ...options
}) {
  const storage = new Storage({
    projectId,
    keyFilename,
    apiEndpoint,
    ...options,
    timeout: 30000,
    // SDK hanya mengulang operasi yang aman karena setiap tulis memakai prasyarat generasi.
    retryOptions: { autoRetry: true, maxRetries: 3, totalTimeout: 60 },
  });
  const bucket = storage.bucket(name);
  function target(key, version) {
    if (!managedCloudKey(key)) throw new Error('Kunci objek tidak valid.');
    return bucket.file(key, version ? { generation: version } : undefined);
  }
  async function stat(key, version) {
    try {
      const [meta] = await target(key, version).getMetadata();
      return { size: Number(meta.size), version: String(meta.generation), md5: meta.md5Hash };
    } catch (error) {
      throw classify(error);
    }
  }
  const md5 = (bytes) => createHash('md5').update(bytes).digest('base64');

  return {
    provider: 'gcs',
    signedReads,
    stat,
    async put(key, bytes, mime) {
      const file = target(key);
      try {
        await file.save(bytes, {
          resumable: false,
          validation: 'crc32c',
          contentType: mime,
          metadata: { cacheControl: 'private, no-store' },
          preconditionOpts: { ifGenerationMatch: 0 },
        });
        return { key, version: String(file.metadata.generation) };
      } catch (error) {
        if (Number(error?.code) !== 412) throw classify(error);
        // Percobaan sebelumnya mungkin sudah berhasil. Terima hanya bila isinya sama.
        const saved = await stat(key);
        if (saved.size !== bytes.length || saved.md5 !== md5(bytes))
          throw problem('PROVIDER_DOWN', error);
        return { key, version: saved.version };
      }
    },
    async get(key, size, version) {
      let bytes;
      try {
        const saved = await stat(key, version);
        if (saved.size !== size) throw problem('MEDIA_CHANGED');
        [bytes] = await target(key, version).download({ validation: 'crc32c' });
      } catch (error) {
        throw error.isBoom ? error : classify(error);
      }
      return bytes;
    },
    async remove(key, version) {
      try {
        await target(key).delete({
          ignoreNotFound: true,
          ...(version && { ifGenerationMatch: version }),
        });
      } catch (error) {
        throw classify(error);
      }
    },
    async signedUrl(key, version) {
      const expires = Date.now() + signedTtl;
      try {
        const [url] = await target(key, version).getSignedUrl({
          version: 'v4',
          action: 'read',
          expires,
          queryParams: version ? { generation: version } : undefined,
        });
        return { url, expiresAt: new Date(expires).toISOString() };
      } catch (error) {
        throw classify(error);
      }
    },
    async *list() {
      for await (const file of bucket.getFilesStream({ prefix, autoPaginate: true })) {
        if (!managedCloudKey(file.name)) continue;
        yield {
          key: file.name,
          modified: new Date(file.metadata.timeCreated),
          size: Number(file.metadata.size),
          version: String(file.metadata.generation),
        };
      }
    },
  };
}
