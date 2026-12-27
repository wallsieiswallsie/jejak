import { createElement } from 'react';
import { startUI } from '../app/App.tsx';
import { closeDialog, focus, isOpen, showDialog } from '../app/dialogs.ts';
import { accountMenu } from '../app/signal.ts';
import { storagePanel } from '../cloud/panel.ts';
import type { Overview } from '../cloud/types.ts';
import { mount } from '../main.js';
import type { Archive } from '../model/archive.ts';
import { defaultState } from '../model/defaults.js';
import { library } from '../model/library.js';
import { session } from '../model/session.ts';
import { importView } from '../photos/import.ts';
import { uid } from '../shared/helpers.js';
import { setMediaLoader } from '../shared/media.js';
import { apiClient, describeError } from '../storage/account/client.js';
import { materialize } from '../storage/account/export.js';
import { mediaLoader } from '../storage/account/loader.js';
import { accountStore } from '../storage/account/store.js';
import { discardAndReload, hasChanges, isSaving, save } from '../storage/archive.js';
import { stopRecording } from '../timeline/record-dialog.ts';
import { enableOnlineMap } from '../timeline/online/index.js';
import { Account } from '../views/Account.tsx';
import { bindAccountBackup } from './backup.ts';
import { gate, profile, say, show, type AccountActions } from './gate.ts';
import { bindMediaService, visit } from './media-service.ts';
import { bindMigration, resetMigration, restoreBookmark, startMigration } from './migration.ts';
import { photoPaging } from './paging.ts';
import { fetchProfile, forgetProfile, keepProfile, type Me } from './profile.ts';

interface Identity {
  userId: string;
  sessionId: string;
  expiresAt: string;
}
type Request = ReturnType<typeof apiClient>;
type Failure = Error & { status?: number };
type Store = ReturnType<typeof accountStore>;

const auth = apiClient();
const channel =
  typeof BroadcastChannel === 'function' ? new BroadcastChannel('jejak-account') : null;
let owner: string | undefined;
let identity: Identity | null = null;
let client: Request | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let mounted = false;
let store: Store;
let state: Archive;
let loader: ReturnType<typeof mediaLoader> | undefined;
let choosing = false;

// Bentuk jawaban mengikuti kontrak /api/v1. Server dan validateBackup memeriksa isinya.
function request(...args: Parameters<Request>): Promise<any> {
  if (!client)
    return Promise.reject(Object.assign(new Error('Sesi tidak aktif.'), { status: 401 }));
  return client(...args);
}

const panel = storagePanel({
  request: (path, method, data, options) => request(path, method, data, options),
  describe: describeError,
  visit,
  // Album yang belum tersimpan belum dikenal server.
  albums: () =>
    session.state.albums.flatMap(({ id, name }) => {
      const known = store?.albumId(id);
      return known && known !== 'demoTravel' ? [{ id: known, name }] : [];
    }),
  onOverview: () => destinationChosen(),
  onClose: () => destinationChosen(),
  onMoved: () => media.moved(),
  onReturn: (file) => media.returnPhoto(file),
});
const media = bindMediaService({
  request: (path, method, data, options) => request(path, method, data, options),
  store: () => store,
  panel,
  loader: () => loader,
});
const paging = photoPaging(() => store);

// Hasil dari jendela Google. Isinya hanya pemicu, keadaan sebenarnya selalu dibaca dari server.
if (typeof BroadcastChannel === 'function')
  new BroadcastChannel('jejak-storage').onmessage = ({ data }) => {
    if (!identity) return;
    if (data?.type === 'picked' && Array.isArray(data.files)) media.picked(data.files);
    if (data?.type === 'drive') panel.driveResult(data);
  };

// Gambar milik satu sesi. Pergantian akun atau sesi membuang seluruh isi memori.
function startLoader() {
  loader?.close();
  loader = mediaLoader(request, {
    direct: (id: string) => panel.overview?.features.signed_reads && library.cloud.has(id),
  });
  setMediaLoader(loader);
}

const screen: typeof show = (step, title, message, fields) => {
  resetMigration();
  choosing = false;
  document.body.classList.add('account-locked');
  show(step, title, message, fields);
  showDialog('accountGate');
};

function loginForm(info = '') {
  screen('form', 'Masuk ke JEJAK', info, { registering: false, locked: mounted });
  focus('accountEmail');
}

