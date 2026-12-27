import { signal } from '../app/signal.ts';
import type { Archive } from '../model/archive.ts';
import { missingImages } from '../model/backup.js';
import {
  matchesMigration,
  migrationLimit,
  migrationState,
  migrationSummary,
} from '../model/migration.js';
import { describeError } from '../storage/account/client.js';
import { downloadBackup } from '../storage/backup.ts';
import { readExistingArchive } from '../storage/indexed-db.js';
import { gate, say, type show } from './gate.ts';

interface Bookmark {
  journal: string;
  spread: string;
  leafSide: 0 | 1;
}
export function restoreBookmark(state: Archive, bookmark: Bookmark | null) {
  if (!bookmark) return;
  const journal = state.journals.find((j) => j.id === bookmark.journal);
  const spread = journal?.spreads.findIndex((s) => s.id === bookmark.spread) ?? -1;
  if (journal && spread >= 0) {
    state.active = journal.id;
    state.spread = spread;
    state.leafSide = bookmark.leafSide;
  }
}

function describe(s: ReturnType<typeof migrationSummary>) {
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

interface Identity {
  userId: string;
}
interface Backup {
  version: number;
  state: Archive;
}
interface Job {
  payload: { confirmed: true; backup: Backup };
  normalized: Archive;
  identity: Identity | null;
  committed: boolean;
}
interface Links {
  screen: typeof show;
  firstJournal(): void;
  request(path: string, method: string, data: unknown, options: object): Promise<unknown>;
  current(): Identity | null;
  reload(identity: Identity): Promise<Archive | null>;
  openEditor(): void;
  materialize(saved: Archive): Promise<Archive>;
  destination(): string | undefined;
}

const empty = {
  target: '',
  origin: '',
  source: '',
  summary: '',
  review: false,
  // Sesudah pengiriman dimulai, sumber tidak boleh diganti sampai hasilnya jelas.
  settled: false,
  retry: '',
  blocked: false,
  busy: false,
  done: false,
};
export const migration = signal(empty);

let links: Links;
let pending: Job | null = null;
let generation = 0;
export const bindMigration = (value: Links) => {
  links = value;
};

export function resetMigration() {
  generation++;
  pending = null;
  migration.publish(empty);
}

export function startMigration() {
  links.screen('migration', 'Salin arsip lama');
  migration.patch({
    target: 'Hanya untuk akun kosong. ID akun tujuan ' + links.current()?.userId,
  });
  void selectSource();
}

export async function selectSource(file?: File) {
  const selected = ++generation;
  pending = null;
  migration.patch({ review: false });
  say('Memeriksa arsip di perangkat ini…');
  try {
    const backup: Backup = file
      ? JSON.parse(await file.text())
      : { version: 4, state: await readExistingArchive() };
    if (generation !== selected) return;
    if (missingImages(backup))
      return say(
        'Cadangan ini ditandai tidak lengkap, jadi tidak dapat disalin ke akun. Buat cadangan lengkap dahulu.',
      );
    if (!file && backup.state == null) {
      migration.patch({
        origin:
          'Tidak ada arsip di alamat ini. Jika alamat, port atau profil browser berbeda, unduh JSON dari JEJAK asal.',
      });
      return say('');
    }
    const normalized = migrationState(backup) as Archive;
    const payload = { confirmed: true as const, backup };
    const size = new Blob([JSON.stringify(payload)]).size;
    const blocked = size > migrationLimit;
    migration.patch({
      source: file ? file.name + ' · versi ' + backup.version : 'IndexedDB di browser ini',
      summary:
        describe(migrationSummary(normalized)) + ' · ' + (size / 1024 / 1024).toFixed(2) + ' MiB',
      origin: '',
      blocked,
      review: true,
    });
    say(
      blocked
        ? 'Arsip melebihi batas 64 MiB. Unduh cadangan sumber untuk menyimpannya.'
        : 'Periksa isi dan akun tujuan sebelum melanjutkan.',
    );
    pending = { payload, normalized, identity: links.current(), committed: false };
  } catch {
    if (generation !== selected) return;
    say(
      file
        ? 'Cadangan tidak valid. Periksa versi, gambar, tanggal dan referensi.'
        : 'Arsip browser tidak dapat dibaca atau tidak valid. Pilih cadangan JSON.',
    );
  }
}

export function downloadSource() {
  if (pending) downloadBackup(pending.payload.backup.state);
}

export async function confirmMigration() {
  const job = pending;
  const { busy, blocked } = migration.read();
  if (!job?.identity || busy || blocked || job.identity !== links.current()) return;
  migration.patch({ busy: true });
  say(
    job.committed ? 'Membaca ulang hasil dari akun…' : 'Menyalin arsip dan memeriksa media privat…',
  );
  try {
    if (!job.committed) {
      await links.request('migration', 'POST', job.payload, { destination: links.destination() });
      job.committed = true;
    }
    if (job !== pending) return;
    say('Membaca ulang hasil dari akun…');
    const saved = await links.reload(job.identity);
    if (job !== pending || !saved) return;
    say('Mencocokkan gambar dengan sumber…');
    const matches = matchesMigration(job.normalized, await links.materialize(saved));
    if (job !== pending) return;
    resetMigration();
    migration.patch({ settled: true, done: true });
    gate.patch({
      title: matches ? 'Arsip berhasil disalin' : 'Periksa arsip akun',
      message: matches
        ? 'Hasil baca ulang sesuai sumber. ' + describe(migrationSummary(saved))
        : 'Isi akun berbeda dari sumber. Sumber tetap utuh. Periksa sebelum mengedit.',
    });
  } catch (reason) {
    if (job !== pending) return;
    const error = reason as Error & { status?: number };
    const { status = 0 } = error;
    say(
      job.committed
        ? 'Arsip tersimpan, tetapi belum dapat diperiksa. Coba baca ulang.'
        : status === 409
          ? 'Akun sudah berisi data. Tidak ada yang ditimpa.'
          : status === 400
            ? 'Data atau gambar tidak sesuai dengan format akun. Periksa cadangan.'
            : describeError(error) + ' Sumber tetap utuh.',
    );
    if (job.committed || status >= 500 || status < 400 || status === 409)
      migration.patch({
        settled: true,
        blocked: !job.committed && status === 409,
        retry: job.committed ? 'Periksa lagi' : 'Coba lagi dengan sumber yang sama',
      });
  } finally {
    if (job === pending) migration.patch({ busy: false });
  }
}

export function leaveMigration() {
  if (migration.read().settled) location.reload();
  else links.firstJournal();
}
export function openMigrated() {
  resetMigration();
  links.openEditor();
}
