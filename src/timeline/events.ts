import { focus } from '../app/dialogs.ts';
import { change, undo } from '../model/history.ts';
import { session } from '../model/session.ts';
import { switchView } from '../journal/navigation.ts';
import { uid } from '../shared/helpers.js';
import { render } from '../ui/render.ts';
import { notify } from '../ui/toast.ts';
import { removeVisit, splitVisit } from './commands.js';
import { allTime, dayRange, monthRange, yearRange } from './filter.js';
import { distanceKm } from './geo.js';
import { chooseMetadata, chooseTimeline } from './import-dialog.ts';
import { openRecorder } from './record-dialog.ts';
import { sampleJourney } from './sample.js';
import {
  askEstimates,
  currentPoint,
  drawChrome,
  fitAll,
  fitPlaces,
  flyHome,
  flyTo,
  keepForReturn,
  nextPhoto,
  openPlace,
  redraw,
  seek,
  selection,
  setPlaying,
  showMonths,
  showSummary,
  startTour,
  stepScene,
  stopTour,
  tourPlace,
  ui,
  zoomBy,
} from './stage.js';
import { panelSmall, type Group } from './views.ts';
import { openPlaceEditor, openVisit } from './visit-editor.ts';

type Range = typeof allTime & { from?: string; to?: string };
interface Data {
  id: string;
}

function panel(name: string) {
  ui.panel = ui.panel === name ? null : name;
  drawChrome();
}

export function setRange(range: Range, zone: string = ui.zone) {
  if (ui.mode === 'tour') stopTour();
  ui.range = range;
  ui.zone = zone;
  drawChrome();
  fitAll();
}

function toggleSample(on: boolean) {
  ui.sample = on
    ? sampleJourney(session.state.photos.filter((p) => p.isDemo).map((p) => p.id))
    : null;
  if (on) ui.zone = 'Asia/Jakarta';
  ui.panel = ui.place = ui.visit = null;
  setRange(allTime);
}

function closePanel() {
  ui.panel = null;
  drawChrome();
  focus('earthSurface');
}

const actions: Record<string, (data: Data, el: HTMLElement) => void> = {
  show() {
    ui.mode = 'explore';
    drawChrome();
    fitAll();
  },
  hide() {
    if (ui.mode === 'tour') stopTour();
    ui.mode = 'idle';
    ui.panel = ui.place = ui.visit = ui.sample = null;
    drawChrome();
    flyHome();
  },
  months() {
    keepOff();
    showMonths(true);
    render();
    focus('timelineBack');
  },
  closePanel,
  sheet() {
    panelSmall.publish(!panelSmall.read());
    redraw();
  },
  places() {
    panel('places');
  },
  period() {
    ui.month = null;
    panel('period');
  },
  menu() {
    panel('menu');
  },
  place: ({ id }) => (ui.mode === 'tour' ? tourPlace(id) : openPlace(id)),
  visit({ id }) {
    ui.visit = ui.visit === id ? null : id;
    drawChrome();
  },
  cluster(_, el) {
    const members: string[] = (el as HTMLElement & { members: string[] }).members;
    const groups = selection().places.filter((g: Group) => members.includes(g.place.id));
    const wide = Math.max(...groups.map((g: Group) => distanceKm(g.place, groups[0].place)));
    if (ui.mode === 'tour' && wide < 0.02) tourPlace(members[0]);
    else if (wide < 0.02) {
      ui.chosen = members;
      ui.panel = 'choose';
      drawChrome();
    } else fitPlaces(members);
  },
  play: () => startTour(),
  playFrom: ({ id }) => startTour(id),
  toggle: () => setPlaying(!ui.playing),
  restart() {
    seek(0);
    setPlaying(true);
  },
  previous: () => stepScene(-1),
  next: () => stepScene(1),
  nextPhoto: ({ id }) => nextPhoto(id),
  summary: () => showSummary(),
  region: ({ id }) => showSummary(Number(id)),
  exitTour: () => stopTour(),
  zoomIn: () => zoomBy(0.5),
  zoomOut: () => zoomBy(2),
  // Kamera tidak pernah miring, jadi tombol ini meluruskan kembali titik pandang yang ekstrem.
  north() {
    const at = currentPoint();
    flyTo({ ...at, lat: Math.abs(at.lat) > 55 ? Math.sign(at.lat) * 35 : at.lat });
  },
  all() {
    if (ui.mode === 'tour') stopTour();
    ui.panel = null;
    drawChrome();
    fitAll();
  },
  allTime: () => setRange(allTime),
  year: ({ id }) => setRange(yearRange(id)),
  wholeMonth: ({ id }) => setRange(monthRange(id)),
  day: ({ id }) => setRange(dayRange(id)),
  month({ id }) {
    const [y, m] = ui.month.split('-').map(Number);
    ui.month = new Date(Date.UTC(y, m - 1 + Number(id), 1)).toISOString().slice(0, 7);
    drawChrome();
  },
  links() {
    ui.links = !ui.links;
    drawChrome();
  },
  tracks() {
    ui.tracks = !ui.tracks;
    drawChrome();
  },
  estimate() {
    askEstimates((found: number, failed: number) => {
      ui.panel = null;
      drawChrome();
      notify(
        `${found} perkiraan rute siap${failed ? `, ${failed} gagal` : ''}. Putar perjalanan di peta Google untuk melihatnya.`,
      );
    });
  },
  forgetRoutes() {
    ui.estimates = new Map();
    drawChrome();
  },
  sample: () => toggleSample(true),
  leaveSample: () => toggleSample(false),
  add: () => fromMenu(() => openVisit()),
  visitHere: ({ id }) => openVisit({ place: id }),
  edit: ({ id }) => openVisit({ visit: id }),
  editPlace: ({ id }) => openPlaceEditor(id),
  split({ id }) {
    const visit = session.state.visits.find((v) => v.id === id)!;
    const place = session.state.places.find((p) => p.id === visit.place)!;
    const next = { ...place, id: uid(), provider: null, providerId: null };
    change(() => Object.assign(session.state, splitVisit(session.state, id, next)));
    openPlace(next.id, id);
    notify('Kunjungan dipisahkan ke tempat baru. Ubah nama atau titiknya bila perlu.', undo);
  },
  remove({ id }) {
    change(() => Object.assign(session.state, removeVisit(session.state, id)));
    notify('Kunjungan dihapus. Foto dan jurnal tetap ada.', undo);
  },
  journal({ id }) {
    keepForReturn();
    session.state.active = id;
    session.state.spread = 0;
    session.pageTarget = 0;
    switchView('journal');
  },
  record: () => fromMenu(openRecorder),
  import: () => fromMenu(chooseTimeline),
  photosMeta: () => fromMenu(chooseMetadata),
  pickCancel: () => ui.pick?.finish(null),
  pickDone: () => ui.pick?.finish(ui.pick.at),
};
export const act = (name: string, data: Data, el: HTMLElement) => actions[name]?.(data, el);

