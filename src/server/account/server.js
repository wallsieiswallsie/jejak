import { randomBytes } from 'node:crypto';
import Hapi from '@hapi/hapi';
import { albumRoutes } from './albums/routes.js';
import { authRoutes } from './auth/routes.js';
import { createAuthService } from './auth/service.js';
import { installAuth } from './auth/strategy.js';
import { healthRoutes } from './health/routes.js';
import { journalRoutes } from './journals/routes.js';
import { journeyRoutes } from './journey/routes.js';
import { stickerRoutes } from './stickers/routes.js';
import { mapsConfig, mapsPolicy, withNonce } from '../maps/config.js';
import { mapsRoutes } from './maps/routes.js';
import { mediaRoutes } from './media/routes.js';
import { migrationRoutes } from './migration/routes.js';
import { recoverImports } from './migration/media.js';
import { createStorage } from './media/storage/index.js';
import { profileRoutes } from './profile/routes.js';
import { photoRoutes } from './photos/routes.js';
import { formatResponse } from './response.js';

export function createServer({
  db,
  port = 0,
  origin = process.env.JEJAK_API_ORIGIN,
  storage,
  html,
  maps = mapsConfig(),
}) {
  const server = Hapi.server({
    host: '127.0.0.1',
    port,
    debug: false,
    routes: {
      payload: { allow: 'application/json', maxBytes: 1024 * 1024 },
    },
  });

  server.ext('onPreResponse', formatResponse);
  const prefix = '/api/v1';
  const auth = createAuthService(db);
  installAuth(server, auth, prefix, origin);
  if (html)
    server.route({
      method: 'GET',
      path: '/',
      options: { auth: false, validate: { query: false } },
      handler(_, h) {
        const base = "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; ";
        // Tanpa kunci peta, kebijakan tetap menutup semua asal luar.
        if (!maps.browserKey)
          return h
            .response(html)
            .type('text/html')
            .header('Content-Security-Policy', base + "connect-src 'self'; img-src data: blob:");
        const nonce = randomBytes(16).toString('base64');
        return h
          .response(withNonce(html, nonce))
          .type('text/html')
          .header('Content-Security-Policy', base + mapsPolicy(nonce));
      },
    });
  server.route(healthRoutes(db, prefix));
  server.route(authRoutes(auth, prefix));
  server.route(profileRoutes(db, prefix));
  server.route(albumRoutes(db, prefix));
  server.route(photoRoutes(db, prefix));
  server.route(journalRoutes(db, prefix));
  server.route(stickerRoutes(db, prefix));
  server.route(journeyRoutes(db, prefix));
  server.route(mapsRoutes(maps, prefix));
  const mediaStorage = storage ?? createStorage();
  if (!storage) server.ext('onPostStop', () => mediaStorage.close?.());
  server.route(mediaRoutes(db, mediaStorage, prefix));
  server.route(migrationRoutes(db, mediaStorage, prefix));
  let cleanup, running;
  server.ext('onPostStart', () => {
    function recover() {
      running ??= recoverImports(db, mediaStorage)
        .catch(() => server.log(['error'], 'Pembersihan migrasi tertunda.'))
        .finally(() => {
          running = null;
        });
    }
    recover();
    cleanup = setInterval(recover, 60000);
    cleanup.unref();
  });
  server.ext('onPreStop', async () => {
    clearInterval(cleanup);
    await running;
  });
  return server;
}
