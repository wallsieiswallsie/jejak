import { createHealthHandlers } from './handlers.js';
import { createHealthService } from './service.js';
import { validateProbe } from './validation.js';

export function healthRoutes(db, prefix) {
  const handlers = createHealthHandlers(createHealthService(db));
  return [
    {
      method: 'GET',
      path: prefix + '/health',
      options: { auth: false, validate: validateProbe },
      handler: handlers.health,
    },
    {
      method: 'GET',
      path: prefix + '/ready',
      options: { auth: false, validate: validateProbe, timeout: { server: 6000 } },
      handler: handlers.ready,
    },
  ];
}
