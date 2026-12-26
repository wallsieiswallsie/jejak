import { createHash } from 'node:crypto';
import Boom from '@hapi/boom';
import { sessionUserId } from '../ownership.js';
import { problem, problemCode } from '../storage/errors.js';
import { checksum } from '../storage/providers.js';
import { currentStatuses } from '../storage/quota.js';
import { limiter } from '../storage/retry.js';
import { prepareImages } from './images.js';
import { currentLocation, findAsset, markLocation } from './repository.js';
import { maxBytes, mimeTypes } from './validation.js';

const contentProblem = { MEDIA_CHANGED: 'changed', MEDIA_MISSING: 'missing' };

export function createMediaService(db, { providers, quota, connections, uploads, metrics }) {
  const uploading = limiter(2, 12);
  const reading = limiter(12, 300);

  async function locate(credentials, id) {
    const userId = sessionUserId(credentials);
    const asset = await findAsset(db, credentials, id);
    if (!asset) throw Boom.notFound();
    const size = Number(asset.byte_size);
    if (
      !mimeTypes.includes(asset.mime_type) ||
      size <= 0 ||
      size > maxBytes ||
      !Number.isInteger(size)
    ) {
      throw Boom.serverUnavailable();
    }
    const location = await currentLocation(db, asset, providers.serverProvider);
    if (!location) throw problem('MEDIA_MISSING');
    if (location.provider === 'gcs') await quota.requireReadable(db, userId);
    return { asset, location };
  }

  // Isi dicocokkan dengan catatan. Berkas yang berubah tidak pernah ditampilkan diam-diam.
  async function fetch(location) {
    try {
      const bytes = await metrics.time(location.provider, 'read', () => providers.get(location));
      const md5 = location.provider === 'google_drive' && location.object_version;
      if (
        bytes.length !== Number(location.byte_size) ||
        (location.checksum && checksum(bytes) !== location.checksum) ||
        (md5 && createHash('md5').update(bytes).digest('hex') !== md5)
      )
        throw problem('MEDIA_CHANGED');
      if (location.status === 'missing') await markLocation(db, location, 'active');
      return bytes;
    } catch (error) {
      const status = contentProblem[problemCode(error)];
      if (status && location.id && currentStatuses.includes(location.status))
        await markLocation(db, location, status);
      throw error;
    }
  }

  return {
    locate,
    fetch,
    upload(credentials, kind, bytes, mime, { key, destination } = {}) {
      sessionUserId(credentials);
      return uploading(async () => {
        const images = await prepareImages(kind, bytes, mime);
        const target = await uploads.destination(credentials, destination);
        return metrics.time(target.provider, 'write', () =>
          uploads.save(credentials, { target, kind, images, key }),
        );
      });
    },
    async read(credentials, id) {
      const { asset, location } = await locate(credentials, id);
      try {
        const bytes = await reading(() => fetch(location));
        return { bytes, mime: asset.mime_type };
      } catch (error) {
        throw problemCode(error) ? error : Boom.serverUnavailable();
      }
    },
    // Alamat sementara hanya untuk satu objek milik akun ini. Tanpa fitur itu, klien memakai proxy.
    async url(credentials, id) {
      const { location } = await locate(credentials, id);
      const cloud = location.provider === 'gcs' && providers.adapter('gcs');
      if (!cloud?.signedReads) return { url: null };
      return cloud.signedUrl(location.object_key, location.object_version);
    },
    // Berkas Drive yang dipindah atau diganti nama tetap sama karena rujukannya adalah ID.
    async check(credentials, id) {
      const { location } = await locate(credentials, id);
      const done = async (state) => {
        const status = { ok: 'active', changed: 'changed', missing: 'missing' }[state];
        if (location.id && status && status !== location.status)
          await markLocation(db, location, status);
        return { state };
      };
      try {
        const saved = await providers.stat(location);
        if (saved.trashed) return done('trashed');
        const changed =
          saved.size !== Number(location.byte_size) ||
          (location.object_version && saved.version !== location.object_version);
        return done(changed ? 'changed' : 'ok');
      } catch (error) {
        const states = {
          MEDIA_MISSING: 'missing',
          DRIVE_FORBIDDEN: 'forbidden',
          DRIVE_RECONNECT: 'reconnect',
        };
        const state = states[problemCode(error)];
        if (state) return done(state);
        throw problemCode(error) ? error : Boom.serverUnavailable();
      }
    },
    // Membaca berkas yang dipilih pengguna. Server memeriksa ulang, nama atau tipe dari klien diabaikan.
    async readPicked(connection, fileId) {
      const client = connections.client(connection.id);
      const info = await client.stat(fileId);
      if (info.trashed) throw problem('MEDIA_TRASHED');
      if (!mimeTypes.includes(info.mime) || !(info.size > 0) || info.size > maxBytes)
        throw problem('FILE_UNSUPPORTED');
      const bytes = await client.get(fileId, info.size);
      let images;
      try {
        images = await prepareImages('photo', bytes, info.mime);
      } catch {
        throw problem('FILE_UNSUPPORTED');
      }
      images.original = {
        ...images.original,
        linked: fileId,
        version: createHash('md5').update(bytes).digest('hex'),
      };
      return { images, name: info.name };
    },
    link(credentials, fileId, { key } = {}) {
      return uploading(async () => {
        const target = await uploads.destination(credentials, 'google_drive');
        const { images, name } = await this.readPicked(target.connection, fileId);
        const saved = await uploads.save(credentials, { target, kind: 'photo', images, key });
        return { name, images: saved };
      });
    },
  };
}
