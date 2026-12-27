import { closeDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { photo } from '../model/queries.ts';
import { mediaService } from './source.ts';

const names: Record<string, string> = {
  google_drive: 'Google Drive',
  gcs: 'JEJAK Cloud',
  local: 'server JEJAK',
  s3: 'server JEJAK',
};
const states: Record<string, string> = {
  ok: 'Berkas asli dapat dibuka dan isinya sesuai.',
  changed: 'Isi berkas di Google Drive berubah. JEJAK tidak menggantinya diam-diam.',
  missing: 'Berkas tidak ditemukan di penyimpanan.',
  trashed: 'Berkas ada di sampah Google Drive. Pulihkan di Drive atau tautkan berkas lain.',
  forbidden: 'JEJAK tidak lagi punya izin membuka berkas ini. Tautkan ulang berkasnya.',
  reconnect: 'Google Drive terputus. Hubungkan ulang akun yang sama di Penyimpanan.',
};
export type PlaceAction = 'check' | 'accept' | 'relink' | 'storage';
export const placeView = signal<{
  text: string;
  problem: boolean;
  busy: boolean;
  actions: { id: PlaceAction; name: string }[];
} | null>(null);

let shown: string | null = null;

function draw(state?: string | null, message?: string) {
  const place = shown ? mediaService()?.place(shown) : null;
  if (!place?.storage) return placeView.publish(null);
  state ??= place.status === 'active' ? null : place.status;
  const drive = place.storage === 'google_drive';
  const actions: [PlaceAction, string, boolean][] = [
    ['check', 'Periksa berkas', drive],
    ['accept', 'Pakai versi baru', drive && state === 'changed'],
    ['relink', 'Tautkan ulang', drive && ['missing', 'trashed', 'forbidden'].includes(state ?? '')],
    ['storage', 'Buka Penyimpanan', state === 'reconnect'],
  ];
  placeView.publish({
    problem: !!state && state !== 'ok',
    busy: false,
    text: [
      'Tersimpan di ' +
        names[place.storage] +
        (place.linked ? ' sebagai berkas tertaut milikmu.' : '.'),
      message ?? states[state ?? ''],
    ]
      .filter(Boolean)
      .join(' '),
    actions: actions.filter(([, , visible]) => visible).map(([id, name]) => ({ id, name })),
  });
}

export async function showPlace(id: string) {
  shown = id;
  draw();
  const service = mediaService();
  if (!service || photo(id)?.isDemo) return;
  // Letak dapat berubah oleh pemindahan yang berjalan di latar belakang.
  await service.refresh([id]).catch(() => {});
  if (shown === id) draw();
}
export const forgetPlace = () => {
  shown = null;
};

export async function placeAction(name: PlaceAction) {
  const service = mediaService();
  const target = shown;
  const p = photo(target);
  const view = placeView.read();
  if (!p || !service || !view || view.busy) return;
  if (name === 'storage') {
    closeDialog('photoPreviewDialog');
    return service.openStorage();
  }
  placeView.publish({ ...view, busy: true, text: 'Memeriksa berkas di Google Drive…' });
  // Jawaban untuk foto yang sudah ditutup tidak boleh menimpa keterangan foto berikutnya.
  const finish = (state?: string | null, message?: string) => {
    if (shown === target) draw(state, message);
  };
  try {
    if (name === 'check') {
      const { state } = await service.check(p);
      await service.refresh([p.id]);
      return finish(state);
    }
    let file;
    if (name === 'relink') {
      [file] = await service.pickDrive();
      if (!file) return finish(null, 'Tidak ada berkas yang dipilih.');
    }
    await service.replace(p, file?.id);
    finish('ok', 'Berkas diperbarui. Letaknya di jurnal tidak berubah.');
  } catch (error) {
    finish(null, service.describe(error));
  }
}
