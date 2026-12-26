import { createHash, randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { ownedRows, sessionUserId } from '../ownership.js';
import { problem } from '../storage/errors.js';
import { bytes, lockOwner } from '../storage/quota.js';
import { entitlement, planPurchase, planRevoke } from './periods.js';

const orders = 'life_archive.payment_orders';
const subscriptions = 'life_archive.user_subscriptions';
const open = ['creating', 'pending', 'challenge', 'denied'];
const settled = ['paid', 'partially_refunded', 'refunded', 'chargeback'];
const orderLifetime = 24 * 60 * 60 * 1000;

// Status Midtrans ke status pesanan. Pembayaran sah hanya settlement atau capture yang lolos fraud.
export function orderStatus({ status, fraud, amount, refunded }) {
  const accepted = fraud === null || fraud === 'accept';
  switch (status) {
    case 'capture':
    case 'settlement':
      return accepted ? 'paid' : fraud === 'challenge' ? 'challenge' : 'denied';
    case 'pending':
    case 'authorize':
      return 'pending';
    case 'deny':
      return 'denied';
    case 'cancel':
      return 'cancelled';
    case 'expire':
      return 'expired';
    case 'refund':
    case 'partial_refund':
      return refunded > 0 && refunded < amount ? 'partially_refunded' : 'refunded';
    case 'chargeback':
      return 'chargeback';
    case 'partial_chargeback':
      return 'partially_refunded';
    case 'failure':
      return 'failed';
    default:
      return null;
  }
}

function allowed(from, to) {
  if (from === to) return true;
  if (['refunded', 'chargeback'].includes(from)) return false;
  // Uang yang sudah diterima tidak dibatalkan oleh notifikasi lama yang datang terlambat.
  if (settled.includes(from)) return settled.includes(to) && to !== 'paid';
  return true;
}

const planView = (row) => ({
  code: row.code,
  name: row.name,
  price_idr: bytes(row.price_idr),
  cloud_bytes: bytes(row.cloud_bytes),
});

const orderView = (row) => ({
  order_id: row.order_id,
  plan: row.plan_code,
  plan_name: row.plan_name,
  amount_idr: bytes(row.amount_idr),
  refunded_idr: bytes(row.refunded_idr),
  status: row.status,
  environment: row.environment,
  created_at: row.created_at,
  expires_at: row.expires_at,
  paid_at: row.paid_at,
  redirect_url: open.includes(row.status) ? row.redirect_url : null,
});

export function createBilling(db, { gateway, quota, ready, graceDays, finishUrl, metrics, now }) {
  const clock = now ?? (() => new Date());
  // Paket Cloud tidak dijual sebelum tempat menyimpan byte-nya tersedia.
  const enabled = !!gateway && ready;
  const periodsOf = (client, userId) => client(subscriptions).where({ user_id: userId });

  async function findPlan(client, code) {
    const plan = await client('life_archive.storage_plans').where({ code, active: true }).first();
    if (!plan) throw Boom.notFound();
    if (!bytes(plan.price_idr)) throw Boom.badRequest();
    return plan;
  }

  async function quote(client, userId, code) {
    const plan = await findPlan(client, code);
    const purchase = planPurchase(await periodsOf(client, userId), plan, clock());
    if (!purchase) throw problem('PLAN_SCHEDULED');
    const { used } = await quota.usage(client, userId);
    const over = Math.max(0, used - bytes(plan.cloud_bytes));
    return {
      plan: planView(plan),
      kind: purchase.kind,
      starts_at: purchase.startsAt,
      ends_at: purchase.endsAt,
      bonus_ms: purchase.bonusMs,
      used_bytes: used,
      over_bytes: over,
      auto_renew: false,
    };
  }

  async function activate(trx, order) {
    const at = clock();
    const periods = await periodsOf(trx, order.user_id);
    const plan = { code: order.plan_code, price_idr: order.amount_idr };
    const purchase = planPurchase(periods, plan, at, { force: true });
    if (purchase.converted.length)
      await trx(subscriptions)
        .whereIn(
          'id',
          purchase.converted.map((item) => item.id),
        )
        .update({ status: 'converted' });
    await trx(subscriptions).insert({
      user_id: order.user_id,
      order_id: order.id,
      plan_code: order.plan_code,
      plan_name: order.plan_name,
      price_idr: order.amount_idr,
      cloud_bytes: order.cloud_bytes,
      starts_at: purchase.startsAt,
      ends_at: purchase.endsAt,
      anchor_day: purchase.anchorDay,
      converted: JSON.stringify(purchase.converted),
    });
    await trx('life_archive.storage_preferences')
      .insert({ user_id: order.user_id, renew: true })
      .onConflict('user_id')
      .merge({ renew: true, next_plan: null });
  }

  async function revoke(trx, order) {
    const periods = await periodsOf(trx, order.user_id);
    const target = periods.find((row) => row.order_id === order.id);
    if (!target || target.status === 'revoked') return;
    // Upgrade yang sudah dikonversi lagi tetap dicatat dicabut, tetapi rantainya tidak dihitung ulang.
    const changes = target.status === 'active' ? planRevoke(periods, target, clock()) : [];
    await trx(subscriptions).where({ id: target.id }).update({ status: 'revoked' });
    for (const { id, ...values } of changes) await trx(subscriptions).where({ id }).update(values);
  }

  // Satu-satunya jalan yang mengubah hak paket. transaction selalu berasal dari API status.
  async function apply(orderId, transaction, source) {
    return db.transaction(async (trx) => {
      const found = await trx(orders).where({ order_id: orderId }).first('user_id');
      if (!found) throw Boom.notFound();
      await lockOwner(trx, found.user_id);
      const order = await trx(orders).where({ order_id: orderId }).forUpdate().first();
      const matches =
        transaction.orderId === order.order_id &&
        transaction.merchantId === gateway.merchantId &&
        order.environment === gateway.environment &&
        transaction.amount === bytes(order.amount_idr) &&
        transaction.currency === order.currency;
      const next = matches ? orderStatus(transaction) : null;
      let outcome = 'applied';
      if (!matches) outcome = 'mismatch';
      else if (!next) outcome = 'unknown';
      else if (!allowed(order.status, next)) outcome = 'ignored';
      else if (order.status === next && next !== 'partially_refunded') outcome = 'unchanged';
      const event = [
        orderId,
        transaction.transactionId,
        transaction.status,
        transaction.fraud,
        transaction.grossAmount,
        transaction.refunded,
        source,
      ].join('|');
      await trx('life_archive.payment_events')
        .insert({
          order_id: order.id,
          dedupe_key: createHash('sha256').update(event).digest('hex'),
          source,
          transaction_status: transaction.status,
          fraud_status: transaction.fraud,
          gross_amount: transaction.grossAmount,
          outcome,
        })
        .onConflict('dedupe_key')
        .merge({ deliveries: trx.raw('payment_events.deliveries + 1') });
      const values = { checked_at: clock() };
      if (outcome === 'applied') {
        values.status = next;
        if (settled.includes(next)) {
          values.paid_at = order.paid_at ?? clock();
          values.refunded_idr =
            next === 'refunded'
              ? order.amount_idr
              : Math.min(transaction.refunded, bytes(order.amount_idr));
        }
        if (['paid', 'partially_refunded'].includes(next) && !order.activated_at) {
          await activate(trx, order);
          values.activated_at = clock();
        }
        if (['refunded', 'chargeback'].includes(next)) await revoke(trx, order);
      }
      const [saved] = await trx(orders).where({ id: order.id }).update(values).returning('*');
      return { outcome, order: saved };
    });
  }

  // Mengambil status terbaru dari Midtrans, bukan dari redirect maupun isi notifikasi.
  async function check(order, source = 'status') {
    const transaction = await gateway.status(order.order_id);
    if (transaction) return apply(order.order_id, transaction, source);
    // Pembayar belum memilih metode. Midtrans baru mencatat transaksi sesudahnya.
    const expired = open.includes(order.status) && order.expires_at < clock();
    const [saved] = await db(orders)
      .where({ id: order.id, status: order.status })
      .update({ checked_at: clock(), ...(expired && { status: 'expired' }) })
      .returning('*');
    return { outcome: 'unchanged', order: saved ?? order };
  }

  async function ownOrder(credentials, orderId) {
    const order = await ownedRows(db, 'payment_orders', credentials)
      .where({ order_id: orderId })
      .first();
    if (!order) throw Boom.notFound();
    return order;
  }

  return {
    enabled,
    apply,

    async overview(credentials) {
      const userId = sessionUserId(credentials);
      const plans = await db('life_archive.storage_plans')
        .where({ active: true })
        .orderBy('position');
      const periods = await periodsOf(db, userId).orderBy('starts_at');
      const history = await db(orders).where({ user_id: userId }).orderBy('id', 'desc').limit(50);
      const preference = await ownedRows(db, 'storage_preferences', credentials).first();
      const at = clock();
      return {
        enabled,
        environment: gateway?.environment ?? null,
        grace_days: graceDays,
        plans: plans.map(planView),
        rights: entitlement(periods, at, graceDays),
        upcoming: periods
          .filter((row) => row.status === 'active' && row.starts_at > at)
          .map(({ plan_code, plan_name, starts_at, ends_at }) => ({
            plan: plan_code,
            plan_name,
            starts_at,
            ends_at,
          })),
        renew: preference?.renew ?? true,
        next_plan: preference?.next_plan ?? null,
        orders: history.map(orderView),
      };
    },

    quote: (credentials, code) => quote(db, sessionUserId(credentials), code),

    async checkout(credentials, code) {
      if (!enabled) throw problem('NOT_CONFIGURED');
      const userId = sessionUserId(credentials);
      const previous = await db(orders).where({ user_id: userId }).whereIn('status', open).first();
      // Pesanan lama bisa sudah dibayar atau lewat waktu tanpa notifikasi yang sampai.
      if (previous) await check(previous);
      const { order, existing } = await db.transaction(async (trx) => {
        await lockOwner(trx, userId);
        const pending = await trx(orders)
          .where({ user_id: userId })
          .whereIn('status', open)
          .first();
        if (pending) {
          if (pending.plan_code === code && pending.redirect_url)
            return { order: pending, existing: true };
          const stale = clock() - pending.created_at > 120000;
          if (pending.status !== 'creating' || !stale) throw problem('ORDER_PENDING');
          await trx(orders).where({ id: pending.id }).update({ status: 'failed' });
        }
        await quote(trx, userId, code);
        const plan = await findPlan(trx, code);
        const [created] = await trx(orders)
          .insert({
            user_id: userId,
            order_id: 'jejak-' + randomUUID(),
            plan_code: plan.code,
            plan_name: plan.name,
            amount_idr: plan.price_idr,
            cloud_bytes: plan.cloud_bytes,
            gateway: gateway.name,
            environment: gateway.environment,
            status: 'creating',
            expires_at: new Date(Date.now() + orderLifetime),
          })
          .returning('*');
        return { order: created };
      });
      if (existing) return orderView(order);
      try {
        const redirect_url = await gateway.create(order, finishUrl);
        const [saved] = await db(orders)
          .where({ id: order.id, status: 'creating' })
          .update({ status: 'pending', redirect_url })
          .returning('*');
        return orderView(saved);
      } catch (error) {
        // Tanpa alamat pembayaran, pengguna tidak dapat membayar pesanan ini.
        await db(orders)
          .where({ id: order.id, status: 'creating' })
          .update({ status: 'failed' })
          .catch(() => {});
        throw error;
      }
    },

    async refresh(credentials, orderId) {
      const order = await ownOrder(credentials, orderId);
      if (!gateway) throw problem('NOT_CONFIGURED');
      return orderView((await check(order)).order);
    },

    async cancel(credentials, orderId) {
      const order = await ownOrder(credentials, orderId);
      if (!gateway) throw problem('NOT_CONFIGURED');
      if (!open.includes(order.status)) throw Boom.conflict();
      const transaction = await gateway.status(order.order_id);
      if (transaction && orderStatus(transaction) !== 'paid') await gateway.cancel(order.order_id);
      const { order: current } = await check(order);
      if (!open.includes(current.status)) return orderView(current);
      const [saved] = await db(orders)
        .where({ id: order.id })
        .whereIn('status', open)
        .update({ status: 'cancelled' })
        .returning('*');
      return orderView(saved ?? current);
    },

    async preferences(credentials, { renew, next_plan }) {
      const user_id = sessionUserId(credentials);
      if (next_plan) await findPlan(db, next_plan);
      const values = {
        ...(renew !== undefined && { renew }),
        ...(next_plan !== undefined && { next_plan }),
      };
      await db('life_archive.storage_preferences')
        .insert({ user_id, ...values })
        .onConflict('user_id')
        .merge(values);
      return values;
    },

    async notify(payload) {
      if (!gateway) throw Boom.notFound();
      if (!gateway.verify(payload)) {
        metrics.count('webhook', 'signature');
        throw Boom.forbidden();
      }
      const order = await db(orders).where({ order_id: payload.order_id }).first();
      if (!order) throw Boom.notFound();
      let result;
      try {
        result = await check(order, 'webhook');
      } catch (error) {
        metrics.count('webhook', 'failed');
        throw error;
      }
      metrics.count('webhook', result.outcome);
      // Isi yang tidak cocok sudah dicatat. Pengiriman ulang tidak akan mengubah hasilnya.
      if (result.outcome === 'mismatch') throw Boom.badRequest();
      return { received: true };
    },

    // Menutup celah notifikasi yang hilang. Aman dijalankan berulang dan bersamaan.
    async reconcile({ limit = 100 } = {}) {
      if (!gateway) return { checked: 0, changed: 0, failed: 0 };
      const at = clock();
      const before = (ms) => new Date(at - ms);
      const rows = await db(orders)
        .where({ environment: gateway.environment })
        .where((query) =>
          query
            .where((q) =>
              q
                .whereIn('status', open)
                .where((due) =>
                  due.whereNull('checked_at').orWhere('checked_at', '<', before(5 * 60000)),
                )
                .where('created_at', '<', before(5 * 60000)),
            )
            .orWhere((q) =>
              q
                .whereIn('status', ['paid', 'cancelled', 'expired', 'partially_refunded'])
                .where('created_at', '>', before(60 * 86400000))
                .where('checked_at', '<', before(86400000)),
            ),
        )
        .orderByRaw('checked_at NULLS FIRST')
        .limit(limit);
      const summary = { checked: rows.length, changed: 0, failed: 0 };
      for (const row of rows) {
        try {
          const { order } = await check(row);
          if (order.status !== row.status) summary.changed++;
        } catch {
          summary.failed++;
        }
      }
      return summary;
    },
  };
}
