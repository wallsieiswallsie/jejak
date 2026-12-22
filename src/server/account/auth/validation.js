import Boom from '@hapi/boom';
import isEmail from 'validator/lib/isEmail.js';
import isUUID from 'validator/lib/isUUID.js';

export function credentials(payload) {
  if (
    !payload ||
    Object.keys(payload).length !== 2 ||
    typeof payload.email !== 'string' ||
    typeof payload.password !== 'string'
  ) {
    throw Boom.badRequest();
  }
  const email = payload.email.trim();
  const { password } = payload;
  const length = [...password].length;
  if (
    !isEmail(email, { allow_utf8_local_part: false }) ||
    /[^\x21-\x7e]/.test(email) ||
    !password.isWellFormed() ||
    !password.trim() ||
    length < 15 ||
    length > 128
  ) {
    throw Boom.badRequest();
  }
  return { email: email.toLowerCase(), password };
}

export function sessionParams(params) {
  if (!isUUID(params.id, '4')) throw Boom.badRequest();
  return { id: params.id.toLowerCase() };
}
