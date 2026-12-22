import Boom from '@hapi/boom';
import { success } from '../response.js';

export function createHealthHandlers(service) {
  return {
    health() {
      return success({ status: 'ok' });
    },
    async ready() {
      if (!(await service.isReady())) throw Boom.serverUnavailable();
      return success({ status: 'ready' });
    },
  };
}
