import Boom from '@hapi/boom';
import * as repository from './repository.js';

function profile(row) {
  if (!row) throw Boom.unauthorized(null, 'Session');
  return { public_id: row.public_id, display_name: row.display_name };
}

export function createProfileService(db) {
  return {
    async get(credentials) {
      return profile(await repository.findProfile(db, credentials));
    },
    async update(credentials, displayName) {
      return profile(await repository.updateName(db, credentials, displayName));
    },
  };
}
