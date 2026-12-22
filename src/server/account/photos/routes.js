import { idParams } from '../collection-validation.js';
import { createPhotoHandlers } from './handlers.js';
import { createPhotoService } from './service.js';
import { photoQuery, photoCreate, photoUpdate, photoMove, timelineQuery } from './validation.js';

export function photoRoutes(db, prefix) {
  const handlers = createPhotoHandlers(createPhotoService(db));
  const path = prefix + '/photos';
  const detail = path + '/{id}';
  const item = { query: false, params: idParams };
  const payload = { maxBytes: 4096 };
  return [
    { method: 'GET', path, options: { validate: { query: photoQuery } }, handler: handlers.list },
    { method: 'GET', path: detail, options: { validate: item }, handler: handlers.get },
    {
      method: 'DELETE',
      path: detail,
      options: { validate: { ...item, payload: false } },
      handler: handlers.remove,
    },
    {
      method: 'POST',
      path,
      options: { payload, validate: { query: false, payload: photoCreate } },
      handler: handlers.create,
    },
    {
      method: 'PATCH',
      path: detail,
      options: { payload, validate: { ...item, payload: photoUpdate } },
      handler: handlers.update,
    },
    {
      method: 'PATCH',
      path,
      options: { validate: { query: false, payload: photoMove } },
      handler: handlers.move,
    },
    {
      method: 'POST',
      path: path + '/demo',
      options: { validate: { query: false, payload: false } },
      handler: handlers.installDemo,
    },
    {
      method: 'GET',
      path: prefix + '/timeline',
      options: { validate: { query: timelineQuery } },
      handler: handlers.timeline,
    },
  ];
}
