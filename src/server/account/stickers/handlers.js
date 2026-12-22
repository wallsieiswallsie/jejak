import { success } from '../response.js';

export function createStickerHandlers(service) {
  return {
    async list(request) {
      return success(await service.list(request.auth.credentials));
    },
    async get(request) {
      return success(await service.get(request.auth.credentials, request.params.id));
    },
    async create(request, h) {
      return h
        .response(success(await service.create(request.auth.credentials, request.payload)))
        .code(201);
    },
    async update(request) {
      return success(
        await service.update(request.auth.credentials, request.params.id, request.payload),
      );
    },
    async remove(request) {
      return success(
        await service.remove(request.auth.credentials, request.params.id, request.payload),
      );
    },
  };
}
