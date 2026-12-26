import { mergeInto } from '../../model/library.js';
import { copyState, validateBackup } from '../../model/core.js';
import { describeError } from './client.js';
import { accountGallery } from './gallery.js';
import { accountJournals } from './journals.js';
import { accountJourney } from './journey.js';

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
  photos: ['name', 'album_id', 'photo_date', 'date_source'],
};
// POST foto membawa ID klien dan aman diulang, jadi tidak perlu pemeriksaan.
function photoIds(path, method, data) {
  if (!path.startsWith('photos')) return null;
  if (method === 'POST') return [];
  return (data?.photo_ids ?? [decodeURIComponent(path.split('/')[1])]).slice(0, 100);
}
const conflict = () => Object.assign(new Error('Hasil penyimpanan tidak pasti.'), { status: 409 });

export function accountStore(send) {
  let uncertain;
  async function request(path, method, data, options) {
    try {
      return await send(path, method, data, options);
    } catch (error) {
      // A lost response may follow a successful commit. Verify the known
      // collection before retrying, even if the user has since pressed undo.
      if (
        method &&
        method !== 'GET' &&
        !path.startsWith('media/') &&
        (!error.status || error.status < 400 || error.status >= 500)
      ) {
        uncertain = { name: path.split(/[/?]/)[0], ids: photoIds(path, method, data) };
      }
      throw error;
    }
  }
  const gallery = accountGallery(request);
  const journals = accountJournals(request, gallery.photos, gallery.stickers);
  const journey = accountJourney(request, gallery.photos, journals.records);
  return {
    describeError,
    async read() {
      const [list, trips] = await Promise.all([journals.read(), journey.read()]);
      // Foto yang dirujuk harus ada sebelum arsip dibuka supaya tautannya tidak dianggap putus.
      const referenced = new Set(trips.visits.flatMap((visit) => visit.photos));
      for (const { spreads } of list)
        for (const { items } of spreads)
          for (const item of items) if (item.type === 'photo') referenced.add(item.photo);
      const state = { ...(await gallery.read(referenced)), journals: list, spread: 0, ...trips };
      if (state.journals.length) {
        state.active = state.journals[0].id;
        if (!validateBackup(state, { references: true }))
          throw new Error('Arsip akun tidak valid.');
      }
      return copyState(state);
    },
    // Satu halaman metadata berikutnya, atau null bila semua foto sudah termuat.
    next: gallery.next,
    refreshPlaces: gallery.refreshPlaces,
    // Melengkapi daftar foto pada salinan keadaan, dipakai sebelum membandingkan arsip utuh.
    async complete(state) {
      for (let rows; (rows = await gallery.next());) mergeInto(state, rows);
      return state;
    },
    albumId: (id) => gallery.albums.get(id)?.public_id ?? null,
    async write(current, removed = {}) {
      // Freeze the work for this queue slot before yielding to the editor.
      const state = copyState(current);
      if (!validateBackup(state, { references: true }))
        throw Object.assign(new Error('Arsip akun tidak valid.'), { status: 400 });
      if (uncertain?.name === 'journey') {
        if ((await send('journey')).revision !== journey.revision) throw conflict();
        uncertain = null;
      }
      if (uncertain) {
        const { name, ids } = uncertain;
        const records = name === 'journals' ? journals.records : gallery[name];
        let known = [...records.values()];
        let path = name;
        // Daftar foto bisa belum lengkap, jadi hanya foto dari permintaan itu yang dicocokkan.
        if (name === 'photos') {
          known = known.filter((row) => ids.includes(row.public_id));
          path += '?ids=' + ids.map(encodeURIComponent).join(',');
        }
        const rest = new Map(known.map((row) => [row.public_id, row]));
        for (const row of ids?.length === 0 ? [] : await send(path)) {
          const old = rest.get(row.public_id);
          if (!old || fieldsForCheck[name].some((key) => row[key] !== old[key])) throw conflict();
          rest.delete(row.public_id);
        }
        if (rest.size) throw conflict();
        uncertain = null;
      }
      await gallery.prepare(state);
      await journals.write(state.journals, removed.journals);
      await journey.write(state, removed);
      await gallery.prune(removed);
    },
  };
}
