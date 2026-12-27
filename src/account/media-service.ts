import { closeDialog } from '../app/dialogs.ts';
import { providerNames } from '../cloud/sections.js';
import type { Photo } from '../model/archive.ts';
import { change } from '../model/history.ts';
import { library, patchPhoto } from '../model/library.js';
import { session } from '../model/session.ts';
import { setMediaService, type MediaService } from '../photos/source.ts';
import { mediaId, mediaRef } from '../shared/media.js';
import { describeError } from '../storage/account/client.js';
import { accountUploads } from '../storage/account/uploads.js';
import { save } from '../storage/archive.js';
import { render } from '../ui/render.ts';
import type { Overview, StoragePanel } from '../cloud/panel.ts';

type Request = (path: string, method?: string, data?: unknown, options?: object) => Promise<any>;
interface Links {
  request: Request;
  store(): { refreshPlaces(ids: string[]): Promise<{ id: string }[]> };
  panel: StoragePanel;
  loader(): { forget(ids: string[]): void } | undefined;
}
interface ReleasedFile {
  id: string;
  name: string;
  photo_date: string;
  thumbnail_asset_id: string;
  preview_asset_id: string;
}

// Jendela dibuka saat klik supaya tidak diblokir, lalu diarahkan sesudah server memberi alamat.
export async function visit(start: () => Promise<string>) {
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

function uploadChoices(overview: Overview | null) {
  const names = overview?.available ?? [];
  const choices: { id: string; name: string }[] = names
    .filter((name) => overview?.needs_choice || name !== overview?.destination)
    .map((id) => ({ id, name: providerNames[id] }));
  if (overview?.destination && !overview.needs_choice)
    choices.unshift({
      id: '',
      name: 'Tujuan utama (' + providerNames[overview.destination] + ')',
    });
  return {
    choices: names.length ? choices : [],
    blocked: !!overview && !names.length,
    drive: !!overview?.features.picker && overview.drive?.status === 'active',
    hint: names.length
      ? ''
      : overview
        ? 'Belum ada tempat menyimpan foto. Pilih dahulu di Penyimpanan.'
        : 'Tujuan penyimpanan belum terbaca. Unggahan memakai tujuan utama akun.',
  };
}

// Menghubungkan alur foto di editor dengan API penyimpanan akun.
export function bindMediaService({ request, store, panel, loader }: Links) {
  let picking: PromiseWithResolvers<{ id: string }[]> | null = null;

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

  async function refresh(ids: string[]) {
    for (const { id, ...fields } of await store().refreshPlaces(ids)) patchPhoto(id, fields);
  }

  const service: MediaService = {
    ...(accountUploads(request) as Pick<
      MediaService,
      'parallel' | 'photo' | 'link' | 'stopsBatch'
    >),
    describe: describeError,
    pickDrive,
    refresh,
    openStorage(options) {
      for (const id of [
        'uploadProblemDialog',
        'uploadTargetDialog',
        'photoPreviewDialog',
        'backupDialog',
      ])
        closeDialog(id);
      void panel.open(options);
    },
    canMove: () => !!(panel.overview?.features.cloud && panel.overview.drive),
    place: (id) => library.places.get(id) ?? null,
    check: (p) => request('media/' + mediaId(p.data) + '/check', 'POST'),
    async replace(p: Photo, file_id) {
      const old = [p.data, p.preview, p.thumb].map(mediaId).filter((id) => id !== null);
      await request('media/' + mediaId(p.data) + '/replace', 'POST', file_id ? { file_id } : {});
      await refresh([p.id]);
      loader()?.forget(old);
      render();
    },
    trash: (p) => request('storage/media/trash', 'POST', { ids: [mediaId(p.data)] }),
    uploadChoices: () => uploadChoices(panel.overview),
  };
  setMediaService(service);

  return {
    // Letak berkas dibaca ulang saat dibutuhkan. Gambar di layar tetap memakai ID yang sama.
    moved: () => render(),
    picked(files: { id: string }[]) {
      picking?.resolve(files);
      picking = null;
    },
    // Foto yang dilepas kembali dengan ID media yang sama.
    async returnPhoto(file: ReleasedFile) {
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
