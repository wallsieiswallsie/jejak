import { change, undo } from '../model/history.ts';
import { session } from '../model/session.ts';
import { readPhoto } from '../photos/source.ts';
import { uid } from '../shared/helpers.js';
import { imageBlob, isImage } from '../shared/media.js';
import { notify } from '../ui/toast.ts';
import { putVisit } from './commands.js';
import { importLimit, planImport, readTimeline, UnsupportedFormat } from './google.js';
import { readMetadata, type cleanMetadata } from './photo-metadata.js';
import { suggestPlaces } from './places.js';
import { isOpen } from '../app/dialogs.ts';
import type { Archive, Photo, Place } from '../model/archive.ts';
import { cancelReview, closeReview, openReview, updateReview } from './review.ts';
import { stats, type Nearby, type Refusal } from './views.ts';
import { dateText, deviceZone, toInstant, visitTime, wallClock } from './time.js';
import { distanceKm } from './geo.js';

type Metadata = ReturnType<typeof cleanMetadata>;
type Located = Metadata & { lat: number; lon: number };
type Parsed = Awaited<ReturnType<typeof readTimeline>>;
// Nama isian untuk tempat yang perlu dipastikan, diikuti kuncinya.
export const choicePrefix = 'pilihan:';
interface Found {
  item: File | Photo;
  meta: Located;
}

/* ---------- Google Maps Timeline ---------- */
export function chooseTimeline() {
  openReview({
    title: 'Impor Google Maps Timeline',
    content: { kind: 'intro' },
    actions: [
      { label: 'Batal', run: closeReview },
      { label: 'Pilih berkas', primary: true, pick: 'timeline' },
    ],
  });
}

export async function readTimelineFile(file: File) {
  if (file.size > importLimit)
    return updateReview({ error: 'Berkas lebih dari 80 MB dan tidak dibaca.' });
  const abort = new AbortController();
  openReview({
    title: 'Membaca Timeline',
    content: { kind: 'progress', text: 'Memeriksa berkas di perangkat ini…' },
    actions: [{ label: 'Batalkan', run: cancelReview }],
    onClose: () => abort.abort(),
  });
  try {
    const text = await file.text();
    abort.signal.throwIfAborted();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new UnsupportedFormat('Berkas ini rusak atau bukan JSON.');
    }
    const parsed = await readTimeline(data, {
      signal: abort.signal,
      progress: (progress) => updateReview({ progress }),
    });
    if (!parsed.visits.length && !parsed.points.length)
      throw new UnsupportedFormat(
        'Tidak ada kunjungan atau jalur yang dapat dibaca di berkas ini.',
      );
    reviewTimeline(parsed);
  } catch (error) {
    if (abort.signal.aborted) return notify('Impor dibatalkan. Arsip tidak berubah.');
    openReview({
      title: 'Berkas tidak dapat diimpor',
      content: {
        kind: 'message',
        text:
          (error instanceof UnsupportedFormat ? error.message : 'Berkas tidak dapat dibaca.') +
          ' Arsipmu tidak berubah.',
      },
      actions: [
        { label: 'Tutup', run: closeReview },
        { label: 'Pilih berkas lain', primary: true, pick: 'timeline' },
      ],
    });
  }
}

