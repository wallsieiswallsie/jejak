import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { ownedRows, sessionUserId } from '../ownership.js';
import { unusedGroups } from '../media/library.js';
import { registered } from '../media/repository.js';
import { prefix } from '../media/storage/keys.js';
import { problem, problemCode, problemMessage, transient } from './errors.js';
import { checksum } from './providers.js';
import { bytes, currentStatuses, lockOwner } from './quota.js';

const jobs = 'life_archive.media_jobs';
const items = 'life_archive.media_job_items';
const locations = 'life_archive.media_locations';
const assets = 'life_archive.media_assets';
const leaseMinutes = 10;
const maxAttempts = 6;
// Mengulang tidak membantu sampai pengguna memperbaiki koneksi, paket atau kuota.
const blocking = ['DRIVE_RECONNECT', 'CLOUD_PLAN_REQUIRED', 'CLOUD_QUOTA', 'NOT_CONFIGURED'];

export function createJobs(db, { providers, quota, media, metrics }) {
  const family = (client, userId, id) =>
    client(assets)
      .where({ user_id: userId })
      .where((query) => query.where({ id }).orWhere({ original_id: id }))
      .select('id');
  const sources = (client, userId, id) =>
    client(locations)
      .whereIn('asset_id', family(client, userId, id))
      .where({ provider: 'google_drive' })
      .whereIn('status', currentStatuses)
      .orderBy('asset_id');

  // Satu foto yang muncul di beberapa halaman tetap satu kelompok media.
  async function select(client, credentials, scope) {
    const userId = sessionUserId(credentials);
    const query = client(assets + ' as a')
      .join(locations + ' as l', 'l.asset_id', 'a.id')
      .where({ 'a.user_id': userId, 'l.provider': 'google_drive' })
      .whereIn('l.status', currentStatuses)
      .groupByRaw('coalesce(a.original_id, a.id)')
      .select(client.raw('coalesce(a.original_id, a.id) AS id'))
      .sum('l.byte_size as bytes')
      .count('* as objects')
      .select(client.raw("bool_or(l.origin = 'linked') AS linked"))
      .orderByRaw('1');
    if (scope.all)
      query.whereNotIn(
        client.raw('coalesce(a.original_id, a.id)'),
        unusedGroups(client, userId).clearSelect().clearOrder().select('id'),
      );
    else {
      const photos = ownedRows(client, 'photos', credentials);
      if (scope.photos) photos.whereIn('photos.public_id', scope.photos);
      else
        photos
          .join('albums', 'albums.id', 'photos.album_id')
          .where('albums.public_id', scope.album);
      query.whereIn(
        client.raw('coalesce(a.original_id, a.id)'),
        photos.select('photos.media_asset_id'),
      );
    }
    const rows = await query;
    return rows.map((row) => ({
      id: row.id,
      bytes: bytes(row.bytes),
      objects: Number(row.objects),
      linked: row.linked,
    }));
  }

  const total = (rows, name) => rows.reduce((sum, row) => sum + row[name], 0);

  async function find(client, credentials, id) {
    const job = await ownedRows(client, 'media_jobs', credentials).where({ public_id: id }).first();
    if (!job) throw Boom.notFound();
    return job;
  }

  async function view(job) {
    const counts = await db(items)
      .where({ job_id: job.id })
      .groupBy('status')
      .select('status')
      .count('* as count')
      .sum('byte_size as bytes');
    const of = (status) => counts.find((row) => row.status === status);
    const number = (status) => Number(of(status)?.count ?? 0);
    const failed = await db(items + ' as i')
      .join(assets + ' as a', 'a.id', 'i.asset_id')
      .leftJoin('life_archive.photos as p', 'p.media_asset_id', 'a.id')
      .where({ 'i.job_id': job.id })
      .whereNotNull('i.error')
      .whereNot('i.status', 'done')
      .orderBy('i.id')
      .limit(50)
      .select('a.storage_key', 'i.error', 'p.name');
    const [{ count }] = await db(locations + ' as l')
      .join(assets + ' as a', 'a.id', 'l.asset_id')
      .join(items + ' as i', 'i.asset_id', db.raw('coalesce(a.original_id, a.id)'))
      .where({ 'i.job_id': job.id, 'l.status': 'retired', 'l.origin': 'managed' })
      .whereNull('l.trashed_at')
      .count('*');
    return {
      id: job.public_id,
      status: job.status,
      created_at: job.created_at,
      total: counts.reduce((sum, row) => sum + Number(row.count), 0),
      done: number('done'),
      waiting: number('pending') + number('working'),
      failed: number('failed'),
      cancelled: number('cancelled'),
      restored: number('restored'),
      bytes: counts.reduce((sum, row) => sum + bytes(row.bytes), 0),
      done_bytes: bytes(of('done')?.bytes),
      old_copies: Number(count),
      problems: failed.map((row) => ({
        media_id: row.storage_key.slice(prefix.length),
        name: row.name,
        code: row.error,
        message: problemMessage(row.error) ?? 'Pemindahan gagal. Coba lagi.',
      })),
    };
  }

  async function finish(trx, jobId) {
    const left = await trx(items)
      .where({ job_id: jobId })
      .whereIn('status', ['pending', 'working'])
      .first('id');
    if (!left) await trx(jobs).where({ id: jobId, status: 'running' }).update({ status: 'done' });
  }

  // FOR UPDATE SKIP LOCKED membagi item antarworker. Lease lewat waktu berarti worker sebelumnya mati.
  async function claim() {
    const { rows } = await db.raw(
      `UPDATE life_archive.media_job_items SET status = 'working', lease = :lease, attempts = attempts + 1,
          run_after = now() + interval '${leaseMinutes} minutes'
        WHERE id = (SELECT i.id FROM life_archive.media_job_items i
          JOIN life_archive.media_jobs j ON j.id = i.job_id
          WHERE j.status = 'running' AND i.status IN ('pending', 'working') AND i.run_after <= now()
          ORDER BY i.run_after, i.id FOR UPDATE OF i SKIP LOCKED LIMIT 1)
        RETURNING *`,
      { lease: randomUUID() },
    );
    return rows[0];
  }

  async function discard(objects) {
    const left = [];
    for (const object of objects) {
      try {
        if (!(await registered(db, object.key)))
          await providers.discard({ provider: object.provider }, object);
      } catch {
        left.push(object);
      }
    }
    return left;
  }

  const same = (a, b) =>
    a.id === b.id &&
    a.status === b.status &&
    a.object_version === b.object_version &&
    a.checksum === b.checksum;

  async function transfer(item) {
    const { user_id: userId, asset_id } = item;
    const { public_id: owner } = await db('life_archive.users')
      .where({ id: userId })
      .first('public_id');
    const list = await sources(db, userId, asset_id);
    const keys = await providers.allocate('gcs', list.length, { owner });
    // Kunci dicatat sebelum objek ditulis agar sisa worker yang mati dapat ditemukan.
    const left = await discard(item.objects);
    const planned = keys.map((key) => ({ provider: 'gcs', key }));
    const kept = await db(items)
      .where({ id: item.id, lease: item.lease, status: 'working' })
      .update({ objects: JSON.stringify([...left, ...planned]) });
    if (!kept) throw problem('JOB_STATE');
    const copies = [];
    for (const [i, source] of list.entries()) {
      if (source.status === 'changed') throw problem('MEDIA_CHANGED');
      const data = await media.fetch(source);
      const saved = await metrics.time('gcs', 'write', () =>
        providers.put({ provider: 'gcs' }, { key: keys[i], bytes: data, mime: source.mime_type }),
      );
      const copy = {
        provider: 'gcs',
        object_key: keys[i],
        object_version: saved.version,
        byte_size: data.length,
      };
      const back = await providers.get(copy);
      if (back.length !== data.length || checksum(back) !== checksum(data))
        throw problem('PROVIDER_DOWN');
      copies.push({ ...copy, checksum: checksum(data), mime_type: source.mime_type });
    }
    await db.transaction(async (trx) => {
      await lockOwner(trx, userId);
      const current = await trx(items).where({ id: item.id }).forUpdate().first();
      const job = await trx(jobs).where({ id: item.job_id }).first();
      if (
        current.status !== 'working' ||
        current.lease !== item.lease ||
        !['running', 'paused'].includes(job.status)
      )
        throw problem('JOB_STATE');
      await quota.require(trx, userId, 0);
      const now = await sources(trx, userId, asset_id).forUpdate();
      // Pengguna dapat mengganti berkas sumber selama transfer. Salinan lama tidak boleh dipakai.
      if (now.length !== list.length || !now.every((row, i) => same(row, list[i])))
        throw problem('PROVIDER_DOWN');
      for (const [i, row] of now.entries()) {
        await trx(locations).where({ id: row.id }).update({ status: 'retired' });
        await trx(locations).insert({
          ...copies[i],
          user_id: userId,
          asset_id: row.asset_id,
          origin: 'managed',
          status: 'active',
          verified_at: new Date(),
        });
      }
      await trx(items)
        .where({ id: item.id })
        .update({ status: 'done', error: null, lease: null, objects: JSON.stringify(left) });
      await finish(trx, item.job_id);
    });
  }

  async function fail(item, error) {
    const code = problemCode(error) ?? 'PROVIDER_DOWN';
    const row = await db.transaction(async (trx) => {
      await lockOwner(trx, item.user_id);
      const current = await trx(items).where({ id: item.id }).forUpdate().first();
      // Transaksi pertukaran mungkin sudah berhasil walaupun jawabannya hilang.
      if (current.lease !== item.lease || current.status !== 'working') return current;
      const again =
        blocking.includes(code) || (transient(problem(code)) && item.attempts < maxAttempts);
      const delay = Math.min(600, 5 * 2 ** item.attempts) * (0.5 + Math.random() / 2);
      const [saved] = await trx(items)
        .where({ id: item.id })
        .update({
          status: again ? 'pending' : 'failed',
          error: code,
          lease: null,
          run_after: trx.raw("now() + ? * interval '1 second'", [delay]),
          ...(blocking.includes(code) && { attempts: 0 }),
        })
        .returning('*');
      if (blocking.includes(code))
        await trx(jobs).where({ id: item.job_id, status: 'running' }).update({ status: 'paused' });
      await finish(trx, item.job_id);
      return saved;
    });
    metrics.count('job', row.status, code);
    if (row.status !== 'working') await clean(row);
  }

  async function clean(row) {
    if (!row.objects.length) return;
    const left = await discard(row.objects);
    await db(items)
      .where({ id: row.id })
      .whereNot({ status: 'working' })
      .update({ objects: JSON.stringify(left) });
  }

  return {
    async preview(credentials, scope) {
      const rows = await select(db, credentials, scope);
      const userId = sessionUserId(credentials);
      const rights = await quota.rights(db, userId);
      const { used, reserved } = await quota.usage(db, userId);
      const size = total(rows, 'bytes');
      return {
        items: rows.length,
        objects: total(rows, 'objects'),
        linked: rows.filter((row) => row.linked).length,
        bytes: size,
        available: Math.max(0, rights.cloudBytes - used - reserved),
        allowed: rights.state === 'active',
        fits: rights.state === 'active' && used + reserved + size <= rights.cloudBytes,
      };
    },

    async create(credentials, scope) {
      if (!providers.has('gcs')) throw problem('NOT_CONFIGURED');
      const user_id = sessionUserId(credentials);
      const job = await db.transaction(async (trx) => {
        await lockOwner(trx, user_id);
        const busy = await trx(jobs)
          .where({ user_id })
          .whereIn('status', ['running', 'paused'])
          .first('id');
        if (busy) throw problem('JOB_ACTIVE');
        const rows = await select(trx, credentials, scope);
        if (!rows.length) throw problem('MEDIA_MISSING');
        await quota.require(trx, user_id, total(rows, 'bytes'));
        const [created] = await trx(jobs)
          .insert({
            user_id,
            public_id: randomUUID(),
            status: 'running',
            source: 'google_drive',
            target: 'gcs',
          })
          .returning('*');
        await trx.batchInsert(
          items,
          rows.map((row) => ({
            user_id,
            job_id: created.id,
            asset_id: row.id,
            status: 'pending',
            byte_size: row.bytes,
          })),
          500,
        );
        return created;
      });
      return view(job);
    },

    async list(credentials) {
      const rows = await ownedRows(db, 'media_jobs', credentials).orderBy('id', 'desc').limit(5);
      return Promise.all(rows.map(view));
    },

    async control(credentials, id, action) {
      const userId = sessionUserId(credentials);
      await find(db, credentials, id);
      await db.transaction(async (trx) => {
        await lockOwner(trx, userId);
        const job = await find(trx, credentials, id).then((row) =>
          trx(jobs).where({ id: row.id }).forUpdate().first(),
        );
        const own = () => trx(items).where({ job_id: job.id });
        const set = (status) => trx(jobs).where({ id: job.id }).update({ status });
        const reserve = async (status) => {
          const { size } = await own().where({ status }).sum('byte_size as size').first();
          await quota.require(trx, userId, bytes(size));
        };
        if (action === 'pause' && job.status === 'running') return set('paused');
        if (action === 'resume' && job.status === 'paused') {
          await reserve('pending');
          await own().where({ status: 'pending' }).update({ run_after: trx.fn.now(), error: null });
          await set('running');
          return finish(trx, job.id);
        }
        if (action === 'cancel' && ['running', 'paused'].includes(job.status)) {
          await own()
            .whereIn('status', ['pending', 'working', 'failed'])
            .update({ status: 'cancelled', lease: null });
          return set('cancelled');
        }
        if (action === 'retry' && ['running', 'done'].includes(job.status)) {
          const other = await trx(jobs)
            .where({ user_id: userId })
            .whereNot({ id: job.id })
            .whereIn('status', ['running', 'paused'])
            .first('id');
          if (other) throw problem('JOB_ACTIVE');
          await reserve('failed');
          await own()
            .where({ status: 'failed' })
            .update({ status: 'pending', attempts: 0, error: null, run_after: trx.fn.now() });
          await set('running');
          return finish(trx, job.id);
        }
        throw problem('JOB_STATE');
      });
      return view(await find(db, credentials, id));
    },

    // Kembali ke salinan Drive selama isinya masih sama. Salinan Cloud masuk masa tunggu sampah.
    async restore(credentials, id, { limit = 20 } = {}) {
      const userId = sessionUserId(credentials);
      const job = await find(db, credentials, id);
      if (['running', 'paused'].includes(job.status)) throw problem('JOB_ACTIVE');
      const rows = await db(items).where({ job_id: job.id, status: 'done' }).orderBy('id');
      let restored = 0;
      for (const item of rows.slice(0, limit)) {
        const old = await db(locations)
          .whereIn('asset_id', family(db, userId, item.asset_id))
          .where({ provider: 'google_drive', status: 'retired' })
          .orderBy('id');
        const latest = [...new Map(old.map((row) => [row.asset_id, row])).values()];
        for (const source of latest) await media.fetch(source);
        await db.transaction(async (trx) => {
          await lockOwner(trx, userId);
          const current = await trx(locations)
            .whereIn('asset_id', family(trx, userId, item.asset_id))
            .whereIn('status', currentStatuses)
            .forUpdate();
          if (
            current.length !== latest.length ||
            !current.every((row) => latest.some((source) => source.asset_id === row.asset_id))
          )
            throw problem('MEDIA_MISSING');
          const ids = (list) => list.map((row) => row.id);
          await trx(locations)
            .whereIn('id', ids(current))
            .update({ status: 'trashed', trashed_at: trx.fn.now() });
          const count = await trx(locations)
            .whereIn('id', ids(latest))
            .where({ status: 'retired' })
            .update({ status: 'active', verified_at: new Date() });
          if (count !== latest.length) throw problem('MEDIA_MISSING');
          await trx(items).where({ id: item.id }).update({ status: 'restored' });
        });
        restored++;
      }
      return { restored, remaining: rows.length - restored };
    },

    async jobId(credentials, id) {
      return (await find(db, credentials, id)).id;
    },

    // Mengerjakan satu item. false berarti antrean kosong.
    async step() {
      const item = await claim();
      if (!item) return false;
      try {
        await transfer(item);
        metrics.count('job', 'done');
      } catch (error) {
        await fail(item, error);
      }
      return true;
    },

    async recover() {
      const rows = await db(items)
        .whereRaw("jsonb_array_length(objects) > 0 AND updated_at < now() - interval '1 minute'")
        .whereNotIn('status', ['working'])
        .orderBy('updated_at')
        .limit(50);
      for (const row of rows) await clean(row);
      return rows.length;
    },
  };
}
