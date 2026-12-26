import { ownedRows, sessionUserId } from '../ownership.js';
import { problem } from './errors.js';
import { bytes, currentStatuses } from './quota.js';

export function createStorageService(db, platform) {
  const { config, connections, providers, quota, uploads, media, library, billing } = platform;

  async function totals(userId) {
    const rows = await db('life_archive.media_locations')
      .where({ user_id: userId })
      .whereIn('status', [...currentStatuses, 'retired', 'trashed'])
      .groupBy('provider', 'status', 'origin')
      .select('provider', 'status', 'origin')
      .count('* as objects')
      .sum('byte_size as bytes');
    const sum = (test) =>
      rows.filter(test).reduce(
        (acc, row) => ({
          objects: acc.objects + Number(row.objects),
          bytes: acc.bytes + bytes(row.bytes),
        }),
        { objects: 0, bytes: 0 },
      );
    const live = (row) => currentStatuses.includes(row.status);
    return {
      // Berkas tertaut sudah ada di Drive sebelum JEJAK, jadi tidak dihitung sebagai tambahan.
      drive: sum((row) => row.provider === 'google_drive' && live(row) && row.origin === 'managed'),
      linked: sum((row) => row.provider === 'google_drive' && live(row) && row.origin === 'linked'),
      oldCopies: sum((row) => row.status === 'retired' && row.origin === 'managed'),
      trash: sum((row) => row.status === 'trashed'),
      problems: sum((row) => ['changed', 'missing'].includes(row.status)).objects,
    };
  }

  async function serverTotals(userId) {
    const row = await db('life_archive.media_assets as a')
      .leftJoin('life_archive.media_locations as l', 'l.asset_id', 'a.id')
      .where('a.user_id', userId)
      .where((query) =>
        query
          .whereNull('l.id')
          .orWhere((q) =>
            q.whereIn('l.provider', ['local', 's3']).whereIn('l.status', currentStatuses),
          ),
      )
      .count('* as objects')
      .sum('a.byte_size as bytes')
      .first();
    return { objects: Number(row.objects), bytes: bytes(row.bytes) };
  }

  async function overview(credentials) {
    const userId = sessionUserId(credentials);
    const [connection, rights, usage, sums, server, preference] = await Promise.all([
      connections.current(credentials),
      quota.rights(db, userId),
      quota.usage(db, userId),
      totals(userId),
      serverTotals(userId),
      ownedRows(db, 'storage_preferences', credentials).first('destination'),
    ]);
    const destination = preference?.destination ?? (config.serverUploads ? 'server' : null);
    const ready = {
      google_drive: connections.enabled && connection?.status === 'active',
      gcs: providers.has('gcs') && rights.state === 'active',
      server: config.serverUploads,
    };
    return {
      features: {
        drive: connections.enabled,
        picker: !!connections.picker,
        signed_reads: !!config.gcs?.signedReads,
        cloud: providers.has('gcs'),
        payments: billing.enabled,
        payment_mode: billing.enabled ? config.midtrans.environment : null,
        server_uploads: config.serverUploads,
      },
      destination,
      // Tujuan yang tidak tersedia tidak diganti otomatis. Pengguna memilih sendiri.
      needs_choice: !destination || !ready[destination],
      available: Object.keys(ready).filter((name) => ready[name]),
      drive: (connection ?? null) && {
        status: connection.status,
        account: connection.account_label,
        ...sums.drive,
        linked_objects: sums.linked.objects,
      },
      cloud: {
        ...rights,
        used: usage.used,
        objects: usage.objects,
        reserved: usage.reserved,
        remaining: Math.max(0, rights.cloudBytes - usage.used - usage.reserved),
      },
      server,
      old_copies: sums.oldCopies,
      trash: { ...sums.trash, days: config.trashDays },
      problems: sums.problems,
    };
  }

  async function activeConnection(credentials) {
    if (!connections.enabled) throw problem('NOT_CONFIGURED');
    const connection = await connections.current(credentials);
    if (connection?.status !== 'active') throw problem('DRIVE_RECONNECT');
    return connection;
  }

  return {
    overview,
    async choose(credentials, { destination }) {
      // uploads.destination memeriksa ketersediaan. Hak Cloud diperiksa terpisah.
      await uploads.destination(credentials, destination);
      const user_id = sessionUserId(credentials);
      if (destination === 'gcs' && (await quota.rights(db, user_id)).state !== 'active')
        throw problem('CLOUD_PLAN_REQUIRED');
      await db('life_archive.storage_preferences')
        .insert({ user_id, destination })
        .onConflict('user_id')
        .merge({ destination });
      return overview(credentials);
    },
    async driveSpace(credentials) {
      const connection = await activeConnection(credentials);
      const { limit, usage } = await connections.client(connection.id).about();
      return { limit, usage };
    },
    async picker(credentials) {
      if (!connections.picker) throw problem('NOT_CONFIGURED');
      const connection = await activeConnection(credentials);
      const { token } = await connections.accessToken(connection.id);
      return { token, ...connections.picker };
    },
    async link(credentials, { file_id }, key) {
      await activeConnection(credentials);
      return media.link(credentials, file_id, { key });
    },
    library,
  };
}
