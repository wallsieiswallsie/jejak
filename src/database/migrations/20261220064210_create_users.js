const { timestamps, trackUpdates } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.createSchema('life_archive');
  await knex.schema.withSchema('life_archive').createTable('users', (table) => {
    table.increments('id').primary();
    table.text('public_id').notNullable().unique();
    table.text('display_name').nullable();
    timestamps(table, knex);

    table.check("public_id <> ''", [], 'users_public_id_check');
  });

  // Schema Builder cannot define PostgreSQL trigger functions.
  await knex.raw(`
    CREATE FUNCTION life_archive.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      NEW.updated_at := clock_timestamp();
      RETURN NEW;
    END;
    $$
  `);
  await trackUpdates(knex, 'users');
};

exports.down = async function (knex) {
  // Dropping the last table also drops its trigger before removing the function.
  await knex.schema.withSchema('life_archive').dropTable('users');
  await knex.raw('DROP FUNCTION life_archive.touch_updated_at()');
  await knex.schema.dropSchema('life_archive');
};