function reviewTimeline(parsed: Parsed) {
  const zone = deviceZone();
  const times = [...parsed.visits.map((v) => v.start), ...parsed.points.map((p) => p[0])];
  const first = times.reduce((a, b) => Math.min(a, b)),
    last = times.reduce((a, b) => Math.max(a, b));
  const from = wallClock(first, zone).date,
    to = wallClock(last, zone).date;
  const choices: Record<string, string> = {};
  let plan: ReturnType<typeof planImport>;
  openReview({
    title: 'Tinjau impor',
    content: { kind: 'timeline', format: parsed.format, from, to, points: parsed.points.length },
    actions: [
      { label: 'Batal', run: closeReview },
      {
        label: 'Impor',
        primary: true,
        run(data) {
          count(data); // pilihan tempat terakhir ikut dihitung sebelum menyimpan
          if (plan.tooMany)
            return {
              error: 'Jumlahnya melebihi batas arsip. Pilih rentang yang lebih pendek.',
            };
          if (!plan.counts.visits && !plan.counts.tracks)
            return { error: 'Tidak ada data baru pada rentang ini.' };
          const { places, visits, tracks } = plan.next;
          change(() => Object.assign(session.state, { places, visits, tracks }));
          closeReview();
          notify(plan.counts.visits + ' kunjungan diimpor.', undo);
        },
      },
    ],
    changed(data, field) {
      if (field.startsWith(choicePrefix))
        choices[field.slice(choicePrefix.length)] = String(data.get(field));
      else count(data);
    },
  });
  function count(data: FormData) {
    plan = planImport(session.state, parsed, {
      range: { from: String(data.get('from')), to: String(data.get('to')) },
      zone,
      choices,
      paths: data.has('paths'),
      uid,
    });
    const c = plan.counts;
    stats.publish({
      counts: [
        [c.places, 'tempat'],
        [c.visits, 'kunjungan baru'],
        [c.tracks, 'potongan jalur'],
        [c.duplicates, 'sudah ada, dilewati'],
        [c.ambiguous, 'tempat perlu dipastikan'],
        [c.failed, 'gagal dibaca'],
      ],
      unknown: c.unknownZone,
      ambiguous: plan.ambiguous,
      choices: { ...choices },
    });
  }
  const start = new FormData();
  start.set('from', from);
  start.set('to', to);
  start.set('paths', 'on');
  count(start);
}

/* ---------- Metadata foto ---------- */
const archivePhotos = () => session.state.photos.filter((p) => !p.isDemo && isImage(p.data));

export function chooseMetadata() {
  const local = archivePhotos().length;
  openReview({
    title: 'Baca lokasi dari foto',
    content: { kind: 'metadata' },
    actions: [
      { label: 'Batal', run: closeReview },
      ...(local
        ? [{ label: `Periksa ${local} foto di arsip`, run: () => void scan(archivePhotos()) }]
        : []),
      { label: 'Pilih berkas foto', primary: true, pick: 'photos' },
    ],
  });
}

async function scan(items: (File | Photo)[]) {
  let stop = false;
  openReview({
    title: 'Memeriksa foto',
    content: { kind: 'progress', text: 'Membaca metadata…' },
    actions: [{ label: 'Batalkan', run: cancelReview }],
    onClose: () => (stop = true),
  });
  const found: Found[] = [];
  let empty = 0;
  for (const [i, item] of items.entries()) {
    try {
      const blob = item instanceof File ? item : await imageBlob(item.data);
      const meta = await readMetadata(blob);
      if (meta.lat === null) empty++;
      else found.push({ item, meta: meta as Located });
    } catch {
      empty++;
    }
    if (stop) return;
    updateReview({ progress: (i + 1) / items.length });
    if (i % 10 === 9) await new Promise((resolve) => setTimeout(resolve));
  }
  reviewPhotos(found, empty);
}

// Kunjungan yang sudah ada diusulkan bila foto diambil di dekatnya selama kunjungan itu.
function visitsNear(meta: Located, zone: string) {
  if (!meta.time) return [];
  const ms = toInstant(meta.date, meta.time, meta.zone ?? zone);
  const places = new Map(session.state.places.map((p) => [p.id, p]));
  return session.state.visits.filter(
    (v) =>
      v.precision === 'time' &&
      ms >= Date.parse(v.start) - 900000 &&
      ms <= Date.parse(v.end ?? v.start) + 900000 &&
      distanceKm(places.get(v.place)!, meta) < 0.3,
  );
}

