import { randomBytes } from 'node:crypto';
import { watchPreview } from './watch.js';
import { createServer } from 'node:http';
import { readPort } from './config.cjs';
import { compileWeb } from './web.js';
import { writePreview } from './compile.js';
import { archiveApi } from '../src/server/api.js';
import { mapsConfig, mapsPolicy, withNonce } from '../src/server/maps/config.js';
import { createMapsApi, mapsPaths } from '../src/server/maps/local.js';

const port = readPort();
const db = process.argv.includes('--browser')
  ? null
  : (await import('../src/database/index.js')).default;
if (db) {
  try {
    const archive = await db('jejak.archive').where({ singleton: true }).first('revision');
    if (!archive) throw new Error('Arsip tidak ditemukan.');
  } catch {
    await db.destroy();
    throw new Error('Periksa koneksi PostgreSQL dan jalankan npm run migrate.');
  }
}
const clients = new Set();
const liveReload = `<script>
  const updates = new EventSource('/changes');
  updates.onmessage = () => {
    updates.close();
    location.reload();
  };
</script>`;
const maps = mapsConfig();
const mapsApi = createMapsApi(maps);
// Berkas preview.html tetap mandiri. Halaman dari server memuat juga adapter peta daring.
writePreview();
let page = await compileWeb();
let generation = 0;
const watcher = watchPreview(async () => {
  const id = ++generation;
  const next = await compileWeb();
  if (id !== generation) return;
  page = next;
  for (const client of clients) client.write('data: reload\n\n');
});

// Never expose the project directory, local configuration or raw sources.
const server = createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  if (db && req.url === '/api/archive') return archiveApi(req, res, db);
  if (mapsPaths.includes(req.url)) return mapsApi(req, res);
  if (req.method === 'GET' && req.url === '/changes') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': ready\n\n');
    clients.add(res);
    res.on('close', () => clients.delete(res));
    return;
  }
  if (['GET', 'HEAD'].includes(req.method) && ['/', '/preview.html'].includes(req.url)) {
    let html = db ? page.replace('<body>', '<body data-storage="postgres">') : page;
    html = html.replace('</body>', () => liveReload + '</body>');
    if (maps.browserKey) {
      const nonce = randomBytes(16).toString('base64');
      html = withNonce(html, nonce);
      res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; " + mapsPolicy(nonce));
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : html);
    return;
  }
  res.writeHead(404).end();
});
server.listen(port, '127.0.0.1', () =>
  console.log(
    'JEJAK tersedia di http://127.0.0.1:' + port,
    db ? '(PostgreSQL)' : '(IndexedDB)',
    maps.browserKey ? 'dengan peta Google' : 'tanpa peta Google',
  ),
);

function shutdown() {
  watcher.close();
  for (const client of clients) client.end();
  server.close(() => db?.destroy());
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
