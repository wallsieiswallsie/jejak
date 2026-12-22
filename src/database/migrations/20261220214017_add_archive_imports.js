const { timestamps, trackUpdates } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('archive_imports', (table) => {
    table.increments('id');
    table.integer('user_id').notNullable().references('id').inTable('life_archive.users');
    // Before upload this is a durable cleanup list. Commit replaces it with a receipt.
    table.specificType('pending_keys', 'text[]');
    table.text('digest');
    table.jsonb('bookmark');
    timestamps(table, knex);
    table.check(
      '(pending_keys IS NULL) = (digest IS NOT NULL) AND (digest IS NULL) = (bookmark IS NULL)',
    );
    table.index(['user_id']);
  });
  await knex.raw(
    'CREATE UNIQUE INDEX one_archive_import ON life_archive.archive_imports (user_id) WHERE digest IS NOT NULL',
  );
  await trackUpdates(knex, 'archive_imports');
};

exports.down = async function (knex) {
  if (await knex('life_archive.archive_imports').whereNotNull('pending_keys').first('id'))
    throw new Error('Selesaikan pembersihan media migrasi sebelum rollback.');
  await knex.schema.withSchema('life_archive').dropTable('archive_imports');
};
