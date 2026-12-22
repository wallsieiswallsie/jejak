import { watchPreview } from './watch.js';
import { createServer } from 'node:http';
import { readPort } from './config.cjs';
import { writePreview } from './compile.js';
import { archiveApi } from '../src/server/api.js';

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
let preview = writePreview();
const watcher = watchPreview((html) => {
  preview = html;
  for (const client of clients) client.write('data: reload\n\n');
});

// Never expose the project directory, local configuration or raw sources.
const server = createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  if (db && req.url === '/api/archive') return archiveApi(req, res, db);
  if (req.method === 'GET' && req.url === '/changes') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': ready\n\n');
    clients.add(res);
    res.on('close', () => clients.delete(res));
    return;
  }
  if (['GET', 'HEAD'].includes(req.method) && ['/', '/preview.html'].includes(req.url)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const html = db ? preview.replace('<body>', '<body data-storage="postgres">') : preview;
    res.end(
      req.method === 'HEAD' ? undefined : html.replace('</body>', () => liveReload + '</body>'),
    );
    return;
  }
  res.writeHead(404).end();
});
server.listen(port, '127.0.0.1', () =>
  console.log('JEJAK tersedia di http://127.0.0.1:' + port, db ? '(PostgreSQL)' : '(IndexedDB)'),
);

function shutdown() {
  watcher.close();
  for (const client of clients) client.end();
  server.close(() => db?.destroy());
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
