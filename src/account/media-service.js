import { library, patchPhoto } from '../model/library.js';
import { change } from '../model/history.js';
import { gallery, session } from '../model/session.js';
import { importPhotos } from '../photos/import.js';
import { setMediaService } from '../photos/source.js';
import { save } from '../storage/archive.js';
import { providerNames } from '../cloud/sections.js';
import { accountUploads } from '../storage/account/uploads.js';
import { describeError } from '../storage/account/client.js';
import { byId, escapeHtml } from '../shared/helpers.js';
import { mediaId, mediaRef } from '../shared/media.js';
import { render } from '../ui/render.js';

// Jendela dibuka saat klik supaya tidak diblokir, lalu diarahkan sesudah server memberi alamat.
export async function visit(start) {
  const popup = window.open('', '_blank', 'popup,width=560,height=720');
  try {
    const url = await start();
    if (new URL(url).protocol !== 'https:') throw new Error('Alamat tidak aman.');
    if (popup) {
      popup.opener = null;
      popup.location.replace(url);
    }
    return url;
  } catch (error) {
    popup?.close();
    throw error;
  }
}

// Menghubungkan alur foto di editor dengan API penyimpanan akun.
export function bindMediaService({ request, store, panel, loader }) {
  let picking = null;

  function pickDrive() {
    picking?.resolve([]);
    picking = Promise.withResolvers();
    // Halaman pemilih berada di asal JEJAK dan menerima token jangka pendeknya sendiri.
    if (!window.open('/api/v1/storage/drive/picker', '_blank', 'popup,width=1080,height=720')) {
      picking = null;
      return Promise.reject(
        Object.assign(new Error('Izinkan jendela baru di browser, lalu coba lagi.'), {
          status: 422,
          code: 'POPUP',
        }),
      );
    }
    return picking.promise;
  }

  async function refresh(ids) {
    for (const { id, ...fields } of await store().refreshPlaces(ids)) patchPhoto(id, fields);
  }

  const service = {
    ...accountUploads(request),
    describe: describeError,
    pickDrive,
    refresh,
    openStorage: (options) => panel.open(options),
    canMove: () => !!(panel.overview?.features.cloud && panel.overview.drive),
    place: (id) => library.places.get(id) ?? null,
    check: (p) => request('media/' + mediaId(p.data) + '/check', 'POST'),
    async replace(p, file_id) {
      const old = [p.data, p.preview, p.thumb].map(mediaId).filter(Boolean);
      await request('media/' + mediaId(p.data) + '/replace', 'POST', file_id ? { file_id } : {});
      await refresh([p.id]);
      loader()?.forget(old);
      render();
    },
    trash: (p) => request('storage/media/trash', 'POST', { ids: [mediaId(p.data)] }),
    prepareDialog() {
      const { overview } = panel;
      const names = overview?.available ?? [];
      const field = byId('uploadStorageField');
      field.hidden = !names.length;
      byId('uploadStorage').innerHTML =
        (overview && !overview.needs_choice
          ? '<option value="">Tujuan utama (' + providerNames[overview.destination] + ')</option>'
          : '') +
        names
          .filter((name) => overview.needs_choice || name !== overview.destination)
          .map(
            (name) =>
              '<option value="' + name + '">' + escapeHtml(providerNames[name]) + '</option>',
          )
          .join('');
      byId('uploadStorageHint').hidden = !!names.length;
      byId('uploadStorageHint').textContent = overview
        ? 'Belum ada tempat menyimpan foto. Pilih dahulu di Penyimpanan.'
        : 'Tujuan penyimpanan belum terbaca. Unggahan memakai tujuan utama akun.';
      byId('uploadTargetConfirm').hidden = !!overview && !names.length;
      byId('uploadTargetStorage').hidden = !overview || !!names.length;
      byId('uploadFromDrive').hidden = !(
        overview?.features.picker && overview.drive?.status === 'active'
      );
    },
  };
  setMediaService(service);

  byId('uploadFromDrive').onclick = async () => {
    const album = byId('uploadDestination').value;
    byId('uploadTargetDialog').close();
    const files = await pickDrive().catch((error) => {
      byId('uploadTargetDialog').showModal();
      byId('uploadStorageHint').hidden = false;
      byId('uploadStorageHint').textContent = error.message;
      return [];
    });
    if (files.length)
      importPhotos(
        files.map(({ id }) => ({ driveId: id })),
        { kind: 'archive', album },
      );
  };
  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-open-storage]')) return;
    for (const id of [
      'uploadProblemDialog',
      'uploadTargetDialog',
      'photoPreviewDialog',
      'backupDialog',
    ])
      byId(id).close();
    panel.open();
  });
  byId('archiveCloud').onclick = () =>
    panel.open({ view: 'move', photos: [...gallery.archiveSelected].slice(0, 500) });

  return {
    // Letak berkas dibaca ulang saat dibutuhkan. Gambar di layar tetap memakai ID yang sama.
    moved: () => render(),
    picked(files) {
      picking?.resolve(files);
      picking = null;
    },
    // Foto yang dilepas kembali dengan ID media yang sama.
    async returnPhoto(file) {
      const date = file.photo_date;
      change(() =>
        session.state.photos.push({
          id: crypto.randomUUID(),
          name: file.name,
          data: mediaRef(file.id),
          thumb: mediaRef(file.thumbnail_asset_id),
          preview: mediaRef(file.preview_asset_id),
          date,
          fileDate: date,
          dateSource: 'file',
          album: '',
          isDemo: false,
        }),
      );
      await save();
    },
  };
}
