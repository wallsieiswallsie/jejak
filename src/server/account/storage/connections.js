import { createHash, randomBytes, randomUUID } from 'node:crypto';
import Boom from '@hapi/boom';
import { ownedRows, sessionUserId } from '../ownership.js';
import { driveClient } from './drive.js';
import { problem, problemCode } from './errors.js';

const table = 'life_archive.storage_connections';
const provider = 'google_drive';
const stateTtl = 10 * 60 * 1000;
const digest = (value) => createHash('sha256').update(value).digest('hex');

// Cukup untuk mengenali akun sendiri tanpa menampilkan alamat lengkap.
export function maskEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 1) return '';
  return email.slice(0, 1) + '•••' + email.slice(at);
}

export function createConnections(db, config, { oauth, driveOptions } = {}) {
  const keys = config?.keys;
  const cache = new Map();
  const refreshing = new Map();
  const checked = new Map();
  const context = (row) => 'drive:' + row.user_id + ':' + row.public_id;

  async function refresh(id) {
    const row = await db(table).where({ id }).first();
    if (!row || row.status !== 'active' || !keys) throw problem('DRIVE_RECONNECT');
    let result;
    try {
      const old = keys.open(row.refresh_token, row.key_version, context(row));
      result = await oauth.refresh(old);
      const next = result.refreshToken ?? old;
      // Google boleh mengganti refresh token. Rotasi kunci juga ditulis di sini.
      if (next !== old || row.key_version !== keys.current) {
        const sealed = keys.seal(next, context(row));
        await db(table)
          .where({ id, refresh_token: row.refresh_token })
          .update({ refresh_token: sealed.value, key_version: sealed.version });
      }
    } catch (error) {
      if (problemCode(error) === 'DRIVE_RECONNECT') {
        // Prasyarat token lama mencegah koneksi ulang yang baru saja berhasil ikut ditandai putus.
        await db(table)
          .where({ id, refresh_token: row.refresh_token })
          .update({ status: 'needs_reauth' });
      }
      throw error;
    }
    const entry = { token: result.accessToken, expiresAt: result.expiresAt };
    cache.set(id, entry);
    return entry;
  }

  // rejected adalah token yang baru ditolak Google. Token yang lebih baru tidak perlu disegarkan lagi.
  async function access(id, rejected) {
    const known = cache.get(id);
    if (known && known.token !== rejected && known.expiresAt > Date.now() + 60000) return known;
    // Permintaan bersamaan menunggu satu penyegaran yang sama.
    if (!refreshing.has(id))
      refreshing.set(
        id,
        refresh(id).finally(() => refreshing.delete(id)),
      );
    return refreshing.get(id);
  }

  const client = (id) =>
    driveClient(async (rejected) => (await access(id, rejected)).token, driveOptions);

  // ID folder dicatat sebelum folder dibuat. Dua proses akan memakai ID yang sama.
  async function folder(connection, path, { retried = false } = {}) {
    const drive = client(connection.id);
    const row = { connection_id: connection.id, path };
    const rows = () => db('life_archive.storage_folders').where(row);
    let known = await rows().first();
    if (known?.confirmed) {
      // Folder yang dibuang pengguna akan ikut membuang unggahan baru, jadi periksa berkala.
      if (retried || checked.get(known.folder_id) > Date.now() - 300000) return known.folder_id;
      const saved = await drive.stat(known.folder_id).catch((error) => {
        if (problemCode(error) !== 'MEDIA_MISSING') throw error;
        return { trashed: true };
      });
      if (!saved.trashed) {
        checked.set(known.folder_id, Date.now());
        return known.folder_id;
      }
      await forgetFolders(connection);
      return folder(connection, path, { retried: true });
    }
    const slash = path.lastIndexOf('/');
    const parent = path && (await folder(connection, slash < 0 ? '' : path.slice(0, slash)));
    const { public_id: owner } = await db('life_archive.users')
      .where({ id: connection.user_id })
      .first('public_id');
    const tags = { jejakFolder: path || 'root', jejakOwner: owner };
    if (!known) {
      const found = await drive.findFolder(tags);
      const [created] = found ? [] : await drive.generateIds(1);
      await db('life_archive.storage_folders')
        .insert({
          ...row,
          user_id: connection.user_id,
          folder_id: found ?? created,
          confirmed: !!found,
        })
        .onConflict(['connection_id', 'path'])
        .ignore();
      known = await rows().first();
    }
    if (!known.confirmed) {
      try {
        await drive.createFolder(
          known.folder_id,
          path ? path.slice(slash + 1) : 'JEJAK',
          parent,
          tags,
        );
      } catch (error) {
        // Folder induk sudah dibuang pengguna. Catat ulang satu kali dari akar.
        if (problemCode(error) !== 'MEDIA_MISSING' || retried) throw error;
        await forgetFolders(connection);
        return folder(connection, path, { retried: true });
      }
      await rows().update({ confirmed: true });
    }
    return known.folder_id;
  }

  function forgetFolders(connection) {
    return db('life_archive.storage_folders').where({ connection_id: connection.id }).delete();
  }

  async function current(credentials, client = db) {
    return ownedRows(client, 'storage_connections', credentials)
      .where({ provider })
      .orderByRaw("status = 'disconnected', updated_at DESC")
      .first();
  }

  return {
    enabled: !!config,
    picker: config?.picker ?? null,
    client,
    folder,
    forgetFolders,
    current,
    forget: (id) => cache.delete(id),
    accessToken: (id) => access(id),

    async begin(credentials) {
      if (!config) throw problem('NOT_CONFIGURED');
      const user_id = sessionUserId(credentials);
      const session = await db('life_archive.sessions')
        .where({ public_id: credentials.sessionId, user_id })
        .first('id');
      if (!session) throw Boom.unauthorized(null, 'Session');
      await db('life_archive.oauth_states').where('expires_at', '<', db.fn.now()).delete();
      const state = randomBytes(32).toString('base64url');
      const { url, codeVerifier } = await oauth.begin(state);
      const state_hash = digest(state);
      const sealed = keys.seal(codeVerifier, 'state:' + state_hash);
      await db('life_archive.oauth_states').insert({
        user_id,
        session_id: session.id,
        state_hash,
        verifier: sealed.value,
        key_version: sealed.version,
        expires_at: new Date(Date.now() + stateTtl),
      });
      return { url };
    },

    async complete(credentials, { code, state }) {
      if (!config) throw problem('NOT_CONFIGURED');
      const user_id = sessionUserId(credentials);
      const state_hash = digest(state);
      const [saved] = await db('life_archive.oauth_states')
        .where({ state_hash, user_id })
        .where('expires_at', '>', db.fn.now())
        .whereIn(
          'session_id',
          db('life_archive.sessions').where({ public_id: credentials.sessionId }).select('id'),
        )
        .delete()
        .returning(['verifier', 'key_version']);
      if (!saved) throw problem('OAUTH_STATE');
      const verifier = keys.open(saved.verifier, saved.key_version, 'state:' + state_hash);
      const tokens = await oauth.exchange(code, verifier);
      const about = await driveClient(async () => tokens.accessToken, driveOptions).about();
      const row = await db.transaction(async (trx) => {
        await trx('life_archive.users').where({ id: user_id }).forNoKeyUpdate().first('id');
        const rows = await trx(table).where({ user_id, provider });
        const same = rows.find((item) => item.account_id === about.accountId);
        const other = rows.filter((item) => item !== same);
        for (const item of other) {
          const used = await trx('life_archive.media_locations')
            .where({ user_id, connection_id: item.id })
            .whereIn('status', ['active', 'changed', 'missing'])
            .first('id');
          if (used) throw problem('DRIVE_ACCOUNT_MISMATCH');
        }
        // Koneksi lama tanpa media tidak lagi diperlukan, tetapi riwayatnya dipertahankan.
        await trx(table)
          .where({ user_id, provider })
          .whereNot('account_id', about.accountId)
          .update({ status: 'disconnected', refresh_token: null, key_version: null });
        const public_id = same?.public_id ?? randomUUID();
        const values = {
          account_label: maskEmail(about.email),
          status: 'active',
          verified_at: new Date(),
        };
        if (tokens.refreshToken) {
          const sealed = keys.seal(tokens.refreshToken, context({ user_id, public_id }));
          values.refresh_token = sealed.value;
          values.key_version = sealed.version;
        } else if (!same?.refresh_token) throw problem('DRIVE_RECONNECT');
        const [result] = same
          ? await trx(table).where({ id: same.id }).update(values).returning('*')
          : await trx(table)
              .insert({ user_id, public_id, provider, account_id: about.accountId, ...values })
              .returning('*');
        await trx('life_archive.storage_preferences')
          .insert({ user_id, destination: provider })
          .onConflict('user_id')
          .merge({
            destination: trx.raw('coalesce(storage_preferences.destination, excluded.destination)'),
          });
        return result;
      });
      cache.set(row.id, { token: tokens.accessToken, expiresAt: tokens.expiresAt });
      const root = await folder(row, '');
      await db(table).where({ id: row.id }).update({ folder_id: root });
      return { connected: true };
    },

    // Token dihapus di sini, tetapi akses tidak dicabut di Google. Pencabutan drive.file
    // memutus izin per berkas dan bisa membuat foto lama tidak terbaca sesudah disambung lagi.
    async disconnect(credentials) {
      const row = await current(credentials);
      if (!row || row.status === 'disconnected') return { connected: false };
      await db(table)
        .where({ id: row.id })
        .update({ status: 'disconnected', refresh_token: null, key_version: null });
      cache.delete(row.id);
      return { connected: false };
    },
  };
}
