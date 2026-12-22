import Boom from '@hapi/boom';

export function sessionUserId(credentials) {
  const userId = credentials?.userId;
  if (!Number.isSafeInteger(userId) || userId <= 0) throw Boom.unauthorized(null, 'Session');
  return userId;
}

// Only pass server-selected table names and credentials from Hapi's session strategy.
export function ownedRows(db, table, credentials) {
  const userId = sessionUserId(credentials);
  return db
    .withSchema('life_archive')
    .from(table)
    .where(table + '.user_id', userId);
}