function lock(id?: string) {
  if (!identity || identity.sessionId !== id) return;
  clearTimeout(timer);
  identity = client = null;
  loader?.close();
  stopRecording();
  panel.reset();
  forgetProfile();
  closeDialog('profileDialog');
  gate.patch({ form: gate.read().form + 1 });
  loginForm(
    mounted
      ? 'Sesi berakhir atau berubah. Masuk dengan akun yang sama untuk melanjutkan pekerjaan di tab ini.'
      : 'Sesi berakhir. Silakan masuk kembali.',
  );
}

function unlock() {
  closeDialog('accountGate');
  document.body.classList.remove('account-locked');
}

function resume() {
  unlock();
  loader?.start();
  paging.start();
  panel.load().catch(() => {});
}

function openEditor(created = false) {
  if (!identity) return;
  mounted = true;
  owner = identity.userId;
  unlock();
  void mount({ store, state, created });
  resume();
}

async function load(info: Identity) {
  if (mounted && owner !== info.userId) {
    if (!hasChanges() && !isSaving()) return location.reload();
    loginForm(
      'Akun berbeda. Masuk dengan akun sebelumnya untuk menyimpan perubahan atau tinggalkan pekerjaan tab ini.',
    );
    return;
  }
  identity = info;
  client = apiClient(info.sessionId, lock);
  startLoader();
  clearTimeout(timer);
  timer = setTimeout(
    () => lock(info.sessionId),
    Math.max(0, Date.parse(info.expiresAt) - Date.now()),
  );
  screen('wait', 'Membuka akun…');
  const me = await fetchProfile(info.sessionId, (signal) =>
    request('me', 'GET', undefined, { signal }),
  );
  if (identity !== info) return;
  if (me.public_id !== info.userId) return lock(info.sessionId);
  if (mounted) {
    resume();
    if (hasChanges()) await save();
    return;
  }
  if (!(await readState(info))) return;
  if (state.journals.length) return openEditor();
  await chooseStorage(info);
}

// Hanya akun baru yang belum punya tujuan. Akun lama melanjutkan tanpa dihentikan di sini.
async function chooseStorage(info: Identity) {
  const overview: Overview | null = await panel.load().catch(() => null);
  if (identity !== info) return;
  if (!overview?.needs_choice || !(overview.features.drive || overview.features.cloud))
    return firstJournal();
  screen('storage', 'Tempat menyimpan foto', '', {
    canLogout: true,
    drive: overview.features.drive,
    cloud: overview.features.cloud,
  });
  choosing = true;
}
function destinationChosen() {
  if (choosing && !panel.overview?.needs_choice && !isOpen('storageDialog')) firstJournal();
}

function firstJournal() {
  screen(
    'first',
    'Jurnal pertama',
    gate.read().canMigrate
      ? 'Mulai dengan jurnal kosong, contoh Bandung atau salinan arsip lama.'
      : 'Akun sudah berisi data. Buat jurnal kosong atau gunakan contoh Bandung. Migrasi hanya tersedia untuk akun kosong.',
    { canLogout: true },
  );
}

async function readState(info: Identity) {
  // A second login can finish while the old media requests are still running.
  const next = accountStore(request);
  try {
    const loaded: Archive = await next.read();
    if (identity !== info) return false;
    const status = await request('migration');
    if (identity !== info) return false;
    restoreBookmark(loaded, status.bookmark);
    gate.patch({ canMigrate: !!status.available });
    state = loaded;
    store = next;
    return true;
  } catch (error) {
    if (identity !== info) return false;
    throw error;
  }
}

function loadError(error: Failure) {
  if (error.status === 401) {
    if (identity) lock(identity.sessionId);
    else if (!mounted) loginForm();
    return;
  }
  screen('error', 'Akun belum dapat dibuka', describeError(error), {
    canLogout: !!identity && !mounted,
  });
}

function leave() {
  if (isSaving()) return false;
  return (
    !hasChanges() ||
    confirm('Perubahan yang belum tersimpan akan hilang. Lanjutkan tanpa menyimpannya?')
  );
}

