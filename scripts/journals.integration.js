import assert from 'node:assert/strict';

export async function checkJournals(
  t,
  api,
  db,
  { headers, first, second, sticker, foreign, jpeg },
) {
  const call = (method, path, payload, cookie = first) =>
    api.inject({
      method,
      url: '/api/v1' + path,
      headers: { ...headers, cookie },
      payload,
    });
  async function send(method, path, payload, status = 200, cookie) {
    const response = await call(method, path, payload, cookie);
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.payload);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.doesNotMatch(
      response.payload,
      /user_id|storage_key|life_archive|spread_id|journal_id|"id":\d/,
    );
    if (status === 409) assert.equal(response.result.error.code, 'CONFLICT');
    return response.result.data;
  }
  const get = (path) => send('GET', path);
  const create = (path, data, cookie) => send('POST', path, data, 201, cookie);
  const stickerData = {
    name: 'Bunga',
    sticker_date: '2024-02-29',
    media_asset_id: sticker.original.id,
  };
  const asset = await create('/stickers', stickerData);
  const stickerUrl = '/stickers/' + asset.public_id;
  const photo = await create('/photos', {
    name: 'Senja',
    media_asset_id: sticker.original.id,
    photo_date: '2026-01-01',
  });
  const journal = await create('/journals', { name: 'Awal' });
  const path = '/journals/' + journal.public_id;
  const spreads = path + '/spreads';
  const source = spreads + '/' + journal.spreads[0].public_id;
  const pageOverrides = { 0: { paper: 'grid', color: '#123456' }, 1: { paper: 'dot' } };
  const base = {
    x: -0.125,
    y: 3.125,
    w: 17.375,
    rot: -15.75,
    page: 0,
    locked: false,
    hidden: false,
  };
  const items = [
    {
      id: 'a',
      type: 'text',
      text: 'Halo 🌿\nBandung',
      font: 'dm-sans',
      size: 7.5,
      color: '#123abc',
      bold: true,
      italic: true,
      underline: true,
      align: 'justify',
      spacing: -2,
      lineHeight: 1.35,
      group: 'g',
    },
    {
      id: 'b',
      type: 'photo',
      photo: photo.public_id,
      scope: 'spread',
      art: {
        points: [
          [0, 0],
          [100, 0],
          [100, 95],
          [0, 100],
        ],
        saturation: -20,
        glyph: 'A',
        band: true,
      },
      caption: 'Sore',
      frame: 'film',
      photoRatio: 1.35,
      fit: 'contain',
      cropX: 4,
      cropY: 90,
      photoZoom: 135,
      flipX: true,
      flipY: false,
      group: 'g',
    },
    { id: 'c', type: 'label', text: 'Catatan', color: '#abcdef', hidden: true },
    { id: 'd', type: 'tape', color: '#aaa', opacity: 0, locked: true },
    { id: 'e', type: 'sticker', page: 1, text: '★', color: '#aabbcc', size: 12 },
    { id: 'f', type: 'customSticker', page: 1, stickerId: asset.public_id, opacity: 90 },
    {
      id: 'g',
      type: 'shape',
      page: 1,
      h: 13.75,
      shape: 'rounded',
      ratio: 1.55,
      stroke: 2,
      strokeColor: '#111111',
      color: '#aaaaaa',
    },
  ].map((it) => ({ ...base, ...it }));
  await t.test('Jurnal awal, simpan dan baca ulang tujuh tipe dan dua sisi', async () => {
    assert.deepEqual(await get(path), journal);
    assert.equal(journal.spreads.length, 1);
    assert.equal(journal.spreads[0].items.length, 2);
    assert.equal(journal.pageColor, '#fff9e9');
    assert.equal((await get('/journals'))[0].public_id, journal.public_id);
    const saved = await send('PATCH', source, { revision: 1, items, pageOverrides, title: 'Pagi' });
    assert.deepEqual(saved.spread.items, items);
    assert.deepEqual(saved.spread.pageOverrides, pageOverrides);
    assert.deepEqual(await get(source), saved);
    assert.deepEqual((await get(path)).spreads, [saved.spread]);
    assert.equal(saved.revision, 2);
    assert.deepEqual(await get(stickerUrl), asset);
    assert.equal(asset.media_asset_id, stickerData.media_asset_id);
    assert.equal(asset.sticker_date, stickerData.sticker_date);
    const rows = await db('life_archive.journal_items').orderBy('layer');
    assert.equal(rows.length, 7);
    assert.ok(rows[1].photo_id && rows[5].sticker_id);
    assert.equal(rows[1].style.cropX, 4);
    assert.equal(rows[1].style.scope, 'spread');
    assert.deepEqual(rows[1].style.art, items[1].art);
    assert.equal(rows[1].style.photo, undefined);
    assert.equal(rows[5].style.stickerId, undefined);
  });

  await t.test(
    'Pengguna lain tidak dapat mengakses jurnal, spread, foto, stiker dan media',
    async () => {
      assert.deepEqual(await send('GET', '/journals', undefined, 200, second), []);
      assert.deepEqual(await send('GET', '/stickers', undefined, 200, second), []);
      for (const url of [path, source, stickerUrl]) {
        await send('GET', url, undefined, 404, second);
        await send('DELETE', url, { revision: 1 }, 404, second);
      }
      await send('PATCH', source, { revision: 2, items: [] }, 404, second);
      await send('POST', source + '/duplicate', { revision: 2 }, 404, second);
      await send('PATCH', stickerUrl, { revision: 1, archived: true }, 404, second);
      await send('POST', '/stickers', stickerData, 404, second);
      await send('POST', '/stickers', { ...stickerData, media_asset_id: jpeg }, 400);
      const theirs = await create('/journals', { name: 'Lain' }, second);
      const target = '/journals/' + theirs.public_id + '/spreads/';
      await send('GET', target + journal.spreads[0].public_id, undefined, 404, second);
      for (const item of [items[1], items[5]]) {
        await send(
          'PATCH',
          target + theirs.spreads[0].public_id,
          { revision: 1, items: [item] },
          404,
          second,
        );
      }
      const other = await create(
        '/stickers',
        { ...stickerData, media_asset_id: foreign.original.id },
        second,
      );
      await send(
        'POST',
        spreads,
        { revision: 2, items: [{ ...items[5], stickerId: other.public_id }] },
        404,
      );
      assert.deepEqual(
        await send('GET', '/journals/' + theirs.public_id, undefined, 200, second),
        theirs,
      );
      assert.equal((await get(path)).revision, 2);
      assert.equal((await get(path)).spreads.length, 1);
    },
  );

  await t.test('Arsip stiker menjaga referensi, penghapusan dan revisi lama ditolak', async () => {
    const hidden = await send('PATCH', stickerUrl, {
      revision: 1,
      name: 'Bunga baru',
      archived: true,
    });
    assert.equal(hidden.revision, 2);
    assert.deepEqual(await get('/stickers'), [hidden]);
    await send('PATCH', stickerUrl, { revision: 1, name: 'Lama' }, 409);
    await send('DELETE', stickerUrl, { revision: 2 }, 409);
    assert.equal((await get(source)).spread.items[5].stickerId, hidden.public_id);
  });

  const reordered = [...items].reverse();
  await t.test('Ubah layer lintas halaman dan duplikasi dengan ID grup baru', async () => {
    const updated = await send('PATCH', source, { revision: 2, items: reordered });
    assert.deepEqual(updated.spread.items, reordered);
    const blank = await create(spreads, { revision: 3 });
    assert.deepEqual(blank.spread.items, []);
    const copy = await create(source + '/duplicate', { revision: 4 });
    const rows = (await get(path)).spreads;
    assert.deepEqual(
      rows.map((s) => s.position),
      [0, 1, 2],
    );
    assert.equal(rows[2].public_id, blank.spread.public_id);
    assert.deepEqual(rows[1], copy.spread);
    assert.deepEqual(rows[1].pageOverrides, pageOverrides);
    assert.equal(rows[1].title, 'Pagi (salinan)');
    assert.notEqual(rows[1].public_id, rows[0].public_id);
    const group = rows[1].items[6].group;
    assert.ok(group && group !== 'g');
    assert.equal(group, rows[1].items[5].group);
    for (const [i, item] of rows[1].items.entries()) {
      assert.notEqual(item.id, reordered[i].id);
      const expected = { ...reordered[i], id: item.id };
      if (expected.group) expected.group = group;
      assert.deepEqual(item, expected);
    }
    await send('PATCH', source, { revision: 5, position: 2 });
    const moved = await get(path);
    assert.deepEqual(
      moved.spreads.map((s) => s.public_id),
      [rows[1].public_id, rows[2].public_id, rows[0].public_id],
    );
    await send('PATCH', source, { revision: 6, position: 3 }, 400);
    assert.deepEqual(await get(path), moved);
  });

  await t.test(
    'Penolakan INSERT memulihkan revisi, posisi, judul, desain dan semua layer',
    async () => {
      const before = await get(path);
      await db.raw(
        'ALTER TABLE life_archive.journal_items ADD CONSTRAINT reject_stack CHECK (false) NOT VALID',
      );
      try {
        await send(
          'PATCH',
          source,
          {
            revision: before.revision,
            title: 'Batal',
            position: 0,
            pageOverrides: {},
            items: [{ ...items[0], id: 'new' }],
          },
          409,
        );
      } finally {
        await db.raw('ALTER TABLE life_archive.journal_items DROP CONSTRAINT reject_stack');
      }
      assert.deepEqual(await get(path), before);
    },
  );
  await t.test(
    'Dua tab hanya menyimpan satu perubahan dan tema global menghormati atribut lain',
    async () => {
      const results = await Promise.all(
        ['A', 'B'].map((title) => call('PATCH', source, { revision: 6, title })),
      );
      assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409]);
      const winner = results.find((r) => r.statusCode === 200).result.data;
      assert.deepEqual(await get(source), winner);
      await send('PATCH', path, { revision: 6, name: 'Lama' }, 409);
      await send('DELETE', path, { revision: 6 }, 409);
      const themed = await send('PATCH', path, {
        revision: 7,
        name: 'Cerita',
        cover: '#abc123',
        paper: 'lined',
      });
      assert.equal(themed.cover, '#abc123');
      assert.equal(themed.paper, 'lined');
      assert.deepEqual(themed.spreads[2].pageOverrides, { 0: { color: '#123456' }, 1: {} });
      const colored = await send('PATCH', path, { revision: 8, pageColor: '#ffffff' });
      assert.equal(colored.pageColor, '#ffffff');
      assert.deepEqual(colored.spreads[0].pageOverrides, { 0: {}, 1: {} });
      assert.deepEqual(await get(path), colored);
    },
  );
  await t.test(
    'Hapus spread menjaga batas minimum, hapus jurnal mempertahankan media',
    async () => {
      const rows = (await get(path)).spreads;
      for (const [i, row] of rows.slice(0, 2).entries())
        await send('DELETE', spreads + '/' + row.public_id, { revision: 9 + i });
      await send('DELETE', source, { revision: 11 }, 409);
      assert.equal((await get(source)).spread.position, 0);
      assert.deepEqual((await send('PATCH', source, { revision: 11, items: [] })).spread.items, []);
      await send('DELETE', path, { revision: 12 });
      await send('GET', source, undefined, 404);
      assert.deepEqual(await get('/journals'), []);
      assert.equal((await get('/photos/' + photo.public_id)).public_id, photo.public_id);
      await send('PATCH', stickerUrl, { revision: 2, archived: false });
      await send('DELETE', stickerUrl, { revision: 3 });
      await send('GET', stickerUrl, undefined, 404);
      assert.equal((await call('GET', '/media/' + asset.media_asset_id)).statusCode, 200);
    },
  );
}
