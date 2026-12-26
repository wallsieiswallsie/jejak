import {
  migrationState,
  migrationSummary,
  matchesMigration,
  migrationLimit,
} from '../model/migration.js';
import { missingImages } from '../model/backup.js';
import { readExistingArchive } from '../storage/indexed-db.js';
import { downloadBackup } from '../storage/backup.js';
import { describeError } from '../storage/account/client.js';
import { byId } from '../shared/helpers.js';

export function restoreBookmark(state, bookmark) {
  if (!bookmark) return;
  const journal = state.journals.find((j) => j.id === bookmark.journal);
  const spread = journal?.spreads.findIndex((s) => s.id === bookmark.spread);
  if (spread >= 0) {
    state.active = journal.id;
    state.spread = spread;
    state.leafSide = bookmark.leafSide;
  }
}

function describe(s) {
  return [
    s.journals + ' jurnal',
    s.spreads + ' spread',
    s.items + ' objek',
    s.albums + ' album (termasuk ' + s.subalbums + ' subalbum)',
    s.covers + ' sampul',
    s.photos + ' foto',
    s.stickers + ' stiker',
    ...(s.visits || s.places || s.tracks
      ? [s.places + ' tempat', s.visits + ' kunjungan', s.tracks + ' lintasan']
      : []),
  ].join(' · ');
}

export function bindMigration({
  screen,
  firstJournal,
  request,
  current,
  reload,
  openEditor,
  materialize,
  destination,
}) {
  const panel = byId('migrationPanel'),
    status = byId('accountMessage');
  const review = byId('migrationReview'),
    origin = byId('migrationOrigin');
  const file = byId('migrationFile'),
    confirm = byId('migrationConfirm');
  const back = byId('migrationBack'),
    open = byId('migrationOpen');
  let pending,
    generation = 0;

  function reset() {
    generation++;
    pending = null;
    file.value = '';
    panel.hidden = review.hidden = open.hidden = true;
    panel.inert = byId('migrationSources').hidden = back.hidden = false;
    confirm.textContent = 'Konfirmasi dan salin ke akun';
    back.textContent = 'Kembali';
    back.onclick = firstJournal;
    for (const id of ['migrationTarget', 'migrationSummary', 'migrationSource', 'migrationOrigin'])
      byId(id).textContent = '';
  }

  async function select(source) {
    const selected = ++generation;
    pending = null;
    review.hidden = true;
    status.textContent = 'Memeriksa arsip di perangkat ini…';
    try {
      const backup = source
        ? JSON.parse(await source.text())
        : { version: 4, state: await readExistingArchive() };
      if (generation !== selected) return;
      if (missingImages(backup)) {
        status.textContent =
          'Cadangan ini ditandai tidak lengkap, jadi tidak dapat disalin ke akun. Buat cadangan lengkap dahulu.';
        return;
      }
      if (!source && backup.state == null) {
        origin.textContent =
          'Tidak ada arsip di alamat ini. Jika alamat, port atau profil browser berbeda, unduh JSON dari JEJAK asal.';
        status.textContent = '';
        return;
      }
      const normalized = migrationState(backup);
      const payload = { confirmed: true, backup };
      const size = new Blob([JSON.stringify(payload)]).size;
      byId('migrationSource').textContent = source
        ? source.name + ' · versi ' + backup.version
        : 'IndexedDB di browser ini';
      byId('migrationSummary').textContent =
        describe(migrationSummary(normalized)) + ' · ' + (size / 1024 / 1024).toFixed(2) + ' MiB';
      origin.textContent = '';
      status.textContent =
        size > migrationLimit
          ? 'Arsip melebihi batas 64 MiB. Unduh cadangan sumber untuk menyimpannya.'
          : 'Periksa isi dan akun tujuan sebelum melanjutkan.';
      confirm.disabled = size > migrationLimit;
      pending = { payload, normalized, identity: current() };
      review.hidden = false;
    } catch {
      if (generation !== selected) return;
      status.textContent = source
        ? 'Cadangan tidak valid. Periksa versi, gambar, tanggal dan referensi.'
        : 'Arsip browser tidak dapat dibaca atau tidak valid. Pilih cadangan JSON.';
    }
  }

  byId('startMigration').onclick = () => {
    screen('Salin arsip lama');
    panel.hidden = false;
    byId('migrationTarget').textContent =
      'Hanya untuk akun kosong. ID akun tujuan ' + current().userId;
    select();
  };
  byId('chooseMigration').onclick = () => file.click();
  file.onchange = () => {
    const selected = file.files[0];
    file.value = '';
    if (selected) select(selected);
  };
  byId('migrationDownload').onclick = () => {
    if (pending) downloadBackup(pending.payload.backup.state);
  };
  confirm.onclick = async () => {
    const job = pending;
    if (!job || panel.inert || confirm.disabled || job.identity !== current()) return;
    panel.inert = true;
    status.textContent = job.committed
      ? 'Membaca ulang hasil dari akun…'
      : 'Menyalin arsip dan memeriksa media privat…';
    try {
      if (!job.committed) {
        await request('migration', 'POST', job.payload, { destination: destination() });
        job.committed = true;
      }
      if (job !== pending) return;
      status.textContent = 'Membaca ulang hasil dari akun…';
      const saved = await reload(job.identity);
      if (job !== pending || !saved) return;
      status.textContent = 'Mencocokkan gambar dengan sumber…';
      const matches = matchesMigration(job.normalized, await materialize(saved));
      if (job !== pending) return;
      reset();
      panel.hidden = open.hidden = false;
      back.hidden = byId('migrationSources').hidden = true;
      byId('accountTitle').textContent = matches ? 'Arsip berhasil disalin' : 'Periksa arsip akun';
      status.textContent = matches
        ? 'Hasil baca ulang sesuai sumber. ' + describe(migrationSummary(saved))
        : 'Isi akun berbeda dari sumber. Sumber tetap utuh. Periksa sebelum mengedit.';
      open.onclick = () => {
        reset();
        openEditor();
      };
    } catch (error) {
      if (job !== pending) return;
      status.textContent = job.committed
        ? 'Arsip tersimpan, tetapi belum dapat diperiksa. Coba baca ulang.'
        : error.status === 409
          ? 'Akun sudah berisi data. Tidak ada yang ditimpa.'
          : error.status === 400
            ? 'Data atau gambar tidak sesuai dengan format akun. Periksa cadangan.'
            : describeError(error) + ' Sumber tetap utuh.';
      if (
        job.committed ||
        !error.status ||
        error.status >= 500 ||
        error.status < 400 ||
        error.status === 409
      ) {
        byId('migrationSources').hidden = true;
        confirm.disabled = !job.committed && error.status === 409;
        confirm.textContent = job.committed ? 'Periksa lagi' : 'Coba lagi dengan sumber yang sama';
        back.textContent = 'Muat ulang akun';
        back.onclick = () => location.reload();
      }
    } finally {
      if (job === pending) panel.inert = false;
    }
  };
  return { reset };
}
