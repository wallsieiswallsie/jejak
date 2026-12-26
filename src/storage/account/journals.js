import { changes, remoteId, removeRecords } from './changes.js';

const theme = ({ name, cover, paper, pageColor }) => ({ name, cover, paper, pageColor });
const pathFor = (id) => 'journals/' + encodeURIComponent(id);
const spreadData = ({ title, pageOverrides = {}, items }) => ({ title, pageOverrides, items });

export function accountJournals(request, photos, stickers) {
  const records = new Map();

  function track(id, row, localIds) {
    row.spreads.forEach((spread, i) => (spread.localId = localIds[i]));
    records.set(id, row);
    return row;
  }
  async function read() {
    const journals = [];
    for (const { public_id: id } of await request('journals')) {
      const row = await request(pathFor(id));
      track(
        id,
        row,
        row.spreads.map((s) => s.public_id),
      );
      journals.push({
        id,
        ...theme(row),
        isDemo: row.is_demo,
        spreads: row.spreads.map((s) => ({ id: s.public_id, ...spreadData(s) })),
      });
    }
    return journals;
  }

  function itemData(source) {
    const item = { rot: 0, hidden: false, locked: false, ...source };
    if (item.type === 'photo') return { ...item, photo: remoteId(photos, item.photo) };
    if (item.type === 'customSticker')
      return { ...item, stickerId: remoteId(stickers, item.stickerId) };
    return item;
  }

  async function writeJournal(journal) {
    const { id, spreads } = journal;
    let row = records.get(id);
    if (!row) {
      const created = await request('journals', 'POST', theme(journal));
      row = track(id, created, [spreads[0].id]);
    }
    const path = pathFor(row.public_id);
    const patch = changes(row, theme(journal));
    if (Object.keys(patch).length) {
      // Applying a theme may clear per-page overrides. Diff against the
      // returned spreads so undo can restore those overrides as well.
      const updated = await request(path, 'PATCH', { revision: row.revision, ...patch });
      row = track(
        id,
        updated,
        row.spreads.map((s) => s.localId),
      );
    }

    const collection = path + '/spreads';
    async function edit(s, method, fields) {
      const url = s ? collection + '/' + encodeURIComponent(s.public_id) : collection;
      const result = await request(url, method, { revision: row.revision, ...fields });
      row.revision = result.revision;
      return result.spread;
    }

    // Track each acknowledgement immediately. A retry resumes at the first
    // unsaved spread and never rebases a stale revision onto another tab's work.
    for (const [position, sp] of spreads.entries()) {
      const next = spreadData(sp);
      next.items = sp.items.map(itemData);
      let index = row.spreads.findIndex((s) => s.localId === sp.id);
      if (index < 0) {
        const added = await edit(null, 'POST', next);
        index = row.spreads.push({ ...added, localId: sp.id }) - 1;
      }
      const old = row.spreads[index];
      const delta = changes(old, next);
      if (index !== position) delta.position = position;
      if (Object.keys(delta).length) {
        const saved = await edit(old, 'PATCH', delta);
        row.spreads.splice(index, 1);
        row.spreads.splice(position, 0, { ...saved, localId: sp.id });
      }
    }
    while (row.spreads.length > spreads.length) {
      await edit(row.spreads.at(-1), 'DELETE');
      row.spreads.pop();
    }
  }

  return {
    records,
    read,
    async write(journals, removed) {
      for (const j of journals) await writeJournal(j);
      await removeRecords(request, 'journals', records, removed);
    },
  };
}
