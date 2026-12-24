import Boom from '@hapi/boom';
import { journeyKeys, validPlace, validTrack, validVisit } from '../../../model/journey.js';
import { fields, validId } from '../collection-validation.js';

const check = { places: validPlace, visits: validVisit, tracks: validTrack };
const maxRows = 5000;

export function journeyUpdate(input) {
  fields(input, ['revision', ...journeyKeys], ['revision']);
  if (!Number.isSafeInteger(input.revision) || input.revision < 0) throw Boom.badRequest();
  for (const key of journeyKeys) {
    if (input[key] === undefined) continue;
    fields(input[key], ['put', 'remove']);
    const { put = [], remove = [] } = input[key];
    if (
      !Array.isArray(put) ||
      !Array.isArray(remove) ||
      put.length + remove.length > maxRows ||
      !put.every(check[key]) ||
      !remove.every(validId)
    )
      throw Boom.badRequest();
    const ids = [...put.map((row) => row.id), ...remove];
    if (new Set(ids).size !== ids.length) throw Boom.badRequest();
  }
  return input;
}
