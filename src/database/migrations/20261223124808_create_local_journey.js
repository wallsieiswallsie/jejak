const collections = ['places', 'visits', 'tracks'];

exports.up = async function (knex) {
  for (const name of collections) {
    await knex.schema.withSchema('jejak').createTable(name, (table) => {
      table.jsonb('document').notNullable();
      table.specificType('id', "text GENERATED ALWAYS AS (document->>'id') STORED").primary();
      table.integer('position').notNullable();
      table.check('position > 0', [], name + '_position_check');
      if (name === 'visits') {
        table.specificType(
          'place_id',
          "text NOT NULL GENERATED ALWAYS AS (document->>'place') STORED",
        );
        // Penulisan arsip mengganti setiap koleksi berurutan dalam satu transaksi.
        table
          .foreign('place_id', 'visits_place_id_fkey')
          .references('id')
          .inTable('jejak.places')
          .deferrable('deferred');
        table.index('place_id', 'visits_place');
      }
    });
  }
};

exports.down = async function (knex) {
  await knex.raw('LOCK TABLE jejak.places, jejak.visits, jejak.tracks IN ACCESS EXCLUSIVE MODE');
  for (const name of collections) {
    if (await knex('jejak.' + name).first('id'))
      throw new Error('Riwayat perjalanan sudah terisi. Unduh cadangan sebelum rollback.');
  }
  for (const name of [...collections].reverse())
    await knex.schema.withSchema('jejak').dropTable(name);
};
