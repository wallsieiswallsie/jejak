import { byId, escapeHtml as h } from '../shared/helpers.js';
import {
  button,
  filesSection,
  moveSection,
  overviewSection,
  planSection,
  providerNames,
} from './sections.js';

const empty = () => ({
  view: 'overview',
  overview: null,
  billing: null,
  space: null,
  quote: null,
  jobs: [],
  preview: null,
  scope: 'all',
  selected: null,
  unused: [],
  trashed: [],
  confirm: null,
});
const views = {
  overview: overviewSection,
  plan: planSection,
  move: moveSection,
  files: filesSection,
};
const jobsPath = 'storage/jobs';

// Panel yang sama dipakai akun sungguhan dan simulasi. Perbedaannya hanya pada request dan visit.
export function storagePanel({
  request,
  describe,
  visit,
  albums,
  onOverview = () => {},
  onMoved = () => {},
  onReturn,
  banner = '',
}) {
  const dialog = byId('storageDialog');
  const body = byId('storageBody');
  let state = empty();
  let timer = null;
  let turn = 0;

  const say = (text, link) => {
    byId('storageMessage').textContent = text;
    byId('storageLink').hidden = !link;
    byId('storageLink').href = link ?? '#';
  };

  function draw() {
    const focus = document.activeElement?.dataset;
    const key = body.contains(document.activeElement) && focus.act;
    for (const tab of byId('storageTabs').children)
      tab.setAttribute('aria-current', tab.dataset.value === state.view ? 'page' : 'false');
    byId('storageBanner').hidden = !banner;
    byId('storageBanner').textContent = banner;
    if (!state.overview) return void (body.innerHTML = '');
    const { confirm } = state;
    body.innerHTML = confirm
      ? '<section class="storage-card needs-attention" role="group" aria-label="Konfirmasi"><h3>' +
        h(confirm.title) +
        '</h3><p>' +
        h(confirm.text) +
        '</p><div class="storage-actions">' +
        button('confirm', confirm.label, { primary: true }) +
        button('unconfirm', 'Batal') +
        '</div></section>'
      : views[state.view]({
          ...state,
          albums: albums(),
          unused: state.unused.map((file) => ({ ...file, returnable: !!(onReturn && file.name) })),
        });
    if (key)
      (
        body.querySelector(
          '[data-act="' +
            key +
            '"]' +
            (focus.value ? '[data-value="' + CSS.escape(focus.value) + '"]' : ''),
        ) ?? body.querySelector('button')
      )?.focus();
  }

  function setOverview(overview) {
    state.overview = overview;
    onOverview(overview);
    return overview;
  }

  async function loadView() {
    if (state.view === 'overview') state.billing ??= await request('billing').catch(() => null);
    if (state.view === 'plan') state.billing = await request('billing');
    if (state.view === 'move') state.jobs = await request(jobsPath);
    if (state.view === 'files')
      [state.unused, state.trashed] = await Promise.all(
        ['unused', 'trashed'].map((name) => request('storage/media?state=' + name)),
      );
  }

  async function refresh() {
    const mine = ++turn;
    setOverview(await request('storage'));
    await loadView();
    if (mine !== turn) return;
    draw();
    watch();
  }

  // Pemindahan berjalan di server. Panel hanya bertanya selama terbuka dan masih ada yang berjalan.
  function watch() {
    clearTimeout(timer);
    if (
      !dialog.open ||
      state.view !== 'move' ||
      !state.jobs.some((job) => job.status === 'running')
    )
      return;
    timer = setTimeout(async () => {
      const before = state.jobs[0]?.done;
      const jobs = await request(jobsPath).catch(() => null);
      if (!jobs) return watch();
      state.jobs = jobs;
      if (jobs[0]?.done !== before) onMoved();
      if (!jobs.some((job) => job.status === 'running'))
        setOverview(await request('storage').catch(() => state.overview));
      if (state.view === 'move' && !state.confirm) draw();
      watch();
    }, 2500);
  }

  const ask = (title, text, label, run) => {
    state.confirm = { title, text, label, run };
    draw();
    body.querySelector('[data-act=unconfirm]').focus();
  };
  const scopeBody = () =>
    state.scope === 'all'
      ? { all: true }
      : state.scope === 'selected'
        ? { photos: state.selected }
        : { album: state.scope.slice(6) };

  const handlers = {
    view(value) {
      Object.assign(state, { view: value, quote: null, preview: null, confirm: null });
      return refresh();
    },
    async choose(destination) {
      setOverview(await request('storage', 'PATCH', { destination }));
      say('Foto baru disimpan di ' + providerNames[destination] + '. Foto lama tidak dipindahkan.');
      draw();
    },
    async connect() {
      say('Selesaikan persetujuan di jendela Google.');
      const url = await visit(async () => (await request('storage/drive/connect', 'POST')).url);
      if (url) say('Selesaikan persetujuan di jendela Google.', url);
      else await driveChanged();
    },
    disconnect() {
      ask(
        'Putuskan Google Drive?',
        'Foto di Drive tidak dihapus, tetapi tidak dapat dibuka di JEJAK sampai akun yang sama dihubungkan lagi. Jurnal, album, dan foto di tempat lain tetap berfungsi.',
        'Putuskan',
        async () => {
          await request('storage/drive/disconnect', 'POST');
          state.space = null;
          say(
            'Google Drive diputuskan. Izin di sisi Google dapat dicabut di pengaturan akun Google.',
          );
        },
      );
    },
    async space() {
      state.space = await request('storage/drive/space');
      draw();
    },
    async quote(plan) {
      state.quote = await request('billing/quote', 'POST', { plan });
      draw();
    },
    unquote() {
      state.quote = null;
      draw();
    },
    async pay(plan) {
      say('Menyiapkan halaman pembayaran…');
      const url = await visit(
        async () => (await request('billing/orders', 'POST', { plan })).redirect_url,
      );
      state.quote = null;
      await refresh();
      say('Selesaikan pembayaran di halaman Midtrans, lalu kembali dan periksa statusnya.', url);
    },
    async resume(address) {
      say('Halaman pembayaran dibuka.', await visit(async () => address));
    },
    async refresh(id) {
      const order = await request('billing/orders/' + id + '/refresh', 'POST');
      await refresh();
      say(
        order.status === 'paid'
          ? 'Pembayaran diterima. Paket ' + order.plan_name + ' aktif.'
          : 'Pembayaran belum dikonfirmasi. Coba lagi sebentar lagi.',
      );
    },
    'cancel-order'(id) {
      ask(
        'Batalkan pembayaran?',
        'Pesanan yang belum dibayar ditutup. Kamu dapat membuat pesanan baru kapan saja.',
        'Batalkan pesanan',
        async () => {
          await request('billing/orders/' + id + '/cancel', 'POST');
          say('Pesanan dibatalkan.');
        },
      );
    },
    async next(plan) {
      await request('billing', 'PATCH', { next_plan: plan, renew: true });
      state.quote = null;
      await refresh();
      say('Pilihan paket berikutnya disimpan. Belum ada yang dibayar.');
    },
    renew(value) {
      const renew = value === 'on';
      const save = async () => {
        await request('billing', 'PATCH', { renew });
        say(renew ? 'Pengingat perpanjangan aktif lagi.' : 'Paket tidak akan dilanjutkan.');
      };
      if (renew) return save().then(refresh);
      ask(
        'Hentikan perpanjangan?',
        'Paket tetap berlaku sampai tanggal berakhir. Sesudah itu unggahan ke JEJAK Cloud berhenti dan foto di Cloud masih dapat dibuka serta diunduh selama ' +
          state.billing.grace_days +
          ' hari. Tidak ada foto yang dihapus otomatis.',
        'Hentikan',
        save,
      );
    },
    async 'preview-job'() {
      state.preview = await request(jobsPath + '/preview', 'POST', scopeBody());
      draw();
    },
    async 'start-job'() {
      await request(jobsPath, 'POST', scopeBody());
      Object.assign(state, { preview: null, selected: null, scope: 'all' });
      say('Pemindahan dimulai. Kamu boleh menutup JEJAK.');
      await refresh();
    },
    async job(path) {
      await request(jobsPath + '/' + path, 'POST');
      await refresh();
    },
    'restore-job'(id) {
      ask(
        'Kembalikan foto ke Drive?',
        'JEJAK memakai lagi salinan di Drive yang isinya masih sama. Salinan di Cloud masuk ke sampah.',
        'Kembalikan',
        async () => {
          let left = 1;
          let restored = 0;
          while (left) {
            const result = await request(jobsPath + '/' + id + '/restore', 'POST');
            restored += result.restored;
            left = result.restored && result.remaining;
            say(restored + ' foto kembali memakai Drive.');
          }
          onMoved();
        },
      );
    },
    'trash-sources'(id) {
      ask(
        'Buang salinan lama di Drive?',
        'Foto sudah dibaca dari JEJAK Cloud. Salinan yang dibuat JEJAK di Drive masuk ke sampah Google Drive. Berkas yang kamu tautkan sendiri tidak disentuh.',
        'Pindahkan ke sampah',
        async () => {
          const { trashed, delayed } = await request(
            jobsPath + '/' + id + '/trash-sources',
            'POST',
          );
          say(
            trashed +
              ' berkas dipindahkan ke sampah Drive.' +
              (delayed ? ' ' + delayed + ' menyusul saat Drive dapat dihubungi.' : ''),
          );
        },
      );
    },
    'trash-file'(id) {
      ask(
        'Pindahkan ke sampah?',
        'Berkas ini tidak dipakai di arsip. Kamu masih dapat memulihkannya selama ada di sampah.',
        'Pindahkan ke sampah',
        async () => {
          await request('storage/media/trash', 'POST', { ids: [id] });
          say('Berkas dipindahkan ke sampah.');
        },
      );
    },
    async 'restore-file'(id) {
      await request('storage/media/restore', 'POST', { ids: [id] });
      await refresh();
      say('Berkas dipulihkan. Kembalikan ke arsip dari daftar di atas.');
    },
    async 'return-file'(id) {
      await onReturn(state.unused.find((file) => file.id === id));
      await refresh();
      say('Foto kembali ke Ruang Tunggu.');
    },
    async confirm() {
      const { run } = state.confirm;
      await run();
      state.confirm = null;
      await refresh();
    },
    unconfirm() {
      state.confirm = null;
      draw();
    },
  };

  async function act(name, value) {
    if (dialog.getAttribute('aria-busy') === 'true') return;
    dialog.setAttribute('aria-busy', 'true');
    say('');
    try {
      await handlers[name](value);
    } catch (error) {
      state.confirm = null;
      say(describe(error));
      draw();
    } finally {
      dialog.removeAttribute('aria-busy');
    }
  }

  async function driveChanged(message) {
    if (message) return say(message);
    const overview = setOverview(await request('storage'));
    // Server memilih Drive sebagai tujuan bila akun belum punya tujuan lain.
    say(
      overview.destination === 'google_drive'
        ? 'Google Drive terhubung dan menjadi tujuan foto baru.'
        : 'Google Drive terhubung.',
    );
    draw();
  }

  dialog.onclick = (event) => {
    const target = event.target.closest('button[data-act]');
    if (target) act(target.dataset.act, target.dataset.value);
  };
  body.onchange = (event) => {
    if (event.target.dataset.act !== 'scope') return;
    state.scope = event.target.value;
    state.preview = null;
    draw();
  };
  const onFocus = () => {
    if (
      dialog.open &&
      !state.confirm &&
      !state.quote &&
      dialog.getAttribute('aria-busy') !== 'true'
    )
      refresh().catch(() => {});
  };
  window.addEventListener('focus', onFocus);
  dialog.onclose = () => {
    clearTimeout(timer);
    turn++;
  };

  return {
    get overview() {
      return state.overview;
    },
    async load() {
      return setOverview(await request('storage'));
    },
    // Hasil jendela persetujuan Google.
    driveResult: ({ code, message }) =>
      code ? say(message) : driveChanged().catch((error) => say(describe(error))),
    open({ view = 'overview', photos, act: first } = {}) {
      const { overview } = state;
      state = { ...empty(), overview, view };
      if (photos?.length) Object.assign(state, { selected: photos, scope: 'selected' });
      say(overview ? '' : 'Memuat penyimpanan…');
      draw();
      if (!dialog.open) dialog.showModal();
      // Dipanggil langsung dari klik, jadi jendela Google boleh dibuka.
      if (first) return act(first);
      return refresh().then(
        () => overview || say(''),
        (error) => say(describe(error)),
      );
    },
    reset() {
      state = empty();
      clearTimeout(timer);
      if (dialog.open) dialog.close();
    },
  };
}
