import { createHash, timingSafeEqual } from 'node:crypto';
import { problem, transient } from '../storage/errors.js';
import { retry } from '../storage/retry.js';

const hosts = {
  sandbox: ['https://app.sandbox.midtrans.com', 'https://api.sandbox.midtrans.com'],
  production: ['https://app.midtrans.com', 'https://api.midtrans.com'],
};
const retryable = (error) => transient(error) || error.data === 'PAYMENT_DOWN';

// Nominal datang sebagai teks seperti "29000.00". Pecahan rupiah tidak pernah sah di sini.
export function wholeRupiah(value) {
  const match = /^(\d{1,15})(\.0{1,2})?$/.exec(String(value ?? ''));
  return match ? Number(match[1]) : null;
}

// Snap dengan halaman pembayaran milik Midtrans. JEJAK tidak pernah menerima data kartu.
export function midtransGateway({
  environment,
  serverKey,
  merchantId,
  signatureKeys,
  origins = hosts[environment],
  timeout = 15000,
}) {
  const [app, api] = origins;
  const authorization = 'Basic ' + Buffer.from(serverKey + ':').toString('base64');

  async function call(url, method, body) {
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          accept: 'application/json',
          authorization,
          ...(body && { 'content-type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
      });
      const data = await response.json();
      if (response.status >= 500 || response.status === 429) throw new Error();
      return { status: response.status, data };
    } catch (error) {
      // Isi galat Midtrans tidak diteruskan karena dapat memuat rincian permintaan.
      throw problem('PAYMENT_DOWN', error);
    }
  }

  function parse(data) {
    if (String(data?.status_code) === '404') return null;
    return {
      orderId: data.order_id,
      transactionId: data.transaction_id ?? '',
      merchantId: data.merchant_id ?? merchantId,
      amount: wholeRupiah(data.gross_amount),
      grossAmount: data.gross_amount ?? null,
      currency: data.currency ?? 'IDR',
      status: data.transaction_status ?? '',
      fraud: data.fraud_status ?? null,
      refunded: wholeRupiah(data.refund_amount) ?? 0,
    };
  }

  return {
    name: 'midtrans',
    environment,
    merchantId,
    verify({ order_id, status_code, gross_amount, signature_key }) {
      const given = Buffer.from(String(signature_key ?? ''));
      return signatureKeys.some((key) => {
        const expected = createHash('sha512')
          .update(String(order_id) + status_code + gross_amount + key)
          .digest('hex');
        return given.length === expected.length && timingSafeEqual(given, Buffer.from(expected));
      });
    },
    async create(order, finish) {
      const amount = Number(order.amount_idr);
      const { status, data } = await call(app + '/snap/v1/transactions', 'POST', {
        transaction_details: { order_id: order.order_id, gross_amount: amount },
        item_details: [
          {
            id: order.plan_code,
            name: ('JEJAK ' + order.plan_name + ' 1 bulan').slice(0, 50),
            price: amount,
            quantity: 1,
          },
        ],
        credit_card: { secure: true },
        expiry: {
          unit: 'minute',
          duration: Math.max(1, Math.round((order.expires_at - Date.now()) / 60000)),
        },
        ...(finish && { callbacks: { finish } }),
      });
      const url = URL.canParse(data?.redirect_url) && new URL(data.redirect_url);
      // Browser hanya boleh diarahkan ke halaman pembayaran resmi.
      if (status !== 201 || !url || url.origin !== app) throw problem('PAYMENT_DOWN');
      return url.href;
    },
    // null berarti Midtrans belum mencatat transaksi untuk pesanan ini.
    status(orderId) {
      return retry(
        async () => {
          const { status, data } = await call(
            api + '/v2/' + encodeURIComponent(orderId) + '/status',
            'GET',
          );
          if (status === 404) return null;
          if (status !== 200) throw problem('PAYMENT_DOWN');
          return parse(data);
        },
        { attempts: 3, when: retryable },
      );
    },
    async cancel(orderId) {
      const url = api + '/v2/' + encodeURIComponent(orderId) + '/cancel';
      await call(url, 'POST');
    },
  };
}
