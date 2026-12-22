import { createMediaHandlers } from './handlers.js';
import { createMediaService } from './service.js';
import { maxBytes, mediaParams, mimeTypes, uploadParams } from './validation.js';

export function mediaRoutes(db, storage, prefix) {
  const handlers = createMediaHandlers(createMediaService(db, storage));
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
  ];
}
