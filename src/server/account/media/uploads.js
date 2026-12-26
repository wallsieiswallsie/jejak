import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { ownedRows } from '../ownership.js';
import { problem, problemCode } from '../storage/errors.js';
import { checksum } from '../storage/providers.js';
import { lockOwner } from '../storage/quota.js';
import { insertAssets, operationImages, registered } from './repository.js';
import { mediaKey } from './storage/keys.js';

const table = 'life_archive.upload_operations';
const lifetime = 15 * 60 * 1000;

// objects berisi objek yang mungkin sudah tertulis tetapi belum terdaftar. Daftar ini disimpan
// sebelum transfer agar objek dapat ditemukan lagi sesudah proses mati di titik mana pun.
export function createUploads(db, { providers, quota, connections, serverUploads }) {
  // Tujuan tidak pernah berpindah diam-diam. Pilihan yang tidak tersedia menghasilkan galat.
  async function destination(credentials, requested) {
    const preference = await ownedRows(db, 'storage_preferences', credentials).first('destination');
    const chosen = requested ?? preference?.destination ?? (serverUploads ? 'server' : null);
    if (!chosen) throw problem('STORAGE_REQUIRED');
    if (chosen === 'server') {
      if (!serverUploads) throw problem('STORAGE_REQUIRED');
      return { provider: providers.serverProvider };
    }
    if (!providers.has(chosen)) throw problem('NOT_CONFIGURED');
    if (chosen === 'gcs') return { provider: chosen };
    const connection = await connections.current(credentials);
    if (!connection) throw problem('STORAGE_REQUIRED');
    if (connection.status !== 'active') throw problem('DRIVE_RECONNECT');
    return { provider: chosen, connection };
  }

  const same = (row, fingerprint) => {
    if (row.fingerprint !== fingerprint) throw problem('UPLOAD_KEY_REUSED');
    return row;
  };
  const find = (client, userId, key) =>
    client(table).where({ user_id: userId, public_id: key }).first();

  async function reserve(user, target, { key, kind, fingerprint, planned, size }) {
    return db.transaction(async (trx) => {
      await lockOwner(trx, user.userId);
      const row = await find(trx, user.userId, key);
      if (row) {
        same(row, fingerprint);
        if (row.status === 'done') return { done: row };
        if (row.status === 'pending' && row.expires_at > new Date())
          throw problem('UPLOAD_IN_PROGRESS');
      }
      if (target.provider === 'gcs') await quota.require(trx, user.userId, size);
      const values = {
        fingerprint,
        kind,
        provider: target.provider,
        connection_id: target.connection?.id ?? null,
        status: 'pending',
        lease: randomUUID(),
        reserved_bytes: size,
        // Sisa percobaan sebelumnya ikut dicatat sampai benar-benar dibersihkan.
        objects: JSON.stringify([...(row?.objects ?? []), ...planned]),
        expires_at: new Date(Date.now() + lifetime),
      };
      const [saved] = row
        ? await trx(table).where({ id: row.id }).update(values).returning('*')
        : await trx(table)
            .insert({ ...values, user_id: user.userId, public_id: key })
            .returning('*');
      return { row: saved };
    });
  }

  function finalize(userId, row, assets, commit) {
    return db.transaction(async (trx) => {
      await lockOwner(trx, userId);
      const current = await trx(table).where({ id: row.id }).first();
      if (
        current.status !== 'pending' ||
        current.lease !== row.lease ||
        current.expires_at < new Date()
      )
        throw problem('PROVIDER_DOWN');
      await commit(trx, assets, row.id);
      const used = new Set(assets.map((asset) => asset.location.object_key));
      await trx(table)
        .where({ id: row.id })
        .update({
          status: 'done',
          reserved_bytes: 0,
          objects: JSON.stringify(current.objects.filter((object) => !used.has(object.key))),
        });
    });
  }

  // Jawaban COMMIT yang hilang bisa berarti berhasil. Kunci pemilik memastikan transaksi
  // sebelumnya sudah selesai sebelum status dibaca ulang.
  async function settle(id, lease) {
    const row = await db.transaction(async (trx) => {
      const { user_id } = await trx(table).where({ id }).first('user_id');
      await lockOwner(trx, user_id);
      const current = await trx(table).where({ id }).first();
      if (current.status === 'done' || current.lease !== lease) return current;
      const [failed] = await trx(table)
        .where({ id })
        .update({ status: 'failed', reserved_bytes: 0 })
        .returning('*');
      return failed;
    });
    return row;
  }

  async function sweep(row) {
    const left = [];
    for (const object of row.objects) {
      try {
        if (!(await registered(db, object.key)))
          await providers.discard(
            { provider: object.provider, connection_id: object.connection_id },
            object,
          );
      } catch {
        left.push(object);
      }
    }
    await db(table)
      .where({ id: row.id, lease: row.lease })
      .update({
        objects: JSON.stringify(left),
        ...(row.status === 'failed' && !left.length && { status: 'cleaned' }),
      });
    return left.length === 0;
  }

  return {
    destination,
    // images: { original, thumbnail, ... }. original.linked berarti berkas milik pengguna di Drive.
    // commit menentukan apa yang didaftarkan di transaksi akhir. Bawaannya membuat aset baru.
    async save(credentials, { target, kind, images, key = randomUUID(), commit }) {
      const user = credentials;
      commit ??= (trx, assets, operationId) =>
        insertAssets(trx, user.userId, assets, { operationId });
      const [first] = Object.values(images);
      const fingerprint = checksum(kind + ':' + (first.linked ?? '') + ':' + checksum(first.bytes));
      const known = await find(db, user.userId, key);
      if (known && same(known, fingerprint).status === 'done')
        return operationImages(db, user.userId, known.id);
      const writes = Object.entries(images).filter(([, image]) => !image.linked);
      const keys = await providers.allocate(target.provider, writes.length, {
        owner: user.userPublicId ?? String(user.userId),
        connection: target.connection,
      });
      const connection_id = target.connection?.id ?? null;
      const assets = Object.entries(images).map(([role, image]) => {
        const id = randomUUID();
        return {
          ...image,
          role,
          id,
          key: mediaKey(id),
          location: {
            provider: target.provider,
            connection_id,
            object_key: image.linked ?? keys.shift() ?? mediaKey(id),
            object_version: image.version ?? null,
            origin: image.linked ? 'linked' : 'managed',
            checksum: checksum(image.bytes),
          },
        };
      });
      const managed = assets.filter((asset) => !asset.linked);
      const size = managed.reduce((sum, asset) => sum + asset.bytes.length, 0);
      const { done, row } = await reserve(user, target, {
        key,
        kind,
        fingerprint,
        size,
        planned: managed.map(({ id, location }) => ({
          provider: target.provider,
          connection_id,
          key: location.object_key,
          asset: id,
        })),
      });
      if (done) return operationImages(db, user.userId, done.id);
      try {
        for (const asset of managed) {
          const saved = await providers.put(target, {
            ...asset,
            key: asset.location.object_key,
            asset: asset.id,
            kind,
          });
          asset.location.object_version = saved.version;
        }
        await finalize(user.userId, row, assets, commit);
      } catch (error) {
        const state = await settle(row.id, row.lease).catch(() => null);
        if (state?.status === 'done') return operationImages(db, user.userId, row.id);
        if (state?.status === 'failed') await sweep(state).catch(() => {});
        throw problemCode(error) ? error : Boom.serverUnavailable();
      }
      return operationImages(db, user.userId, row.id);
    },

    // Reservasi yang lewat waktu, objek gagal hapus dan sisa percobaan lama.
    async recover({ limit = 50 } = {}) {
      const rows = await db(table)
        .whereRaw("jsonb_array_length(objects) > 0 AND updated_at < now() - interval '1 minute'")
        .where((query) =>
          query.whereNot({ status: 'pending' }).orWhere('expires_at', '<', db.fn.now()),
        )
        .orderBy('updated_at')
        .limit(limit)
        .select('id', 'lease');
      let cleaned = 0;
      for (const { id, lease } of rows) {
        const row = await settle(id, lease);
        if (row.status !== 'pending' && (await sweep(row))) cleaned++;
      }
      return { checked: rows.length, cleaned };
    },
  };
}
