import { registered, tryLock } from './repository.js';
import { managedKey } from './storage/keys.js';

const grace = 24 * 60 * 60 * 1000;

export async function checkOrphan(db, storage, key, apply) {
  if (!managedKey(key)) return false;
  return db.transaction(
    async (trx) => {
      if (!(await tryLock(trx, key)) || (await registered(trx, key))) return false;
      if (apply) await storage.remove(key);
      return true;
    },
    { isolationLevel: 'read committed' },
  );
}

export async function cleanupOrphans(db, storage, { apply = false } = {}) {
  const cutoff = Date.now() - grace;
  let count = 0;
  for await (const { key, modified } of storage.list()) {
    if (!(modified instanceof Date && modified.getTime() < cutoff)) continue;
    if (await checkOrphan(db, storage, key, apply)) count++;
  }
  return count;
}
