import { fill } from '../editor/templates.ts';
import { folderOptions } from '../albums/queries.ts';
import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { renderPanel } from '../editor/inspector.ts';
import { selectOnly } from '../editor/selection.ts';
import type { Photo } from '../model/archive.ts';
import { planPhotos } from '../model/core.js';
import { change, undo } from '../model/history.ts';
import { gallery, session, type UploadIntent } from '../model/session.ts';
import { notify } from '../ui/toast.ts';
import { resolveDestination, selectDestination } from './destination.ts';
import { applyPhotoPlan, openPlacement } from './placement.ts';
import { mediaService, readPhoto, type UploadChoices } from './source.ts';

type Source = File | { driveId: string };
interface Result {
  source: Source;
  photo?: Photo;
  error?: unknown;
  skipped?: boolean;
}

export const importView = signal<{
  running: boolean;
  text: string;
  cancellable: boolean;
  stopping: boolean;
  failed: number;
}>({ running: false, text: '', cancellable: false, stopping: false, failed: 0 });
export const uploadTarget = signal<
  ({ key: number; album: string; albums: string[][]; storage: string } & UploadChoices) | null
>(null);
export const uploadProblems = signal<{
  message: string;
  storage: boolean;
  items: { name: string; message: string }[];
} | null>(null);

let picker: HTMLInputElement | null = null;
export const setFilePicker = (el: HTMLInputElement | null) => {
  picker = el;
};
let running: AbortController | null = null;
let version = 0;

export function beginUpload(intent: UploadIntent) {
  gallery.uploadIntent = intent;
  if (!picker) return;
  picker.multiple = intent.kind !== 'replace';
  picker.value = '';
  picker.click();
}

export function openUploadDestination(album: string | null) {
  const extra = mediaService()?.uploadChoices();
  uploadTarget.publish({
    key: ++version,
    album: album && album !== 'demoTravel' ? album : '',
    albums: folderOptions({ photosOnly: true }),
    storage: extra?.choices[0]?.id ?? '',
    choices: extra?.choices ?? [],
    hint: extra?.hint ?? '',
    blocked: extra?.blocked ?? false,
    drive: extra?.drive ?? false,
  });
  showDialog('uploadTargetDialog');
}

export function chooseFiles() {
  const { album = '', storage = '' } = uploadTarget.read() ?? {};
  closeDialog('uploadTargetDialog');
  beginUpload({ kind: 'archive', album, destination: storage || undefined });
}

export async function chooseFromDrive() {
  const service = mediaService();
  const target = uploadTarget.read();
  if (!service || !target) return;
  closeDialog('uploadTargetDialog');
  const files = await service.pickDrive().catch((error: Error) => {
    uploadTarget.publish({ ...target, hint: error.message });
    showDialog('uploadTargetDialog');
    return [];
  });
  if (files.length)
    await importPhotos(
      files.map(({ id }) => ({ driveId: id })),
      { kind: 'archive', album: target.album },
    );
}

export function cancelPicker() {
  gallery.replacingPhoto = null;
  gallery.uploadIntent = null;
  if (session.panel === 'photos' && session.view === 'journal') renderPanel();
}

// Hasil tetap berurutan seperti pilihan pengguna walaupun beberapa berkas dikirim bersamaan.
async function readAll(
  list: Source[],
  intent: UploadIntent,
  signal: AbortSignal,
  onProgress: (done: number) => void,
) {
  const service = mediaService();
  const results: Result[] = new Array(list.length);
  const album = (intent.kind === 'archive' && intent.album) || '';
  const options = { signal, destination: intent.destination };
  let next = 0,
    done = 0,
    stopped: unknown = null;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      const source = list[i];
      if (signal.aborted || stopped) {
        results[i] = { source, error: stopped, skipped: true };
        continue;
      }
      try {
        const photo =
          'driveId' in source
            ? await service!.link(source, album, options)
            : await readPhoto(source, album, options);
        results[i] = { source, photo };
      } catch (error) {
        results[i] = { source, error, skipped: signal.aborted };
        if (service?.stopsBatch(error)) stopped = error;
      }
      onProgress(++done);
    }
  }
  await Promise.all(Array.from({ length: service?.parallel ?? 1 }, worker));
  return results;
}

function showProblems(failed: Result[], cancelled: boolean) {
  const service = mediaService()!;
  const first = failed.find((item) => !item.skipped)?.error;
  const stopped = !!first && service.stopsBatch(first);
  uploadProblems.publish({
    message: cancelled
      ? 'Unggahan dihentikan. Foto yang sudah selesai tetap disimpan.'
      : stopped
        ? service.describe(first)
        : 'Foto lain sudah tersimpan. Hanya foto berikut yang perlu diulang.',
    storage: stopped,
    items: failed.slice(0, 50).map(({ source, error, skipped }) => ({
      name: 'name' in source ? source.name : 'Foto dari Google Drive',
      message: skipped || stopped ? 'Belum dikirim' : service.describe(error),
    })),
  });
  showDialog('uploadProblemDialog');
}

