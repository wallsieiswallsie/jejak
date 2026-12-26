import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { sessionUserId } from '../ownership.js';
import { problem, problemCode } from '../storage/errors.js';
import { bytes, currentStatuses, lockOwner } from '../storage/quota.js';
import { prepareImages } from './images.js';
import { insertAssets } from './repository.js';
import { mediaKey, prefix } from './storage/keys.js';

const assets = 'life_archive.media_assets';
const locations = 'life_archive.media_locations';

// Satu kelompok adalah berkas asli dengan seluruh turunannya. Aset lama tanpa kelompok berdiri sendiri.
const groupsQuery = `
  SELECT coalesce(a.original_id, a.id) AS id, a.user_id,
      sum(a.byte_size) FILTER (WHERE l.status IN ('active', 'changed', 'missing') OR l.id IS NULL) AS bytes,
      max(a.created_at) AS created_at, max(l.trashed_at) AS trashed_at,
      bool_or(l.status IN ('active', 'changed', 'missing') OR l.id IS NULL) AS current,
      max(l.provider) AS provider, bool_or(a.released IS NOT NULL) AS released
    FROM life_archive.media_assets a
    LEFT JOIN life_archive.media_locations l ON l.asset_id = a.id
      AND (l.status IN ('active', 'changed', 'missing') OR l.trashed_at IS NOT NULL AND l.status <> 'deleted')
    WHERE a.user_id = :userId
    GROUP BY 1, 2
    HAVING NOT bool_or(EXISTS (SELECT FROM life_archive.photos p WHERE a.id IN (p.media_asset_id, p.thumbnail_asset_id))
      OR EXISTS (SELECT FROM life_archive.stickers s WHERE s.media_asset_id = a.id)
      OR EXISTS (SELECT FROM life_archive.albums b WHERE b.cover_asset_id = a.id))`;

export function unusedGroups(db, userId) {
  return db
    .from(db.raw('(' + groupsQuery + ') AS groups', { userId }))
    .select('*')
    .orderBy('id', 'desc');
}

const members = (db, userId, ids) =>
  db(assets)
    .where({ user_id: userId })
    .where((query) => query.whereIn('id', ids).orWhereIn('original_id', ids));

