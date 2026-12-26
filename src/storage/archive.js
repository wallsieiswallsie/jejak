import { basicState } from '../model/core.js';
import { copyJourney } from '../model/journey.js';
import { removals } from '../model/removals.js';
import { journal, stickerAssets } from '../model/queries.js';
import { session, storage } from '../model/session.js';
import { byId } from '../shared/helpers.js';
import { browserStore } from './indexed-db.js';
import { serverStore } from './server.js';

let store;
let savedLabel = 'Tersimpan di browser ini';
let current = null;
let pending = false;
let dirty = false;
let conflict = false;

export const hasChanges = () => dirty;
export const isSaving = () => !!current;
export function discardAndReload() {
  dirty = false;
  location.reload();
}

function saveStatus(state, label, warning = '') {
  const el = byId('saveStatus');
  el.textContent = label;
  el.dataset.state = state;
  byId('saveWarning').hidden = !warning;
  byId('saveMessage').textContent = warning;
}

function failed(status) {
  const message =
    status === 409
      ? 'Arsip di server sudah berubah. Unduh cadangan tab ini, lalu muat ulang.'
      : status === 413
        ? 'Arsip melebihi batas 64 MiB. Unduh cadangan sebelum mengurangi ukuran arsip.'
        : 'Perubahan belum tersimpan. Jangan tutup tab ini.';
  saveStatus('failed', storage.readFailed ? 'Mode sesi' : 'Belum tersimpan', message);
}

// Keep one write in flight. Edits made during that request are sent with its new revision.
// Hasilnya true bila semua perubahan sampai saat itu sudah tersimpan.
export async function save() {
  if (storage.loadingArchive) return false;
  session.state.leafSide = session.pageTarget;
  dirty = true;
  if (storage.readFailed) {
    failed();
    return false;
  }
  if (conflict) return false;
  pending = true;
  current ??= flush();
  await current;
  return !dirty;
}

async function flush() {
  saveStatus('saving', 'Menyimpan…');
  try {
    while (pending) {
      pending = false;
      await store.write(session.state, removals());
    }
    dirty = false;
    saveStatus('saved', savedLabel);
  } catch (error) {
    if (document.body.dataset.storage === 'account') {
      conflict = error.status === 409 || error.status === 404;
      byId('retrySave').hidden = conflict;
      saveStatus(
        'failed',
        'Belum tersimpan',
        conflict
          ? 'Data akun berubah. Unduh cadangan tab ini sebelum memuat ulang.'
          : store.describeError(error) + ' Perubahan masih ada di tab ini.',
      );
    } else failed(error.status);
  } finally {
    current = null;
  }
}

export async function start(render, account) {
  if (account) {
    store = account.store;
    savedLabel = 'Tersimpan di akun';
    byId('backupLocation').textContent =
      'Cadangan versi 4 menyertakan gambar, jurnal, album, stiker dan riwayat lokasi di Linimasa. Pulihkan di pratinjau, arsip lokal atau akun kosong. Migrasi tidak dapat menimpa akun ini.';
    session.state = account.state;
    session.pageTarget = session.state.leafSide === 1 ? 1 : 0;
    storage.loadingArchive = false;
    render();
    if (account.created) return save();
    saveStatus('saved', savedLabel);
    return;
  }
  const server = document.body.dataset.storage === 'postgres';
  store = server ? serverStore() : browserStore();
  if (server) {
    savedLabel = 'Tersimpan di PostgreSQL';
    byId('backupLocation').textContent =
      'Server menyimpan satu arsip PostgreSQL untuk semua browser yang terhubung. Unduh cadangan secara berkala.';
  }
  render();
  document.body.inert = true;
  document.body.classList.add('loading-archive');
  let empty = false;
  try {
    const state = await store.read();
    if (state == null) {
      empty = true;
    } else {
      if (!basicState(state)) throw new Error('Arsip tidak valid.');
      // Arsip lama belum punya koleksi perjalanan.
      session.state = { ...state, ...copyJourney(state) };
      session.state.spread = Math.max(0, Math.min(state.spread || 0, journal().spreads.length - 1));
      session.pageTarget = state.leafSide === 1 ? 1 : 0;
      stickerAssets();
      saveStatus('saved', savedLabel);
    }
  } catch {
    storage.readFailed = true;
    saveStatus('failed', 'Mode sesi', 'Arsip gagal dibaca. Unduh cadangan sebelum menutup tab.');
  } finally {
    storage.loadingArchive = false;
    document.body.classList.remove('loading-archive');
    document.body.inert = false;
  }
  render();
  if (empty) await save();
}

export function bindStorageArchive() {
  window.addEventListener('beforeunload', (event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = true;
  });
  byId('retrySave').onclick = async () => {
    if (!storage.readFailed) return save();
    const button = byId('retrySave');
    button.disabled = true;
    try {
      if ((await store.read()) != null) {
        saveStatus(
          'failed',
          'Mode sesi',
          'Arsip sebelumnya ditemukan. Unduh pekerjaan sesi ini, lalu muat ulang untuk menjaga keduanya.',
        );
        return;
      }
      storage.readFailed = false;
      await save();
    } catch {
      failed();
    } finally {
      button.disabled = false;
    }
  };
}
