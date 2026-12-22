import Boom from '@hapi/boom';
export { validDate } from '../../shared/dates.js';

export function fields(value, allowed, required = []) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key)) ||
    required.some((key) => !Object.hasOwn(value, key))
  )
    throw Boom.badRequest();
}

export function validText(value, limit) {
  return (
    typeof value === 'string' &&
    value.length <= limit &&
    value.isWellFormed() &&
    !/\p{Cc}/u.test(value)
  );
}

// Existing public IDs include editor-generated strings and the Bandung sample IDs.
export function validId(value) {
  return validText(value, 255) && value.trim() !== '' && !value.includes('/');
}

export function idParams(params) {
  if (!validId(params.id)) throw Boom.badRequest();
  return params;
}

export function validName(value, limit) {
  if (typeof value !== 'string' || !value.trim() || !validText(value.trim(), limit))
    throw Boom.badRequest();
  return value.trim();
}

export function revisionInput(input, allowed = []) {
  fields(input, ['revision', ...allowed], ['revision']);
  if (!Number.isSafeInteger(input.revision) || input.revision < 1) throw Boom.badRequest();
  return input;
}

export const revisionOnly = (input) => revisionInput(input);
