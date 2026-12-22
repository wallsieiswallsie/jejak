import { albumById } from '../albums/queries.js';
import { change, undo } from '../model/history.js';
import { photo } from '../model/queries.js';
import { gallery } from '../model/session.js';
import { photoMarkup } from './markup.js';
import { openMove } from './move.js';
import { openPlacement } from './placement.js';
import { dateLabel } from '../shared/dates.js';
import { byId } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';

export function openPhotoPreview(id) {
  const p = photo(id);
  if (!p) return;
  gallery.previewPhotoId = id;
  byId('previewCover').hidden = !albumById(p.album);
  byId('photoPreviewName').textContent = p.name;
  byId('photoPreviewImage').innerHTML = photoMarkup(p);
  byId('photoDateInfo').textContent = p.isDemo
    ? 'Tanggal contoh: ' + dateLabel(p.date)
    : p.dateSource === 'capture'
      ? 'Tanggal pengambilan: ' +
        dateLabel(p.date) +
        (p.fileDate ? ' · Tanggal berkas: ' + dateLabel(p.fileDate) : '')
      : 'Tanggal berkas: ' + dateLabel(p.date) + ' (bukan tanggal pengambilan terverifikasi)';
  byId('photoDate').value = p.date;
  byId('photoDate').disabled = !!p.isDemo;
  byId('photoDateSave').hidden = !!p.isDemo;
  byId('photoPreviewMove').hidden = !!p.isDemo;
  byId('photoPreviewDownload').hidden = !p.data;
  byId('photoPreviewDialog').showModal();
}

export function bindPhotosPreview() {
  byId('photoDateSave').onclick = () => {
    const p = photo(gallery.previewPhotoId),
      date = byId('photoDate').value;
    if (p && !p.isDemo && date) {
      change(() => {
        p.fileDate ??= p.date;
        p.date = date;
        p.dateSource = 'capture';
      });
      byId('photoPreviewDialog').close();
      notify('Tanggal pengambilan diperbarui.', undo);
    }
  };
  byId('photoPreviewMove').onclick = () => {
    const id = gallery.previewPhotoId;
    byId('photoPreviewDialog').close();
    openMove([id]);
  };
  byId('photoPreviewPaste').onclick = () => {
    const id = gallery.previewPhotoId;
    byId('photoPreviewDialog').close();
    openPlacement([id]);
  };
  byId('photoPreviewDownload').onclick = () => {
    const p = photo(gallery.previewPhotoId);
    if (p?.data) {
      const a = document.createElement('a');
      a.href = p.data;
      a.download = p.name;
      a.click();
    }
  };
}
