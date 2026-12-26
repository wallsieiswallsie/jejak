import { randomBytes } from 'node:crypto';
import Hapi from '@hapi/hapi';
import { albumRoutes } from './albums/routes.js';
import { billingRoutes } from './billing/routes.js';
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
import { createStorages } from './media/storage/index.js';
import { storageConfig } from './storage/config.js';
import { createPlatform } from './storage/platform.js';
import { storageRoutes } from './storage/routes.js';
import { createWorker } from './storage/worker.js';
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
  // Tes memberi penyimpanan sendiri dan tidak pernah membaca kredensial layanan dari lingkungan.
  config = storageConfig(storage ? {} : process.env),
  overrides,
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
  // Pembacaan langsung memakai alamat sementara, jadi hanya host GCS yang ditambahkan.
  const cloudReads = config.gcs?.signedReads ? ' https://storage.googleapis.com' : '';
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
            .header(
              'Content-Security-Policy',
              base + "connect-src 'self'" + cloudReads + '; img-src data: blob:',
            );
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
  const stores = storage ? { main: storage, others: {} } : createStorages();
  const mediaStorage = stores.main;
  if (!storage)
    server.ext('onPostStop', () => {
      for (const store of [mediaStorage, ...Object.values(stores.others)]) store.close?.();
    });
  const platform = createPlatform(db, {
    storage: mediaStorage,
    others: stores.others,
    config,
    origin,
    overrides,
  });
  server.route(mediaRoutes(platform.media, prefix));
  server.route(migrationRoutes(db, platform, prefix));
  server.route(storageRoutes(platform.service, platform.connections, platform.jobs, prefix));
  server.route(billingRoutes(platform.billing, prefix));
  server.app.platform = platform;
  if (config.inlineWorker) {
    const worker = createWorker(platform, { log: (message) => server.log(['storage'], message) });
    server.ext('onPostStart', () => worker.start());
    server.ext('onPreStop', () => worker.stop());
  }
  return server;
}
