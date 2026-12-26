import { albumById } from '../albums/queries.js';
import { change, undo } from '../model/history.js';
import { photo } from '../model/queries.js';
import { gallery } from '../model/session.js';
import { photoMarkup } from './markup.js';
import { openMove } from './move.js';
import { openPlacement } from './placement.js';
import { dateLabel } from '../shared/dates.js';
import { byId } from '../shared/helpers.js';
import { downloadImage } from '../shared/media.js';
import { bindPlace, showPlace } from './place.js';
import { bindRelease, openRelease } from './release.js';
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
  byId('photoPreviewRelease').hidden = !!p.isDemo;
  byId('photoName').value = p.name;
  byId('photoName').disabled = !!p.isDemo;
  byId('photoNameSave').hidden = !!p.isDemo;
  showPlace(id);
  byId('photoPreviewDialog').showModal();
}

function rename() {
  const p = photo(gallery.previewPhotoId);
  const name = byId('photoName').value.trim();
  if (!p || p.isDemo) return;
  if (!name) return byId('photoName').focus();
  if (name !== p.name) change(() => (p.name = name));
  byId('photoPreviewName').textContent = name;
  notify('Nama foto diperbarui.', undo);
}

export function bindPhotosPreview() {
  bindPlace();
  bindRelease();
  byId('photoNameSave').onclick = rename;
  byId('photoName').onkeydown = (event) => {
    if (event.key === 'Enter') rename();
  };
  byId('photoPreviewRelease').onclick = () => {
    const id = gallery.previewPhotoId;
    byId('photoPreviewDialog').close();
    openRelease(id);
  };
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
    if (p?.data)
      downloadImage(p.data, p.name).catch(() =>
        notify('Berkas asli belum dapat dimuat. Coba lagi.'),
      );
  };
}
