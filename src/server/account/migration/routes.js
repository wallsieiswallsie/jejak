import Boom from '@hapi/boom';
import { migrationLimit } from '../../../model/migration.js';
import { success } from '../response.js';
import { migrateArchive, migrationStatus } from './service.js';
import { migrationInput } from './validation.js';

export function migrationRoutes(db, storage, prefix) {
  const path = prefix + '/migration';
  let active = 0;
  return [
    {
      method: 'GET',
      path,
      options: { validate: { query: false } },
      handler: async (request) => success(await migrationStatus(db, request.auth.credentials)),
    },
    {
      method: 'POST',
      path,
      options: {
        payload: { maxBytes: migrationLimit, timeout: 120000 },
        validate: { query: false, payload: migrationInput },
      },
      async handler(request) {
        const credentials = request.auth.credentials;
        if (request.headers['x-jejak-session'] !== credentials.sessionId)
          throw Boom.unauthorized(null, 'Session');
        if (active >= 2) throw Boom.serverUnavailable();
        active++;
        try {
          const result = await migrateArchive(db, storage, credentials, request.payload);
          if (!result) throw Boom.conflict();
          return success(result);
        } finally {
          active--;
        }
      },
    },
  ];
}
