// SHA-256 of 001_archive.sql with LF endings, as stored by the original installer.
const checksum = '3082a7a30138814f372f27bfda1ac05ada8bc4e95debcbedd9d7fb6348ae4586';
const collections = ['journals', 'stickers', 'albums', 'photos'];

async function verifyExisting(db) {
  if (!(await db.schema.withSchema('jejak').hasTable('migrations'))) {
    throw new Error('Skema jejak sudah ada tanpa riwayat yang dikenali.');
  }
  const rows = await db('jejak.migrations').select('name', 'checksum');
  if (rows.length !== 1 || rows[0].name !== '001_archive.sql' || rows[0].checksum !== checksum) {
    throw new Error('Riwayat migrasi jejak tidak cocok.');
  }
  const archive = await db('jejak.archive')
    .where({ singleton: true })
    .first('revision', 'metadata', 'updated_at');
  if (!archive) throw new Error('Baris arsip jejak tidak ditemukan.');
  for (const name of collections) {
    const links =
      name === 'albums' ? ['parent_id', 'cover_photo'] : name === 'photos' ? ['album_id'] : [];
    await db('jejak.' + name)
      .select('id', 'document', 'position', ...links)
      .limit(0);
  }
}

function generated(table, name, expression) {
  return table.specificType(name, 'text GENERATED ALWAYS AS (' + expression + ') STORED');
}

exports.up = async function (knex) {
  // Never recreate an installed archive or reinsert its initial revision.
  if (await knex('pg_namespace').where({ nspname: 'jejak' }).first()) return verifyExisting(knex);
  await knex.schema.createSchema('jejak');
  await knex.schema.withSchema('jejak').createTable('archive', (table) => {
    table.boolean('singleton').primary().defaultTo(true);
    table.integer('revision').notNullable().defaultTo(0);
    table.jsonb('metadata').notNullable().defaultTo('{}');
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.raw('now()'));
    table.check('singleton', [], 'archive_singleton_check');
    table.check('revision >= 0', [], 'archive_revision_check');
    table.check("jsonb_typeof(metadata) = 'object'", [], 'archive_metadata_check');
  });
  await knex('jejak.archive').insert({});
  for (const name of collections) {
    await knex.schema.withSchema('jejak').createTable(name, (table) => {
      table.jsonb('document').notNullable();
      generated(table, 'id', "document->>'id'").primary();
      table.integer('position').notNullable();
      table.check('position > 0', [], name + '_position_check');
      if (name === 'journals') {
        table.check("jsonb_array_length(document->'spreads') > 0", [], 'journals_document_check');
      }
      if (name === 'albums') {
        generated(table, 'parent_id', "document->>'parentId'");
        generated(table, 'cover_photo', "document->>'coverPhoto'");
        table
          .foreign('parent_id', 'albums_parent_id_fkey')
          .references('id')
          .inTable('jejak.albums')
          .deferrable('deferred');
        table.check('parent_id <> id', [], 'albums_check');
        table.index('parent_id', 'albums_parent');
        table.index('cover_photo', 'albums_cover');
      }
      if (name === 'photos') {
        generated(table, 'album_id', "NULLIF(document->>'album', '')");
        table
          .foreign('album_id', 'photos_album_id_fkey')
          .references('id')
          .inTable('jejak.albums')
          .deferrable('deferred');
        table.unique(['album_id', 'id'], 'photos_album_id_id_key');
      }
    });
  }
  await knex.schema.withSchema('jejak').alterTable('albums', (table) => {
    table
      .foreign(['id', 'cover_photo'], 'albums_id_cover_photo_fkey')
      .references(['album_id', 'id'])
      .inTable('jejak.photos')
      .deferrable('deferred');
  });
};

exports.down = async function (knex) {
  // An adopted schema belongs to the previous installation.
  if (await knex.schema.withSchema('jejak').hasTable('migrations')) return;
  await knex.raw(
    'LOCK TABLE jejak.archive, jejak.journals, jejak.stickers, jejak.albums, jejak.photos IN ACCESS EXCLUSIVE MODE',
  );
  const archive = await knex('jejak.archive').first();
  if (archive?.revision !== 0 || Object.keys(archive.metadata).length)
    throw new Error('Arsip jejak sudah terisi.');
  for (const name of collections) {
    if (await knex('jejak.' + name).first('id')) throw new Error('Koleksi jejak sudah terisi.');
  }
  await knex.schema.withSchema('jejak').alterTable('albums', (table) => {
    table.dropForeign(['id', 'cover_photo'], 'albums_id_cover_photo_fkey');
  });
  for (const name of [...collections].reverse())
    await knex.schema.withSchema('jejak').dropTable(name);
  await knex.schema.withSchema('jejak').dropTable('archive');
  await knex.schema.dropSchema('jejak');
};
