import { createProfileHandlers } from './handlers.js';
import { createProfileService } from './service.js';
import { profileUpdate } from './validation.js';

export function profileRoutes(db, prefix) {
  const handlers = createProfileHandlers(createProfileService(db));
  const path = prefix + '/me';
  return [
    { method: 'GET', path, options: { validate: { query: false } }, handler: handlers.get },
    {
      method: 'PATCH',
      path,
      options: {
        payload: { maxBytes: 4096 },
        validate: { query: false, payload: profileUpdate },
      },
      handler: handlers.update,
    },
  ];
}
