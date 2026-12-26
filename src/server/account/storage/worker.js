import { recoverImports } from '../migration/media.js';

// Tugas berkala. Semua tugas aman dijalankan bersamaan oleh beberapa proses.
export function createWorker(platform, { log = () => {} } = {}) {
  const { db, storage, config, jobs, uploads, library, billing, metrics } = platform;
  const minute = 60000;
  const tasks = [
    { every: minute, run: () => recoverImports(db, storage) },
    { every: minute, run: () => uploads.recover() },
    { every: minute, run: () => jobs.recover() },
    { every: 5 * minute, run: () => billing.reconcile() },
    { every: 60 * minute, run: () => library.purge(config.trashDays, { apply: true }) },
  ];
  let timers = [];
  let stopped = false;
  const running = new Set();

  function track(work) {
    const promise = work()
      .catch(() => log('Tugas penyimpanan tertunda.'))
      .finally(() => running.delete(promise));
    running.add(promise);
    return promise;
  }

  async function drain() {
    while (!stopped && (await jobs.step()));
  }

  return {
    start() {
      const schedule = (work, every) => {
        let current;
        const tick = () => (current ??= track(work).finally(() => (current = null)));
        tick();
        timers.push(setInterval(tick, every).unref());
      };
      for (const { run, every } of tasks) schedule(run, every);
      // Dua antrean transfer cukup untuk memakai jaringan tanpa menahan unggahan biasa.
      for (let i = 0; i < 2; i++) schedule(drain, 3000);
      schedule(async () => {
        const rows = metrics.drain();
        if (rows.length) log('metrik ' + JSON.stringify(rows));
      }, 5 * minute);
    },
    async stop() {
      stopped = true;
      timers.forEach(clearInterval);
      timers = [];
      await Promise.allSettled(running);
    },
  };
}
