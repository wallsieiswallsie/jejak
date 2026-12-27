import { skipToken, useQuery } from '@tanstack/react-query';
import { closeDialog, isOpen, showDialog } from '../app/dialogs.ts';
import { queries } from '../app/query.ts';
import { signal } from '../app/signal.ts';
import { providerNames } from './sections.js';
import type { Billing, FileRow, Job, Overview, Provider, View } from './types.ts';

export type { Overview } from './types.ts';
export type StorageAction =
  | 'view'
  | 'choose'
  | 'connect'
  | 'disconnect'
  | 'space'
  | 'quote'
  | 'unquote'
  | 'pay'
  | 'resume'
  | 'refresh'
  | 'cancel-order'
  | 'next'
  | 'renew'
  | 'preview-job'
  | 'start-job'
  | 'job'
  | 'restore-job'
  | 'trash-sources'
  | 'trash-file'
  | 'restore-file'
  | 'return-file'
  | 'confirm'
  | 'unconfirm';

type Local = Pick<
  View,
  'view' | 'confirm' | 'space' | 'quote' | 'albums' | 'scope' | 'selected' | 'preview'
>;
interface Ui extends Local {
  scopeKey: number;
  message: string;
  link: string;
  banner: string;
  canReturn: boolean;
  busy: boolean;
}
const local = (): Local => ({
  view: 'overview',
  confirm: undefined,
  space: undefined,
  quote: undefined,
  preview: undefined,
  selected: undefined,
  albums: [],
  scope: 'all',
});
// Data server hanya ada di cache Query. Store ini memegang tampilan panel saja.
export const storageUi = signal<Ui>({
  ...local(),
  scopeKey: 0,
  message: '',
  link: '',
  banner: '',
  canReturn: false,
  busy: false,
});

// scopeKey berganti pada setiap sesi, jadi data akun sebelumnya tidak pernah terbaca.
const keyOf = (scopeKey: number, path: string) => ['storage', scopeKey, path] as const;
export function useRemote<T>(path: string) {
  const scopeKey = storageUi.useValue((ui) => ui.scopeKey);
  return useQuery<T>({ queryKey: keyOf(scopeKey, path), queryFn: skipToken }).data;
}

const jobsPath = 'storage/jobs';
const running = (jobs: Job[] | undefined) => !!jobs?.some((job) => job.status === 'running');

interface Options {
  // Bentuk jawaban mengikuti kontrak /api/v1 dan divalidasi server.
  request(path: string, method?: string, data?: unknown, options?: object): Promise<any>;
  describe(error: unknown): string;
  visit(start: () => Promise<string>): Promise<string | null>;
  albums(): { id: string; name: string }[];
  onOverview?(overview: Overview): void;
  onMoved?(): void;
  onClose?(): void;
  onReturn?(file: any): Promise<void>;
  banner?: string;
}
export interface OpenOptions {
  view?: string;
  photos?: string[];
  act?: string;
}
export interface StoragePanel {
  readonly overview: Overview | null;
  load(): Promise<Overview>;
  driveResult(result: { code?: string; message?: string }): void;
  open(options?: OpenOptions): Promise<unknown> | void;
  act(name: StorageAction, value?: string): Promise<void>;
  resume(): void;
  close(): void;
  reset(): void;
}
let active: StoragePanel | null = null;
export const runStorage = (name: StorageAction, value?: string) => void active?.act(name, value);
export const resumeStorage = () => active?.resume();
export const closeStorage = () => active?.close();
export const changeScope = (scope: string) => storageUi.patch({ scope, preview: undefined });

