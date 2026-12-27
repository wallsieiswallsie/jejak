import { session } from './session.ts';

// Hanya ID yang benar-benar dilepas lewat tindakan pengguna boleh dihapus di server. Data yang
// belum termuat, tersaring, gagal dibaca atau luring tidak pernah dianggap dihapus.
const keys = ['journals', 'albums', 'photos', 'stickers', 'places', 'visits', 'tracks'];
const removed = Object.fromEntries(keys.map((key) => [key, new Set()]));

const lists = (state) => Object.fromEntries(keys.map((key) => [key, [...(state[key] ?? [])]]));

export function trackRemovals(work) {
  const before = lists(session.state);
  work();
  const after = session.state;
  for (const key of keys) {
    const now = after[key] ?? [];
    if (now.length === before[key].length && now.every((row, i) => row === before[key][i]))
      continue;
    const ids = new Set(now.map((row) => row.id));
    for (const { id } of before[key]) if (!ids.has(id)) removed[key].add(id);
    // Undo mengembalikan baris, jadi penghapusannya batal.
    for (const id of ids) removed[key].delete(id);
  }
}

export const removals = () => Object.fromEntries(keys.map((key) => [key, new Set(removed[key])]));
