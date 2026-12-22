import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validFolders,
  getAlbumTrail as albumTrail,
  copyState,
  validateBackup,
} from '../src/model/core.js';
test('Album lama, sampul, siklus, dan 2.000 tingkat subalbum', () => {
  const source = {
    journals: [
      {
        id: 'j',
        name: 'Journal',
        spreads: [
          {
            id: 'a',
            items: [{ id: 'item', page: 1, x: 0, y: 0, w: 20, type: 'photo', photo: 'p' }],
          },
        ],
      },
    ],
    photos: [
      {
        id: 'p',
        album: 'root',
        name: 'foto',
        data: 'data:image/jpeg;base64,QQ==',
        date: '2026-01-01',
      },
    ],
    albums: [{ id: 'root', name: 'Perjalanan' }],
  };
  assert(validateBackup(source));
  const s = copyState(source);
  s.albums[0].coverPhoto = 'p';
  s.albums.push(
    {
      id: 'jabar',
      name: 'Jawa Barat',
      parentId: 'root',
      coverImage: 'data:image/jpeg;base64,QQ==',
      coverX: 40,
      coverZoom: 1.3,
    },
    { id: 'bdg', name: 'Bandung', parentId: 'jabar', tone: 1 },
  );
  assert(validateBackup(s));
  assert.deepEqual(
    albumTrail(s.albums, 'bdg').map((a) => a.id),
    ['root', 'jabar', 'bdg'],
  );
  assert(!source.albums[0].coverPhoto);
  assert(validateBackup(JSON.parse(JSON.stringify(s))));
  for (const [i, fields] of [
    [0, { parentId: 'bdg' }],
    [1, { parentId: 'jabar' }],
    [2, { parentId: 'missing' }],
    [2, { coverPhoto: 'p' }],
    [1, { coverImage: 'bukan-gambar' }],
    [0, { coverZoom: 5 }],
    [0, { coverX: -2 }],
    [2, { tone: 6 }],
    [0, { coverPhoto: 'missing' }],
  ]) {
    const bad = copyState(s);
    Object.assign(bad.albums[i], fields);
    assert(!validateBackup(bad), JSON.stringify(fields));
  }
  const deep = Array.from({ length: 2000 }, (_, i) => ({
    id: String(i + 1),
    parentId: i ? String(i) : null,
  }));
  assert(validFolders(deep, []));
  assert.equal(albumTrail(deep, '2000').length, 2000);
});
