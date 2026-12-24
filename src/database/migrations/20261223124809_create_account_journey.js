const { timestamps, trackUpdates, ownedEntity, ownedReference } = require('../schema-v1');

const tables = ['places', 'visits', 'visit_photos', 'visit_journals', 'tracks'];

exports.up = async function (knex) {
  const schema = () => knex.schema.withSchema('life_archive');
  // Terpisah dari users agar updated_at profil tidak ikut berubah saat kunjungan disimpan.
  await schema().createTable('journey_revisions', (table) => {
    table.integer('user_id').primary().references('id').inTable('life_archive.users');
    table.integer('revision').notNullable();
    table.check('revision > 0', [], 'journey_revision_check');
  });

  await schema().createTable('places', (table) => {
    ownedEntity(table);
    table.text('name').notNullable();
    table.text('region').notNullable().defaultTo('');
    table.double('lat').notNullable();
    table.double('lon').notNullable();
    table.text('provider').nullable();
    table.text('provider_id').nullable();
    timestamps(table, knex);
    table.unique(['user_id', 'id']);
    table.check('lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180', [], 'places_point_check');
    table.check('(provider IS NULL) = (provider_id IS NULL)', [], 'places_provider_check');
    table.index(['user_id', 'provider', 'provider_id']);
  });

  await schema().createTable('visits', (table) => {
    ownedEntity(table);
    table.integer('place_id').notNullable();
    table.timestamp('starts_at', { useTz: true }).nullable();
    table.timestamp('ends_at', { useTz: true }).nullable();
    table.date('visit_date').nullable();
    table.text('zone').nullable();
    table.text('source').notNullable();
    table.text('source_id').nullable();
    table.text('note').notNullable().defaultTo('');
    timestamps(table, knex);
    table.unique(['user_id', 'id']);
    ownedReference(table, 'place_id', 'places');
    // Tanggal tanpa jam tetap tanggal. Tidak ada jam, zona atau akhir yang diisi otomatis.
    table.check(
      `(starts_at IS NULL) <> (visit_date IS NULL)
        AND (starts_at IS NOT NULL OR (ends_at IS NULL AND zone IS NULL))
        AND (ends_at IS NULL OR ends_at >= starts_at)`,
      [],
      'visits_time_check',
    );
    table.check("source IN ('manual', 'gps', 'photo', 'google')", [], 'visits_source_check');
    table.index(['user_id', 'place_id']);
    table.index(['user_id', 'starts_at']);
  });

  for (const [name, column, target] of [
    ['visit_photos', 'photo_id', 'photos'],
    ['visit_journals', 'journal_id', 'journals'],
  ]) {
    await schema().createTable(name, (table) => {
      table.integer('user_id').notNullable();
      table.integer('visit_id').notNullable();
      table.integer(column).notNullable();
      table.integer('position').notNullable();
      table.primary(['visit_id', column]);
      // Kunci gabungan mencegah tautan ke foto atau jurnal akun lain. Tautan mengikuti kedua sisi.
      ownedReference(table, 'visit_id', 'visits', 'CASCADE');
      ownedReference(table, column, target, 'CASCADE');
      table.index(['user_id', column]);
    });
  }

  await schema().createTable('tracks', (table) => {
    ownedEntity(table);
    table.text('source').notNullable();
    table.text('source_id').nullable();
    table.jsonb('points').notNullable();
    timestamps(table, knex);
    table.check("source IN ('gps', 'google')", [], 'tracks_source_check');
    table.check(
      "jsonb_typeof(points) = 'array' AND jsonb_array_length(points) > 1",
      [],
      'tracks_points_check',
    );
  });
  for (const name of ['places', 'visits', 'tracks']) await trackUpdates(knex, name);
};

exports.down = async function (knex) {
  for (const name of tables) {
    if (await knex('life_archive.' + name).first('user_id'))
      throw new Error('Riwayat perjalanan akun sudah terisi. Amankan datanya sebelum rollback.');
  }
  for (const name of [...tables].reverse())
    await knex.schema.withSchema('life_archive').dropTable(name);
  await knex.schema.withSchema('life_archive').dropTable('journey_revisions');
};
