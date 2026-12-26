import Boom from '@hapi/boom';
import { fields, validText } from '../collection-validation.js';
import { success } from '../response.js';

const planCode = (value) => typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value);

function planInput(input) {
  fields(input, ['plan'], ['plan']);
  if (!planCode(input.plan)) throw Boom.badRequest();
  return input;
}

function orderParams(params) {
  if (!/^[A-Za-z0-9._~-]{1,50}$/.test(params.id)) throw Boom.badRequest();
  return params;
}

function preferences(input) {
  fields(input, ['renew', 'next_plan']);
  if (
    !Object.keys(input).length ||
    (input.renew !== undefined && typeof input.renew !== 'boolean') ||
    (input.next_plan != null && !planCode(input.next_plan))
  )
    throw Boom.badRequest();
  return input;
}

// Midtrans mengirim lebih banyak kolom daripada yang dipakai. Hanya kolom tanda tangan yang dibaca.
function notification(input) {
  const names = ['order_id', 'status_code', 'gross_amount', 'signature_key'];
  if (!input || typeof input !== 'object' || !names.every((name) => validText(input[name], 200)))
    throw Boom.badRequest();
  return Object.fromEntries(names.map((name) => [name, input[name]]));
}

export function billingRoutes(billing, prefix) {
  const path = prefix + '/billing';
  const route = (method, url, validate, handler, options = {}) => ({
    method,
    path: path + url,
    options: { ...options, validate: { query: false, ...validate } },
    handler,
  });
  const user = (work) => async (request) =>
    success(await work(request.auth.credentials, request.params.id ?? request.payload));
  const empty = { params: orderParams, payload: false };
  return [
    route('GET', '', {}, user(billing.overview)),
    route('PATCH', '', { payload: preferences }, user(billing.preferences)),
    route('POST', '/quote', { payload: planInput }, (request) =>
      user((who, { plan }) => billing.quote(who, plan))(request),
    ),
    route('POST', '/orders', { payload: planInput }, (request) =>
      user((who, { plan }) => billing.checkout(who, plan))(request),
    ),
    route('POST', '/orders/{id}/refresh', empty, user(billing.refresh)),
    route('POST', '/orders/{id}/cancel', empty, user(billing.cancel)),
    route(
      'POST',
      '/midtrans/notification',
      { payload: notification },
      async (request) => success(await billing.notify(request.payload)),
      // Dipanggil server Midtrans tanpa sesi. Rute ini memakai tanda tangan sebagai gantinya.
      { auth: false, app: { webhook: true }, payload: { maxBytes: 16384 } },
    ),
  ];
}
