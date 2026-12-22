const { timestamps, trackUpdates, ownedEntity, ownedReference, position } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('journal_spreads', (table) => {
    ownedEntity(table, 'journal_id');
    table.integer('journal_id').notNullable();
    table.text('title').nullable();
    position(table, 'journal_id');
    table.jsonb('page_overrides').notNullable().defaultTo('{}');
    timestamps(table, knex);

    table.unique(['user_id', 'id']);
    ownedReference(table, 'journal_id', 'journals', 'CASCADE');
    table.check(
      `jsonb_typeof(page_overrides) = 'object'
        AND page_overrides - '0' - '1' = '{}'::jsonb
        AND coalesce(jsonb_typeof(page_overrides->'0'), 'object') = 'object'
        AND coalesce(jsonb_typeof(page_overrides->'1'), 'object') = 'object'`,
      [],
      'spreads_pages_check',
    );
  });
  await trackUpdates(knex, 'journal_spreads');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('journal_spreads');
};
