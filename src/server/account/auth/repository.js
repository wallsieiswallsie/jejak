import { randomUUID } from 'node:crypto';
import { ownedRows } from '../ownership.js';

const from = (db, name) => db.withSchema('life_archive').from(name);

export async function registerUser(db, email, passwordHash) {
  const [user] = await from(db, 'users')
    .insert({ public_id: randomUUID(), email, password_hash: passwordHash })
    .onConflict('email')
    .ignore()
    .returning('public_id');
  return user;
}

export function findUser(db, email) {
  return from(db, 'users').where({ email }).first('id', 'public_id', 'password_hash');
}

export async function openSession(db, userId, tokenHash, previousHash, ttl) {
  return db.transaction(async (trx) => {
    const expired = from(trx, 'sessions').where('expires_at', '<=', trx.fn.now());
    if (previousHash) expired.orWhere({ user_id: userId, token_hash: previousHash });
    await expired.delete();
    const [session] = await from(trx, 'sessions')
      .insert({
        public_id: randomUUID(),
        user_id: userId,
        token_hash: tokenHash,
        expires_at: trx.raw("CURRENT_TIMESTAMP + ? * interval '1 millisecond'", [ttl]),
      })
      .returning(['public_id', 'expires_at']);
    return session;
  });
}

export function findSession(db, tokenHash) {
  return from(db, 'sessions')
    .join('users', 'users.id', 'sessions.user_id')
    .where('sessions.token_hash', tokenHash)
    .where('sessions.expires_at', '>', db.fn.now())
    .first(
      'sessions.user_id',
      'users.public_id as user_public_id',
      'sessions.public_id',
      'sessions.expires_at',
    );
}

function activeSessions(db, credentials) {
  return ownedRows(db, 'sessions', credentials).where('expires_at', '>', db.fn.now());
}

export function listSessions(db, credentials) {
  return activeSessions(db, credentials).select('public_id', 'expires_at').orderBy('id');
}

export function deleteSession(db, credentials, sessionId) {
  return activeSessions(db, credentials).where('public_id', sessionId).delete();
}

// Reserve a slot before password hashing, including concurrent requests on other processes.
export async function countAttempt(db, keyHash) {
  const { rows } = await db.raw(
    `
    INSERT INTO life_archive.auth_limits AS limits (key_hash, attempts, expires_at)
    VALUES (?, 1, CURRENT_TIMESTAMP + interval '15 minutes')
    ON CONFLICT (key_hash) DO UPDATE SET
      attempts = CASE WHEN limits.expires_at <= CURRENT_TIMESTAMP THEN 1 ELSE limits.attempts + 1 END,
      expires_at = CASE WHEN limits.expires_at <= CURRENT_TIMESTAMP THEN EXCLUDED.expires_at ELSE limits.expires_at END
    RETURNING attempts, ceil(extract(epoch FROM expires_at - CURRENT_TIMESTAMP))::int AS retry
  `,
    [keyHash],
  );
  return rows[0];
}

export function clearAttempts(db, keyHash) {
  const limits = from(db, 'auth_limits').where('expires_at', '<=', db.fn.now());
  if (keyHash) limits.orWhere('key_hash', keyHash);
  return limits.delete();
}
