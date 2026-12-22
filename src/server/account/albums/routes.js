import { idParams } from '../collection-validation.js';
import { createAlbumHandlers } from './handlers.js';
import { createAlbumService } from './service.js';
import { albumQuery, albumCreate, albumUpdate } from './validation.js';

export function albumRoutes(db, prefix) {
  const handlers = createAlbumHandlers(createAlbumService(db));
  const path = prefix + '/albums';
  const detail = path + '/{id}';
  const item = { query: false, params: idParams };
  const payload = { maxBytes: 4096 };
  return [
    { method: 'GET', path, options: { validate: { query: albumQuery } }, handler: handlers.list },
    { method: 'GET', path: detail, options: { validate: item }, handler: handlers.get },
    {
      method: 'POST',
      path,
      options: { payload, validate: { query: false, payload: albumCreate } },
      handler: handlers.create,
    },
    {
      method: 'PATCH',
      path: detail,
      options: { payload, validate: { ...item, payload: albumUpdate } },
      handler: handlers.update,
    },
    {
      method: 'DELETE',
      path: detail,
      options: { validate: { ...item, payload: false } },
      handler: handlers.remove,
    },
  ];
}
