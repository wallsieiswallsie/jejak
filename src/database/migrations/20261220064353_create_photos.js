const { timestamps, trackUpdates, ownedEntity, ownedReference, position } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('photos', (table) => {
    ownedEntity(table);
    table.integer('album_id').nullable();
    table.integer('media_asset_id').nullable();
    table.integer('thumbnail_asset_id').nullable();
    table.smallint('sample').nullable();

    table.text('name').notNullable();
    table.date('photo_date').notNullable();
    table.date('file_date').nullable();
    table.text('date_source').nullable();
    position(table, 'user_id');
    timestamps(table, knex);

    table.unique(['user_id', 'id']);
    table.unique(['album_id', 'id']);
    ownedReference(table, 'album_id', 'albums');
    ownedReference(table, 'media_asset_id', 'media_assets');
    ownedReference(table, 'thumbnail_asset_id', 'media_assets');
    table.check(
      '(sample IS NULL) <> (media_asset_id IS NULL) AND sample >= 0',
      [],
      'photos_source_check',
    );
    table.check("date_source IN ('file', 'capture')", [], 'photos_date_source_check');
    table.index(['user_id', 'photo_date', 'id']);
    table.index(['user_id', 'media_asset_id']);
    table.index(['user_id', 'thumbnail_asset_id']);
  });
  await trackUpdates(knex, 'photos');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('photos');
};
