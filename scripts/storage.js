import { parseArgs } from 'node:util';
import './config.cjs';
import { createStorages } from '../src/server/account/media/storage/index.js';
import { storageConfig } from '../src/server/account/storage/config.js';
import {
  deriveMissing,
  identifyLegacy,
  reconcileCloud,
} from '../src/server/account/storage/maintenance.js';
import { createPlatform } from '../src/server/account/storage/platform.js';
import { createWorker } from '../src/server/account/storage/worker.js';

const help = `Perintah penyimpanan JEJAK. Tanpa --apply, semuanya hanya menghitung.

  identify --provider local|s3 [--apply]    Mencatat letak media lama di provider yang kamu sebut
  derive --limit 50 [--user ID] [--apply]   Membuat pratinjau foto lama
  usage [--apply]                           Mencocokkan bucket Cloud, --apply menghapus objek yatim
  purge [--apply]                           Menghapus isi sampah yang melewati masa tunggu
  billing                                   Memeriksa ulang status pembayaran di Midtrans
  worker                                    Menjalankan pemindahan dan tugas berkala
`;

const commands = {
  async identify({ db, providers }, { provider, apply }) {
    if (!['local', 's3'].includes(provider)) throw new Error('Sebut --provider local atau s3.');
    return identifyLegacy(db, providers, { provider, apply });
  },
  async derive({ db, library }, { limit, user, apply }) {
    const count = Number(limit ?? 50);
    if (!Number.isSafeInteger(count) || count < 1 || count > 5000)
      throw new Error('--limit harus 1 sampai 5000.');
    return deriveMissing(db, library, { limit: count, user, apply });
  },
  usage: ({ db, providers }, { apply }) => reconcileCloud(db, providers, { applyOrphans: apply }),
  purge: ({ library, config }, { apply }) => library.purge(config.trashDays, { apply }),
  billing: ({ billing }) => billing.reconcile(),
  async worker(platform) {
    const worker = createWorker(platform, { log: (message) => console.log(message) });
    worker.start();
    console.log('Worker penyimpanan berjalan.');
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
    await worker.stop();
    return null;
  },
};

let db;
let stores;
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      apply: { type: 'boolean', default: false },
      provider: { type: 'string' },
      limit: { type: 'string' },
      user: { type: 'string' },
    },
  });
  const command = commands[positionals[0]];
  if (!command || positionals.length !== 1) {
    console.log(help);
    process.exitCode = positionals.length ? 1 : 0;
  } else {
    stores = createStorages();
    ({ default: db } = await import('../src/database/index.js'));
    const platform = createPlatform(db, {
      storage: stores.main,
      others: stores.others,
      config: storageConfig(process.env),
      origin: process.env.JEJAK_API_ORIGIN,
    });
    const result = await command(platform, values);
    if (result) {
      console.log(values.apply ? 'Diterapkan:' : 'Simulasi atau pemeriksaan:');
      console.log(JSON.stringify(result, null, 2));
    }
  }
} catch (error) {
  // Detail koneksi dapat memuat alamat database, jadi hanya pesan pemeriksaan sendiri yang tampil.
  const safe = !error.code && /^(Sebut|--limit|Isi|Periksa|Konfigurasi|JEJAK_)/.test(error.message);
  console.error(
    safe ? error.message : 'Perintah berhenti. Periksa argumen, database, dan konfigurasi.',
  );
  process.exitCode = 1;
} finally {
  for (const store of stores ? [stores.main, ...Object.values(stores.others)] : []) store.close?.();
  await db?.destroy();
}
