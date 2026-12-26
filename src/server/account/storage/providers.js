import { createHash } from 'node:crypto';
import { cloudKey } from './gcs.js';
import { problem, problemCode } from './errors.js';

export const checksum = (bytes) => createHash('sha256').update(bytes).digest('hex');

const folders = { thumbnail: 'Thumbnails', preview: 'Previews', cover: 'Covers' };
const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

function drivePath(kind, role, date) {
  if (kind === 'sticker') return role === 'thumbnail' ? 'Thumbnails' : 'Stickers';
  if (kind === 'cover' && role === 'original') return 'Covers';
  if (role !== 'original') return folders[role];
  const [year, month] = date.toISOString().split('-');
  return 'Photos/' + year + '/' + month;
}

// Memetakan lokasi yang tercatat ke adapter. Tidak ada peralihan provider ketika salah satu gagal.
export function createProviders({ server, others = {}, cloud, connections }) {
  const name = server.provider ?? 'local';
  const servers = { ...others, [name]: server };

  function adapter(provider) {
    const found = provider === 'gcs' ? cloud : servers[provider];
    if (!found) throw problem('NOT_CONFIGURED');
    return found;
  }

  return {
    serverProvider: name,
    adapter,
    has: (provider) =>
      provider === 'google_drive'
        ? connections.enabled
        : !!(provider === 'gcs' ? cloud : servers[provider]),

    // Kunci dipilih dan dicatat sebelum transfer sehingga percobaan ulang menulis objek yang sama.
    async allocate(provider, count, { owner, connection }) {
      if (provider === 'google_drive') return connections.client(connection.id).generateIds(count);
      if (provider === 'gcs') return Array.from({ length: count }, () => cloudKey(owner));
      // Penyimpanan server memakai kunci logis, sehingga rollback skema tidak kehilangan objek.
      return [];
    },

    async put(target, { key, asset, kind, role, bytes, mime, date = new Date() }) {
      if (target.provider !== 'google_drive') {
        const saved = await adapter(target.provider).put(key, bytes, mime);
        return { key, version: saved?.version ?? null };
      }
      const { connection } = target;
      const drive = connections.client(connection.id);
      const name = 'jejak-' + asset + '-' + role + extensions[mime];
      const send = async () =>
        drive.put(key, bytes, mime, {
          name,
          parent: await connections.folder(connection, drivePath(kind, role, date)),
          appProperties: { jejakAsset: asset },
        });
      try {
        return await send();
      } catch (error) {
        if (problemCode(error) !== 'MEDIA_MISSING') throw error;
        // Folder dihapus di antara pemeriksaan dan unggahan.
        await connections.forgetFolders(connection);
        return send();
      }
    },

    async get(location) {
      const { provider, object_key: key, object_version: version } = location;
      const size = Number(location.byte_size);
      if (provider !== 'google_drive') return adapter(provider).get(key, size, version);
      return connections.client(location.connection_id).get(key, size);
    },

    stat(location) {
      if (location.provider === 'google_drive')
        return connections.client(location.connection_id).stat(location.object_key);
      return adapter(location.provider).stat(location.object_key, location.object_version);
    },

    // Hanya objek managed. Berkas yang ditautkan milik pengguna dan tidak pernah disentuh.
    async trash(location) {
      if (location.origin !== 'managed') throw problem('MEDIA_IN_USE');
      if (location.provider === 'google_drive')
        await connections.client(location.connection_id).trash(location.object_key);
    },
    async restore(location) {
      if (location.provider === 'google_drive')
        await connections.client(location.connection_id).trash(location.object_key, false);
    },
    async discard(target, { key, asset, version }) {
      if (target.provider === 'google_drive')
        await connections.client(target.connection_id).discard(key, asset);
      else await adapter(target.provider).remove(key, version);
    },
  };
}
