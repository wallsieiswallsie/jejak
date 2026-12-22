const { timestamps, trackUpdates, ownedEntity, ownedReference, position } = require('../schema-v1');

exports.up = async function (knex) {
  await knex.schema.withSchema('life_archive').createTable('albums', (table) => {
    ownedEntity(table);
    table.integer('parent_id').nullable();
    table.text('name').notNullable();
    position(table, 'user_id');

    table.double('cover_zoom').notNullable().defaultTo(1);
    table.double('cover_x').notNullable().defaultTo(50);
    table.double('cover_y').notNullable().defaultTo(50);
    table.smallint('tone').nullable();
    timestamps(table, knex);

    table.unique(['user_id', 'id']);
    ownedReference(table, 'parent_id', 'albums');
    table.check('parent_id <> id', [], 'albums_parent_check');
    table.check('cover_zoom BETWEEN 1 AND 2.5', [], 'albums_zoom_check');
    table.check('cover_x BETWEEN 0 AND 100 AND cover_y BETWEEN 0 AND 100', [], 'albums_crop_check');
    table.check('tone BETWEEN 0 AND 5', [], 'albums_tone_check');
    table.index(['user_id', 'parent_id', 'position']);
  });
  await trackUpdates(knex, 'albums');

  // AFTER sees all rows of a multi-row write. Lock ancestors against concurrent reparenting.
  await knex.raw(`
    CREATE FUNCTION life_archive.check_album_path() RETURNS trigger
    LANGUAGE plpgsql AS $$
    DECLARE
      ancestor integer := NEW.parent_id;
      visited integer[] := ARRAY[NEW.id];
    BEGIN
      WHILE ancestor IS NOT NULL LOOP
        IF ancestor = ANY(visited) THEN
          RAISE EXCEPTION 'Siklus album' USING ERRCODE = '23514';
        END IF;
        visited := array_append(visited, ancestor);
        SELECT parent_id INTO ancestor FROM life_archive.albums
          WHERE id = ancestor AND user_id = NEW.user_id FOR SHARE;
      END LOOP;
      RETURN NULL;
    END;
    $$;
    CREATE TRIGGER check_album_path AFTER INSERT OR UPDATE OF parent_id, user_id, id
      ON life_archive.albums FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL)
      EXECUTE FUNCTION life_archive.check_album_path()
  `);
};

exports.down = async function (knex) {
  await knex.schema.withSchema('life_archive').dropTable('albums');
  await knex.raw('DROP FUNCTION life_archive.check_album_path()');
};
