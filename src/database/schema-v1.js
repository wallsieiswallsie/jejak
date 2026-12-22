// Keep these definitions stable for replay of the initial migrations.
function timestamps(table, knex) {
  for (const column of ['created_at', 'updated_at']) {
    table.timestamp(column, { useTz: true }).notNullable().defaultTo(knex.fn.now());
  }
}

function trackUpdates(knex, name) {
  // PostgreSQL trigger DDL is not available in Schema Builder.
  return knex.raw(
    'CREATE TRIGGER touch_updated_at BEFORE UPDATE ON life_archive.?? FOR EACH ROW EXECUTE FUNCTION life_archive.touch_updated_at()',
    [name],
  );
}

function ownedReference(table, column, target, onDelete = 'RESTRICT') {
  table
    .foreign(['user_id', column])
    .references(['user_id', 'id'])
    .inTable('life_archive.' + target)
    .onUpdate('RESTRICT')
    .onDelete(onDelete);
}

function ownedEntity(table, parent = 'user_id') {
  table.increments('id').primary();
  table.text('public_id').notNullable();
  table.integer('user_id').notNullable();
  if (parent === 'user_id') {
    table
      .foreign('user_id')
      .references('id')
      .inTable('life_archive.users')
      .onUpdate('RESTRICT')
      .onDelete('RESTRICT');
  }
  table.check("public_id <> ''", [], 'public_id_check');
  table.unique([parent, 'public_id']);
}

function position(table, parent, column = 'position') {
  table.integer(column).notNullable();
  table.check('?? >= 0', [column], 'position_check');
  table.unique([parent, column], { deferrable: 'deferred' });
}

module.exports = { timestamps, trackUpdates, ownedReference, ownedEntity, position };
