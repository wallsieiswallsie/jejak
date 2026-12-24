import { success } from '../response.js';
import { createJourneyService } from './service.js';
import { journeyUpdate } from './validation.js';

export const journeyPayload = 4 * 1024 * 1024;

// Terpisah dari GET /timeline, yang tetap berarti foto per bulan.
export function journeyRoutes(db, prefix) {
  const service = createJourneyService(db);
  const path = prefix + '/journey';
  return [
    {
      method: 'GET',
      path,
      options: { validate: { query: false } },
      handler: async (request) => success(await service.read(request.auth.credentials)),
    },
    {
      method: 'PATCH',
      path,
      options: {
        payload: { maxBytes: journeyPayload },
        validate: { query: false, payload: journeyUpdate },
      },
      handler: async (request) =>
        success(await service.update(request.auth.credentials, request.payload)),
    },
  ];
}
