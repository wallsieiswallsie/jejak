import { remoteId } from './changes.js';

const batchRows = 1000;
const batchBytes = 2 * 1024 * 1024;

function batches(rows) {
  const out = [];
  let part = [],
    size = 0;
  for (const row of rows) {
    const bytes = JSON.stringify(row).length;
    if (part.length && (part.length >= batchRows || size + bytes > batchBytes)) {
      out.push(part);
      part = [];
      size = 0;
    }
    part.push(row);
    size += bytes;
  }
  if (part.length) out.push(part);
  return out;
}

// Baris perjalanan tidak pernah diubah di tempat, jadi beda dihitung dari identitas objeknya.
export function accountJourney(request, photos, journals) {
  let revision = 0;
  const saved = { places: new Map(), visits: new Map(), tracks: new Map() };

  async function send(key, action, rows) {
    for (const part of batches(rows)) {
      const body = action === 'put' ? part.map(([, data]) => data) : part;
      const result = await request('journey', 'PATCH', { revision, [key]: { [action]: body } });
      revision = result.revision;
      // Setiap potongan yang diakui langsung dicatat. Percobaan ulang melanjutkan sisanya.
      if (action === 'put') for (const [row] of part) saved[key].set(row.id, row);
      else for (const id of part) saved[key].delete(id);
    }
  }
  const changed = (key, rows, encode = (row) => row) =>
    rows.filter((row) => saved[key].get(row.id) !== row).map((row) => [row, encode(row)]);
  const missing = (key, rows) => {
    const ids = new Set(rows.map((row) => row.id));
    return [...saved[key].keys()].filter((id) => !ids.has(id));
  };
  // Server memberi ID baru pada foto unggahan. ID sumber ikut diterjemahkan agar tetap menunjuk
  // foto yang sama sesudah arsip dibaca ulang.
  const visitData = (v) => ({
    ...v,
    sourceId:
      v.source === 'photo' && photos.has(v.sourceId) ? remoteId(photos, v.sourceId) : v.sourceId,
    photos: v.photos.map((id) => remoteId(photos, id)),
    journals: v.journals.map((id) => remoteId(journals, id)),
  });

  return {
    get revision() {
      return revision;
    },
    async read() {
      const data = await request('journey');
      revision = data.revision;
      const state = {};
      for (const key of Object.keys(saved)) {
        state[key] = data[key];
        saved[key] = new Map(data[key].map((row) => [row.id, row]));
      }
      return state;
    },
    // Tempat lebih dulu daripada kunjungan, dan sebaliknya saat menghapus.
    async write({ places, visits, tracks }) {
      await send('places', 'put', changed('places', places));
      await send('visits', 'put', changed('visits', visits, visitData));
      await send('tracks', 'put', changed('tracks', tracks));
      await send('visits', 'remove', missing('visits', visits));
      await send('tracks', 'remove', missing('tracks', tracks));
      await send('places', 'remove', missing('places', places));
    },
  };
}
