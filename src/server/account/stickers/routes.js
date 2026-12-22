import { idParams, revisionOnly } from '../collection-validation.js';
import { createStickerHandlers } from './handlers.js';
import { createStickerService } from './service.js';
import { stickerCreate, stickerUpdate } from './validation.js';

export function stickerRoutes(db, prefix) {
  const handlers = createStickerHandlers(createStickerService(db));
  const path = prefix + '/stickers';
  const detail = path + '/{id}';
  const item = { query: false, params: idParams };
  return [
    { method: 'GET', path, options: { validate: { query: false } }, handler: handlers.list },
    {
      method: 'POST',
      path,
      options: { validate: { query: false, payload: stickerCreate } },
      handler: handlers.create,
    },
    { method: 'GET', path: detail, options: { validate: item }, handler: handlers.get },
    {
      method: 'PATCH',
      path: detail,
      options: { validate: { ...item, payload: stickerUpdate } },
      handler: handlers.update,
    },
    {
      method: 'DELETE',
      path: detail,
      options: { validate: { ...item, payload: revisionOnly } },
      handler: handlers.remove,
    },
  ];
}
