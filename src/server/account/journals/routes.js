import { idParams, revisionOnly } from '../collection-validation.js';
import { createJournalHandlers } from './handlers.js';
import { createJournalService } from './service.js';
import {
  journalCreate,
  journalUpdate,
  spreadParams,
  spreadCreate,
  spreadUpdate,
} from './validation.js';

export function journalRoutes(db, prefix) {
  const handlers = createJournalHandlers(createJournalService(db));
  const path = prefix + '/journals';
  const detail = path + '/{id}';
  const spreads = detail + '/spreads';
  const spread = spreads + '/{spread}';
  const journalRules = { query: false, params: idParams };
  const spreadRules = { query: false, params: spreadParams };
  return [
    { method: 'GET', path, options: { validate: { query: false } }, handler: handlers.list },
    {
      method: 'POST',
      path,
      options: { validate: { query: false, payload: journalCreate } },
      handler: handlers.create,
    },
    { method: 'GET', path: detail, options: { validate: journalRules }, handler: handlers.get },
    {
      method: 'PATCH',
      path: detail,
      options: { validate: { ...journalRules, payload: journalUpdate } },
      handler: handlers.update,
    },
    {
      method: 'DELETE',
      path: detail,
      options: { validate: { ...journalRules, payload: revisionOnly } },
      handler: handlers.remove,
    },
    {
      method: 'POST',
      path: spreads,
      options: { validate: { ...journalRules, payload: spreadCreate } },
      handler: handlers.addSpread,
    },
    { method: 'GET', path: spread, options: { validate: spreadRules }, handler: handlers.get },
    {
      method: 'PATCH',
      path: spread,
      options: { validate: { ...spreadRules, payload: spreadUpdate } },
      handler: handlers.updateSpread,
    },
    {
      method: 'DELETE',
      path: spread,
      options: { validate: { ...spreadRules, payload: revisionOnly } },
      handler: handlers.removeSpread,
    },
    {
      method: 'POST',
      path: spread + '/duplicate',
      options: { validate: { ...spreadRules, payload: revisionOnly } },
      handler: handlers.duplicate,
    },
  ];
}
