import { readArchive, writeArchive } from './archive.js';

// Koleksi yang boleh dilewati klien bila tidak berubah sejak revisi terakhir.
const reusable = ['albums', 'photos', 'stickers', 'places', 'visits', 'tracks'];
const maxBytes = 64 * 1024 * 1024;

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) return;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function archiveApi(req, res, db) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const host = req.socket.localPort === 80 ? '127.0.0.1' : '127.0.0.1:' + req.socket.localPort;
  if (
    req.headers.host !== host ||
    req.headers['x-jejak'] !== 'archive' ||
    (req.headers.origin && req.headers.origin !== 'http://' + host)
  ) {
    return res.writeHead(403).end();
  }
  try {
    if (req.method === 'GET') return res.end(JSON.stringify(await readArchive(db)));
    if (req.method !== 'PUT') return res.writeHead(405, { Allow: 'GET, PUT' }).end();
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return res.writeHead(415).end();
    }
    if (Number(req.headers['content-length']) > maxBytes) return res.writeHead(413).end();
    const body = await readBody(req);
    if (body === undefined) return res.writeHead(413).end();
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0 || body.revision >= 2147483647) {
      return res.writeHead(400).end();
    }
    if (body.reuse !== undefined) {
      if (
        !Array.isArray(body.reuse) ||
        !body.state ||
        !body.revision ||
        body.reuse.some((key) => !reusable.includes(key) || Object.hasOwn(body.state, key))
      )
        return res.writeHead(400).end();
      if (body.reuse.length) {
        // writeArchive checks this same revision atomically before committing.
        const current = await readArchive(db);
        if (current.revision !== body.revision) return res.writeHead(409).end();
        for (const key of body.reuse) body.state[key] = current.state[key];
      }
    }
    const revision = await writeArchive(db, body.revision, body.state);
    if (revision === null) return res.writeHead(409).end();
    res.end(JSON.stringify({ revision }));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return res.writeHead(400).end();
    res.writeHead(503).end();
  }
}
