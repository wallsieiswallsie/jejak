import { photo } from '../model/queries.js';
import { byId } from '../shared/helpers.js';
import { mediaService } from './source.js';

const names = {
  google_drive: 'Google Drive',
  gcs: 'JEJAK Cloud',
  local: 'server JEJAK',
  s3: 'server JEJAK',
};
const states = {
  ok: 'Berkas asli dapat dibuka dan isinya sesuai.',
  changed: 'Isi berkas di Google Drive berubah. JEJAK tidak menggantinya diam-diam.',
  missing: 'Berkas tidak ditemukan di penyimpanan.',
  trashed: 'Berkas ada di sampah Google Drive. Pulihkan di Drive atau tautkan berkas lain.',
  forbidden: 'JEJAK tidak lagi punya izin membuka berkas ini. Tautkan ulang berkasnya.',
  reconnect: 'Google Drive terputus. Hubungkan ulang akun yang sama di Penyimpanan.',
};

let shown = null;

function draw(state, message) {
  const service = mediaService();
  const place = service?.place(shown);
  byId('photoPlace').hidden = !place?.storage;
  if (!place?.storage) return;
  state ??= place.status === 'active' ? null : place.status;
  byId('photoPlace').dataset.state = state && state !== 'ok' ? 'problem' : '';
  byId('photoPlaceText').textContent = [
    'Tersimpan di ' +
      names[place.storage] +
      (place.linked ? ' sebagai berkas tertaut milikmu.' : '.'),
    message ?? states[state],
  ]
    .filter(Boolean)
    .join(' ');
  const drive = place.storage === 'google_drive';
  const actions = [
    ['check', 'Periksa berkas', drive],
    ['accept', 'Pakai versi baru', drive && state === 'changed'],
    ['relink', 'Tautkan ulang', drive && ['missing', 'trashed', 'forbidden'].includes(state)],
    ['storage', 'Buka Penyimpanan', state === 'reconnect'],
  ];
  byId('photoPlaceActions').innerHTML = actions
    .filter(([, , visible]) => visible)
    .map(
      ([name, label]) =>
        '<button class="btn outlined" data-place-action="' + name + '">' + label + '</button>',
    )
    .join('');
}

export async function showPlace(id) {
  shown = id;
  draw();
  const service = mediaService();
  if (!service || photo(id)?.isDemo) return;
  // Letak dapat berubah oleh pemindahan yang berjalan di latar belakang.
  await service.refresh([id]).catch(() => {});
  if (shown === id) draw();
}

async function act(name) {
  const service = mediaService();
  const p = photo(shown);
  if (!p) return;
  if (name === 'storage') {
    byId('photoPreviewDialog').close();
    return service.openStorage();
  }
  const box = byId('photoPlace');
  box.inert = true;
  byId('photoPlaceText').textContent = 'Memeriksa berkas di Google Drive…';
  try {
    if (name === 'check') {
      const { state } = await service.check(p);
      await service.refresh([p.id]);
      return draw(state);
    }
    let file;
    if (name === 'relink') {
      [file] = await service.pickDrive();
      if (!file) return draw(null, 'Tidak ada berkas yang dipilih.');
    }
    await service.replace(p, file?.id);
    draw('ok', 'Berkas diperbarui. Letaknya di jurnal tidak berubah.');
  } catch (error) {
    draw(null, service.describe(error));
  } finally {
    box.inert = false;
  }
}

export function bindPlace() {
  byId('photoPlaceActions').onclick = (event) => {
    const button = event.target.closest('[data-place-action]');
    if (button) act(button.dataset.placeAction);
  };
  byId('photoPreviewDialog').addEventListener('close', () => (shown = null));
}
