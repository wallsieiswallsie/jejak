import { mount } from '../main.js';
import { defaultState } from '../model/defaults.js';
import { byId, uid } from '../shared/helpers.js';
import { apiClient, describeError } from '../storage/account/client.js';
import { accountStore } from '../storage/account/store.js';
import { mediaLoader } from '../storage/account/loader.js';
import { materialize } from '../storage/account/export.js';
import { storagePanel } from '../cloud/panel.js';
import { session } from '../model/session.js';
import { library } from '../model/library.js';
import { setMediaLoader } from '../shared/media.js';
import { bindAccountBackup } from './backup.js';
import { bindMediaService, visit } from './media-service.js';
import { bindMigration, restoreBookmark } from './migration.js';
import { photoPaging } from './paging.js';
import { enableOnlineMap } from '../timeline/online/index.js';
import { discardAndReload, hasChanges, isSaving, save } from '../storage/archive.js';

enableOnlineMap();

const gate = byId('accountGate');
const profile = byId('profileDialog');
const message = byId('accountMessage');
const auth = apiClient();
const channel =
  typeof BroadcastChannel === 'function' ? new BroadcastChannel('jejak-account') : null;
let owner,
  identity,
  client,
  timer,
  displayName,
  registering = false,
  mounted = false;
let store, state, loader, chosen;

const panel = storagePanel({
  request,
  describe: describeError,
  visit,
  // Album yang belum tersimpan belum dikenal server.
  albums: () =>
    session.state.albums
      .map(({ id, name }) => ({ id: store?.albumId(id), name }))
      .filter((album) => album.id && album.id !== 'demoTravel'),
  onOverview: () => chosen?.(),
  onMoved: () => media.moved(),
  onReturn: (file) => media.returnPhoto(file),
});
const media = bindMediaService({ request, store: () => store, panel, loader: () => loader });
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
    direct: (id) => panel.overview?.features.signed_reads && library.cloud.has(id),
  });
  setMediaLoader(loader);
}

function screen(title, info = '') {
  migration.reset();
  document.body.classList.add('account-locked');
  byId('accountTitle').textContent = title;
  message.textContent = info;
  for (const id of [
    'accountForm',
    'storageChoice',
    'firstJournal',
    'gateLogout',
    'accountRetry',
    'discardSession',
  ])
    byId(id).hidden = true;
  if (!gate.open) gate.showModal();
}
gate.oncancel = (event) => event.preventDefault();

function loginForm(info = '') {
  registering = false;
  screen('Masuk ke JEJAK', info);
  byId('accountForm').hidden = false;
  byId('accountPassword').value = '';
  byId('accountPassword').autocomplete = 'current-password';
  byId('accountSubmit').textContent = 'Masuk';
  byId('accountToggle').textContent = 'Buat akun baru';
  byId('accountToggle').hidden = mounted;
  byId('discardSession').hidden = !mounted;
  byId('accountEmail').focus();
}

function lock(id) {
  if (!identity || identity.sessionId !== id) return;
  clearTimeout(timer);
  identity = client = null;
  loader?.close();
  chosen = null;
  panel.reset();
  if (profile.open) profile.close();
  byId('accountForm').reset();
  loginForm(
    mounted
      ? 'Sesi berakhir atau berubah. Masuk dengan akun yang sama untuk melanjutkan pekerjaan di tab ini.'
      : 'Sesi berakhir. Silakan masuk kembali.',
  );
}
function request(...args) {
  if (!client) throw Object.assign(new Error('Sesi tidak aktif.'), { status: 401 });
  return client(...args);
}

function unlock() {
  gate.close();
  document.body.classList.remove('account-locked');
}

async function openEditor(created = false) {
  if (!identity) return;
  mounted = true;
  owner = identity.userId;
  unlock();
  mount({ store, state, created });
  loader.start();
  paging.start();
  panel.load().catch(() => {});
}

async function load(info) {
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
  screen('Membuka akun…');
  const me = await request('me');
  if (identity !== info) return;
  if (me.public_id !== info.userId) return lock(info.sessionId);
  displayName = me.display_name;
  if (mounted) {
    unlock();
    loader.start();
    paging.start();
    panel.load().catch(() => {});
    if (hasChanges()) await save();
    return;
  }
  if (!(await readState(info))) return;
  if (state.journals.length) return openEditor();
  await chooseStorage(info);
}

// Hanya akun baru yang belum punya tujuan. Akun lama melanjutkan tanpa dihentikan di sini.
async function chooseStorage(info) {
  const overview = await panel.load().catch(() => null);
  if (identity !== info) return;
  if (!overview?.needs_choice || !(overview.features.drive || overview.features.cloud))
    return firstJournal();
  screen('Tempat menyimpan foto');
  byId('storageChoice').hidden = byId('gateLogout').hidden = false;
  byId('chooseDrive').hidden = !overview.features.drive;
  byId('chooseCloud').hidden = !overview.features.cloud;
  const next = () => {
    chosen = null;
    firstJournal();
  };
  chosen = () => {
    if (!panel.overview.needs_choice && !byId('storageDialog').open) next();
  };
  byId('storageDialog').addEventListener('close', () => chosen?.());
  byId('chooseDrive').onclick = () => panel.open({ act: 'connect' });
  byId('chooseCloud').onclick = () => panel.open({ view: 'plan' });
  byId('chooseLater').onclick = next;
}

function firstJournal() {
  screen(
    'Jurnal pertama',
    byId('startMigration').hidden
      ? 'Akun sudah berisi data. Buat jurnal kosong atau gunakan contoh Bandung. Migrasi hanya tersedia untuk akun kosong.'
      : 'Mulai dengan jurnal kosong, contoh Bandung atau salinan arsip lama.',
  );
  byId('firstJournal').hidden = byId('gateLogout').hidden = false;
}

