import { success } from '../response.js';
import { cookieName } from './strategy.js';

export function createAuthHandlers(service) {
  async function revoke(request, h) {
    const { credentials } = request.auth;
    const sessionId = request.params.id ?? credentials.sessionId;
    await service.revoke(credentials, sessionId);
    if (sessionId === credentials.sessionId) h.unstate(cookieName);
    return success({ revoked: true });
  }

  return {
    async register(request, h) {
      const data = await service.register(request.payload, request.info.remoteAddress);
      return h.response(success(data)).code(201);
    },
    async login(request, h) {
      const { token, data } = await service.login(
        request.payload,
        request.info.remoteAddress,
        request.state[cookieName],
      );
      h.state(cookieName, token);
      return success(data);
    },
    session(request) {
      const { userPublicId, sessionId, expiresAt } = request.auth.credentials;
      return success({ userId: userPublicId, sessionId, expiresAt });
    },
    async sessions(request) {
      return success(await service.sessions(request.auth.credentials));
    },
    revoke,
  };
}
