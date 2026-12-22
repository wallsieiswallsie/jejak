import { success } from '../response.js';

export function createProfileHandlers(service) {
  return {
    async get(request) {
      return success(await service.get(request.auth.credentials));
    },
    async update(request) {
      return success(await service.update(request.auth.credentials, request.payload.display_name));
    },
  };
}
