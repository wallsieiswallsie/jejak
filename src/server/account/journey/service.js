import Boom from '@hapi/boom';
import { journeyLimits } from '../../../model/journey.js';
import { writeCollection } from '../collection.js';
import * as repository from './repository.js';

export function createJourneyService(db) {
  return {
    // Satu snapshot, supaya kunjungan tidak terbaca tanpa tempatnya.
    read: (credentials) =>
      db.transaction(
        async (trx) => ({
          revision: await repository.journeyRevision(trx, credentials),
          ...(await repository.readJourney(trx, credentials)),
        }),
        { isolationLevel: 'repeatable read', readOnly: true },
      ),
    update(credentials, { revision, places = {}, visits = {}, tracks = {} }) {
      return writeCollection(db, credentials, async (trx) => {
        if ((await repository.journeyRevision(trx, credentials)) !== revision)
          throw Boom.conflict();
        await repository.putPlaces(trx, credentials, places.put ?? []);
        await repository.putVisits(trx, credentials, visits.put ?? []);
        await repository.putTracks(trx, credentials, tracks.put ?? []);
        await repository.removeRows(trx, credentials, 'visits', visits.remove ?? []);
        await repository.removeRows(trx, credentials, 'tracks', tracks.remove ?? []);
        await repository.removeRows(trx, credentials, 'places', places.remove ?? []);
        const size = await repository.journeySize(trx, credentials);
        if (Object.keys(size).some((key) => size[key] > journeyLimits[key]))
          throw Boom.entityTooLarge();
        await repository.setJourneyRevision(trx, credentials, revision + 1);
        return { revision: revision + 1 };
      });
    },
  };
}
