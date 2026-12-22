exports.up = async function (knex) {
  for (const name of ['journals', 'stickers']) {
    await knex.schema.withSchema('life_archive').alterTable(name, (table) => {
      table.integer('revision').notNullable().defaultTo(1);
      table.check('revision > 0', [], 'revision_check');
    });
  }
};

exports.down = async function (knex) {
  for (const name of ['stickers', 'journals']) {
    await knex.schema.withSchema('life_archive').alterTable(name, (table) => {
      table.dropColumn('revision');
    });
  }
};
