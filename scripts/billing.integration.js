import assert from 'node:assert/strict';
import test from 'node:test';
import { client, image, pay, storageHarness } from './storage-harness.js';

const day = 86400000;

test('Paket, pembayaran dan masa aktif JEJAK Cloud', { timeout: 180000 }, async (t) => {
  const kit = await storageHarness(t);
  const { db, api, midtrans, clock, now, account } = kit;
  const webhook = client(api);
  delete webhook.headers['x-jejak'];
  const notify = (note, status) => webhook.post('/billing/midtrans/notification', note, status);
  const periods = (user) =>
    db('life_archive.user_subscriptions').where({ user_id: user.id }).orderBy('id');
  const rights = async (user) => (await user.get('/billing')).rights;

  await t.test(
    'Harga dan kuota dari server, redirect sukses palsu tidak mengaktifkan',
    async () => {
      const user = await account('beli@example.org');
      const { plans, enabled, environment } = await user.get('/billing');
      assert.deepEqual([enabled, environment], [true, 'sandbox']);
      assert.deepEqual(
        plans.map((plan) => [plan.code, plan.price_idr, plan.cloud_bytes]),
        [
          ['personal', 0, 0],
          ['plus', 29000, 25_000_000_000],
          ['premium', 89000, 100_000_000_000],
        ],
      );
      await user.post('/billing/orders', { plan: 'plus', price: 1 }, 400);
      await user.post('/billing/orders', { plan: 'personal' }, 400);
      await user.post('/billing/orders', { plan: 'tidak-ada' }, 404);
      const quote = await user.post('/billing/quote', { plan: 'plus' });
      assert.deepEqual([quote.kind, quote.auto_renew], ['new', false]);
      const order = await user.post('/billing/orders', { plan: 'plus' });
      assert.equal(order.status, 'pending');
      assert.ok(order.redirect_url.startsWith(midtrans.origin));
      const sent = midtrans.created.at(-1);
      assert.equal(sent.transaction_details.gross_amount, 29000);
      assert.doesNotMatch(JSON.stringify(sent), /example\.org|customer/);
      // Pengguna kembali dari browser tanpa membayar. Server hanya percaya API status.
      const state = await user.post('/billing/orders/' + order.order_id + '/refresh');
      assert.equal(state.status, 'pending');
      assert.equal((await rights(user)).state, 'none');
      // Klik ulang memakai pesanan yang sama, paket lain ditolak selama pesanan itu terbuka.
      const again = await user.post('/billing/orders', { plan: 'plus' });
      assert.equal(again.order_id, order.order_id);
      assert.equal(await user.post('/billing/orders', { plan: 'premium' }, 409), 'ORDER_PENDING');
      const stranger = await account('orang-lain@example.org');
      await stranger.post('/billing/orders/' + order.order_id + '/refresh', undefined, 404);
      await stranger.post('/billing/orders/' + order.order_id + '/cancel', undefined, 404);
    },
  );

  await t.test('Tanda tangan, nominal, merchant, mata uang dan fraud diperiksa', async () => {
    const user = await account('periksa@example.org');
    const { order_id } = await user.post('/billing/orders', { plan: 'plus' });
    const paid = midtrans.set(order_id, 'settlement');
    await notify({ ...paid, signature_key: 'a'.repeat(128) }, 403);
    await notify(midtrans.set(order_id, 'settlement', {}, 'kunci-salah'), 403);
    await notify({ ...paid, order_id: undefined }, 400);
    const foreign = midtrans.set(order_id, 'settlement', {});
    await notify({ ...foreign, order_id: 'jejak-asing' }, 403);
    for (const fields of [
      { gross_amount: '1.00' },
      { gross_amount: '29000.50' },
      { merchant_id: 'M-LAIN' },
      { currency: 'USD' },
    ])
      await notify(midtrans.set(order_id, 'settlement', fields), 400);
    await notify(midtrans.set(order_id, 'capture', { fraud_status: 'challenge' }));
    assert.equal((await rights(user)).state, 'none');
    assert.equal((await user.get('/billing')).orders[0].status, 'challenge');
    // Rute lain tetap menolak permintaan tanpa header aplikasi.
    assert.equal((await webhook.raw('POST', '/billing/orders', { plan: 'plus' })).statusCode, 403);
    // Notifikasi menyebut lunas, tetapi API status masih pending.
    const note = midtrans.set(order_id, 'settlement');
    midtrans.set(order_id, 'pending');
    await notify(note);
    assert.equal((await rights(user)).state, 'none');
    midtrans.state.down = true;
    await notify(note, 503);
    midtrans.state.down = false;
  });

  await t.test('Notifikasi ganda, bersamaan dan terlambat mengaktifkan tepat sekali', async () => {
    const user = await account('ganda@example.org');
    const { order_id } = await user.post('/billing/orders', { plan: 'plus' });
    const pending = midtrans.set(order_id, 'pending');
    const paid = midtrans.set(order_id, 'settlement');
    await Promise.all([notify(paid), notify(paid), notify(paid), notify(paid)]);
    assert.equal((await periods(user)).length, 1);
    midtrans.set(order_id, 'pending');
    await notify(pending);
    assert.equal((await user.get('/billing')).orders[0].status, 'paid');
    const { state, cloudBytes } = await rights(user);
    assert.deepEqual([state, cloudBytes], ['active', 25_000_000_000]);
    const events = await db('life_archive.payment_events').where({
      order_id: (await periods(user))[0].order_id,
    });
    assert.ok(events.some((row) => row.deliveries >= 3));
    assert.doesNotMatch(JSON.stringify(events), /signature|redirect|card/);
  });

  await t.test('Tolak, batal, kedaluwarsa, lalu pembayaran sah yang terlambat', async () => {
    const user = await account('terlambat@example.org');
    const first = await user.post('/billing/orders', { plan: 'plus' });
    await notify(midtrans.set(first.order_id, 'deny', { fraud_status: 'deny' }));
    assert.equal((await user.get('/billing')).orders[0].status, 'denied');
    const cancelled = await user.post('/billing/orders/' + first.order_id + '/cancel');
    assert.equal(cancelled.status, 'cancelled');
    const second = await user.post('/billing/orders', { plan: 'plus' });
    await notify(midtrans.set(second.order_id, 'expire'));
    assert.equal((await user.get('/billing')).orders[0].status, 'expired');
    assert.equal((await rights(user)).state, 'none');
    await notify(midtrans.set(second.order_id, 'settlement'));
    assert.equal((await rights(user)).state, 'active');
    // Tidak ada webhook sama sekali: rekonsiliasi menemukannya dari API status.
    const lost = await account('hilang@example.org');
    const third = await lost.post('/billing/orders', { plan: 'plus' });
    midtrans.set(third.order_id, 'settlement');
    await db('life_archive.payment_orders')
      .where({ order_id: third.order_id })
      .update({ created_at: new Date(Date.now() - day / 24) });
    const summary = await api.app.platform.billing.reconcile();
    assert.ok(summary.changed >= 1);
    assert.equal((await rights(lost)).state, 'active');
  });

  await t.test(
    'Perpanjangan awal menambah dari akhir periode, upgrade membawa nilai sisa',
    async () => {
      const user = await account('naik@example.org');
      await pay(kit, user, 'plus');
      await pay(kit, user, 'plus');
      let [first, second] = await periods(user);
      assert.deepEqual(second.starts_at, first.ends_at);
      assert.equal((await user.post('/billing/quote', { plan: 'premium' })).kind, 'upgrade');
      const { bonus_ms } = await user.post('/billing/quote', { plan: 'premium' });
      const expected = ((second.ends_at - now()) * 29000) / 89000;
      assert.ok(Math.abs(bonus_ms - expected) < 60000);
      const { order } = await pay(kit, user, 'premium');
      const rows = await periods(user);
      assert.deepEqual(
        rows.map((row) => row.status),
        ['converted', 'converted', 'active'],
      );
      assert.equal((await rights(user)).cloudBytes, 100_000_000_000);
      // Downgrade menunggu akhir periode yang sudah dibayar.
      const down = await user.post('/billing/quote', { plan: 'plus' });
      assert.equal(down.kind, 'downgrade');
      assert.deepEqual(new Date(down.starts_at), rows[2].ends_at);
      // Refund penuh memulihkan sisa dua periode Plus.
      await notify(midtrans.set(order.order_id, 'refund', { refund_amount: '89000.00' }));
      const restored = await rights(user);
      assert.deepEqual([restored.state, restored.cloudBytes], ['active', 25_000_000_000]);
      assert.ok(Math.abs(new Date(restored.paidUntil) - second.ends_at) < 60000);
      assert.equal((await user.get('/billing')).orders[0].status, 'refunded');
    },
  );

  await t.test('Refund sebagian mempertahankan hak, chargeback mencabutnya', async () => {
    const user = await account('kembali@example.org');
    const { order } = await pay(kit, user, 'plus');
    await notify(midtrans.set(order.order_id, 'partial_refund', { refund_amount: '9000.00' }));
    const [row] = (await user.get('/billing')).orders;
    assert.deepEqual([row.status, row.refunded_idr], ['partially_refunded', 9000]);
    assert.equal((await rights(user)).state, 'active');
    await notify(midtrans.set(order.order_id, 'chargeback'));
    assert.equal((await rights(user)).state, 'grace');
    await notify(midtrans.set(order.order_id, 'settlement'));
    assert.equal((await rights(user)).state, 'grace');
  });

  await t.test('Tenggang membuka baca saja, lalu berhenti tanpa menghapus', async () => {
    const user = await account('tenggang@example.org');
    await pay(kit, user, 'plus');
    await user.patch('/storage', { destination: 'gcs' });
    const images = await user.upload('photo', await image());
    try {
      clock.offset = 40 * day;
      assert.equal((await rights(user)).state, 'grace');
      const code = await user.upload('photo', await image(), { status: 403 });
      assert.equal(code, 'CLOUD_PLAN_REQUIRED');
      assert.equal((await user.raw('GET', '/media/' + images.original.id)).statusCode, 200);
      const view = await user.get('/storage');
      assert.equal(view.needs_choice, true);
      assert.equal(view.destination, 'gcs');
      clock.offset = 80 * day;
      assert.equal(await user.get('/media/' + images.original.id, 403), 'CLOUD_SUSPENDED');
      await user.post('/media/' + images.original.id + '/url', undefined, 403);
      assert.equal(kit.cloud.objects.size >= 3, true);
      await pay(kit, user, 'plus');
      assert.equal((await user.raw('GET', '/media/' + images.original.id)).statusCode, 200);
    } finally {
      clock.offset = 0;
    }
  });

  await t.test('Pilihan perpanjangan tersimpan dan divalidasi', async () => {
    const user = await account('pilihan@example.org');
    await user.patch('/billing', { renew: false, next_plan: 'plus' });
    const { renew, next_plan } = await user.get('/billing');
    assert.deepEqual([renew, next_plan], [false, 'plus']);
    await user.patch('/billing', { next_plan: 'personal' }, 400);
    await user.patch('/billing', {}, 400);
  });
});
