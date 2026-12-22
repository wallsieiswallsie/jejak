exports.up = async function (knex) {
  // A generated FK target also prevents changing the MIME of an active JPEG cover.
  await knex.schema.withSchema('life_archive').alterTable('media_assets', (table) => {
    table
      .specificType(
        'jpeg_id',
        "integer GENERATED ALWAYS AS (CASE WHEN mime_type = 'image/jpeg' THEN id END) STORED",
      )
      .nullable();
    table.unique(['user_id', 'jpeg_id']);
  });

  await knex.schema.withSchema('life_archive').alterTable('albums', (table) => {
    table.integer('cover_photo_id').nullable();
    table.integer('cover_asset_id').nullable();
    table
      .foreign(['user_id', 'cover_asset_id'])
      .references(['user_id', 'jpeg_id'])
      .inTable('life_archive.media_assets')
      .onUpdate('RESTRICT')
      .onDelete('RESTRICT');
    // The album itself guarantees ownership through photos.album_id.
    table
      .foreign(['id', 'cover_photo_id'])
      .references(['album_id', 'id'])
      .inTable('life_archive.photos')
      .onUpdate('NO ACTION')
      .onDelete('NO ACTION');
    table.check('cover_photo_id IS NULL OR cover_asset_id IS NULL', [], 'albums_cover_check');
    table.index(['user_id', 'cover_asset_id']);
  });

  // A composite SET NULL would also clear albums.id and cannot reset the crop.
  await knex.raw(`
    CREATE FUNCTION life_archive.reset_photo_cover() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' OR NEW.album_id IS DISTINCT FROM OLD.album_id THEN
        UPDATE life_archive.albums
          SET cover_photo_id = NULL, cover_zoom = 1, cover_x = 50, cover_y = 50
          WHERE id = OLD.album_id AND cover_photo_id = OLD.id;
      END IF;
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END;
    $$;
    CREATE TRIGGER reset_photo_cover BEFORE UPDATE OF album_id OR DELETE
      ON life_archive.photos FOR EACH ROW WHEN (OLD.album_id IS NOT NULL)
      EXECUTE FUNCTION life_archive.reset_photo_cover()
  `);
};

exports.down = async function (knex) {
  await knex.raw('DROP TRIGGER reset_photo_cover ON life_archive.photos');
  await knex.raw('DROP FUNCTION life_archive.reset_photo_cover()');
  // PostgreSQL drops the dependent keys, checks and indexes with their columns.
  await knex.schema.withSchema('life_archive').alterTable('albums', (table) => {
    table.dropColumns('cover_photo_id', 'cover_asset_id');
  });
  await knex.schema.withSchema('life_archive').alterTable('media_assets', (table) => {
    table.dropColumn('jpeg_id');
  });
};
