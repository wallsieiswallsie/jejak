import { createHash } from 'node:crypto';
import Boom from '@hapi/boom';
import { canonicalArchive, migrationSummary } from '../../../model/migration.js';
import { writeCollection } from '../collection.js';
import { sessionUserId } from '../ownership.js';
import { problemCode } from '../storage/errors.js';
import { cleanupImport, imports, planMedia, transferMedia, uploadMedia } from './media.js';
import { emptyAccount, finishImport, insertArchive, receipt } from './repository.js';

export async function migrationStatus(db, credentials) {
  const result = await receipt(db, credentials);
  return {
    available: !result && (await emptyAccount(db, credentials)),
    bookmark: result?.bookmark ?? null,
  };
}

export async function migrateArchive(db, { storage, uploads }, credentials, state, destination) {
  const user_id = sessionUserId(credentials);
  const digest = createHash('sha256').update(canonicalArchive(state)).digest('hex');
  const summary = migrationSummary(state);
  const plans = planMedia(state);
  const previous = await receipt(db, credentials);
  if (previous) return previous.digest === digest ? { summary, repeated: true } : null;
  if (!(await emptyAccount(db, credentials))) return null;
  const target = plans.length ? await uploads.destination(credentials, destination) : null;
  const external = target && ['google_drive', 'gcs'].includes(target.provider);
  // Transfer jarak jauh selesai lebih dulu supaya transaksi arsip tidak menunggu jaringan.
  const transferred =
    external && (await transferMedia(db, uploads, credentials, target, digest, plans));
  const pending_keys = external ? [] : plans.flatMap((p) => p.keys);
  // Only the cleanup intent lives outside the archive transaction. No source
  // content or media bytes are written to the recovery table.
  const [{ id }] = await db(imports).insert({ user_id, pending_keys }).returning('id');
  try {
    return await writeCollection(db, credentials, async (trx) => {
      const intent = await trx(imports).where({ id, user_id }).forUpdate().first('id');
      if (!intent) throw Boom.serverUnavailable();
      const previous = await receipt(trx, credentials);
      if (previous?.digest === digest) {
        await trx(imports).where({ id }).delete();
        return { summary, repeated: true };
      }
      if (previous || !(await emptyAccount(trx, credentials))) {
        await trx(imports).where({ id }).delete();
        return null;
      }
      const assets = transferred || (await uploadMedia(trx, storage, user_id, plans));
      await insertArchive(trx, credentials, state, assets);
      await finishImport(
        trx,
        credentials,
        id,
        digest,
        state,
        summary,
        external ? null : pending_keys.length,
      );
      return { summary, repeated: false };
    });
  } catch (error) {
    try {
      await cleanupImport(db, storage, id);
    } catch {
      /* Recovery will retry, including after an uncertain commit. */
    }
    if (Boom.isBoom(error) || problemCode(error)) throw error;
    throw Boom.serverUnavailable();
  }
}
