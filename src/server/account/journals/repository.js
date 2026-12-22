import { randomUUID } from 'node:crypto';
import { ownedRows, sessionUserId } from '../ownership.js';
import { loadItems, saveItems } from './items.js';

const journals = (db, credentials) => ownedRows(db, 'journals', credentials);
const spreads = (db, credentials, journal_id) =>
  ownedRows(db, 'journal_spreads', credentials).where({ journal_id });

export function journalViews(db, credentials) {
  return journals(db, credentials)
    .select(
      'public_id',
      'name',
      'paper',
      'cover',
      'page_color as pageColor',
      'position',
      'is_demo',
      'revision',
    )
    .orderBy('position');
}

export async function readSpreads(db, credentials, journalId, publicId) {
  const query = spreads(db, credentials, journalId);
  if (publicId !== undefined) query.where({ public_id: publicId });
  const rows = await query
    .select('id', 'public_id', 'title', 'position', 'page_overrides as pageOverrides')
    .orderBy('position');
  for (const row of rows) row.items = [];
  await loadItems(db, credentials, rows);
  return rows.map(({ id, ...spread }) => spread);
}

function theme({ name, paper, cover, pageColor }) {
  return { name, paper, cover, page_color: pageColor };
}

export async function insertJournal(trx, credentials, input) {
  const { last } = await journals(trx, credentials).max('position as last').first();
  const [journal] = await trx('life_archive.journals')
    .insert({
      ...theme(input),
      public_id: randomUUID(),
      user_id: sessionUserId(credentials),
      position: (last ?? -1) + 1,
    })
    .returning(['id', 'public_id']);
  return journal;
}

export async function updateJournal(trx, credentials, journal, changes = {}) {
  const revision = journal.revision + 1;
  await journals(trx, credentials)
    .where({ id: journal.id })
    .update({ ...theme(changes), revision });
  // Match the editor's "Semua halaman": clear only the property being set.
  if (changes.paper || changes.pageColor) {
    const removePaper = " #- '{0,paper}' #- '{1,paper}'";
    const removeColor = " #- '{0,color}' #- '{1,color}'";
    await spreads(trx, credentials, journal.id)
      .whereNot('page_overrides', '{}')
      .update({
        page_overrides: trx.raw(
          'page_overrides' +
            (changes.paper ? removePaper : '') +
            (changes.pageColor ? removeColor : ''),
        ),
      });
  }
  return revision;
}

export async function deleteJournal(trx, credentials, journal) {
  await journals(trx, credentials).where({ id: journal.id }).delete();
  await journals(trx, credentials).where('position', '>', journal.position).decrement('position');
}

export function findSpread(db, credentials, journalId, publicId) {
  return spreads(db, credentials, journalId).where({ public_id: publicId }).first('id', 'position');
}

export async function lastPosition(db, credentials, journalId) {
  const { last } = await spreads(db, credentials, journalId).max('position as last').first();
  return last ?? -1;
}

export function anotherSpread(db, credentials, journalId, current) {
  return spreads(db, credentials, journalId).whereNot('id', current.id).first('id');
}

export async function insertSpread(
  trx,
  credentials,
  journal_id,
  position,
  { title = 'Halaman baru', pageOverrides = {}, items = [] },
) {
  await spreads(trx, credentials, journal_id)
    .where('position', '>=', position)
    .increment('position');
  const public_id = randomUUID();
  const [row] = await trx('life_archive.journal_spreads')
    .insert({
      user_id: sessionUserId(credentials),
      journal_id,
      public_id,
      position,
      title,
      page_overrides: pageOverrides,
    })
    .returning('id');
  if (items.length) await saveItems(trx, credentials, row.id, items);
  return public_id;
}

export async function updateSpread(
  trx,
  credentials,
  journalId,
  current,
  { position, title, pageOverrides, items },
) {
  const siblings = () => spreads(trx, credentials, journalId);
  if (position < current.position) {
    await siblings()
      .whereBetween('position', [position, current.position - 1])
      .increment('position');
  } else if (position > current.position) {
    await siblings()
      .whereBetween('position', [current.position + 1, position])
      .decrement('position');
  }
  if (position !== undefined || title !== undefined || pageOverrides !== undefined) {
    await siblings()
      .where({ id: current.id })
      .update({ position, title, page_overrides: pageOverrides });
  }
  if (items !== undefined) await saveItems(trx, credentials, current.id, items);
}

export async function deleteSpread(trx, credentials, journalId, current) {
  await spreads(trx, credentials, journalId).where({ id: current.id }).delete();
  await spreads(trx, credentials, journalId)
    .where('position', '>', current.position)
    .decrement('position');
}
