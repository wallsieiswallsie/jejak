import Boom from '@hapi/boom';
import { sessionTtl } from './service.js';

export const cookieName = 'jejak_session';

export function installAuth(server, service, prefix, origin) {
  const secure = Boolean(origin) || ['production', 'docker'].includes(process.env.NODE_ENV);
  if (origin && (new URL(origin).origin !== origin || !origin.startsWith('https://'))) {
    throw new Error('JEJAK_API_ORIGIN harus berupa origin HTTPS.');
  }
  server.state(cookieName, {
    encoding: 'none',
    ttl: sessionTtl,
    path: prefix,
    isHttpOnly: true,
    isSecure: secure,
    isSameSite: 'Strict',
  });
  server.auth.scheme('session', () => ({
    async authenticate(request, h) {
      const credentials = await service.authenticate(request.state[cookieName]);
      // A cookie can change in another tab between any two requests.
      const expected = request.headers['x-jejak-session'];
      if (expected !== undefined && expected !== credentials.sessionId)
        throw Boom.unauthorized(null, 'Session');
      return h.authenticated({ credentials });
    },
  }));
  server.auth.strategy('session', 'session');
  server.auth.default('session');

  // Browser requests must be same-origin. The custom header forces a CORS preflight.
  server.ext('onPreAuth', (request, h) => {
    const reading = ['get', 'head', 'options'].includes(request.method);
    if (reading && request.route.settings.auth === false) return h.continue;
    // Hanya rute webhook yang memeriksa tanda tangannya sendiri. Rute lain tetap wajib same-origin.
    if (request.route.settings.app?.webhook) return h.continue;
    const { headers } = request;
    const { host, port } = server.info;
    const expected = new URL(origin || (secure ? 'https://' : 'http://') + host + ':' + port);
    if (
      headers.host !== expected.host ||
      (headers.origin !== undefined && headers.origin !== expected.origin) ||
      (!reading &&
        headers['sec-fetch-site'] !== undefined &&
        headers['sec-fetch-site'] !== 'same-origin') ||
      (!reading && headers['x-jejak'] !== 'account')
    ) {
      throw Boom.forbidden();
    }
    return h.continue;
  });
}
