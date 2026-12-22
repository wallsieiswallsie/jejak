import { sessionUserId } from '../ownership.js';

const columns = ['public_id', 'display_name'];

function currentUser(db, credentials) {
  const id = sessionUserId(credentials);
  return db.withSchema('life_archive').from('users').where({ id });
}

export function findProfile(db, credentials) {
  return currentUser(db, credentials).first(...columns);
}

export async function updateName(db, credentials, displayName) {
  const [row] = await currentUser(db, credentials)
    .update({ display_name: displayName })
    .returning(columns);
  return row;
}
