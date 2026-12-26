const { timestamps, trackUpdates, ownedReference } = require('../schema-v1');

const providers = "('local', 's3', 'google_drive', 'gcs')";

exports.up = async function (knex) {
  const schema = () => knex.schema.withSchema('life_archive');

  await schema().createTable('storage_connections', (table) => {
    table.increments('id').primary();
    table.uuid('public_id').notNullable().unique();
    table
      .integer('user_id')
      .notNullable()
      .references('id')
      .inTable('life_archive.users')
      .onUpdate('RESTRICT')
      .onDelete('RESTRICT');
    table.text('provider').notNullable();
    // ID izin Drive bersifat tetap. Alamat email hanya disimpan sebagai label tersamar.
    table.text('account_id').notNullable();
    table.text('account_label').notNullable().defaultTo('');
    table.text('folder_id').nullable();
    table.text('refresh_token').nullable();
    table.text('key_version').nullable();
    table.text('status').notNullable();
    table.timestamp('verified_at', { useTz: true }).nullable();
    timestamps(table, knex);
    table.unique(['user_id', 'id']);
    table.unique(['user_id', 'provider', 'id']);
    table.unique(['user_id', 'provider', 'account_id']);
    table.check("provider = 'google_drive'", [], 'connections_provider_check');
    table.check(
      "status IN ('active', 'needs_reauth', 'disconnected')",
      [],
      'connections_status_check',
    );
    table.check(
      "(refresh_token IS NULL) = (key_version IS NULL) AND (status <> 'active' OR refresh_token IS NOT NULL)",
      [],
      'connections_token_check',
    );
  });
  await knex.raw(`CREATE UNIQUE INDEX one_connected_drive ON life_archive.storage_connections
    (user_id, provider) WHERE status <> 'disconnected'`);

  // ID folder dibuat lebih dulu di sini, jadi pembuatan folder yang diulang tidak menggandakannya.
  await schema().createTable('storage_folders', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable();
    table.integer('connection_id').notNullable();
    table.text('path').notNullable();
    table.text('folder_id').notNullable();
    table.boolean('confirmed').notNullable().defaultTo(false);
    timestamps(table, knex);
    ownedReference(table, 'connection_id', 'storage_connections', 'CASCADE');
    table.unique(['connection_id', 'path']);
  });

  await schema().createTable('storage_preferences', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable().unique().references('id').inTable('life_archive.users');
    table.text('destination').nullable();
    table.text('next_plan').nullable();
    table.boolean('renew').notNullable().defaultTo(true);
    timestamps(table, knex);
    table.check(
      "destination IN ('google_drive', 'gcs', 'server')",
      [],
      'preferences_destination_check',
    );
  });

  // storage_key tetap menjadi identitas logis. Lokasi fisik berada di media_locations.
  await schema().alterTable('media_assets', (table) => {
    table.text('role').nullable();
    table.integer('original_id').nullable();
    table.check(
      "role IN ('original', 'thumbnail', 'preview', 'cover')",
      [],
      'media_assets_role_check',
    );
    table.check(
      "original_id IS NULL OR (role <> 'original' AND original_id <> id)",
      [],
      'media_assets_group_check',
    );
  });
  await knex.raw(`
    UPDATE life_archive.media_assets a SET role = 'original'
      WHERE EXISTS (SELECT FROM life_archive.photos p WHERE p.media_asset_id = a.id AND p.user_id = a.user_id)
         OR EXISTS (SELECT FROM life_archive.stickers s WHERE s.media_asset_id = a.id AND s.user_id = a.user_id);
    UPDATE life_archive.media_assets a SET role = 'thumbnail', original_id = p.original
      FROM (SELECT user_id, thumbnail_asset_id, min(media_asset_id) AS original
              FROM life_archive.photos WHERE thumbnail_asset_id IS NOT NULL
              GROUP BY user_id, thumbnail_asset_id) p
      WHERE a.id = p.thumbnail_asset_id AND a.user_id = p.user_id AND a.role IS NULL
        AND NOT EXISTS (SELECT FROM life_archive.photos q JOIN life_archive.photos r
              ON r.media_asset_id = q.media_asset_id AND r.thumbnail_asset_id < q.thumbnail_asset_id
              WHERE q.thumbnail_asset_id = a.id);
    UPDATE life_archive.media_assets a SET role = 'cover'
      WHERE a.role IS NULL
        AND EXISTS (SELECT FROM life_archive.albums b WHERE b.cover_asset_id = a.id AND b.user_id = a.user_id);
  `);
  await schema().alterTable('media_assets', (table) => {
    ownedReference(table, 'original_id', 'media_assets');
    table.unique(['original_id', 'role']);
  });

  await schema().createTable('media_locations', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable();
    table.integer('asset_id').notNullable();
    table.text('provider').notNullable();
    table.integer('connection_id').nullable();
    table.text('object_key').notNullable();
    table.text('object_version').nullable();
    table.text('origin').notNullable().defaultTo('managed');
    table.text('checksum').nullable();
    table.text('mime_type').notNullable();
    table.bigInteger('byte_size').notNullable();
    table.text('status').notNullable();
    table.timestamp('verified_at', { useTz: true }).nullable();
    table.timestamp('trashed_at', { useTz: true }).nullable();
    timestamps(table, knex);
    ownedReference(table, 'asset_id', 'media_assets');
    // Kunci gabungan mencegah aset memakai koneksi akun lain atau koneksi provider lain.
    table
      .foreign(['user_id', 'provider', 'connection_id'])
      .references(['user_id', 'provider', 'id'])
      .inTable('life_archive.storage_connections')
      .onUpdate('RESTRICT')
      .onDelete('RESTRICT');
    table.check('provider IN ' + providers, [], 'locations_provider_check');
    table.check(
      "(provider = 'google_drive') = (connection_id IS NOT NULL)",
      [],
      'locations_connection_check',
    );
    table.check(
      "origin = 'managed' OR (origin = 'linked' AND provider = 'google_drive')",
      [],
      'locations_origin_check',
    );
    // retired: salinan lama sesudah pemindahan. trashed: menunggu penghapusan akhir.
    table.check(
      "status IN ('active', 'changed', 'missing', 'retired', 'trashed', 'deleted')",
      [],
      'locations_status_check',
    );
    table.check("origin <> 'linked' OR status <> 'trashed'", [], 'locations_linked_check');
    table.check("btrim(object_key) <> '' AND byte_size > 0", [], 'locations_object_check');
    table.check("checksum ~ '^[0-9a-f]{64}$'", [], 'locations_checksum_check');
    table.index(['user_id', 'provider', 'status']);
    table.index(['object_key']);
  });
  await knex.raw(`
    CREATE UNIQUE INDEX one_current_location ON life_archive.media_locations (asset_id)
      WHERE status IN ('active', 'changed', 'missing');
    CREATE UNIQUE INDEX one_managed_object ON life_archive.media_locations
      (provider, coalesce(connection_id, 0), object_key) WHERE origin = 'managed' AND status <> 'deleted';
  `);
  for (const name of [
    'storage_connections',
    'storage_folders',
    'storage_preferences',
    'media_locations',
  ])
    await trackUpdates(knex, name);
};

exports.down = async function (knex) {
  // Objek Drive, GCS atau yang kuncinya berbeda tidak dapat ditemukan lagi tanpa tabel lokasi.
  const { rows } = await knex.raw(`
    SELECT 1 FROM life_archive.media_locations l JOIN life_archive.media_assets a ON a.id = l.asset_id
      WHERE l.status <> 'deleted' AND (l.provider IN ('google_drive', 'gcs') OR l.object_key <> a.storage_key)
    LIMIT 1`);
  if (rows.length)
    throw new Error('Media di Drive atau JEJAK Cloud masih direferensikan. Rollback dibatalkan.');
  if (await knex('life_archive.storage_connections').first('id'))
    throw new Error('Koneksi penyimpanan masih tercatat. Rollback dibatalkan.');
  const schema = () => knex.schema.withSchema('life_archive');
  await schema().dropTable('media_locations');
  await schema().alterTable('media_assets', (table) => table.dropColumns('original_id', 'role'));
  await schema().dropTable('storage_preferences');
  await schema().dropTable('storage_folders');
  await schema().dropTable('storage_connections');
};
