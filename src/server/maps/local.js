import { publicMaps } from './config.js';
import { createRouteService, RouteError } from './routes-service.js';

const maxBytes = 2048;

// API peta untuk server lokal (`npm run preview` dan `npm run dev`), hanya di loopback.
export function createMapsApi(config, options) {
  const compute = createRouteService({
    key: publicMaps(config).routes && config.routesKey,
    ...options,
  });
  return async function mapsApi(req, res) {
    const reply = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(body));
    };
    const host = '127.0.0.1:' + req.socket.localPort;
    const foreign = req.headers.origin && req.headers.origin !== 'http://' + host;
    if (req.headers.host !== host || foreign) return reply(403, {});
    if (req.url === '/api/maps') {
      if (req.method !== 'GET') return reply(405, {});
      return reply(200, publicMaps(config));
    }
    if (req.method !== 'POST') return reply(405, {});
    if (
      req.headers['x-jejak'] !== 'archive' ||
      req.headers['content-type']?.split(';')[0] !== 'application/json'
    )
      return reply(403, {});
    try {
      let text = '';
      for await (const chunk of req) {
        text += chunk;
        if (text.length > maxBytes) return reply(413, {});
      }
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        throw new RouteError(400, 'JSON tidak valid.');
      }
      reply(200, { points: await compute(body) });
    } catch (error) {
      if (!(error instanceof RouteError)) return reply(500, {});
      reply(error.status, { message: error.message });
    }
  };
}
export const mapsPaths = ['/api/maps', '/api/maps/route'];