function reviewPhotos(found: Found[], empty: number) {
  if (!found.length)
    return openReview({
      title: 'Tidak ada lokasi',
      content: {
        kind: 'message',
        text:
          empty +
          ' foto diperiksa dan tidak ada koordinat GPS yang dapat dibaca. Kamu tetap dapat menautkan foto lewat Tambah kunjungan.',
      },
      actions: [{ label: 'Tutup', primary: true, run: closeReview }],
    });
  const places = new Map(session.state.places.map((p) => [p.id, p]));
  const zone = deviceZone();
  const unknown = found.some((f) => f.meta.time && !f.meta.zone);
  const rows = found.slice(0, 200).map(({ item, meta }) => {
    const near = suggestPlaces(session.state.places, meta);
    const visits = visitsNear(meta, zone);
    return {
      name: item.name,
      date: !!meta.date,
      time: meta.date
        ? dateText(meta.date) +
          ', ' +
          meta.time!.slice(0, 5).replace(':', '.') +
          (meta.zone ? ' UTC' + meta.zone : ' · zona tidak tercatat')
        : 'Waktu pengambilan tidak ada. Tautkan manual lewat Tambah kunjungan.',
      lat: meta.lat.toFixed(5),
      lon: meta.lon.toFixed(5),
      options: [
        ...visits.map((v) => [
          'v:' + v.id,
          'Kunjungan ' + places.get(v.place)!.name + ', ' + visitTime(v, zone).time,
        ]),
        ...near.map((s: Nearby) => [
          'p:' + s.place.id,
          'Momen baru di ' + s.place.name + ' (' + Math.round(s.meters) + ' m)',
        ]),
      ],
    };
  });
  openReview({
    title: 'Tinjau lokasi foto',
    content: {
      kind: 'photos',
      rows,
      total: found.length,
      empty,
      archived: !(found[0].item instanceof File),
      zone: unknown ? zone : undefined,
    },
    actions: [
      { label: 'Batal', run: closeReview },
      {
        label: 'Tautkan pilihan',
        primary: true,
        run: (data) => savePhotos(found.slice(0, 200), data),
      },
    ],
  });
}

async function savePhotos(found: Found[], data: FormData): Promise<Refusal | void> {
  const zone = String(data.get('zone') ?? deviceZone());
  const picks: (Found & { target: string; name: string })[] = [];
  for (const [i, entry] of found.entries()) {
    if (!data.has('keep' + i)) continue;
    const target = String(data.get('target' + i)),
      name = String(data.get('name' + i)).trim();
    if (!target && !name)
      return { error: 'Isi nama untuk setiap tempat baru yang dicentang.', field: 'name' + i };
    picks.push({ ...entry, target, name });
  }
  if (!picks.length) return { error: 'Belum ada foto yang dipilih.' };
  const incoming: Photo[] = [];
  let next: Pick<Archive, 'places' | 'visits' | 'tracks'> = session.state,
    failed = 0,
    linked = 0;
  const fresh = new Map<string, Place>(); // nama yang sama dan berdekatan dalam satu tinjauan memakai satu tempat
  for (const { item, meta, target, name } of picks) {
    let id;
    if (item instanceof File) {
      try {
        const read = await readPhoto(item, '');
        const old = session.state.photos.find(
          (p) => p.name === read.name && (p.data === read.data || p.fileDate === read.fileDate),
        );
        if (!old) incoming.push(read);
        id = (old ?? read).id;
      } catch {
        failed++;
        continue;
      }
    } else id = item.id;
    if (target.startsWith('v:')) {
      const visit = next.visits.find((v) => v.id === target.slice(2))!;
      if (!visit.photos.includes(id))
        next = putVisit(next, { ...visit, photos: [...visit.photos, id] });
      linked++;
      continue;
    }
    let place: Place | undefined;
    if (!target) {
      const known = fresh.get(name.toLocaleLowerCase('id'));
      place = known && distanceKm(known, meta) < 0.3 ? known : undefined;
      if (!place) {
        place = {
          id: uid(),
          name,
          region: '',
          lat: meta.lat,
          lon: meta.lon,
          provider: null,
          providerId: null,
        };
        fresh.set(name.toLocaleLowerCase('id'), place);
      }
    }
    const own = meta.zone ?? zone;
    const start = new Date(toInstant(meta.date!, meta.time!, own)).toISOString();
    next = putVisit(
      next,
      {
        id: uid(),
        place: place?.id ?? target.slice(2),
        start,
        end: null,
        precision: 'time',
        zone: own,
        source: 'photo',
        sourceId: id,
        note: '',
        photos: [id],
        journals: [],
      },
      place,
    );
    linked++;
  }
  if (!isOpen('reviewDialog')) return; // dibatalkan selama foto dibaca
  if (!linked) return { error: 'Tidak ada foto yang dapat dibaca. Gunakan JPEG, PNG atau WebP.' };
  const { places, visits, tracks } = next;
  change(() => {
    session.state.photos.push(...incoming);
    Object.assign(session.state, { places, visits, tracks });
  });
  closeReview();
  notify(linked + ' foto ditautkan' + (failed ? ` · ${failed} gagal.` : '.'), undo);
}

export const readPhotoFiles = (files: File[]) => scan(files);
