import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

// Server HTTP loopback untuk tes. SDK dan klien asli berbicara ke sini, tidak pernah ke internet.
async function listen(t, handler) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      await handler(req, res, url, Buffer.concat(chunks));
    } catch (error) {
      res.writeHead(500).end(String(error));
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return 'http://127.0.0.1:' + server.address().port;
}

function send(res, status, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  res.writeHead(status, { 'content-type': raw ? 'image/png' : 'application/json', ...headers });
  res.end(raw ? body : JSON.stringify(body ?? {}));
}

const md5 = (bytes, encoding = 'hex') => createHash('md5').update(bytes).digest(encoding);

function multipart(body, type) {
  const boundary = Buffer.from('--' + /boundary="?([^";]+)"?/.exec(type)[1]);
  const parts = [];
  let start = body.indexOf(boundary);
  while (start >= 0) {
    const end = body.indexOf(boundary, start + boundary.length);
    if (end < 0) break;
    const part = body.subarray(start + boundary.length + 2, end - 2);
    parts.push(part.subarray(part.indexOf('\r\n\r\n') + 4));
    start = end;
  }
  return parts;
}

// Akun Google tiruan dengan OAuth dan Drive v3. drive.file berarti hanya berkas aplikasi terlihat.
export async function fakeGoogle(t) {
  const scope = 'https://www.googleapis.com/auth/drive.file';
  const state = {
    files: new Map(),
    // Akun yang akan dipilih pengguna pada layar izin berikutnya.
    account: { permissionId: 'akun-1', emailAddress: 'nara@example.org' },
    codes: new Map(),
    refresh: new Map(),
    access: new Map(),
    calls: [],
    refreshes: 0,
    // Antrean galat: setiap entri dipakai satu kali oleh permintaan Drive yang cocok.
    failures: [],
    scope,
    limit: '1000000000',
    delay: 0,
  };
  let sequence = 0;
  const origin = await listen(t, async (req, res, url, body) => {
    const route = req.method + ' ' + url.pathname;
    if (route === 'POST /token') {
      const form = new URLSearchParams(body.toString());
      const issue = (account, extra) => {
        const token = 'akses-' + ++sequence;
        state.access.set(token, account);
        send(res, 200, {
          access_token: token,
          expires_in: 3600,
          token_type: 'Bearer',
          scope: state.scope,
          ...extra,
        });
      };
      if (form.get('grant_type') === 'authorization_code') {
        const entry = state.codes.get(form.get('code'));
        state.codes.delete(form.get('code'));
        const challenge = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        if (!entry || entry.challenge !== challenge)
          return send(res, 400, { error: 'invalid_grant' });
        const refresh = 'segar-' + ++sequence;
        state.refresh.set(refresh, entry.account);
        return issue(entry.account, { refresh_token: refresh });
      }
      state.refreshes++;
      const account = state.refresh.get(form.get('refresh_token'));
      return account ? issue(account) : send(res, 400, { error: 'invalid_grant' });
    }
    const account = state.access.get(req.headers.authorization?.slice(7));
    if (!account) return send(res, 401, { error: { errors: [{ reason: 'authError' }] } });
    state.calls.push(route + url.search);
    if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay));
    const failure = state.failures.findIndex((item) => item.match.test(route + url.search));
    if (failure >= 0) {
      const { status, reason, headers } = state.failures.splice(failure, 1)[0];
      return send(res, status, { error: { errors: [{ reason }] } }, headers);
    }
    const missing = () => send(res, 404, { error: { errors: [{ reason: 'notFound' }] } });
    const visible = (id) => {
      const file = state.files.get(id);
      return file?.owner === account.permissionId ? file : undefined;
    };
    const meta = (file) => ({
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      trashed: file.trashed,
      ownedByMe: true,
      appProperties: file.appProperties,
      parents: file.parents,
      ...(file.bytes && { size: String(file.bytes.length), md5Checksum: md5(file.bytes) }),
    });
    const create = (data, bytes) => {
      if (state.files.has(data.id)) return send(res, 409, {});
      if (data.parents?.some((id) => !visible(id))) return missing();
      const file = { trashed: false, ...data, owner: account.permissionId, bytes };
      state.files.set(data.id, file);
      send(res, 200, meta(file));
    };
    if (url.pathname === '/drive/v3/about')
      return send(res, 200, {
        user: account,
        storageQuota: { ...(state.limit && { limit: state.limit }), usage: '1234' },
      });
    if (url.pathname === '/drive/v3/files/generateIds')
      return send(res, 200, {
        ids: Array.from({ length: Number(url.searchParams.get('count')) }, () =>
          randomUUID().replaceAll('-', ''),
        ),
      });
    if (url.pathname === '/upload/drive/v3/files') {
      if (url.searchParams.get('uploadType') === 'resumable') {
        const id = 'sesi' + ++sequence;
        state.codes.set(id, JSON.parse(body));
        return send(res, 200, {}, { location: origin + '/upload/session/' + id });
      }
      const [data, bytes] = multipart(body, req.headers['content-type']);
      return create(JSON.parse(data), bytes);
    }
    if (url.pathname.startsWith('/upload/session/'))
      return create(state.codes.get(url.pathname.split('/').pop()), body);
    if (url.pathname === '/drive/v3/files') {
      if (req.method === 'POST') return create(JSON.parse(body));
      const q = url.searchParams.get('q');
      const tags = [...q.matchAll(/key='([^']+)' and value='([^']+)'/g)];
      const found = [...state.files.values()].filter(
        (file) =>
          file.owner === account.permissionId &&
          !file.trashed &&
          tags.every(([, key, value]) => file.appProperties?.[key] === value),
      );
      return send(res, 200, { files: found.map(({ id }) => ({ id })) });
    }
    const file = visible(decodeURIComponent(url.pathname.split('/').pop()));
    if (!file) return missing();
    if (req.method === 'DELETE') {
      state.files.delete(file.id);
      return res.writeHead(204).end();
    }
    if (req.method === 'PATCH') Object.assign(file, JSON.parse(body));
    if (url.searchParams.get('alt') === 'media') return send(res, 200, file.bytes);
    send(res, 200, meta(file));
  });
  return {
    ...state,
    state,
    origin,
    endpoints: { oauth2TokenUrl: origin + '/token' },
    // Meniru layar izin Google: menerima URL otorisasi, mengembalikan parameter redirect.
    consent(link) {
      const query = new URL(link).searchParams;
      const code = 'kode-' + ++sequence;
      state.codes.set(code, { account: state.account, challenge: query.get('code_challenge') });
      return { code, state: query.get('state'), query };
    },
    // Berkas yang sudah ada di Drive sebelum JEJAK dan dipilih lewat Picker.
    addFile(bytes, mimeType = 'image/png', name = 'liburan.png') {
      const id = 'pilihan' + ++sequence;
      const { permissionId: owner } = state.account;
      state.files.set(id, { id, name, mimeType, trashed: false, owner, bytes });
      return id;
    },
  };
}

