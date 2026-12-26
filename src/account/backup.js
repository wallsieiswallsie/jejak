import { library } from '../model/library.js';
import { migrationLimit } from '../model/migration.js';
import { exportArchive } from '../storage/account/export.js';
import { describeError } from '../storage/account/client.js';
import { download, setExporter } from '../storage/backup.js';
import { dateKey } from '../shared/dates.js';
import { byId, escapeHtml } from '../shared/helpers.js';
import { mebibytes } from '../shared/bytes.js';

// Cadangan akun menunggu seluruh halaman foto dan membaca semua berkas asli.
export function bindAccountBackup({ current, complete, read }) {
  let running = null;
  let partial = null;
  const status = (text) => (byId('backupProgress').textContent = text);

  function save({ blob, missing }) {
    const name = 'jejak-archive-' + dateKey() + (missing.length ? '-tidak-lengkap' : '') + '.json';
    download(blob, name);
    status(
      (missing.length
        ? 'Cadangan tidak lengkap terunduh. ' + missing.length + ' gambar belum disertakan.'
        : 'Cadangan lengkap terunduh, ' + mebibytes(blob.size) + '.') +
        (blob.size > migrationLimit
          ? ' Ukurannya di atas 64 MiB, jadi hanya dapat dipulihkan di pratinjau browser.'
          : ''),
    );
  }

  async function run() {
    if (running) return;
    const dialog = byId('backupDialog');
    if (!dialog.open) dialog.showModal();
    running = new AbortController();
    partial = null;
    byId('backupIncomplete').hidden = byId('backupProblems').hidden = true;
    byId('backupCancel').hidden = false;
    byId('backupDownload').disabled = true;
    try {
      if (!library.complete) {
        status('Melengkapi daftar foto…');
        await complete();
        running.signal.throwIfAborted();
      }
      const result = await exportArchive(current(), read, {
        signal: running.signal,
        onProgress: (n, total) => status('Membaca gambar ' + n + ' / ' + total + '…'),
      });
      if (!result.missing.length) return save(result);
      partial = result;
      status(
        result.missing.length +
          ' gambar belum dapat dibaca. Hubungkan ulang penyimpanannya lalu baca ulang, atau unduh cadangan yang ditandai tidak lengkap.',
      );
      byId('backupProblems').innerHTML = result.missing
        .slice(0, 50)
        .map(({ name }) => '<li>' + escapeHtml(name ?? 'Sampul album') + '</li>')
        .join('');
      byId('backupIncomplete').hidden = byId('backupProblems').hidden = false;
    } catch (error) {
      status(
        running.signal.aborted
          ? 'Cadangan dihentikan.'
          : 'Cadangan belum dibuat. ' + describeError(error),
      );
    } finally {
      running = null;
      byId('backupCancel').hidden = true;
      byId('backupDownload').disabled = false;
    }
  }

  setExporter(run);
  byId('backupRetry').onclick = run;
  byId('backupPartial').onclick = () => partial && save(partial);
  byId('backupCancel').onclick = () => running?.abort();
  byId('backupDialog').addEventListener('close', () => running?.abort());
}
