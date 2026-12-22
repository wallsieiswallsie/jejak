import Boom from '@hapi/boom';
import { migrationState } from '../../../model/migration.js';
import { fields, validId, validName } from '../collection-validation.js';
import { journalCreate, spreadCreate } from '../journals/validation.js';

function checkId(id) {
  if (!validId(id) || id === '.' || id === '..') throw Boom.badRequest();
}

function checkName(name, max) {
  if (validName(name, max) !== name) throw Boom.badRequest();
}

export function migrationInput(input) {
  fields(input, ['confirmed', 'backup'], ['confirmed', 'backup']);
  if (input.confirmed !== true) throw Boom.badRequest();
  let state;
  try {
    state = migrationState(input.backup);
  } catch {
    throw Boom.badRequest();
  }
  for (const a of state.albums) {
    fields(a, [
      'id',
      'name',
      'tone',
      'parentId',
      'coverPhoto',
      'coverImage',
      'coverX',
      'coverY',
      'coverZoom',
    ]);
    checkId(a.id);
    checkName(a.name, 90);
  }
  for (const p of state.photos) {
    fields(p, [
      'id',
      'name',
      'isDemo',
      'album',
      'date',
      ...(p.isDemo ? ['sample'] : ['fileDate', 'dateSource', 'data', 'thumb']),
    ]);
    checkId(p.id);
    checkName(p.name, 255);
  }
  for (const s of state.stickers) {
    fields(s, ['id', 'name', 'archived', 'date', 'data']);
    checkId(s.id);
    checkName(s.name, 255);
  }
  for (const { id, isDemo, spreads, ...theme } of state.journals) {
    checkId(id);
    checkName(theme.name, 90);
    journalCreate(theme);
    for (const { id: spreadId, ...spread } of spreads) {
      checkId(spreadId);
      fields(spread, ['items', 'title', 'pageOverrides']);
      if (spread.title != null) checkName(spread.title, 255);
      spreadCreate({ ...spread, revision: 1 });
      if (Buffer.byteLength(JSON.stringify({ ...spread, revision: 1 })) > 1024 * 1024)
        throw Boom.entityTooLarge();
    }
  }
  return state;
}
