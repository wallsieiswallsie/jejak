import { success } from '../response.js';
import { uploadDestination, uploadKey } from './validation.js';

export function createMediaHandlers(service) {
  return {
    async upload(request, h) {
      const images = await service.upload(
        request.auth.credentials,
        request.params.kind,
        request.payload,
        request.mime,
        { key: uploadKey(request), destination: uploadDestination(request) },
      );
      return h.response(success(images)).code(201);
    },
    async read(request, h) {
      const { bytes, mime } = await service.read(request.auth.credentials, request.params.id);
      return h
        .response(bytes)
        .type(mime)
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cross-Origin-Resource-Policy', 'same-origin');
    },
    async url(request) {
      return success(await service.url(request.auth.credentials, request.params.id));
    },
    async check(request) {
      return success(await service.check(request.auth.credentials, request.params.id));
    },
  };
}
