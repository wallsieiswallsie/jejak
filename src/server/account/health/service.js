import { checkDatabase } from './repository.js';

export function createHealthService(db) {
  let pending;
  return {
    async isReady() {
      // Concurrent probes share one check, even while waiting for a pool connection.
      pending ??= checkDatabase(db);
      try {
        await pending;
        return true;
      } catch {
        return false;
      } finally {
        pending = undefined;
      }
    },
  };
}
