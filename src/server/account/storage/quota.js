import { entitlement } from '../billing/periods.js';
import { problem } from './errors.js';

// Baris dengan status ini masih menunjuk objek yang dipakai arsip.
export const currentStatuses = ['active', 'changed', 'missing'];

// PostgreSQL mengirim BIGINT sebagai teks. Tolak nilai yang tidak dapat diwakili dengan tepat.
export function bytes(value) {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n)) throw new Error('Jumlah byte melampaui batas aman.');
  return n;
}

export function lockOwner(trx, userId) {
  return trx('life_archive.users').where({ id: userId }).forNoKeyUpdate().first('id');
}

export function createQuota({ graceDays, now = () => new Date() }) {
  async function rights(db, userId) {
    const periods = await db('life_archive.user_subscriptions').where({ user_id: userId });
    return entitlement(periods, now(), graceDays);
  }

  async function usage(db, userId) {
    const { rows } = await db.raw(
      `SELECT
        (SELECT coalesce(sum(byte_size), 0) FROM life_archive.media_locations
          WHERE user_id = :userId AND provider = 'gcs' AND status = ANY(:statuses)) AS used,
        (SELECT count(*) FROM life_archive.media_locations
          WHERE user_id = :userId AND provider = 'gcs' AND status = ANY(:statuses)) AS objects,
        (SELECT coalesce(sum(reserved_bytes), 0) FROM life_archive.upload_operations
          WHERE user_id = :userId AND provider = 'gcs' AND status = 'pending' AND expires_at > now())
        + (SELECT coalesce(sum(i.byte_size), 0) FROM life_archive.media_job_items i
            JOIN life_archive.media_jobs j ON j.id = i.job_id
            WHERE i.user_id = :userId AND (j.status = 'running' AND i.status = 'pending'
              OR j.status IN ('running', 'paused') AND i.status = 'working'))
        AS reserved`,
      { userId, statuses: currentStatuses },
    );
    const [row] = rows;
    return {
      used: bytes(row.used),
      objects: Number(row.objects),
      reserved: bytes(row.reserved),
    };
  }

  return {
    rights,
    usage,
    // Panggil di dalam transaksi yang sudah mengunci baris pemilik dengan lockOwner.
    async require(trx, userId, size) {
      const allowed = await rights(trx, userId);
      if (allowed.state !== 'active') throw problem('CLOUD_PLAN_REQUIRED');
      const { used, reserved } = await usage(trx, userId);
      if (used + reserved + size > allowed.cloudBytes) throw problem('CLOUD_QUOTA');
    },
    async requireReadable(db, userId) {
      if ((await rights(db, userId)).state === 'suspended') throw problem('CLOUD_SUSPENDED');
    },
  };
}
