const { timestamps, trackUpdates, ownedEntity, position } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('journals', (table) => {
    ownedEntity(table);
    table.text('name').notNullable();
    table.text('cover').notNullable().defaultTo('#465d48');
    table.text('paper').notNullable().defaultTo('plain');
    table.text('page_color').notNullable().defaultTo('#fff9e9');
    table.boolean('is_demo').notNullable().defaultTo(false);
    position(table, 'user_id');
    timestamps(table, knex);

    table.unique(['user_id', 'id']);
  });
  await trackUpdates(knex, 'journals');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('journals');
};