// Panel yang sama dipakai akun sungguhan dan simulasi. Perbedaannya hanya pada request dan visit.
export function storagePanel({
  request,
  describe,
  visit,
  albums,
  onOverview,
  onMoved,
  onClose,
  onReturn,
  banner = '',
}: Options): StoragePanel {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let turn = 0;
  let confirmed: (() => Promise<void>) | null = null;

  const set = (fields: Partial<Ui>) => storageUi.patch(fields);
  const say = (message: string, link?: string | null) => set({ message, link: link ?? '' });
  const key = (path: string) => keyOf(storageUi.read().scopeKey, path);
  const cached = <T>(path: string) => queries.getQueryData<T>(key(path));
  const read = <T>(path: string): Promise<T> =>
    queries.fetchQuery({
      queryKey: key(path),
      queryFn: ({ signal }) => request(path, 'GET', undefined, { signal }) as Promise<T>,
      staleTime: 0,
    });
  const notify = (overview: Overview) => {
    onOverview?.(overview);
    return overview;
  };
  const load = async () => notify(await read<Overview>('storage'));
  function setOverview(overview: Overview) {
    queries.setQueryData(key('storage'), overview);
    return notify(overview);
  }

  async function loadView() {
    const { view } = storageUi.read();
    if (view === 'overview' && !cached('billing')) await read('billing').catch(() => null);
    if (view === 'plan') await read('billing');
    if (view === 'move') await read(jobsPath);
    if (view === 'files')
      await Promise.all(['unused', 'trashed'].map((name) => read('storage/media?state=' + name)));
  }

  async function refresh() {
    const mine = ++turn;
    set({ albums: albums().map(({ id, name }) => ({ id, name })) });
    await load();
    await loadView();
    if (mine === turn) watch();
  }

  // Pemindahan berjalan di server. Panel hanya bertanya selama terbuka dan masih ada yang berjalan.
  function watch() {
    clearTimeout(timer);
    const before = cached<Job[]>(jobsPath);
    if (!isOpen('storageDialog') || storageUi.read().view !== 'move' || !running(before)) return;
    const { scopeKey } = storageUi.read();
    timer = setTimeout(async () => {
      const jobs = await read<Job[]>(jobsPath).catch(() => null);
      if (scopeKey !== storageUi.read().scopeKey) return;
      if (jobs) {
        if (jobs[0]?.done !== before?.[0]?.done) onMoved?.();
        if (!running(jobs)) await load().catch(() => {});
      }
      watch();
    }, 2500);
  }

  const ask = (title: string, text: string, label: string, run: () => Promise<void>) => {
    confirmed = run;
    set({ confirm: { title, text, label } });
  };
  function unconfirm() {
    confirmed = null;
    set({ confirm: undefined });
  }
  const scopeBody = () => {
    const { scope, selected } = storageUi.read();
    return scope === 'all'
      ? { all: true }
      : scope === 'selected'
        ? { photos: selected }
        : { album: scope.slice(6) };
  };

  const handlers: Record<StorageAction, (value: string) => unknown> = {
    view(value: string) {
      set({
        view: value as View['view'],
        quote: undefined,
        preview: undefined,
        confirm: undefined,
      });
      return refresh();
    },
    async choose(destination: string) {
      setOverview((await request('storage', 'PATCH', { destination })) as Overview);
      say(
        'Foto baru disimpan di ' +
          providerNames[destination as Provider] +
          '. Foto lama tidak dipindahkan.',
      );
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
          set({ space: undefined });
          say(
            'Google Drive diputuskan. Izin di sisi Google dapat dicabut di pengaturan akun Google.',
          );
        },
      );
    },
    async space() {
      set({ space: await request('storage/drive/space') });
    },
    async quote(plan: string) {
      set({ quote: await request('billing/quote', 'POST', { plan }) });
    },
    unquote() {
      set({ quote: undefined });
    },
    async pay(plan: string) {
      say('Menyiapkan halaman pembayaran…');
      const url = await visit(
        async () => (await request('billing/orders', 'POST', { plan })).redirect_url,
      );
      set({ quote: undefined });
      await refresh();
      say('Selesaikan pembayaran di halaman Midtrans, lalu kembali dan periksa statusnya.', url);
    },
    async resume(address: string) {
      say('Halaman pembayaran dibuka.', await visit(async () => address));
    },
    async refresh(id: string) {
      const order = await request('billing/orders/' + id + '/refresh', 'POST');
      await refresh();
      say(
        order.status === 'paid'
          ? 'Pembayaran diterima. Paket ' + order.plan_name + ' aktif.'
          : 'Pembayaran belum dikonfirmasi. Coba lagi sebentar lagi.',
      );
    },
    'cancel-order'(id: string) {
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
    async next(plan: string) {
      await request('billing', 'PATCH', { next_plan: plan, renew: true });
      set({ quote: undefined });
      await refresh();
      say('Pilihan paket berikutnya disimpan. Belum ada yang dibayar.');
    },
    renew(value: string) {
      const renew = value === 'on';
      const save = async () => {
        await request('billing', 'PATCH', { renew });
        say(renew ? 'Pengingat perpanjangan aktif lagi.' : 'Paket tidak akan dilanjutkan.');
      };
      if (renew) return save().then(refresh);
      ask(
        'Hentikan perpanjangan?',
        'Paket tetap berlaku sampai tanggal berakhir. Sesudah itu unggahan ke JEJAK Cloud berhenti dan foto di Cloud masih dapat dibuka serta diunduh selama ' +
          (cached<Billing>('billing')?.grace_days ?? 30) +
          ' hari. Tidak ada foto yang dihapus otomatis.',
        'Hentikan',
        save,
      );
    },
    async 'preview-job'() {
      set({ preview: await request(jobsPath + '/preview', 'POST', scopeBody()) });
    },
    async 'start-job'() {
      await request(jobsPath, 'POST', scopeBody());
      set({ preview: undefined, selected: undefined, scope: 'all' });
      say('Pemindahan dimulai. Kamu boleh menutup JEJAK.');
      await refresh();
    },
    async job(path: string) {
      await request(jobsPath + '/' + path, 'POST');
      await refresh();
    },
    'restore-job'(id: string) {
      ask(
        'Kembalikan foto ke Drive?',
        'JEJAK memakai lagi salinan di Drive yang isinya masih sama. Salinan di Cloud masuk ke sampah.',
        'Kembalikan',
        async () => {
          let left: number | boolean = 1;
          let restored = 0;
          while (left) {
            const result = await request(jobsPath + '/' + id + '/restore', 'POST');
            restored += result.restored;
            left = result.restored && result.remaining;
            say(restored + ' foto kembali memakai Drive.');
          }
          onMoved?.();
        },
      );
    },
    'trash-sources'(id: string) {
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
    'trash-file'(id: string) {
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
    async 'restore-file'(id: string) {
      await request('storage/media/restore', 'POST', { ids: [id] });
      await refresh();
      say('Berkas dipulihkan. Kembalikan ke arsip dari daftar di atas.');
    },
    async 'return-file'(id: string) {
      const file = cached<FileRow[]>('storage/media?state=unused')?.find((row) => row.id === id);
      if (file) await onReturn?.(file);
      await refresh();
      say('Foto kembali ke Ruang Tunggu.');
    },
    async confirm() {
      await confirmed?.();
      unconfirm();
      await refresh();
    },
    unconfirm,
  };

  async function act(name: StorageAction, value = '') {
    if (storageUi.read().busy) return;
    set({ busy: true, message: '', link: '' });
    try {
      await handlers[name](value);
    } catch (error) {
      unconfirm();
      say(describe(error));
    } finally {
      set({ busy: false });
    }
  }

  async function driveChanged() {
    const overview = await load();
    // Server memilih Drive sebagai tujuan bila akun belum punya tujuan lain.
    say(
      overview.destination === 'google_drive'
        ? 'Google Drive terhubung dan menjadi tujuan foto baru.'
        : 'Google Drive terhubung.',
    );
  }

  const panel: StoragePanel = {
    get overview() {
      return cached<Overview>('storage') ?? null;
    },
    load,
    act,
    // Hasil jendela persetujuan Google.
    driveResult: ({ code, message = '' }) =>
      code ? say(message) : void driveChanged().catch((error) => say(describe(error))),
    open({ view = 'overview', photos, act: first } = {}) {
      const known = !!panel.overview;
      confirmed = null;
      set({
        ...local(),
        view: view as View['view'],
        albums: albums().map(({ id, name }) => ({ id, name })),
        ...(photos?.length ? { selected: photos, scope: 'selected' } : {}),
        message: known ? '' : 'Memuat penyimpanan…',
        link: '',
      });
      showDialog('storageDialog');
      // Dipanggil langsung dari klik, jadi jendela Google boleh dibuka.
      if (first) return act(first as StorageAction);
      return refresh().then(
        () => known || say(''),
        (error) => say(describe(error)),
      );
    },
    resume() {
      const { confirm, quote, busy } = storageUi.read();
      if (isOpen('storageDialog') && !confirm && !quote && !busy) refresh().catch(() => {});
    },
    close() {
      clearTimeout(timer);
      turn++;
      onClose?.();
    },
    reset() {
      clearTimeout(timer);
      turn++;
      confirmed = null;
      const { scopeKey } = storageUi.read();
      void queries.cancelQueries({ queryKey: ['storage', scopeKey] });
      queries.removeQueries({ queryKey: ['storage', scopeKey] });
      set({ ...local(), scopeKey: scopeKey + 1, message: '', link: '', busy: false });
      closeDialog('storageDialog');
    },
  };
  set({ banner, canReturn: !!onReturn });
  active = panel;
  return panel;
}
