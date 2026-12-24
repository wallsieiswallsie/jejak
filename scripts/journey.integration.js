import assert from 'node:assert/strict';
import { sampleJourney } from '../src/timeline/sample.js';

export async function checkJourney(api, db, { headers, first, second, photo, foreign }) {
  const call = (method, path, payload, cookie = first) =>
    api.inject({ method, url: '/api/v1' + path, headers: { ...headers, cookie }, payload });
  async function send(method, path, payload, status = 200, cookie) {
    const response = await call(method, path, payload, cookie);
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.payload);
    assert.doesNotMatch(response.payload, /user_id|place_id|visit_id|life_archive|"id":\d/);
    return response.result.data;
  }
  const create = (path, data, cookie) => send('POST', path, data, 201, cookie);
  const picture = (asset) => ({
    name: 'Bukti',
    photo_date: '2026-05-12',
    media_asset_id: asset.original.id,
  });
  const own = await create('/photos', picture(photo));
  const other = await create('/photos', picture(foreign), second);
  const journal = await create('/journals', { name: 'Bandung' });

  const read = (cookie) => send('GET', '/journey', undefined, 200, cookie);
  const patch = (data, status, cookie) => send('PATCH', '/journey', data, status, cookie);
  const empty = { revision: 0, places: [], visits: [], tracks: [] };
  assert.deepEqual(await read(), empty);
  assert.equal((await api.inject({ url: '/api/v1/journey', headers })).statusCode, 401);

  const sample = sampleJourney([own.public_id]);
  sample.visits[1] = { ...sample.visits[1], journals: [journal.public_id] };
  sample.visits.push({
    ...sample.visits[0],
    id: 'tanggal',
    start: '2026-05-14',
    end: null,
    precision: 'date',
    zone: null,
  });
  const start = Date.parse('2026-05-12T01:25:00Z');
  sample.tracks.push({
    id: 'jalur',
    source: 'gps',
    sourceId: null,
    points: [0, 1, 2].map((i) => [start + i * 60000, -6.9147 - i / 1000, 107.6025, 8]),
  });
  const put = Object.fromEntries(Object.entries(sample).map(([key, rows]) => [key, { put: rows }]));

  // Referensi hilang atau milik akun lain membatalkan seluruh permintaan.
  for (const damage of [{ photos: [other.public_id] }, { place: 'tidak-ada' }, { journals: ['x'] }])
    await patch(
      { revision: 0, ...put, visits: { put: [{ ...sample.visits[0], ...damage }] } },
      404,
    );
  for (const bad of [
    { ...put, revision: -1 },
    { ...put, revision: 0, asing: true },
    { revision: 0, places: { put: [{ ...sample.places[0], lat: 95 }] } },
    { revision: 0, places: { put: [sample.places[0], sample.places[0]] } },
    { revision: 0, visits: { put: [{ ...sample.visits[0], user_id: 1 }] } },
  ])
    await patch(bad, 400);
  assert.deepEqual(await read(), empty);

  assert.deepEqual(await patch({ revision: 0, ...put }), { revision: 1 });
  assert.deepEqual(await read(), { revision: 1, ...sample });
  await patch({ revision: 0, visits: { remove: ['contoh-1'] } }, 409);
  assert.deepEqual(await read(second), empty);

  // ID yang sama pada akun lain adalah data lain.
  await patch(
    { revision: 0, places: { put: [{ ...sample.places[0], name: 'Lain' }] } },
    200,
    second,
  );
  await patch({ revision: 1, places: { remove: ['contoh-stasiun'] } }, 200, second);
  assert.equal((await read()).places.length, 3);
  await patch({ revision: 1, places: { remove: ['contoh-stasiun'] } }, 409);

  // Menghapus kunjungan tidak menghapus foto atau jurnal, dan sebaliknya hanya memutus tautan.
  await patch({ revision: 1, visits: { remove: ['contoh-1'] } });
  await send('GET', '/photos/' + own.public_id);
  const before = await read();
  const { revision } = await send('GET', '/journals/' + journal.public_id);
  await send('DELETE', '/journals/' + journal.public_id, { revision });
  await send('DELETE', '/photos/' + own.public_id);
  const after = await read();
  assert.deepEqual(
    after.visits,
    before.visits.map((v) => ({ ...v, photos: [], journals: [] })),
  );

  await patch({
    revision: (await read()).revision,
    visits: { remove: after.visits.map((v) => v.id) },
    tracks: { remove: ['jalur'] },
    places: { remove: after.places.map((p) => p.id) },
  });
  const { revision: last, ...rest } = await read();
  assert.equal(last, 3);
  assert.deepEqual(rest, { places: [], visits: [], tracks: [] });
  assert.equal(Number((await db('life_archive.visit_photos').count('* as n').first()).n), 0);
}
