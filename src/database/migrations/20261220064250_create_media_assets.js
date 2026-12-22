const { timestamps, trackUpdates } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('media_assets', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .notNullable()
      .references('id')
      .inTable('life_archive.users')
      .onUpdate('RESTRICT')
      .onDelete('RESTRICT');

    table.text('storage_key').notNullable().unique();
    table.text('original_name').nullable();
    table.text('mime_type').notNullable();
    table.bigInteger('byte_size').nullable();
    table.integer('width').nullable();
    table.integer('height').nullable();
    timestamps(table, knex);

    table.unique(['user_id', 'id']);
    table.check(
      "btrim(storage_key) <> '' AND storage_key !~* '^(data:|http://|https://)'",
      [],
      'media_storage_key_check',
    );
    table.check("mime_type LIKE 'image/_%'", [], 'media_image_check');
    table.check('byte_size >= 0 AND width > 0 AND height > 0', [], 'media_dimensions_check');
  });
  await trackUpdates(knex, 'media_assets');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('media_assets');
};
