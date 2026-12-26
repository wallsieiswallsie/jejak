import { randomBytes } from 'node:crypto';
import { problem, problemCode } from './errors.js';
import { retry } from './retry.js';

const folderMime = 'application/vnd.google-apps.folder';
const fields = 'id,name,mimeType,md5Checksum,size,trashed,ownedByMe,appProperties';
const multipartLimit = 5_000_000;
const limitReasons = ['rateLimitExceeded', 'userRateLimitExceeded', 'sharingRateLimitExceeded'];
const fullReasons = ['storageQuotaExceeded', 'teamDriveFileLimitExceeded'];

async function failure(response) {
  const body = await response.json().catch(() => null);
  const reason = body?.error?.errors?.[0]?.reason;
  const { status } = response;
  let error;
  if (fullReasons.includes(reason)) error = problem('DRIVE_FULL');
  else if (status === 429 || limitReasons.includes(reason)) error = problem('PROVIDER_LIMIT');
  else if (status === 401) error = problem('DRIVE_RECONNECT');
  else if (status === 403) error = problem('DRIVE_FORBIDDEN');
  else if (status === 404) error = problem('MEDIA_MISSING');
  else error = problem('PROVIDER_DOWN');
  error.providerStatus = status;
  const after = Number(response.headers.get('retry-after'));
  if (Number.isFinite(after) && after > 0) error.retryAfter = after;
  return error;
}

async function readLimited(response, size) {
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > size) {
      // Berhenti membaca agar berkas yang membengkak tidak memenuhi memori.
      await response.body.cancel?.().catch(() => {});
      throw problem('MEDIA_CHANGED');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

// token(rejected) memberi access token yang berlaku. Seluruh panggilan memakai identitas koneksi itu.
export function driveClient(
  token,
  { origin = 'https://www.googleapis.com', timeout = 30000 } = {},
) {
  async function send(url, options = {}, accept = [], attempts) {
    return retry(async () => {
      let rejected;
      for (const last of [false, true]) {
        rejected = await token(rejected);
        const authorization = 'Bearer ' + rejected;
        let response;
        try {
          response = await fetch(url, {
            ...options,
            headers: { ...options.headers, authorization },
            redirect: 'error',
            signal: AbortSignal.timeout(timeout),
          });
        } catch (error) {
          throw problem('PROVIDER_DOWN', error);
        }
        if (response.ok || accept.includes(response.status)) return response;
        const error = await failure(response);
        // Access token bisa dicabut sebelum waktunya. Segarkan satu kali saja.
        if (response.status !== 401 || last) throw error;
      }
    }, attempts && { attempts });
  }
  const api = (path, params) =>
    origin + '/drive/v3/' + path + (params ? '?' + new URLSearchParams(params) : '');
  const json = async (url, options) => (await send(url, options)).json();
  const write = (method, body) => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  async function stat(id) {
    const file = await json(api('files/' + encodeURIComponent(id), { fields }));
    return {
      size: Number(file.size),
      version: file.md5Checksum ?? null,
      mime: file.mimeType,
      name: file.name,
      trashed: !!file.trashed,
      tags: file.appProperties ?? {},
    };
  }

  return {
    provider: 'google_drive',
    stat,
    async about() {
      const { user, storageQuota = {} } = await json(
        api('about', { fields: 'user(permissionId,emailAddress),storageQuota' }),
      );
      const number = (value) => (value === undefined ? null : Number(value));
      return {
        accountId: user.permissionId,
        email: user.emailAddress ?? '',
        // limit tidak ada pada akun tanpa batas. Biarkan null dan jangan mengarang sisanya.
        limit: number(storageQuota.limit),
        usage: number(storageQuota.usage),
      };
    },
    async generateIds(count) {
      return (await json(api('files/generateIds', { count, space: 'drive', type: 'files' }))).ids;
    },
    async findFolder(tags) {
      const q = Object.entries(tags)
        .map(([key, value]) => `appProperties has { key='${key}' and value='${value}' }`)
        .concat(`mimeType='${folderMime}'`, 'trashed=false')
        .join(' and ');
      const { files } = await json(api('files', { q, fields: 'files(id)', pageSize: 2 }));
      return files[0]?.id;
    },
    async createFolder(id, name, parent, appProperties) {
      const body = { id, name, mimeType: folderMime, appProperties };
      if (parent) body.parents = [parent];
      // 409 berarti percobaan sebelumnya dengan ID yang sama sudah berhasil.
      const response = await send(api('files', { fields: 'id' }), write('POST', body), [409]);
      await response.body?.cancel();
    },
    async put(id, bytes, mime, { parent, name, appProperties }) {
      const meta = { id, name, mimeType: mime, parents: [parent], appProperties };
      const upload = origin + '/upload/drive/v3/files?fields=id,md5Checksum,size&uploadType=';
      let response;
      if (bytes.length <= multipartLimit) {
        const boundary = 'jejak' + randomBytes(16).toString('hex');
        const body = Buffer.concat([
          Buffer.from(
            `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
              `--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
          ),
          bytes,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]);
        response = await send(
          upload + 'multipart',
          {
            method: 'POST',
            headers: { 'content-type': 'multipart/related; boundary=' + boundary },
            body,
          },
          [409],
        );
      } else {
        const start = write('POST', meta);
        start.headers['x-upload-content-type'] = mime;
        start.headers['x-upload-content-length'] = String(bytes.length);
        // Sesi yang terputus dimulai lagi dari awal. ID yang sama mencegah berkas ganda.
        response = await retry(async () => {
          const opened = await send(upload + 'resumable', start, [409], 1);
          await opened.body?.cancel();
          if (opened.status === 409) return opened;
          const session = new URL(opened.headers.get('location'));
          if (session.origin !== origin) throw problem('PROVIDER_DOWN');
          return send(
            session,
            { method: 'PUT', headers: { 'content-type': mime }, body: bytes },
            [409],
            1,
          );
        });
      }
      if (!response.bodyUsed) await response.body?.cancel().catch(() => {});
      const saved = await stat(id);
      if (saved.size !== bytes.length || saved.tags.jejakAsset !== appProperties.jejakAsset)
        throw problem('PROVIDER_DOWN');
      return { key: id, version: saved.version };
    },
    async get(id, size) {
      const response = await send(api('files/' + encodeURIComponent(id), { alt: 'media' }));
      const bytes = await readLimited(response, size);
      if (bytes.length !== size) throw problem('MEDIA_CHANGED');
      return bytes;
    },
    async trash(id, trashed = true) {
      await json(
        api('files/' + encodeURIComponent(id), { fields: 'id' }),
        write('PATCH', { trashed }),
      );
    },
    // Hanya untuk objek dari unggahan yang tidak pernah terdaftar. Penanda diperiksa lebih dulu.
    async discard(id, asset) {
      try {
        const saved = await stat(id);
        if (saved.tags.jejakAsset !== asset) return;
        const response = await send(api('files/' + encodeURIComponent(id)), { method: 'DELETE' });
        await response.body?.cancel();
      } catch (error) {
        if (problemCode(error) !== 'MEDIA_MISSING') throw error;
      }
    },
  };
}