export function createLibrary(db, { providers, quota, connections, uploads, media }) {
  async function groupIds(trx, userId, ids) {
    const rows = await trx(assets)
      .where({ user_id: userId })
      .whereIn('storage_key', ids.map(mediaKey))
      .select('id', 'original_id');
    if (rows.length !== ids.length) throw Boom.notFound();
    return [...new Set(rows.map((row) => row.original_id ?? row.id))];
  }

  // Aset dari sebelum tabel lokasi ada perlu barisnya sebelum statusnya dapat diubah.
  async function materialize(trx, userId, ids) {
    const rows = await members(trx, userId, ids).whereNotExists(
      trx(locations).whereRaw('media_locations.asset_id = media_assets.id').select('id'),
    );
    for (const row of rows)
      await trx(locations).insert({
        user_id: userId,
        asset_id: row.id,
        provider: providers.serverProvider,
        object_key: row.storage_key,
        mime_type: row.mime_type,
        byte_size: row.byte_size,
        status: 'active',
      });
  }

  async function list(credentials, state) {
    const userId = sessionUserId(credentials);
    const groups = await unusedGroups(db, userId)
      .where(
        state === 'trashed'
          ? (q) => q.where({ current: false }).whereNotNull('trashed_at')
          : (q) =>
              // Unggahan yang baru selesai mungkin masih menunggu fotonya disimpan.
              q
                .where({ current: true })
                .whereRaw("(released OR created_at < now() - interval '10 minutes')"),
      )
      .limit(200);
    const rows = await members(
      db,
      userId,
      groups.map((group) => group.id),
    );
    return groups.map((group) => {
      const family = rows.filter((row) => (row.original_id ?? row.id) === group.id);
      const of = (role) => family.find((row) => row.role === role);
      const main = family.find((row) => row.id === group.id);
      const publicId = (row) => row && row.storage_key.slice(prefix.length);
      return {
        id: publicId(main),
        name: main.released?.name ?? null,
        photo_date: main.released?.photo_date ?? null,
        thumbnail_asset_id: publicId(of('thumbnail')) ?? null,
        preview_asset_id: publicId(of('preview')) ?? null,
        provider: group.provider ?? providers.serverProvider,
        bytes: family.reduce((sum, row) => sum + bytes(row.byte_size), 0),
        trashed_at: group.trashed_at,
      };
    });
  }

  return {
    list,

    // Hanya media yang tidak lagi dirujuk arsip. Berkas tertaut dilepas tanpa disentuh di Drive.
    async trash(credentials, ids) {
      const userId = sessionUserId(credentials);
      const moved = await db.transaction(async (trx) => {
        await lockOwner(trx, userId);
        const groups = await groupIds(trx, userId, ids);
        const unused = await unusedGroups(trx, userId).whereIn('id', groups).pluck('id');
        if (unused.length !== groups.length) throw problem('MEDIA_IN_USE');
        const busy = await trx('life_archive.media_job_items')
          .join('life_archive.media_jobs', 'media_jobs.id', 'media_job_items.job_id')
          .where('media_job_items.user_id', userId)
          .whereIn('media_jobs.status', ['running', 'paused'])
          .whereIn('media_job_items.asset_id', groups)
          .first('media_job_items.id');
        if (busy) throw problem('JOB_ACTIVE');
        await materialize(trx, userId, groups);
        const current = () =>
          trx(locations)
            .whereIn('asset_id', members(trx, userId, groups).select('id'))
            .whereIn('status', currentStatuses);
        await current()
          .where({ origin: 'linked' })
          .update({ status: 'retired', trashed_at: trx.fn.now() });
        return current().update({ status: 'trashed', trashed_at: trx.fn.now() }).returning('*');
      });
      return { trashed: ids.length, delayed: await sendToTrash(moved) };
    },

    async restore(credentials, ids) {
      const userId = sessionUserId(credentials);
      const groups = await groupIds(db, userId, ids);
      const released = (client) =>
        client(locations)
          .whereIn('asset_id', members(client, userId, groups).select('id'))
          .whereNotNull('trashed_at')
          .whereIn('status', ['trashed', 'retired'])
          .whereNotExists(
            client(locations + ' as live')
              .whereRaw('live.asset_id = media_locations.asset_id')
              .whereIn('live.status', currentStatuses)
              .select('live.id'),
          );
      const rows = await released(db);
      if (!rows.length) throw problem('MEDIA_MISSING');
      for (const row of rows) if (row.origin === 'managed') await providers.restore(row);
      await db.transaction(async (trx) => {
        await lockOwner(trx, userId);
        const cloud = await released(trx).where({ provider: 'gcs' });
        const size = cloud.reduce((sum, row) => sum + bytes(row.byte_size), 0);
        if (size) await quota.require(trx, userId, size);
        const count = await released(trx).update({ status: 'active', trashed_at: null });
        if (count !== rows.length) throw problem('MEDIA_MISSING');
      });
      return { restored: groups.length };
    },

    // Salinan Drive lama sesudah pemindahan. Tujuan sudah diverifikasi dan sedang dipakai.
    async trashSources(credentials, jobId) {
      const userId = sessionUserId(credentials);
      const moved = await db.transaction(async (trx) => {
        await lockOwner(trx, userId);
        const query = trx(locations)
          .where({
            user_id: userId,
            provider: 'google_drive',
            origin: 'managed',
            status: 'retired',
          })
          .whereNull('trashed_at')
          .whereExists(
            trx(locations + ' as live')
              .whereRaw("live.asset_id = media_locations.asset_id AND live.status = 'active'")
              .whereNotNull('live.verified_at')
              .select('live.id'),
          );
        if (jobId) {
          const originals = trx('life_archive.media_job_items')
            .where({ user_id: userId, job_id: jobId, status: 'done' })
            .select('asset_id');
          query.whereIn(
            'asset_id',
            trx(assets)
              .where({ user_id: userId })
              .where((q) => q.whereIn('id', originals).orWhereIn('original_id', originals))
              .select('id'),
          );
        }
        return query.update({ status: 'trashed', trashed_at: trx.fn.now() }).returning('*');
      });
      return { trashed: moved.length, delayed: await sendToTrash(moved) };
    },

    // Dipakai setelah pengguna memilih versi baru atau menautkan ulang. ID media tetap sama.
    async replace(credentials, id, fileId) {
      const userId = sessionUserId(credentials);
      const { asset, location } = await media.locate(credentials, id);
      if (location.provider !== 'google_drive' || asset.original_id) throw Boom.badRequest();
      const connection = await connections.current(credentials);
      if (connection?.status !== 'active') throw problem('DRIVE_RECONNECT');
      const source = fileId ?? location.object_key;
      const { images } = await media.readPicked(connection, source);
      const keep = source === location.object_key && location.origin === 'managed';
      await uploads.save(credentials, {
        target: { provider: 'google_drive', connection },
        kind: 'photo',
        images,
        key: randomUUID(),
        async commit(trx, items, operationId) {
          const family = await members(trx, userId, [asset.id]).forUpdate();
          for (const item of items) {
            const { bytes: data, mime, width, height, role } = item;
            const old = family.find((row) =>
              role === 'original' ? row.id === asset.id : row.role === role,
            );
            if (!old) {
              await insertAssets(trx, userId, [item], { operationId, original: asset.id });
              continue;
            }
            const values = { mime_type: mime, byte_size: data.length };
            await trx(assets)
              .where({ id: old.id })
              .update({ ...values, width, height });
            const previous = await trx(locations)
              .where({ asset_id: old.id })
              .whereIn('status', currentStatuses)
              .first();
            if (role === 'original' && previous.id !== location.id) throw Boom.conflict();
            const next = {
              ...item.location,
              ...values,
              status: 'active',
              verified_at: new Date(),
              ...(role === 'original' && keep && { origin: 'managed' }),
            };
            if (previous.object_key === next.object_key) {
              await trx(locations).where({ id: previous.id }).update(next);
            } else {
              const status = previous.status === 'missing' ? 'deleted' : 'retired';
              await trx(locations).where({ id: previous.id }).update({ status });
              await trx(locations).insert({ ...next, user_id: userId, asset_id: old.id });
            }
          }
        },
      });
      return { replaced: true };
    },

    // Membuat pratinjau untuk foto lama satu per satu. Dipanggil CLI dengan batas eksplisit.
    async derive(credentials, id) {
      const { asset, location } = await media.locate(credentials, id);
      const data = await media.fetch(location);
      const { preview } = await prepareImages('photo', data, asset.mime_type);
      const connection = location.connection_id && (await connections.current(credentials));
      if (location.connection_id && connection?.id !== location.connection_id)
        throw problem('DRIVE_RECONNECT');
      await uploads.save(credentials, {
        target: { provider: location.provider, connection: connection || undefined },
        kind: 'photo',
        images: { preview },
        commit: (trx, items, operationId) =>
          insertAssets(trx, credentials.userId, items, { operationId, original: asset.id }),
      });
    },

    // Penghapusan akhir hanya untuk objek yang sudah dipindahkan ke sampah atas konfirmasi pengguna.
    // Berkas Drive dibiarkan di sampah Google, yang menghapusnya sesuai jadwal Google sendiri.
    async purge(days, { apply = false, limit = 200 } = {}) {
      const rows = await db(locations)
        .where({ status: 'trashed', origin: 'managed' })
        .where('trashed_at', '<', new Date(Date.now() - days * 86400000))
        .orderBy('trashed_at')
        .limit(limit);
      if (!apply) return { found: rows.length, purged: 0 };
      let purged = 0;
      for (const row of rows) {
        try {
          const done = await db.transaction(async (trx) => {
            await lockOwner(trx, row.user_id);
            const current = await trx(locations)
              .where({ id: row.id, status: 'trashed' })
              .forUpdate()
              .first();
            // Pemulihan yang berjalan bersamaan menang.
            if (!current) return 0;
            if (row.provider === 'google_drive') await providers.trash(row);
            else await providers.discard(row, { key: row.object_key, version: row.object_version });
            return trx(locations).where({ id: row.id }).update({ status: 'deleted' });
          });
          purged += done;
        } catch (error) {
          if (problemCode(error) !== 'MEDIA_MISSING') continue;
          await db(locations)
            .where({ id: row.id, status: 'trashed' })
            .update({ status: 'deleted' });
          purged++;
        }
      }
      return { found: rows.length, purged };
    },
  };

  // Kegagalan di Drive tidak membatalkan pelepasan. purge mengirimnya lagi nanti.
  async function sendToTrash(rows) {
    let delayed = 0;
    for (const row of rows) {
      try {
        await providers.trash(row);
      } catch (error) {
        if (problemCode(error) !== 'MEDIA_MISSING') delayed++;
      }
    }
    return delayed;
  }
}
