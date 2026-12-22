import { randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { copyItems, newSpread } from '../../../model/items.js';
import { currentRevision, writeCollection } from '../collection.js';
import * as repository from './repository.js';

async function readJournal(db, credentials, publicId, spreadId) {
  const row = await repository
    .journalViews(db, credentials)
    .where({ public_id: publicId })
    .first('id');
  if (!row) throw Boom.notFound();
  const { id, ...journal } = row;
  const spreads = await repository.readSpreads(db, credentials, id, spreadId);
  if (spreadId === undefined) return { ...journal, spreads };
  if (!spreads.length) throw Boom.notFound();
  return { revision: journal.revision, spread: spreads[0] };
}

export function createJournalService(db) {
  function write(credentials, publicId, input, work) {
    return writeCollection(db, credentials, async (trx) => {
      const journal = await currentRevision(trx, 'journals', credentials, publicId, input.revision);
      return work(trx, journal);
    });
  }

  function editSpread(credentials, { id, spread }, input, work) {
    return write(credentials, id, input, async (trx, journal) => {
      const current =
        spread === undefined
          ? null
          : await repository.findSpread(trx, credentials, journal.id, spread);
      if (spread !== undefined && !current) throw Boom.notFound();
      const revision = await repository.updateJournal(trx, credentials, journal);
      const target = await work(trx, journal.id, current);
      if (target === null) return { revision, deleted: true };
      const [saved] = await repository.readSpreads(trx, credentials, journal.id, target);
      return { revision, spread: saved };
    });
  }

  return {
    list: (credentials) => repository.journalViews(db, credentials),
    get(credentials, { id, spread }) {
      // The revision and all child rows must describe the same committed state.
      return db.transaction((trx) => readJournal(trx, credentials, id, spread), {
        isolationLevel: 'repeatable read',
        readOnly: true,
      });
    },
    create(credentials, input) {
      return writeCollection(db, credentials, async (trx) => {
        const journal = await repository.insertJournal(trx, credentials, input);
        await repository.insertSpread(trx, credentials, journal.id, 0, newSpread());
        return readJournal(trx, credentials, journal.public_id);
      });
    },
    update(credentials, { id }, input) {
      return write(credentials, id, input, async (trx, journal) => {
        await repository.updateJournal(trx, credentials, journal, input);
        return readJournal(trx, credentials, id);
      });
    },
    remove(credentials, { id }, input) {
      return write(credentials, id, input, async (trx, journal) => {
        await repository.deleteJournal(trx, credentials, journal);
        return { deleted: true };
      });
    },
    addSpread(credentials, params, input) {
      return editSpread(credentials, params, input, async (trx, journalId) => {
        const last = await repository.lastPosition(trx, credentials, journalId);
        return repository.insertSpread(trx, credentials, journalId, last + 1, input);
      });
    },
    duplicate(credentials, params, input) {
      return editSpread(credentials, params, input, async (trx, journalId, current) => {
        const [source] = await repository.readSpreads(trx, credentials, journalId, params.spread);
        return repository.insertSpread(trx, credentials, journalId, current.position + 1, {
          title: (source.title || 'Halaman baru') + ' (salinan)',
          pageOverrides: source.pageOverrides,
          items: copyItems(source.items, randomUUID),
        });
      });
    },
    updateSpread(credentials, params, input) {
      return editSpread(credentials, params, input, async (trx, journalId, current) => {
        if (
          input.position !== undefined &&
          input.position > (await repository.lastPosition(trx, credentials, journalId))
        )
          throw Boom.badRequest();
        await repository.updateSpread(trx, credentials, journalId, current, input);
        return params.spread;
      });
    },
    removeSpread(credentials, params, input) {
      return editSpread(credentials, params, input, async (trx, journalId, current) => {
        if (!(await repository.anotherSpread(trx, credentials, journalId, current)))
          throw Boom.conflict();
        await repository.deleteSpread(trx, credentials, journalId, current);
        return null;
      });
    },
  };
}