// Menu selesai tugasnya begitu dialog terbuka.
function fromMenu(open: () => void) {
  if (ui.panel === 'menu') {
    ui.panel = null;
    drawChrome();
  }
  open();
}

function keepOff() {
  if (ui.mode === 'tour') stopTour();
  ui.panel = null;
}

export function leaveMonths() {
  showMonths(false);
  render();
  focus('earthSurface');
}
export const returnToTimeline = () => switchView('timeline');
export function pauseTour() {
  if (ui.mode === 'tour') setPlaying(false);
}
export const setSpeed = (speed: number) => (ui.speed = speed);
export const setZone = (zone: string) => setRange(ui.range, zone);

export function customRange(form: HTMLFormElement) {
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const from = data.from + 'T' + (data.fromTime || '00:00'),
    to = data.to + 'T' + (data.toTime || '24:00');
  if (from >= to) return 'Akhir rentang harus sesudah awalnya.';
  const plain = !data.fromTime && !data.toTime;
  setRange(plain && data.from === data.to ? dayRange(data.from) : { ...data, kind: 'custom' });
  return '';
}

// Geser playhead: jeda selama digeser, lanjut hanya bila sebelumnya sedang diputar.
let resume = false,
  scrubbing = false;
export function scrub(value: number) {
  if (!scrubbing) {
    scrubbing = true;
    resume = ui.playing;
    setPlaying(false);
  }
  seek(value);
}
export function endScrub() {
  if (!scrubbing) return;
  scrubbing = false;
  if (resume) setPlaying(true);
  else drawChrome();
}

export function timelineKey(event: KeyboardEvent) {
  if (session.view !== 'timeline' || document.querySelector('dialog[open]')) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    if (ui.pick) ui.pick.finish(null);
    else if (ui.mode === 'tour') stopTour();
    else if (ui.panel) closePanel();
    return;
  }
  const target = event.target as HTMLElement;
  if (ui.mode !== 'tour' || target.closest('input, select, textarea')) return;
  if (event.key === ' ') {
    // Tombol yang difokuskan tetap menjalankan fungsinya sendiri.
    if (target.closest('button')) return;
    setPlaying(!ui.playing);
  } else if (event.key === 'ArrowRight') stepScene(1);
  else if (event.key === 'ArrowLeft') stepScene(-1);
  else return;
  event.preventDefault();
}
