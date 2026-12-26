import { change, undo } from '../model/history.js';
import { photo } from '../model/queries.js';
import { session } from '../model/session.js';
import { save } from '../storage/archive.js';
import { byId, escapeHtml, queryAll } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';
import { render } from '../ui/render.js';
import { mediaService } from './source.js';

let releasing = null;

// Semua tempat yang ikut berubah bila foto dilepas.
export function photoUsage(state, id) {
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

export function detachPhoto(state, id) {
  for (const j of state.journals)
    for (const s of j.spreads)
      if (s.items.some((item) => item.type === 'photo' && item.photo === id))
        s.items = s.items.filter((item) => item.type !== 'photo' || item.photo !== id);
  for (const a of state.albums)
    if (a.coverPhoto === id)
      Object.assign(a, { coverPhoto: null, coverX: 50, coverY: 50, coverZoom: 1 });
  state.photos = state.photos.filter((p) => p.id !== id);
}

const choice = () => document.querySelector('[name=release]:checked')?.value;

function sync() {
  const value = choice();
  const used = releasing.usage.journals.length > 0;
  const confirm = value === 'trash' || (value === 'archive' && used);
  byId('releaseConfirmLabel').hidden = !confirm;
  byId('releaseConfirm').checked = false;
  byId('releaseConfirmText').textContent =
    value === 'trash'
      ? 'Saya mengerti berkas dipindahkan ke sampah dan riwayat Urungkan dikosongkan.'
      : 'Saya mengerti foto ini juga hilang dari halaman jurnal di atas.';
  byId('releaseApply').disabled = !value || confirm;
  byId('releaseMessage').textContent = '';
}

export function openRelease(id) {
  const p = photo(id);
  if (!p || p.isDemo) return;
  const usage = photoUsage(session.state, id);
  const service = mediaService();
  const place = service?.place(id);
  releasing = { id, usage };
  byId('releaseSummary').textContent = p.name;
  const lines = [
    ...usage.journals.map((j) => 'Jurnal ' + j.name + ', halaman ' + j.pages.join(', ')),
    ...usage.covers.map((name) => 'Sampul album ' + name),
    ...(usage.visits ? [usage.visits + ' kunjungan di Linimasa'] : []),
  ];
  byId('releaseUsage').innerHTML = lines.length
    ? '<p>Foto ini dipakai di:</p><ul>' +
      lines.map((line) => '<li>' + escapeHtml(line) + '</li>').join('') +
      '</ul>'
    : '<p>Foto ini tidak dipakai di jurnal, sampul, atau Linimasa.</p>';
  byId('releaseAlbumChoice').hidden = !p.album;
  byId('releaseTrashChoice').hidden = !service || !!place?.linked;
  byId('releaseArchiveNote').textContent = !service
    ? 'Foto hilang dari arsip di perangkat ini. Unduh cadangan dahulu bila ragu.'
    : place?.linked
      ? 'Tautannya dilepas. Berkas asli di Google Drive tidak pernah dihapus JEJAK.'
      : 'Foto hilang dari arsip, tetapi berkasnya tetap tersimpan dan masih memakai ruang.';
  byId('releaseTrashNote').textContent =
    place?.storage === 'google_drive'
      ? 'Berkas masuk ke sampah Google Drive dan dihapus menurut jadwal Google.'
      : 'Berkas dapat dipulihkan lewat Penyimpanan selama masa tunggu.';
  for (const input of queryAll('[name=release]')) input.checked = false;
  sync();
  byId('releaseDialog').showModal();
}

async function apply() {
  const { id } = releasing;
  const value = choice();
  const p = photo(id);
  if (!p) return byId('releaseDialog').close();
  if (value === 'album') {
    change(() => {
      const cover = session.state.albums.find((a) => a.id === p.album && a.coverPhoto === id);
      if (cover) Object.assign(cover, { coverPhoto: null, coverX: 50, coverY: 50, coverZoom: 1 });
      p.album = '';
    });
    byId('releaseDialog').close();
    return notify('Foto kembali ke Ruang Tunggu.', undo);
  }
  change(() => detachPhoto(session.state, id));
  if (value === 'archive') {
    byId('releaseDialog').close();
    return notify('Foto dilepaskan dari arsip.', undo);
  }
  const dialog = byId('releaseDialog');
  dialog.inert = true;
  byId('releaseMessage').textContent = 'Menyimpan perubahan…';
  try {
    // Berkas baru boleh dipindahkan sesudah server mencatat bahwa foto tidak lagi dirujuk.
    if (!(await save()))
      throw new Error('Perubahan belum tersimpan, jadi berkas belum dipindahkan ke sampah.');
    await mediaService().trash(p);
    session.undoStack = [];
    session.redoStack = [];
    render();
    dialog.close();
    notify('Berkas dipindahkan ke sampah. Pulihkan lewat Penyimpanan bila berubah pikiran.');
  } catch (error) {
    byId('releaseApply').disabled = true;
    byId('releaseMessage').textContent =
      mediaService().describe(error) + ' Fotonya sudah dilepaskan dari arsip.';
  } finally {
    dialog.inert = false;
  }
}

export function bindRelease() {
  byId('releaseChoices').onchange = sync;
  byId('releaseConfirm').onchange = (event) =>
    (byId('releaseApply').disabled = !event.target.checked);
  byId('releaseApply').onclick = apply;
}
