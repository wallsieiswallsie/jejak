import { change, undo } from '../model/history.ts';
import { session } from '../model/session.ts';
import type { Archive, Track } from '../model/archive.ts';
import { journeyLimits } from '../model/journey.js';
import { uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.ts';
import { putVisit } from './commands.js';
import { suggestPlaces } from './places.js';
import { createRecorder } from './record.js';
import { closeReview, openReview } from './review.ts';
import { detectStays } from './stays.js';
import { deviceZone, visitTime } from './time.js';
import { recording, type Refusal } from './views.ts';

type Point = [number, number, number, number | null];
interface Recorder {
  status: string;
  parts: Point[][];
  accuracy: number | null;
  ignored: number;
  error: string;
  hidden: number;
}
interface Stay {
  lat: number;
  lon: number;
  start: number;
  end: number;
  accuracy: number;
}
const recorder = createRecorder(drawBadge);
let draft: { parts: Point[][]; stays: Stay[] } | null = null;
const count = (parts: Point[][]) => parts.reduce((n, part) => n + part.length, 0);

function drawBadge(state: Recorder) {
  if (state.status === 'off') return recording.publish(null);
  const points = count(state.parts);
  const message =
    (state.status === 'on' ? 'Merekam lokasi' : 'Rekaman dijeda') +
    ` · ${points} titik` +
    (state.accuracy === null ? '' : ` · akurasi ±${Math.round(state.accuracy)} m`) +
    (state.ignored ? ` · ${state.ignored} titik kurang akurat diabaikan` : '') +
    (state.hidden ? ` · ${state.hidden}× tab tersembunyi` : '') +
    (state.error ? ' · ' + state.error : '');
  recording.publish({ message, on: state.status === 'on' });
}

export function openRecorder() {
  if (recorder.state.status !== 'off') return notify('Perekaman sedang berjalan.');
  if (draft) return review(draft);
  openReview({
    title: 'Rekam perjalanan',
    content: { kind: 'record' },
    actions: [
      { label: 'Batal', run: closeReview },
      {
        label: 'Mulai merekam',
        primary: true,
        run() {
          closeReview();
          recorder.start();
          if (recorder.state.status === 'off') notify(recorder.state.error);
        },
      },
    ],
  });
}

export function finishRecording() {
  const parts = recorder.stop();
  if (count(parts) < 2) {
    draft = null;
    return notify('Belum ada cukup titik lokasi untuk disimpan.');
  }
  draft = { parts, stays: detectStays(parts) };
  review(draft);
}

function review(mine: NonNullable<typeof draft>) {
  const zone = deviceZone();
  const rows = mine.stays.map((stay) => {
    const near = suggestPlaces(session.state.places, stay);
    const time = visitTime(
      {
        precision: 'time',
        zone,
        start: new Date(stay.start).toISOString(),
        end: new Date(stay.end).toISOString(),
      },
      zone,
    );
    return { date: time.date, time: time.time, accuracy: stay.accuracy, near };
  });
  openReview({
    title: 'Tinjau rekaman',
    content: { kind: 'stays', rows },
    actions: [
      {
        label: 'Buang rekaman',
        run() {
          if (!confirm('Buang rekaman ini? Titiknya tidak dapat dikembalikan.')) return;
          draft = null;
          closeReview();
        },
      },
      { label: 'Nanti', run: closeReview },
      { label: 'Simpan pilihan', primary: true, run: (data) => saveDraft(mine, data) },
    ],
    onClose: () =>
      notify('Rekaman masih menunggu tinjauan. Buka lagi lewat menu, Rekam perjalanan.'),
  });
}

function saveDraft({ parts, stays }: NonNullable<typeof draft>, data: FormData): Refusal | void {
  let next: Pick<Archive, 'places' | 'visits' | 'tracks'> = session.state,
    saved = 0;
  for (const [i, stay] of stays.entries()) {
    if (!data.has('keep' + i)) continue;
    const placeId = String(data.get('place' + i));
    const name = String(data.get('name' + i)).trim();
    if (!placeId && !name)
      return { error: 'Isi nama untuk setiap tempat baru yang dicentang.', field: 'name' + i };
    const place = placeId
      ? undefined
      : {
          id: uid(),
          name,
          region: '',
          lat: stay.lat,
          lon: stay.lon,
          provider: null,
          providerId: null,
        };
    next = putVisit(
      next,
      {
        id: uid(),
        place: placeId || place!.id,
        start: new Date(stay.start).toISOString(),
        end: new Date(stay.end).toISOString(),
        precision: 'time',
        zone: deviceZone(),
        source: 'gps',
        sourceId: null,
        note: '',
        photos: [],
        journals: [],
      },
      place,
    );
    saved++;
  }
  const tracks: Track[] = [];
  if (data.has('track'))
    for (const part of parts)
      for (let i = 0; i < part.length - 1; i += journeyLimits.trackPoints - 1) {
        const points = part.slice(i, i + journeyLimits.trackPoints);
        if (points.length > 1) tracks.push({ id: uid(), source: 'gps', sourceId: null, points });
      }
  if (!saved && !tracks.length) return { error: 'Belum ada yang dipilih untuk disimpan.' };
  change(() =>
    Object.assign(session.state, {
      places: next.places,
      visits: next.visits,
      tracks: [...next.tracks, ...tracks],
    }),
  );
  draft = null;
  closeReview();
  notify(saved + ' kunjungan' + (tracks.length ? ' dan lintasan' : '') + ' disimpan.', undo);
}

export const pauseRecording = () => recorder.pause();
export const resumeRecording = () => recorder.start();
// Akun terkunci atau keluar: berhenti membaca lokasi dan buang titiknya.
export function stopRecording() {
  recorder.stop();
  draft = null;
}

export function watchRecording() {
  const abort = new AbortController();
  const { signal } = abort;
  document.addEventListener('visibilitychange', () => document.hidden && recorder.hide(), {
    signal,
  });
  window.addEventListener('pagehide', () => recorder.pause(), { signal });
  window.addEventListener(
    'beforeunload',
    (event) => {
      if (recorder.state.status === 'off' && !draft) return;
      event.preventDefault();
      event.returnValue = true;
    },
    { signal },
  );
  return () => abort.abort();
}
