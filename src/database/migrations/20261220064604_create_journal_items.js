const { timestamps, trackUpdates, ownedEntity, ownedReference, position } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('journal_items', (table) => {
    ownedEntity(table, 'spread_id');
    table.integer('spread_id').notNullable();
    table.integer('photo_id').nullable();
    table.integer('sticker_id').nullable();

    table.text('item_type').notNullable();
    table.smallint('page').notNullable();
    position(table, 'spread_id', 'layer');
    table.double('x').notNullable();
    table.double('y').notNullable();
    table.double('width').notNullable();
    table.double('height').nullable();
    table.double('rotation').notNullable().defaultTo(0);
    table.text('content').nullable();
    table.text('caption').nullable();
    table.boolean('hidden').notNullable().defaultTo(false);
    table.boolean('locked').notNullable().defaultTo(false);
    table.jsonb('style').notNullable().defaultTo('{}');
    timestamps(table, knex);

    ownedReference(table, 'spread_id', 'journal_spreads', 'CASCADE');
    ownedReference(table, 'photo_id', 'photos');
    ownedReference(table, 'sticker_id', 'stickers');
    table.check(
      "item_type IN ('text','photo','label','tape','sticker','customSticker','shape')",
      [],
      'items_type_check',
    );
    table.check('page IN (0, 1)', [], 'items_page_check');
    table.check("(item_type = 'photo') = (photo_id IS NOT NULL)", [], 'items_photo_check');
    table.check(
      "(item_type = 'customSticker') = (sticker_id IS NOT NULL)",
      [],
      'items_sticker_check',
    );
    table.check("jsonb_typeof(style) = 'object'", [], 'items_style_check');
    for (const column of ['x', 'y', 'width', 'height', 'rotation']) {
      table.check(
        "?? > '-Infinity' AND ?? < 'Infinity'",
        [column, column],
        'items_' + column + '_check',
      );
    }
    table.index(['user_id', 'photo_id']);
    table.index(['user_id', 'sticker_id']);
  });
  await trackUpdates(knex, 'journal_items');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('journal_items');
};
