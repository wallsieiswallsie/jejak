import { bindVisitDialog, openPlaceEditor, openVisit } from './visit-editor.js';
import { bindRecorder, openRecorder } from './record-dialog.js';
import { bindImports, chooseMetadata, chooseTimeline } from './import-dialog.js';
import { change, undo } from '../model/history.js';
import { session } from '../model/session.js';
import { switchView } from '../journal/navigation.js';
import { byId, uid } from '../shared/helpers.js';
import { render } from '../ui/render.js';
import { notify } from '../ui/toast.js';
import { removeVisit, splitVisit } from './commands.js';
import { allTime, dayRange, monthRange, yearRange } from './filter.js';
import { distanceKm } from './geo.js';
import { bindReview } from './review.js';
import { sampleJourney } from './sample.js';
import {
  askEstimates,
  canReturn,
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
  searchPlaces,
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

function panel(name) {
  ui.panel = ui.panel === name ? null : name;
  drawChrome();
}

export function setRange(range, zone = ui.zone) {
  if (ui.mode === 'tour') stopTour();
  ui.range = range;
  ui.zone = zone;
  drawChrome();
  fitAll();
}

function toggleSample(on) {
  ui.sample = on
    ? sampleJourney(session.state.photos.filter((p) => p.isDemo).map((p) => p.id))
    : null;
  if (on) ui.zone = 'Asia/Jakarta';
  ui.panel = ui.place = ui.visit = null;
  setRange(allTime);
}

const actions = {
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
    byId('timelineBack').focus();
  },
  closePanel() {
    ui.panel = null;
    drawChrome();
    byId('earthSurface').focus({ preventScroll: true });
  },
  sheet() {
    byId('earthPanel').classList.toggle('small');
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
    const groups = selection().places.filter((g) => el.members.includes(g.place.id));
    const wide = Math.max(...groups.map((g) => distanceKm(g.place, groups[0].place)));
    if (ui.mode === 'tour' && wide < 0.02) tourPlace(el.members[0]);
    else if (wide < 0.02) {
      ui.chosen = el.members;
      ui.panel = 'choose';
      drawChrome();
    } else fitPlaces(el.members);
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
    askEstimates((found, failed) => {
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
  add: () => fromMenu(openVisit),
  visitHere: ({ id }) => openVisit({ place: id }),
  edit: ({ id }) => openVisit({ visit: id }),
  editPlace: ({ id }) => openPlaceEditor(id),
  split({ id }) {
    const visit = session.state.visits.find((v) => v.id === id);
    const place = session.state.places.find((p) => p.id === visit.place);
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

// Menu selesai tugasnya begitu dialog terbuka.
function fromMenu(open) {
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

export function bindTimeline() {
  const view = byId('timelineView');
  view.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-earth]');
    if (el && !el.disabled) actions[el.dataset.earth]?.(el.dataset, el);
    // Pratinjau dibuka oleh perintah umum. Tur menunggu sampai pengguna melanjutkannya.
    else if (ui.mode === 'tour' && ev.target.closest('[data-preview-photo]')) setPlaying(false);
  });
  view.addEventListener('input', (ev) => {
    if (ev.target.id === 'earthSearch') searchPlaces(ev.target.value);
    if (ev.target.id === 'tourSeek') scrub(Number(ev.target.value));
  });
  view.addEventListener('change', (ev) => {
    if (ev.target.id === 'tourSpeed') ui.speed = Number(ev.target.value);
    if (ev.target.id === 'tourSeek') release();
    if (ev.target.id === 'earthZone') setRange(ui.range, ev.target.value);
  });
  view.addEventListener('submit', (ev) => {
    if (ev.target.id !== 'earthRange') return;
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(ev.target));
    const from = data.from + 'T' + (data.fromTime || '00:00'),
      to = data.to + 'T' + (data.toTime || '24:00');
    if (from >= to) {
      byId('earthRangeError').textContent = 'Akhir rentang harus sesudah awalnya.';
      return;
    }
    const plain = !data.fromTime && !data.toTime;
    setRange(
      plain && data.from === data.to ? dayRange(data.from) : { kind: 'custom', ...data },
      byId('earthZone').value,
    );
  });

  // Geser playhead: jeda selama digeser, lanjut hanya bila sebelumnya sedang diputar.
  let resume = false,
    scrubbing = false;
  function scrub(value) {
    if (!scrubbing) {
      scrubbing = true;
      resume = ui.playing;
      setPlaying(false);
    }
    seek(value);
  }
  function release() {
    if (!scrubbing) return;
    scrubbing = false;
    if (resume) setPlaying(true);
    else drawChrome();
  }

  document.addEventListener('keydown', (ev) => {
    if (session.view !== 'timeline' || document.querySelector('dialog[open]')) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      if (ui.pick) actions.pickCancel();
      else if (ui.mode === 'tour') stopTour();
      else if (ui.panel) actions.closePanel();
      return;
    }
    if (ui.mode !== 'tour' || ev.target.closest('input, select, textarea')) return;
    if (ev.key === ' ') {
      // Tombol yang difokuskan tetap menjalankan fungsinya sendiri.
      if (ev.target.closest('button')) return;
      actions.toggle();
    } else if (ev.key === 'ArrowRight') stepScene(1);
    else if (ev.key === 'ArrowLeft') stepScene(-1);
    else return;
    ev.preventDefault();
  });

  byId('timelineBack').onclick = () => {
    showMonths(false);
    render();
    byId('earthSurface').focus({ preventScroll: true });
  };
  byId('timelineReturn').onclick = () => {
    if (canReturn()) switchView('timeline');
  };
  bindVisitDialog();
  bindRecorder();
  bindImports();
  bindReview();
}
