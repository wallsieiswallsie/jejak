const { timestamps, trackUpdates, ownedReference } = require('../schema-v1');

const tables = ['oauth_states', 'upload_operations', 'media_jobs', 'media_job_items'];

exports.up = async function (knex) {
  const schema = () => knex.schema.withSchema('life_archive');
  const owner = (table) =>
    table.integer('user_id').notNullable().references('id').inTable('life_archive.users');

  // Sekali pakai dan terikat sesi. Hanya hash state yang tersimpan.
  await schema().createTable('oauth_states', (table) => {
    table.increments('id').primary();
    owner(table);
    table
      .integer('session_id')
      .notNullable()
      .references('id')
      .inTable('life_archive.sessions')
      .onDelete('CASCADE');
    table.text('state_hash').notNullable().unique();
    table.text('verifier').notNullable();
    table.text('key_version').notNullable();
    table.timestamp('expires_at', { useTz: true }).notNullable().index();
    timestamps(table, knex);
  });

  // reserved_bytes hanya berarti selama status pending dan expires_at belum lewat.
  await schema().createTable('upload_operations', (table) => {
    table.increments('id').primary();
    owner(table);
    table.uuid('public_id').notNullable();
    table.text('fingerprint').notNullable();
    table.text('kind').notNullable();
    table.text('provider').notNullable();
    table.integer('connection_id').nullable();
    table.text('status').notNullable();
    table.uuid('lease').notNullable();
    table.bigInteger('reserved_bytes').notNullable();
    table.jsonb('objects').notNullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    timestamps(table, knex);
    table.unique(['user_id', 'id']);
    table.unique(['user_id', 'public_id']);
    ownedReference(table, 'connection_id', 'storage_connections');
    table.check(
      "status IN ('pending', 'done', 'failed', 'cleaned')",
      [],
      'operations_status_check',
    );
    table.check('reserved_bytes >= 0', [], 'operations_bytes_check');
    table.check("jsonb_typeof(objects) = 'array'", [], 'operations_objects_check');
    table.index(['user_id', 'status']);
    table.index(['status', 'expires_at']);
  });

  // Hasil operasi yang diulang dibaca dari aset yang sudah terdaftar.
  await schema().alterTable('media_assets', (table) => {
    table.integer('operation_id').nullable();
    // Nama dan tanggal foto terakhir, dipakai saat media dipulihkan dari sampah.
    table.jsonb('released').nullable();
    ownedReference(table, 'operation_id', 'upload_operations');
    table.index(['operation_id']);
  });

  await schema().createTable('media_jobs', (table) => {
    table.increments('id').primary();
    owner(table);
    table.uuid('public_id').notNullable().unique();
    table.text('status').notNullable();
    table.text('source').notNullable();
    table.text('target').notNullable();
    timestamps(table, knex);
    table.unique(['user_id', 'id']);
    table.check("status IN ('running', 'paused', 'cancelled', 'done')", [], 'jobs_status_check');
    table.check("source = 'google_drive' AND target = 'gcs'", [], 'jobs_route_check');
  });
  await knex.raw(`CREATE UNIQUE INDEX one_open_job ON life_archive.media_jobs (user_id)
    WHERE status IN ('running', 'paused')`);

  // Satu item adalah satu kelompok media: asli beserta turunannya.
  await schema().createTable('media_job_items', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable();
    table.integer('job_id').notNullable();
    table.integer('asset_id').notNullable();
    table.text('status').notNullable();
    table.bigInteger('byte_size').notNullable();
    table.integer('attempts').notNullable().defaultTo(0);
    table.text('error').nullable();
    table.uuid('lease').nullable();
    table.timestamp('run_after', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.jsonb('objects').notNullable().defaultTo('[]');
    timestamps(table, knex);
    ownedReference(table, 'job_id', 'media_jobs', 'CASCADE');
    ownedReference(table, 'asset_id', 'media_assets');
    table.unique(['job_id', 'asset_id']);
    table.check(
      "status IN ('pending', 'working', 'done', 'failed', 'cancelled', 'restored')",
      [],
      'job_items_status_check',
    );
    table.check('byte_size > 0 AND attempts >= 0', [], 'job_items_value_check');
    table.check("jsonb_typeof(objects) = 'array'", [], 'job_items_objects_check');
    table.index(['status', 'run_after']);
  });
  for (const name of tables) await trackUpdates(knex, name);
};

exports.down = async function (knex) {
  if (await knex('life_archive.upload_operations').where({ status: 'pending' }).first('id'))
    throw new Error('Masih ada unggahan yang belum direkonsiliasi. Rollback dibatalkan.');
  if (await knex('life_archive.media_jobs').whereIn('status', ['running', 'paused']).first('id'))
    throw new Error('Masih ada pemindahan media yang berjalan. Rollback dibatalkan.');
  await knex.schema
    .withSchema('life_archive')
    .alterTable('media_assets', (table) => table.dropColumns('operation_id', 'released'));
  for (const name of [...tables].reverse())
    await knex.schema.withSchema('life_archive').dropTable(name);
};
