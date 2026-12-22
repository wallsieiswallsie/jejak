const { timestamps, trackUpdates } = require('../schema-v1');

exports.up = async function (knex) {
  const schema = () => knex.schema.withSchema('life_archive');
  await schema().alterTable('users', (table) => {
    // Existing identities have no login until both credentials are provisioned.
    table.text('email').nullable().unique();
    table.text('password_hash').nullable();
    table.check(
      `(email IS NULL AND password_hash IS NULL) OR
       (email IS NOT NULL AND email <> '' AND email = lower(btrim(email))
         AND password_hash IS NOT NULL AND password_hash <> '')`,
      [],
      'users_credentials_check',
    );
  });
  await schema().createTable('sessions', (table) => {
    table.increments('id').primary();
    table.uuid('public_id').notNullable().unique();
    table
      .integer('user_id')
      .notNullable()
      .references('id')
      .inTable('life_archive.users')
      .onDelete('CASCADE');
    table.text('token_hash').notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.index(['user_id', 'expires_at']);
    table.index('expires_at');
    timestamps(table, knex);
  });
  await trackUpdates(knex, 'sessions');

  await schema().createTable('auth_limits', (table) => {
    table.increments('id').primary();
    table.text('key_hash').notNullable().unique();
    table.integer('attempts').notNullable();
    table.timestamp('expires_at', { useTz: true }).notNullable().index();
    timestamps(table, knex);
  });
  await trackUpdates(knex, 'auth_limits');
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('auth_limits').dropTable('sessions');
  await knex.schema.withSchema('life_archive').alterTable('users', (table) => {
    table.dropColumns('email', 'password_hash');
  });
};
