import { success } from '../response.js';

export function createPhotoHandlers(service) {
  return {
    async list(request) {
      return success(await service.list(request.auth.credentials, request.query));
    },
    async get(request) {
      return success(await service.get(request.auth.credentials, request.params.id));
    },
    async remove(request) {
      return success(await service.remove(request.auth.credentials, request.params.id));
    },
    async create(request, h) {
      const data = await service.create(request.auth.credentials, request.payload);
      return h.response(success(data)).code(201);
    },
    async update(request) {
      return success(
        await service.update(request.auth.credentials, request.params.id, request.payload),
      );
    },
    async move(request) {
      return success(await service.move(request.auth.credentials, request.payload));
    },
    async installDemo(request) {
      return success(await service.installDemo(request.auth.credentials));
    },
    async timeline(request) {
      return success(await service.timeline(request.auth.credentials, request.query));
    },
  };
}
