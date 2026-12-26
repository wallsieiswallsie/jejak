import Boom from '@hapi/boom';
import { fields, validId, validText } from '../collection-validation.js';
import { isMediaId } from '../media/storage/keys.js';
import { destinations, mediaParams, uploadKey } from '../media/validation.js';
import { success } from '../response.js';
import { callbackPage, pickerPage } from './pages.js';

const fileId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{5,200}$/.test(value);

function check(valid, input) {
  if (!valid) throw Boom.badRequest();
  return input;
}

function destination(input) {
  fields(input, ['destination'], ['destination']);
  return check(destinations.includes(input.destination), input);
}

function completion(input) {
  fields(input, ['code', 'state'], ['code', 'state']);
  return check(
    [input.code, input.state].every((value) => validText(value, 2048) && value.length > 0),
    input,
  );
}

function linked(input) {
  fields(input, ['file_id'], ['file_id']);
  return check(fileId(input.file_id), input);
}

// Tanpa file_id, versi terbaru dari berkas yang sama diterima.
function replacement(input) {
  fields(input, ['file_id']);
  return check(input.file_id === undefined || fileId(input.file_id), input);
}

function mediaIds(input) {
  fields(input, ['ids'], ['ids']);
  const { ids } = input;
  return check(
    Array.isArray(ids) &&
      ids.length > 0 &&
      ids.length <= 100 &&
      ids.every(isMediaId) &&
      new Set(ids).size === ids.length,
    input,
  );
}

function scope(input) {
  fields(input, ['all', 'album', 'photos']);
  const { all, album, photos } = input;
  return check(
    Object.keys(input).length === 1 &&
      (all === undefined || all === true) &&
      (album === undefined || validId(album)) &&
      (photos === undefined ||
        (Array.isArray(photos) &&
          photos.length > 0 &&
          photos.length <= 500 &&
          photos.every(validId))),
    input,
  );
}

const states = ['unused', 'trashed'];
const actions = ['pause', 'resume', 'cancel', 'retry'];

function libraryQuery(query) {
  fields(query, ['state'], ['state']);
  return check(states.includes(query.state), query);
}

const jobParams = (params) =>
  check(isMediaId(params.id) && (!params.action || actions.includes(params.action)), params);

export function storageRoutes(service, connections, jobs, prefix) {
  const path = prefix + '/storage';
  const route = (method, url, validate, work) => ({
    method,
    path: path + url,
    options: { validate: { query: false, ...validate } },
    handler: async (request) => success(await work(request.auth.credentials, request)),
  });
  const page = (url, render) => ({
    method: 'GET',
    path: path + url,
    // Halaman statis. Parameter dari Google hanya dibaca browser dan dikirim lewat POST terikat sesi.
    options: { auth: false, validate: { query: true } },
    handler: (_, h) => render(h),
  });
  const none = { payload: false };
  const { library } = service;
  return [
    route('GET', '', {}, (who) => service.overview(who)),
    route('PATCH', '', { payload: destination }, (who, { payload }) =>
      service.choose(who, payload),
    ),
    page('/drive/callback', callbackPage),
    page('/drive/picker', pickerPage),
    route('POST', '/drive/connect', none, (who) => connections.begin(who)),
    route('POST', '/drive/complete', { payload: completion }, (who, { payload }) =>
      connections.complete(who, payload),
    ),
    route('POST', '/drive/disconnect', none, (who) => connections.disconnect(who)),
    route('GET', '/drive/space', {}, (who) => service.driveSpace(who)),
    route('POST', '/drive/picker-token', none, (who) => service.picker(who)),
    route('POST', '/drive/link', { payload: linked }, (who, request) =>
      service.link(who, request.payload, uploadKey(request)),
    ),
    {
      ...route(
        'POST',
        '',
        { params: mediaParams, payload: replacement },
        (who, { params, payload }) => library.replace(who, params.id, payload.file_id),
      ),
      path: prefix + '/media/{id}/replace',
    },
    route('GET', '/media', { query: libraryQuery }, (who, { query }) =>
      library.list(who, query.state),
    ),
    route('POST', '/media/trash', { payload: mediaIds }, (who, { payload }) =>
      library.trash(who, payload.ids),
    ),
    route('POST', '/media/restore', { payload: mediaIds }, (who, { payload }) =>
      library.restore(who, payload.ids),
    ),
    route('GET', '/jobs', {}, (who) => jobs.list(who)),
    route('POST', '/jobs/preview', { payload: scope }, (who, { payload }) =>
      jobs.preview(who, payload),
    ),
    route('POST', '/jobs', { payload: scope }, (who, { payload }) => jobs.create(who, payload)),
    route('POST', '/jobs/{id}/restore', { ...none, params: jobParams }, (who, { params }) =>
      jobs.restore(who, params.id),
    ),
    route(
      'POST',
      '/jobs/{id}/trash-sources',
      { ...none, params: jobParams },
      async (who, { params }) => library.trashSources(who, await jobs.jobId(who, params.id)),
    ),
    route('POST', '/jobs/{id}/{action}', { ...none, params: jobParams }, (who, { params }) =>
      jobs.control(who, params.id, params.action),
    ),
  ];
}
