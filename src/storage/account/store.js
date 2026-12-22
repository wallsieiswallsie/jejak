import { copyState, validateBackup } from '../../model/core.js';
import { describeError } from './client.js';
import { accountGallery } from './gallery.js';
import { accountJournals } from './journals.js';

const fieldsForCheck = {
  journals: ['revision'],
  stickers: ['revision'],
  albums: [
    'name',
    'parent_id',
    'tone',
    'cover_photo_id',
    'cover_asset_id',
    'cover_x',
    'cover_y',
    'cover_zoom',
  ],
  photos: ['album_id', 'photo_date', 'date_source'],
};
const conflict = () => Object.assign(new Error('Hasil penyimpanan tidak pasti.'), { status: 409 });

export function accountStore(send) {
  let uncertain;
  async function request(path, method, data) {
    try {
      return await send(path, method, data);
    } catch (error) {
      // A lost response may follow a successful commit. Verify the known
      // collection before retrying, even if the user has since pressed undo.
      if (
        method &&
        method !== 'GET' &&
        !path.startsWith('media/') &&
        (!error.status || error.status < 400 || error.status >= 500)
      ) {
        uncertain = path.split('/')[0];
      }
      throw error;
    }
  }
  const gallery = accountGallery(request);
  const journals = accountJournals(request, gallery.photos, gallery.stickers);
  return {
    describeError,
    async read() {
      const state = { ...(await gallery.read()), journals: await journals.read(), spread: 0 };
      if (state.journals.length) {
        state.active = state.journals[0].id;
        if (!validateBackup(state)) throw new Error('Arsip akun tidak valid.');
      }
      return copyState(state);
    },
    async write(current) {
      // Freeze the work for this queue slot before yielding to the editor.
      const state = copyState(current);
      if (!validateBackup(state))
        throw Object.assign(new Error('Arsip akun tidak valid.'), { status: 400 });
      if (uncertain) {
        const records = uncertain === 'journals' ? journals.records : gallery[uncertain];
        const known = new Map([...records.values()].map((row) => [row.public_id, row]));
        for (const row of await send(uncertain)) {
          const old = known.get(row.public_id);
          if (!old || fieldsForCheck[uncertain].some((key) => row[key] !== old[key]))
            throw conflict();
          known.delete(row.public_id);
        }
        if ([...known.values()].some((row) => !row.is_demo || uncertain !== 'photos'))
          throw conflict();
        uncertain = null;
      }
      await gallery.prepare(state);
      await journals.write(state.journals);
      await gallery.prune(state);
    },
  };
}
