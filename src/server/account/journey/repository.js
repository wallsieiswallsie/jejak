import Boom from '@hapi/boom';
import { ownedRows, sessionUserId } from '../ownership.js';

const batch = 500;
const chunks = (rows) =>
  Array.from({ length: Math.ceil(rows.length / batch) }, (_, i) =>
    rows.slice(i * batch, (i + 1) * batch),
  );

export async function journeyRevision(db, credentials) {
  const row = await ownedRows(db, 'journey_revisions', credentials).first('revision');
  return row?.revision ?? 0;
}

export async function setJourneyRevision(trx, credentials, revision) {
  await trx('life_archive.journey_revisions')
    .insert({ user_id: sessionUserId(credentials), revision })
    .onConflict('user_id')
    .merge();
}

function linked(db, credentials, table, target, column) {
  return ownedRows(db, table, credentials)
    .join(target, {
      [target + '.id']: table + '.' + column,
      [target + '.user_id']: table + '.user_id',
    })
    .orderBy([table + '.visit_id', table + '.position'])
    .select(table + '.visit_id', target + '.public_id');
}

export async function readJourney(db, credentials) {
  const places = await ownedRows(db, 'places', credentials)
    .orderBy('places.id') // urutan masuk, bukan alias id publik
    .select(
      'public_id as id',
      'name',
      'region',
      'lat',
      'lon',
      'provider',
      'provider_id as providerId',
    );
  const rows = await ownedRows(db, 'visits', credentials)
    .join('places', { 'places.id': 'visits.place_id', 'places.user_id': 'visits.user_id' })
    .orderBy('visits.id')
    .select('visits.*', 'places.public_id as place');
  const links = { photos: new Map(), journals: new Map() };
  for (const [key, table, column] of [
    ['photos', 'visit_photos', 'photo_id'],
    ['journals', 'visit_journals', 'journal_id'],
  ])
    for (const row of await linked(db, credentials, table, key, column)) {
      if (!links[key].has(row.visit_id)) links[key].set(row.visit_id, []);
      links[key].get(row.visit_id).push(row.public_id);
    }
  const visits = rows.map((v) => ({
    id: v.public_id,
    place: v.place,
    start: v.visit_date ?? v.starts_at.toISOString(),
    end: v.ends_at?.toISOString() ?? null,
    precision: v.visit_date ? 'date' : 'time',
    zone: v.zone,
    source: v.source,
    sourceId: v.source_id,
    note: v.note,
    photos: links.photos.get(v.id) ?? [],
    journals: links.journals.get(v.id) ?? [],
  }));
  const tracks = await ownedRows(db, 'tracks', credentials)
    .orderBy('tracks.id')
    .select('public_id as id', 'source', 'source_id as sourceId', 'points');
  return { places, visits, tracks };
}

async function put(trx, credentials, table, rows) {
  const user_id = sessionUserId(credentials);
  for (const part of chunks(rows))
    await trx('life_archive.' + table)
      .insert(part.map((row) => ({ ...row, user_id })))
      .onConflict(['user_id', 'public_id'])
      .merge(Object.keys(part[0]).filter((key) => key !== 'public_id'));
}

// Setiap referensi dicari di dalam akun yang sama. ID akun lain dianggap tidak ada.
async function resolve(trx, credentials, table, publicIds) {
  const wanted = [...new Set(publicIds)];
  const found = new Map();
  for (const part of chunks(wanted))
    for (const row of await ownedRows(trx, table, credentials)
      .whereIn('public_id', part)
      .select('id', 'public_id'))
      found.set(row.public_id, row.id);
  if (found.size !== wanted.length) throw Boom.notFound();
  return found;
}

export const putPlaces = (trx, credentials, places) =>
  put(
    trx,
    credentials,
    'places',
    places.map(({ id, name, region, lat, lon, provider, providerId }) => ({
      public_id: id,
      name,
      region,
      lat,
      lon,
      provider,
      provider_id: providerId,
    })),
  );

export async function putVisits(trx, credentials, visits) {
  if (!visits.length) return;
  const places = await resolve(
    trx,
    credentials,
    'places',
    visits.map((v) => v.place),
  );
  await put(
    trx,
    credentials,
    'visits',
    visits.map((v) => ({
      public_id: v.id,
      place_id: places.get(v.place),
      starts_at: v.precision === 'time' ? v.start : null,
      ends_at: v.end,
      visit_date: v.precision === 'date' ? v.start : null,
      zone: v.zone,
      source: v.source,
      source_id: v.sourceId,
      note: v.note,
    })),
  );
  const ids = await resolve(
    trx,
    credentials,
    'visits',
    visits.map((v) => v.id),
  );
  const user_id = sessionUserId(credentials);
  for (const [key, table, column] of [
    ['photos', 'visit_photos', 'photo_id'],
    ['journals', 'visit_journals', 'journal_id'],
  ]) {
    const targets = await resolve(
      trx,
      credentials,
      key,
      visits.flatMap((v) => v[key]),
    );
    for (const part of chunks([...ids.values()]))
      await ownedRows(trx, table, credentials).whereIn('visit_id', part).delete();
    const rows = visits.flatMap((v) =>
      v[key].map((id, position) => ({
        user_id,
        visit_id: ids.get(v.id),
        [column]: targets.get(id),
        position,
      })),
    );
    for (const part of chunks(rows)) await trx('life_archive.' + table).insert(part);
  }
}

export const putTracks = (trx, credentials, tracks) =>
  put(
    trx,
    credentials,
    'tracks',
    tracks.map(({ id, source, sourceId, points }) => ({
      public_id: id,
      source,
      source_id: sourceId,
      points: JSON.stringify(points),
    })),
  );

export async function removeRows(trx, credentials, table, ids) {
  for (const part of chunks(ids))
    await ownedRows(trx, table, credentials).whereIn('public_id', part).delete();
}

export async function journeySize(trx, credentials) {
  const count = async (table) =>
    Number((await ownedRows(trx, table, credentials).count('* as n').first()).n);
  const { points } = await ownedRows(trx, 'tracks', credentials)
    .select(trx.raw('coalesce(sum(jsonb_array_length(points)), 0)::int as points'))
    .first();
  return {
    places: await count('places'),
    visits: await count('visits'),
    tracks: await count('tracks'),
    points,
  };
}
