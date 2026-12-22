import { success } from '../response.js';

export function createMediaHandlers(service) {
  return {
    async upload(request, h) {
      const images = await service.upload(
        request.auth.credentials,
        request.params.kind,
        request.payload,
        request.mime,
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
  };
}