async function readState(info) {
  // A second login can finish while the old media requests are still running.
  const next = accountStore(request);
  try {
    const loaded = await next.read();
    if (identity !== info) return false;
    const status = await request('migration');
    if (identity !== info) return false;
    restoreBookmark(loaded, status.bookmark);
    byId('startMigration').hidden = !status.available;
    state = loaded;
    store = next;
    return true;
  } catch (error) {
    if (identity !== info) return false;
    throw error;
  }
}

function loadError(error) {
  if (error.status === 401) {
    if (identity) lock(identity.sessionId);
    else if (!mounted) loginForm();
    return;
  }
  screen('Akun belum dapat dibuka', describeError(error));
  byId('accountRetry').hidden = false;
  byId('gateLogout').hidden = !identity || mounted;
}

async function check() {
  screen('Memeriksa sesi…');
  try {
    await load(await auth('auth/session'));
  } catch (error) {
    loadError(error);
  }
}
byId('accountRetry').onclick = check;
byId('accountToggle').onclick = () => {
  if (registering) return loginForm();
  registering = true;
  message.textContent = '';
  byId('accountTitle').textContent = 'Buat akun JEJAK';
  byId('accountSubmit').textContent = 'Daftar';
  byId('accountToggle').textContent = 'Sudah punya akun? Masuk';
  byId('accountPassword').autocomplete = 'new-password';
};
byId('accountForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.inert) return;
  const data = {
    email: byId('accountEmail').value.trim(),
    password: byId('accountPassword').value,
  };
  form.inert = true;
  message.textContent = registering ? 'Mendaftarkan akun…' : 'Memeriksa akun…';
  let info;
  try {
    if (registering) {
      await auth('auth/register', 'POST', data);
      return loginForm('Akun dibuat. Masuk dengan kata sandimu.');
    }
    info = await auth('auth/login', 'POST', data);
    channel?.postMessage('changed');
  } catch (error) {
    message.textContent =
      error.status === 401
        ? 'Email atau kata sandi salah.'
        : error.status === 400
          ? 'Periksa email dan kata sandi (15–128 karakter).'
          : describeError(error);
    return;
  } finally {
    byId('accountPassword').value = '';
    form.inert = false;
  }
  try {
    await load(info);
  } catch (error) {
    loadError(error);
  }
};

byId('firstJournal').onsubmit = (event) => {
  event.preventDefault();
  const name = byId('firstName').value.trim();
  if (!name) return byId('firstName').focus();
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
};
byId('startDemo').onclick = async () => {
  screen('Menyiapkan contoh Bandung…');
  try {
    const info = identity;
    await request('photos/demo', 'POST');
    if (info !== identity || !(await readState(info))) return;
    if (state.journals.length) return openEditor();
    const [demo] = defaultState().journals;
    state.active = demo.id;
    state.journals.push({ ...demo, isDemo: false });
    await openEditor(true);
  } catch (error) {
    loadError(error);
  }
};

function leave() {
  if (isSaving()) return false;
  return (
    !hasChanges() ||
    confirm('Perubahan yang belum tersimpan akan hilang. Lanjutkan tanpa menyimpannya?')
  );
}
byId('discardSession').onclick = () => {
  if (leave()) discardAndReload();
};
async function logout() {
  const status = profile.open ? byId('profileMessage') : message;
  if (isSaving() || !byId('importProgress').hidden) {
    status.textContent = 'Tunggu sampai penyimpanan atau impor selesai.';
    return;
  }
  if (!leave()) return;
  const dialog = profile.open ? profile : gate;
  dialog.inert = true;
  try {
    await request('auth/logout', 'POST');
    channel?.postMessage('changed');
    client = identity = null;
    screen('Keluar dari akun…');
    discardAndReload();
  } catch (error) {
    status.textContent = describeError(error);
    dialog.inert = false;
  }
}
byId('logout').onclick = byId('gateLogout').onclick = logout;

for (const id of ['profileButton', 'menuProfile']) {
  const button = byId(id);
  button.hidden = false;
  button.onclick = () => {
    byId('navigationDialog').close();
    byId('profileName').value = displayName ?? '';
    byId('profileMessage').textContent = '';
    profile.showModal();
  };
}
byId('profileStorage').onclick = byId('menuStorage').onclick = () => {
  profile.close();
  byId('navigationDialog').close();
  panel.open();
};
byId('menuStorage').hidden = false;
byId('profileForm').onsubmit = async (event) => {
  event.preventDefault();
  const status = byId('profileMessage');
  profile.inert = true;
  try {
    const me = await request('me', 'PATCH', { display_name: byId('profileName').value });
    byId('profileName').value = displayName = me.display_name;
    status.textContent = 'Profil tersimpan.';
  } catch (error) {
    status.textContent =
      error.status === 400
        ? 'Gunakan nama hingga 100 karakter tanpa simbol khusus.'
        : describeError(error);
  } finally {
    profile.inert = false;
  }
};

function verify() {
  if (identity)
    request('auth/session').catch(() => {
      /* A network failure does not invalidate the session. */
    });
}
if (channel) channel.onmessage = verify;
window.addEventListener('focus', verify);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) verify();
});
const migration = bindMigration({
  screen,
  firstJournal,
  request,
  openEditor,
  current: () => identity,
  reload: async (info) => ((await readState(info)) ? store.complete(state) : null),
  materialize: async (saved) =>
    (await materialize(saved, (id, signal) => loader.read(id, signal))).state,
  destination: () => panel.overview?.destination ?? undefined,
});
bindAccountBackup({
  current: () => session.state,
  complete: paging.complete,
  read: (id, signal) => loader.read(id, signal),
});
check();
