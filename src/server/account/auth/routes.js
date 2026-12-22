import { createAuthHandlers } from './handlers.js';
import { credentials, sessionParams } from './validation.js';

export function authRoutes(service, prefix) {
  const handlers = createAuthHandlers(service);
  const path = prefix + '/auth';
  const publicPost = {
    auth: false,
    payload: { maxBytes: 4096 },
    validate: { query: false, payload: credentials },
  };
  const get = { validate: { query: false } };
  return [
    { method: 'POST', path: path + '/register', options: publicPost, handler: handlers.register },
    { method: 'POST', path: path + '/login', options: publicPost, handler: handlers.login },
    { method: 'GET', path: path + '/session', options: get, handler: handlers.session },
    { method: 'GET', path: path + '/sessions', options: get, handler: handlers.sessions },
    {
      method: 'POST',
      path: path + '/logout',
      options: { validate: { query: false, payload: false } },
      handler: handlers.revoke,
    },
    {
      method: 'DELETE',
      path: path + '/sessions/{id}',
      options: { validate: { query: false, payload: false, params: sessionParams } },
      handler: handlers.revoke,
    },
  ];
}
