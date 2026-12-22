import { createHash, randomBytes } from 'node:crypto';
import Boom from '@hapi/boom';
import argon2 from 'argon2';
import * as repository from './repository.js';

export const sessionTtl = 24 * 60 * 60 * 1000;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const hashPassword = (password) =>
  argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

function tokenHash(token) {
  if (typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token)) return digest(token);
}

async function limit(db, key, max) {
  const { attempts, retry } = await repository.countAttempt(db, key);
  if (attempts > max) {
    const error = Boom.tooManyRequests();
    error.output.headers['Retry-After'] = String(retry);
    throw error;
  }
}

export function createAuthService(db) {
  return {
    async register({ email, password }, ip) {
      await limit(db, digest('register:' + ip), 20);
      await repository.clearAttempts(db);
      const user = await repository.registerUser(db, email, await hashPassword(password));
      if (!user) throw Boom.conflict(null, 'EMAIL_UNAVAILABLE');
      return { userId: user.public_id };
    },

    async login({ email, password }, ip, previous) {
      const emailKey = digest('email:' + email);
      await limit(db, digest('login:' + ip), 60);
      await repository.clearAttempts(db);
      await limit(db, emailKey, 5);
      const user = await repository.findUser(db, email);
      // Perform the same expensive work for an unknown address.
      if (!user) await hashPassword(password);
      if (!user || !(await argon2.verify(user.password_hash, password))) {
        throw Boom.unauthorized(null, 'Session');
      }
      await repository.clearAttempts(db, emailKey);
      const token = randomBytes(32).toString('base64url');
      const session = await repository.openSession(
        db,
        user.id,
        digest(token),
        tokenHash(previous),
        sessionTtl,
      );
      return {
        token,
        data: {
          userId: user.public_id,
          sessionId: session.public_id,
          expiresAt: session.expires_at,
        },
      };
    },

    async authenticate(token) {
      const hash = tokenHash(token);
      const session = hash && (await repository.findSession(db, hash));
      if (!session) throw Boom.unauthorized(null, 'Session');
      return {
        userId: session.user_id,
        userPublicId: session.user_public_id,
        sessionId: session.public_id,
        expiresAt: session.expires_at,
      };
    },

    async sessions(credentials) {
      const rows = await repository.listSessions(db, credentials);
      return rows.map((row) => ({ sessionId: row.public_id, expiresAt: row.expires_at }));
    },

    async revoke(credentials, sessionId) {
      if (!(await repository.deleteSession(db, credentials, sessionId))) throw Boom.notFound();
    },
  };
}
