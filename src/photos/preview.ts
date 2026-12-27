import { pickCover } from '../albums/cover.ts';
import { albumById } from '../albums/queries.ts';
import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import type { Photo } from '../model/archive.ts';
import { change, undo } from '../model/history.ts';
import { photo } from '../model/queries.ts';
import { dateLabel } from '../shared/dates.js';
import { downloadImage } from '../shared/media.js';
import { notify } from '../ui/toast.ts';
import { openMove } from './move.ts';
import { forgetPlace, showPlace } from './place.ts';
import { openPlacement } from './placement.ts';
import { openRelease } from './release.ts';

export const previewView = signal<{
  key: number;
  photo: Photo;
  dates: string;
  inAlbum: boolean;
} | null>(null);
let version = 0;

const describeDate = (p: Photo) =>
  p.isDemo
    ? 'Tanggal contoh: ' + dateLabel(p.date)
    : p.dateSource === 'capture'
      ? 'Tanggal pengambilan: ' +
        dateLabel(p.date) +
        (p.fileDate ? ' · Tanggal berkas: ' + dateLabel(p.fileDate) : '')
      : 'Tanggal berkas: ' + dateLabel(p.date) + ' (bukan tanggal pengambilan terverifikasi)';

export function openPhotoPreview(id: string) {
  const p = photo(id);
  if (!p) return;
  previewView.publish({
    key: ++version,
    photo: { ...p },
    dates: describeDate(p),
    inAlbum: !!albumById(p.album),
  });
  void showPlace(id);
  showDialog('photoPreviewDialog');
}
export const closePreview = forgetPlace;

export function renamePhoto(id: string, value: string) {
  const p = photo(id);
  const name = value.trim();
  if (!p || p.isDemo || !name) return false;
  if (name !== p.name) change(() => (p.name = name));
  const view = previewView.read();
  if (view?.photo.id === id) previewView.publish({ ...view, photo: { ...p } });
  notify('Nama foto diperbarui.', undo);
  return true;
}

export function dateTaken(id: string, date: string) {
  const p = photo(id);
  if (!p || p.isDemo || !date) return;
  change(() => {
    p.fileDate ??= p.date;
    p.date = date;
    p.dateSource = 'capture';
  });
  closeDialog('photoPreviewDialog');
  notify('Tanggal pengambilan diperbarui.', undo);
}

export function leavePreview(id: string, to: 'cover' | 'move' | 'paste' | 'release') {
  closeDialog('photoPreviewDialog');
  if (to === 'cover') pickCover(photo(id)?.album, id);
  if (to === 'move') openMove([id]);
  if (to === 'paste') openPlacement([id]);
  if (to === 'release') openRelease(id);
}

export function downloadPhoto(id: string) {
  const p = photo(id);
  if (p?.data)
    downloadImage(p.data, p.name).catch(() => notify('Berkas asli belum dapat dimuat. Coba lagi.'));
}
