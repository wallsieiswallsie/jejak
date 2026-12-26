const { timestamps, trackUpdates, ownedReference } = require('../schema-v1');

const tables = ['storage_plans', 'payment_orders', 'user_subscriptions', 'payment_events'];

exports.up = async function (knex) {
  const schema = () => knex.schema.withSchema('life_archive');
  const owner = (table) =>
    table.integer('user_id').notNullable().references('id').inTable('life_archive.users');

  await schema().createTable('storage_plans', (table) => {
    table.increments('id').primary();
    table.text('code').notNullable().unique();
    table.text('name').notNullable();
    table.bigInteger('price_idr').notNullable();
    table.bigInteger('cloud_bytes').notNullable();
    table.integer('position').notNullable();
    table.boolean('active').notNullable().defaultTo(true);
    timestamps(table, knex);
    table.check('price_idr >= 0 AND cloud_bytes >= 0', [], 'plans_value_check');
    table.check('(price_idr = 0) = (cloud_bytes = 0)', [], 'plans_free_check');
  });

  // Harga, kuota dan nama disalin saat checkout. Perubahan paket tidak mengubah pesanan lama.
  await schema().createTable('payment_orders', (table) => {
    table.increments('id').primary();
    owner(table);
    table.text('order_id').notNullable().unique();
    table.text('plan_code').notNullable().references('code').inTable('life_archive.storage_plans');
    table.text('plan_name').notNullable();
    table.bigInteger('amount_idr').notNullable();
    table.bigInteger('cloud_bytes').notNullable();
    table.text('currency').notNullable().defaultTo('IDR');
    table.text('gateway').notNullable();
    table.text('environment').notNullable();
    table.text('status').notNullable();
    table.text('redirect_url').nullable();
    table.bigInteger('refunded_idr').notNullable().defaultTo(0);
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('paid_at', { useTz: true }).nullable();
    table.timestamp('activated_at', { useTz: true }).nullable();
    table.timestamp('checked_at', { useTz: true }).nullable();
    timestamps(table, knex);
    table.unique(['user_id', 'id']);
    table.check("order_id ~ '^[A-Za-z0-9._~-]{1,50}$'", [], 'orders_id_check');
    table.check(
      "amount_idr > 0 AND cloud_bytes > 0 AND currency = 'IDR'",
      [],
      'orders_value_check',
    );
    table.check('refunded_idr BETWEEN 0 AND amount_idr', [], 'orders_refund_check');
    table.check("environment IN ('sandbox', 'production')", [], 'orders_environment_check');
    table.check(
      `status IN ('creating', 'pending', 'challenge', 'paid', 'denied', 'cancelled', 'expired',
        'failed', 'partially_refunded', 'refunded', 'chargeback')`,
      [],
      'orders_status_check',
    );
    table.index(['user_id', 'created_at']);
    table.index(['status', 'checked_at']);
  });
  await knex.raw(`CREATE UNIQUE INDEX one_open_order ON life_archive.payment_orders (user_id)
    WHERE status IN ('creating', 'pending', 'challenge', 'denied')`);

  // Satu baris adalah satu periode berbayar. Pesanan hanya dapat mengaktifkan satu periode.
  await schema().createTable('user_subscriptions', (table) => {
    table.increments('id').primary();
    owner(table);
    table.integer('order_id').notNullable().unique();
    table.text('plan_code').notNullable();
    table.text('plan_name').notNullable();
    table.bigInteger('price_idr').notNullable();
    table.bigInteger('cloud_bytes').notNullable();
    table.timestamp('starts_at', { useTz: true }).notNullable();
    table.timestamp('ends_at', { useTz: true }).notNullable();
    table.smallint('anchor_day').notNullable();
    table.text('status').notNullable().defaultTo('active');
    // Periode yang nilainya dipindahkan ke upgrade ini, agar bisa dipulihkan saat refund.
    table.jsonb('converted').notNullable().defaultTo('[]');
    timestamps(table, knex);
    ownedReference(table, 'order_id', 'payment_orders');
    table.check('ends_at > starts_at', [], 'subscriptions_period_check');
    table.check('anchor_day BETWEEN 1 AND 31', [], 'subscriptions_anchor_check');
    table.check("status IN ('active', 'converted', 'revoked')", [], 'subscriptions_status_check');
    table.index(['user_id', 'status', 'ends_at']);
  });

  await schema().createTable('payment_events', (table) => {
    table.increments('id').primary();
    table.integer('order_id').notNullable().references('id').inTable('life_archive.payment_orders');
    table.text('dedupe_key').notNullable().unique();
    table.text('source').notNullable();
    table.text('transaction_status').notNullable();
    table.text('fraud_status').nullable();
    table.text('gross_amount').nullable();
    table.text('outcome').notNullable();
    table.integer('deliveries').notNullable().defaultTo(1);
    timestamps(table, knex);
    table.check("source IN ('webhook', 'status')", [], 'events_source_check');
    table.index(['order_id']);
  });
  for (const name of tables) await trackUpdates(knex, name);
};

exports.down = async function (knex) {
  if (await knex('life_archive.payment_orders').first('id'))
    throw new Error('Riwayat pembayaran sudah terisi. Rollback dibatalkan.');
  for (const name of [...tables].reverse())
    await knex.schema.withSchema('life_archive').dropTable(name);
};
