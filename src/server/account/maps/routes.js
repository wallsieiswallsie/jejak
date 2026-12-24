import Boom from '@hapi/boom';
import { publicMaps } from '../../maps/config.js';
import { createRouteService, RouteError } from '../../maps/routes-service.js';
import { success } from '../response.js';

// Hanya sesi masuk yang dapat membaca konfigurasi peta dan meminta perkiraan rute.
export function mapsRoutes(config, prefix, options) {
  const path = prefix + '/maps';
  const compute = createRouteService({
    key: publicMaps(config).routes && config.routesKey,
    ...options,
  });
  return [
    {
      method: 'GET',
      path,
      options: { validate: { query: false } },
      handler: () => success(publicMaps(config)),
    },
    {
      method: 'POST',
      path: path + '/route',
      options: { payload: { maxBytes: 2048 }, validate: { query: false } },
      handler: async (request) => {
        try {
          return success({
            points: await compute(request.payload, String(request.auth.credentials.userId)),
          });
        } catch (error) {
          if (!(error instanceof RouteError)) throw error;
          throw new Boom.Boom(error.message, { statusCode: error.status });
        }
      },
    },
  ];
}