export async function importPhotos(
  files: Iterable<Source>,
  intent: UploadIntent | null = gallery.uploadIntent,
) {
  gallery.uploadIntent = null;
  const list = Array.from(files);
  if (!list.length) {
    gallery.replacingPhoto = null;
    return;
  }
  if (running) return notify('Tunggu sampai unggahan sebelumnya selesai atau batalkan dahulu.');
  intent ??= { kind: 'archive', album: '' };
  const service = mediaService();
  const generation = ++gallery.importGeneration;
  if (intent.kind === 'replace') list.splice(1);
  const verb = service ? 'Mengunggah ' : 'Membaca ';
  const count = (n: number) => verb + n + ' / ' + list.length + ' foto…';
  const controller = (running = new AbortController());
  importView.publish({
    running: true,
    text: count(0),
    cancellable: !!service,
    stopping: false,
    failed: 0,
  });
  let results: Result[];
  try {
    results = await readAll(list, intent, controller.signal, (n) => {
      if (!controller.signal.aborted) importView.patch({ text: count(n) });
    });
  } finally {
    running = null;
    importView.patch({ running: false });
  }
  const incoming = results.flatMap((r) => r.photo ?? []);
  const failed = results.filter((r) => !r.photo);
  gallery.failedImports = failed.map((r) => r.source);
  gallery.failedDestination = intent.destination;
  if (failed.length) {
    importView.patch({ failed: failed.length });
    if (service) showProblems(failed, controller.signal.aborted);
  }
  if (generation !== gallery.importGeneration && (!service || intent.kind !== 'archive')) {
    gallery.replacingPhoto = null;
    if (!service || !incoming.length) {
      notify('Tujuan berubah. Impor dibatalkan; coba lagi.');
      return;
    }
    // Berkas sudah tersimpan, jadi fotonya menunggu di Ruang Tunggu.
    intent = { kind: 'archive', album: '' };
  }
  gallery.replacingPhoto = null;
  if (!incoming.length) {
    if (!service) notify('Tidak ada foto berhasil dibaca.');
    return;
  }
  finishImport(incoming, failed.length, intent);
}

function finishImport(incoming: Photo[], failed: number, intent: UploadIntent) {
  const missed = failed ? ' · ' + failed + ' gagal.' : '.';
  if (intent.kind === 'archive') {
    const { album } = intent;
    const known = session.state.albums.some((a) => a.id === album && a.id !== 'demoTravel');
    for (const p of incoming) p.album = known ? album : '';
    change(() => session.state.photos.push(...incoming));
    notify(incoming.length + ' foto berhasil ditambahkan' + missed, undo);
    return;
  }
  const dest = resolveDestination(intent);
  if (intent.kind === 'replace') {
    const it = dest?.j.spreads[dest.i].items.find(
      (x) => x.id === intent.itemId && (x.type === 'photo' || x.type === 'shape') && !x.locked,
    );
    if (!dest || !it) {
      notify('Foto tujuan tidak tersedia.');
      return;
    }
    change(() => {
      session.state.photos.push(incoming[0]);
      const items = dest.j.spreads[dest.i].items;
      items[items.indexOf(it)] = fill(it, incoming[0].id);
      selectDestination(dest.j, dest.leaf);
      selectOnly(it);
    });
    notify('Foto berhasil diganti.', undo);
    return;
  }
  if (!dest) {
    notify('Halaman tujuan tidak tersedia.');
    return;
  }
  if (incoming.length === 1) {
    const plan = planPhotos(dest.j, dest.leaf, 1);
    change(() => {
      session.state.photos.push(...incoming);
      applyPhotoPlan(dest.j, incoming, plan);
    });
    notify('Foto ditempel di halaman ' + (plan.starts + 1) + '.', undo);
    return;
  }
  openPlacement(
    incoming.map((p) => p.id),
    incoming,
    intent,
  );
  notify(incoming.length + ' foto siap disusun' + missed);
}

export function retryImport() {
  closeDialog('uploadProblemDialog');
  if (!gallery.failedImports.length) return;
  void importPhotos(gallery.failedImports.slice(), {
    kind: 'archive',
    album: session.albumView && session.albumView !== 'demoTravel' ? session.albumView : '',
    destination: gallery.failedDestination,
  });
}

export function cancelImport() {
  importView.patch({ stopping: true, text: 'Menghentikan unggahan…' });
  running?.abort();
}