const actions: AccountActions = {
  loginForm,
  startMigration: () => startMigration(),
  chooseDrive: () => void panel.open({ act: 'connect' }),
  chooseCloud: () => void panel.open({ view: 'plan' }),
  chooseLater: firstJournal,
  async check() {
    screen('wait', 'Memeriksa sesi…');
    try {
      await load(await auth('auth/session'));
    } catch (error) {
      loadError(error as Failure);
    }
  },
  async authenticate(data, registering) {
    say(registering ? 'Mendaftarkan akun…' : 'Memeriksa akun…');
    let info: Identity;
    try {
      if (registering) {
        await auth('auth/register', 'POST', data);
        return loginForm('Akun dibuat. Masuk dengan kata sandimu.');
      }
      info = await auth('auth/login', 'POST', data);
      channel?.postMessage('changed');
    } catch (reason) {
      const error = reason as Failure;
      return say(
        error.status === 401
          ? 'Email atau kata sandi salah.'
          : error.status === 400
            ? 'Periksa email dan kata sandi (15–128 karakter).'
            : describeError(error),
      );
    }
    try {
      await load(info);
    } catch (error) {
      loadError(error as Failure);
    }
  },
  createFirst(name) {
    state.active = uid();
    state.journals.push({
      id: state.active,
      name,
      cover: '#465d48',
      paper: 'plain',
      pageColor: '#fff9e9',
      spreads: [{ id: uid(), title: 'Halaman baru', items: [] }],
    });
    openEditor(true);
  },
  async startDemo() {
    screen('wait', 'Menyiapkan contoh Bandung…');
    try {
      const info = identity;
      await request('photos/demo', 'POST');
      if (!info || info !== identity || !(await readState(info))) return;
      if (state.journals.length) return openEditor();
      const [demo] = (defaultState() as unknown as Archive).journals;
      state.active = demo.id;
      state.journals.push({ ...demo, isDemo: false });
      openEditor(true);
    } catch (error) {
      loadError(error as Failure);
    }
  },
  discard() {
    if (leave()) discardAndReload();
  },
  async logout() {
    const open = isOpen('profileDialog');
    const tell = (message: string, busy = false) =>
      open ? profile.patch({ message, busy }) : gate.patch({ message, busy });
    if (isSaving() || importView.read().running)
      return tell('Tunggu sampai penyimpanan atau impor selesai.');
    if (!leave()) return;
    if (open) profile.patch({ busy: true });
    else gate.patch({ busy: true });
    try {
      await request('auth/logout', 'POST');
      channel?.postMessage('changed');
      client = identity = null;
      forgetProfile();
      panel.reset();
      screen('wait', 'Keluar dari akun…');
      discardAndReload();
    } catch (error) {
      tell(describeError(error));
    }
  },
  openStorage() {
    closeDialog('profileDialog');
    closeDialog('navigationDialog');
    void panel.open();
  },
  async updateProfile(value) {
    const target = identity;
    if (!target) return;
    profile.patch({ busy: true });
    let message = '';
    try {
      const me: Me = await request('me', 'PATCH', { display_name: value });
      if (target !== identity) return;
      keepProfile(target.sessionId, me);
      message = 'Profil tersimpan.';
    } catch (reason) {
      const error = reason as Failure;
      message =
        error.status === 400
          ? 'Gunakan nama hingga 100 karakter tanpa simbol khusus.'
          : describeError(error);
    } finally {
      profile.patch({ busy: false, message: target === identity ? message : '' });
    }
  },
};

accountMenu.publish({
  profile() {
    closeDialog('navigationDialog');
    profile.publish({ opened: profile.read().opened + 1, message: '', busy: false });
    showDialog('profileDialog');
  },
  storage: actions.openStorage,
});

function verify() {
  if (identity)
    request('auth/session').catch(() => {
      /* A network failure does not invalidate the session. */
    });
}

enableOnlineMap();
startUI(createElement(Account, { actions }));
if (channel) channel.onmessage = verify;
window.addEventListener('focus', verify);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) verify();
});
bindMigration({
  screen,
  firstJournal,
  request,
  openEditor,
  current: () => identity,
  reload: async (info) => ((await readState(info as Identity)) ? store.complete(state) : null),
  materialize: async (saved) =>
    (await materialize(saved, (id: string, signal?: AbortSignal) => loader!.read(id, signal)))
      .state,
  destination: () => panel.overview?.destination ?? undefined,
});
bindAccountBackup({
  current: () => session.state,
  complete: paging.complete,
  read: (id, signal) => loader!.read(id, signal),
});
void actions.check();
