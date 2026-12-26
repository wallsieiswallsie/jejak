// JSONB can return object fields in a different order. Only array order matters.
function equal(a, b) {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
  );
}
export function changes(previous, next) {
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => !equal(previous[key], value)),
  );
}

export function remoteId(map, id) {
  if (!id) return null;
  const record = map.get(id);
  if (!record) throw Object.assign(new Error('Referensi hilang.'), { status: 404 });
  return record.public_id;
}

// ids berasal dari tindakan hapus pengguna. Baris yang sekadar tidak termuat tidak pernah masuk.
export async function removeRecords(request, path, records, ids = []) {
  const wanted = new Set(ids);
  for (const [id, row] of [...records].reverse()) {
    if (!wanted.has(id)) continue;
    await request(
      path + '/' + encodeURIComponent(row.public_id),
      'DELETE',
      row.revision ? { revision: row.revision } : undefined,
    );
    records.delete(id);
  }
}