// JSON API Cloud Storage yang cukup untuk SDK resmi: unggah multipart, metadata, unduh, hapus, daftar.
export async function fakeGcs(t, bucket) {
  const { crc32c } = await import('./crc32c.js');
  const state = { objects: new Map(), calls: [], failures: [], delay: 0 };
  let generation = 1700000000000000;
  const origin = await listen(t, async (req, res, url, body) => {
    const route = req.method + ' ' + url.pathname;
    state.calls.push(route + url.search);
    if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay));
    const failure = state.failures.findIndex((item) => item.match.test(route + url.search));
    if (failure >= 0) {
      const entry = state.failures.splice(failure, 1)[0];
      if (!entry.after) return send(res, entry.status, { error: { code: entry.status } });
    }
    const meta = (object) => ({
      name: object.name,
      bucket,
      size: String(object.bytes.length),
      generation: object.generation,
      md5Hash: md5(object.bytes, 'base64'),
      crc32c: crc32c(object.bytes),
      contentType: object.type,
      timeCreated: object.created.toISOString(),
    });
    if (req.method === 'POST' && url.pathname.endsWith('/o')) {
      const [data, bytes] = multipart(body, req.headers['content-type']);
      const { name = url.searchParams.get('name'), contentType } = JSON.parse(data);
      const key = url.searchParams.get('name') ?? name;
      if (url.searchParams.get('ifGenerationMatch') === '0' && state.objects.has(key))
        return send(res, 412, { error: { code: 412 } });
      const object = {
        name: key,
        bytes,
        type: contentType,
        generation: String(++generation),
        created: new Date(),
      };
      state.objects.set(key, object);
      return send(res, 200, meta(object));
    }
    if (url.pathname.endsWith('/o'))
      return send(res, 200, { items: [...state.objects.values()].map(meta) });
    const object = state.objects.get(decodeURIComponent(url.pathname.split('/o/')[1]));
    const wanted = url.searchParams.get('generation');
    if (!object || (wanted && wanted !== object.generation))
      return send(res, 404, { error: { code: 404 } });
    if (req.method === 'DELETE') {
      state.objects.delete(object.name);
      return res.writeHead(204).end();
    }
    if (url.searchParams.get('alt') === 'media')
      return send(res, 200, object.bytes, {
        'x-goog-hash': 'crc32c=' + crc32c(object.bytes) + ',md5=' + md5(object.bytes, 'base64'),
        'x-goog-generation': object.generation,
      });
    send(res, 200, meta(object));
  });
  return { ...state, state, origin };
}

// Snap dan API status Midtrans. Status tiap pesanan diatur langsung oleh tes.
export async function fakeMidtrans(t, { serverKey, merchantId }) {
  const orders = new Map();
  const created = [];
  const state = { down: false };
  const origin = await listen(t, async (req, res, url, body) => {
    const expected = 'Basic ' + Buffer.from(serverKey + ':').toString('base64');
    if (req.headers.authorization !== expected) return send(res, 401, {});
    if (state.down) return send(res, 503, {});
    if (url.pathname === '/snap/v1/transactions') {
      const order = JSON.parse(body);
      created.push(order);
      const { order_id } = order.transaction_details;
      return send(res, 201, { token: 'uji', redirect_url: origin + '/snap/v4/' + order_id });
    }
    const [, , id, action] = url.pathname.split('/');
    if (action === 'cancel') {
      if (orders.has(id)) orders.get(id).transaction_status = 'cancel';
      return send(res, 200, { status_code: '200' });
    }
    const order = orders.get(id);
    send(res, 200, order ?? { status_code: '404', status_message: 'not found' });
  });
  return {
    origin,
    orders,
    created,
    state,
    // Mengubah status di Midtrans lalu menyusun notifikasi bertanda tangan untuk status itu.
    set(orderId, status, fields = {}, key = serverKey) {
      const amount = created.find((o) => o.transaction_details.order_id === orderId)
        .transaction_details.gross_amount;
      const order = {
        order_id: orderId,
        transaction_id: 'trx-' + orderId.slice(-6),
        merchant_id: merchantId,
        gross_amount: amount + '.00',
        currency: 'IDR',
        transaction_status: status,
        status_code: status === 'pending' ? '201' : '200',
        fraud_status: 'accept',
        ...fields,
      };
      orders.set(orderId, order);
      const text = order.order_id + order.status_code + order.gross_amount + key;
      return { ...order, signature_key: createHash('sha512').update(text).digest('hex') };
    },
  };
}
