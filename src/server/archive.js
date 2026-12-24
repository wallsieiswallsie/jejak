import { validateBackup } from '../model/core.js';

const collections = ['journals', 'albums', 'photos', 'stickers', 'places', 'visits', 'tracks'];

// Read all collections in a single snapshot, including their original array order.
export async function readArchive(db) {
  const {
    rows: [archive],
  } = await db.raw(`
    SELECT revision, metadata, ${collections
      .map(
        (table) => `(SELECT jsonb_agg(document ORDER BY position) FROM jejak.${table}) AS ${table}`,
      )
      .join(', ')}
    FROM jejak.archive WHERE singleton`);
  const { revision, metadata } = archive;
  if (revision === 0) return { revision, state: null };
  const state = { ...metadata };
  for (const table of collections) state[table] = archive[table] || [];
  if (!validateBackup(state)) throw new Error('Arsip tidak valid.');
  return { revision, state };
}

export async function writeArchive(db, revision, state) {
  if (!validateBackup(state)) throw new TypeError('Arsip tidak valid.');
  const metadata = { ...state };
  for (const table of collections) delete metadata[table];
  return db.transaction(async (trx) => {
    const [saved] = await trx('jejak.archive')
      .where({ singleton: true, revision })
      .update({ revision: revision + 1, metadata, updated_at: trx.fn.now() })
      .returning('revision');
    if (!saved) return null;

    // Only identifiers from the constant list above enter the SQL. Avoid rewriting
    // large unchanged images when a user edits the journal or changes pages.
    for (const table of collections) {
      await trx.raw(
        `
        WITH incoming AS (
          SELECT value AS document, ordinality AS position
          FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY
        ), removed AS (
          DELETE FROM jejak.${table} AS old
          WHERE NOT EXISTS (SELECT FROM incoming WHERE document->>'id' = old.id)
        )
        INSERT INTO jejak.${table} AS current (document, position)
        SELECT document, position FROM incoming
        ON CONFLICT (id) DO UPDATE SET document = excluded.document, position = excluded.position
        WHERE current.position <> excluded.position OR current.document <> excluded.document`,
        [JSON.stringify(state[table] || [])],
      );
    }
    return saved.revision;
  });
}
