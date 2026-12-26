import { createMediaHandlers } from './handlers.js';
import { maxBytes, mediaParams, mimeTypes, uploadParams } from './validation.js';

export function mediaRoutes(service, prefix) {
  const handlers = createMediaHandlers(service);
  return [
    {
      method: 'POST',
      path: prefix + '/media/{kind}',
      options: {
        payload: { parse: false, output: 'data', allow: mimeTypes, maxBytes },
        validate: { query: false, params: uploadParams },
      },
      handler: handlers.upload,
    },
    {
      method: 'GET',
      path: prefix + '/media/{id}',
      options: { validate: { query: false, params: mediaParams } },
      handler: handlers.read,
    },
    {
      method: 'POST',
      path: prefix + '/media/{id}/url',
      options: { validate: { query: false, params: mediaParams, payload: false } },
      handler: handlers.url,
    },
    {
      method: 'POST',
      path: prefix + '/media/{id}/check',
      options: { validate: { query: false, params: mediaParams, payload: false } },
      handler: handlers.check,
    },
  ];
}
