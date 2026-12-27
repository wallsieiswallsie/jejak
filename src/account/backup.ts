import { showDialog } from '../app/dialogs.ts';
import type { Archive } from '../model/archive.ts';
import { library } from '../model/library.js';
import { migrationLimit } from '../model/migration.js';
import { mebibytes } from '../shared/bytes.js';
import { dateKey } from '../shared/dates.js';
import { describeError } from '../storage/account/client.js';
import { exportArchive } from '../storage/account/export.js';
import { backupView, download, setExporter } from '../storage/backup.ts';

interface Exported {
  blob: Blob;
  missing: { id: string; name?: string }[];
}
interface Sources {
  current(): Archive;
  complete(): Promise<unknown>;
  read(id: string, signal?: AbortSignal): Promise<Blob>;
}

// Cadangan akun menunggu seluruh halaman foto dan membaca semua berkas asli.
export function bindAccountBackup({ current, complete, read }: Sources) {
  let running: AbortController | null = null;
  let partial: Exported | null = null;
  const status = (progress: string) => backupView.patch({ progress });

  function save({ blob, missing }: Exported) {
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
    showDialog('backupDialog');
    const { signal } = (running = new AbortController());
    partial = null;
    backupView.patch({ running: true, incomplete: false, problems: [] });
    try {
      if (!library.complete) {
        status('Melengkapi daftar foto…');
        await complete();
        signal.throwIfAborted();
      }
      const result: Exported = await exportArchive(current(), read, {
        signal,
        onProgress: (n: number, total: number) =>
          status('Membaca gambar ' + n + ' / ' + total + '…'),
      });
      if (!result.missing.length) return save(result);
      partial = result;
      backupView.patch({
        incomplete: true,
        problems: result.missing.slice(0, 50).map(({ name }) => name ?? 'Sampul album'),
        progress:
          result.missing.length +
          ' gambar belum dapat dibaca. Hubungkan ulang penyimpanannya lalu baca ulang, atau unduh cadangan yang ditandai tidak lengkap.',
      });
    } catch (error) {
      status(
        signal.aborted ? 'Cadangan dihentikan.' : 'Cadangan belum dibuat. ' + describeError(error),
      );
    } finally {
      running = null;
      backupView.patch({ running: false });
    }
  }

  setExporter({
    run,
    cancel: () => running?.abort(),
    partial: () => {
      if (partial) save(partial);
    },
  });
}
