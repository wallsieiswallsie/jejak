import { readPort } from './config.cjs';
import { startApi } from '../src/server/account/start.js';
import { compileWeb } from './web.js';

try {
  const port = readPort('JEJAK_API_PORT', 4174);
  const html = await compileWeb({ account: true });
  const { default: db } = await import('../src/database/index.js');
  const { server, stop } = await startApi({ db, port, html });
  const shutdown = () =>
    stop().catch(() => {
      console.error('API akun gagal berhenti dengan bersih.');
      process.exitCode = 1;
    });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  console.log('JEJAK mode akun tersedia di ' + server.info.uri);
} catch {
  console.error(
    'API akun gagal dimulai. Periksa port, origin, database dan konfigurasi media di Node.',
  );
  process.exitCode = 1;
}
