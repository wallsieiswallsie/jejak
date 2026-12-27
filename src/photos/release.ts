import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import type { Archive } from '../model/archive.ts';
import { change, undo } from '../model/history.ts';
import { photo } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { save } from '../storage/archive.js';
import { render } from '../ui/render.ts';
import { notify } from '../ui/toast.ts';
import { mediaService } from './source.ts';

export type ReleaseChoice = 'album' | 'archive' | 'trash';
export const releaseView = signal<{
  key: number;
  id: string;
  name: string;
  usage: string[];
  used: boolean;
  inAlbum: boolean;
  canTrash: boolean;
  archiveNote: string;
  trashNote: string;
  message: string;
  busy: boolean;
  done: boolean;
} | null>(null);
let version = 0;

// Semua tempat yang ikut berubah bila foto dilepas.
export function photoUsage(state: Archive, id: string) {
  const journals = state.journals
    .map((j) => ({
      name: j.name,
      pages: j.spreads.flatMap((s, i) =>
        s.items
          .filter((item) => item.type === 'photo' && item.photo === id)
          .map((item) => i * 2 + 1 + (item.page === 1 ? 1 : 0)),
      ),
    }))
    .filter((j) => j.pages.length);
  return {
    journals,
    covers: state.albums.filter((a) => a.coverPhoto === id).map((a) => a.name),
    visits: (state.visits ?? []).filter((v) => v.photos.includes(id)).length,
  };
}

const plainCover = { coverPhoto: null, coverX: 50, coverY: 50, coverZoom: 1 };
export function detachPhoto(state: Archive, id: string) {
  for (const j of state.journals)
    for (const s of j.spreads)
      if (s.items.some((item) => item.type === 'photo' && item.photo === id))
        s.items = s.items.filter((item) => item.type !== 'photo' || item.photo !== id);
  for (const a of state.albums) if (a.coverPhoto === id) Object.assign(a, plainCover);
  state.photos = state.photos.filter((p) => p.id !== id);
}

export function openRelease(id: string) {
  const p = photo(id);
  if (!p || p.isDemo) return;
  const usage = photoUsage(session.state, id);
  const service = mediaService();
  const place = service?.place(id);
  releaseView.publish({
    key: ++version,
    id,
    name: p.name,
    used: usage.journals.length > 0,
    usage: [
      ...usage.journals.map((j) => 'Jurnal ' + j.name + ', halaman ' + j.pages.join(', ')),
      ...usage.covers.map((name) => 'Sampul album ' + name),
      ...(usage.visits ? [usage.visits + ' kunjungan di Linimasa'] : []),
    ],
    inAlbum: !!p.album,
    canTrash: !!service && !place?.linked,
    archiveNote: !service
      ? 'Foto hilang dari arsip di perangkat ini. Unduh cadangan dahulu bila ragu.'
      : place?.linked
        ? 'Tautannya dilepas. Berkas asli di Google Drive tidak pernah dihapus JEJAK.'
        : 'Foto hilang dari arsip, tetapi berkasnya tetap tersimpan dan masih memakai ruang.',
    trashNote:
      place?.storage === 'google_drive'
        ? 'Berkas masuk ke sampah Google Drive dan dihapus menurut jadwal Google.'
        : 'Berkas dapat dipulihkan lewat Penyimpanan selama masa tunggu.',
    message: '',
    busy: false,
    done: false,
  });
  showDialog('releaseDialog');
}

export async function releasePhoto(value: ReleaseChoice) {
  const view = releaseView.read();
  if (!view || view.busy || view.done) return;
  const { id } = view;
  const p = photo(id);
  if (!p) return closeDialog('releaseDialog');
  if (value === 'album') {
    change(() => {
      const cover = session.state.albums.find((a) => a.id === p.album && a.coverPhoto === id);
      if (cover) Object.assign(cover, plainCover);
      p.album = '';
    });
    closeDialog('releaseDialog');
    return notify('Foto kembali ke Ruang Tunggu.', undo);
  }
  change(() => detachPhoto(session.state, id));
  if (value === 'archive') {
    closeDialog('releaseDialog');
    return notify('Foto dilepaskan dari arsip.', undo);
  }
  const service = mediaService();
  if (!service) return;
  releaseView.publish({ ...view, busy: true, message: 'Menyimpan perubahan…' });
  try {
    // Berkas baru boleh dipindahkan sesudah server mencatat bahwa foto tidak lagi dirujuk.
    if (!(await save()))
      throw new Error('Perubahan belum tersimpan, jadi berkas belum dipindahkan ke sampah.');
    await service.trash(p);
    session.undoStack = [];
    session.redoStack = [];
    render();
    releaseView.publish({ ...view, done: true });
    closeDialog('releaseDialog');
    notify('Berkas dipindahkan ke sampah. Pulihkan lewat Penyimpanan bila berubah pikiran.');
  } catch (error) {
    releaseView.publish({
      ...view,
      done: true,
      message: service.describe(error) + ' Fotonya sudah dilepaskan dari arsip.',
    });
  }
}
