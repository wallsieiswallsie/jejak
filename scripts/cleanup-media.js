import './config.cjs';
import { cleanupOrphans } from '../src/server/account/media/cleanup.js';
import { createStorage } from '../src/server/account/media/storage/index.js';

let db;
let storage;
try {
  const args = process.argv.slice(2);
  const apply = args.length === 1 && args[0] === '--apply';
  if (args.length && !apply) throw new Error();
  storage = createStorage();
  ({ default: db } = await import('../src/database/index.js'));
  const count = await cleanupOrphans(db, storage, { apply });
  console.log(apply ? 'Objek yatim dihapus:' : 'Kandidat objek yatim (simulasi):', count);
} catch {
  console.error('Pemeriksaan media terhenti. Periksa argumen, database dan penyimpanan.');
  process.exitCode = 1;
} finally {
  storage?.close?.();
  await db?.destroy();
}
