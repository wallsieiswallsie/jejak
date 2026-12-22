const { timestamps, trackUpdates, ownedEntity, ownedReference, position } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('stickers', (table) => {
    ownedEntity(table);
    table.integer('media_asset_id').notNullable();
    table.text('name').notNullable();
    table.date('sticker_date').nullable();
    table.boolean('archived').notNullable().defaultTo(false);
    position(table, 'user_id');
    timestamps(table, knex);

    table.unique(['user_id', 'id']);
    ownedReference(table, 'media_asset_id', 'media_assets');
    table.index(['user_id', 'media_asset_id']);
  });
  await trackUpdates(knex, 'stickers');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('stickers');
};
