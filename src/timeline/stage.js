import { albumById } from '../albums/queries.js';
import { session } from '../model/session.js';
import { byId, escapeHtml } from '../shared/helpers.js';
import { createBase, resolutionOf, streetState } from './base-map.js';
import { createCamera } from './camera.js';
import { allTime, rangeText, selectVisits, summaryText } from './filter.js';
import {
  clamp,
  distanceKm,
  fitView,
  globeLimits,
  globeProjection,
  globeRadius,
  lens,
  localProjection,
  planeScale,
  spanForRadius,
  spanLimits,
} from './geo.js';
import { mapProvider } from './map-provider.js';
import { bindGestures } from './gestures.js';
import { createGlobe, webglAvailable } from './globe/renderer.js';
import {
  choosePanel,
  menuPanel,
  periodPanel,
  placePanel,
  placeRows,
  placesPanel,
} from './panel.js';
import { createPins } from './pins.js';
import { createMemories } from './memories.js';
import { createPlan, scaleBar } from './plan.js';
import { connector, createRoute, routePairs, routeRegions } from './route.js';
import { createCards } from './tour-cards.js';
import { buildTour, evaluate, placeSpan, sceneAt, settle, stopTime } from './tour.js';
import { deviceZone, visitDate, visitTime } from './time.js';

const nusantara = { lat: 4, lon: 114 };
const speeds = [0.5, 1, 2, 4];
const fresh = () => ({
  mode: 'idle', // idle | explore | tour
  range: allTime,
  zone: deviceZone(),
  query: '',
  panel: null, // places | place | period | menu | choose
  place: null,
  visit: null,
  chosen: [],
  month: null,
  links: false,
  tracks: false,
  estimates: new Map(), // perkiraan rute dari layanan daring, hanya selama halaman terbuka
  sample: null,
  time: 0,
  speed: 1,
  playing: false,
  shots: new Map(), // foto pilihan pengguna per kunjungan selama tur
  pick: null,
  camera: null,
});

// Hanya keadaan tampilan. Tidak ada bagian dari objek ini yang masuk arsip atau cadangan.
export let ui = fresh();
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const journeyData = () => ui.sample ?? session.state;

const flatText = 'Perangkat ini memakai bumi 2D. Semua kegiatan tetap tersedia.';
let live = null; // sumber daya selama Linimasa terlihat
let saved = null; // filter, kamera dan pilihan sebelum membuka jurnal
let months = false;
let memo = null;

export const showingMonths = () => session.view === 'timeline' && months;
export function showMonths(on) {
  months = on;
}
export function resetTimeline() {
  // Kembali dari jurnal yang dibuka lewat panel memulihkan keadaan. Kunjungan lain mulai dari awal.
  months = false;
  ui = saved ?? fresh();
  saved = null;
  unmountTimeline();
}
export function keepForReturn() {
  ui.playing = false;
  if (live) ui.camera = { ...live.camera.view };
  saved = ui;
}
export const canReturn = () => !!saved;

export function selection() {
  const data = journeyData();
  const key = [data.places, data.visits, data.tracks, ui.range, ui.zone];
  if (!memo || key.some((v, i) => v !== memo.key[i]))
    memo = {
      key,
      value: selectVisits(
        { places: data.places ?? [], visits: data.visits ?? [], tracks: data.tracks ?? [] },
        ui.range,
        ui.zone,
      ),
    };
  return memo.value;
}

const lookup = (key) => new Map((session.state[key] ?? []).map((row) => [row.id, row]));
const group = (id) => selection().places.find((g) => g.place.id === id);

function measure() {
  const { width, height } = live.stage.getBoundingClientRect();
  live.size = { width: Math.max(240, width), height: Math.max(240, height) };
  const before = live.home;
  const { frame, radius } = framing('idle', false);
  live.home = { ...nusantara, span: spanForRadius(radius, frame) };
  // Ukuran bumi di layar mengikuti panggung, orientasi dan titik fokus tidak berubah.
  if (before && live.camera.view.span > 3000)
    live.camera.set({ span: (live.camera.view.span * live.home.span) / before.span });
  if (live.tour) openTour(live.tour.rows);
  live.dirty = true;
}

const narrow = () => innerWidth <= 760;
function framing(mode = ui.mode, panel = !!ui.panel) {
  const { width, height } = live.size;
  const frame = { width, height, x: width / 2, y: height / 2 };
  if (mode === 'idle') {
    frame.y = height * (narrow() ? 0.44 : 0.43);
    return { frame, radius: Math.min(height * 0.33, width * 0.41) };
  }
  if (panel && !ui.pick) {
    if (narrow())
      frame.y = byId('earthPanel').classList.contains('small') ? height / 2 - 30 : height * 0.22;
    else frame.x = (width - 368) / 2;
  } else if (mode === 'tour' && narrow())
    frame.y = height * 0.52; // ruang untuk kartu di atas pin
  else frame.y = height / 2 - (narrow() ? 46 : 26);
  return { frame };
}

export function currentLimits() {
  // Penyedia peta dapat berhenti memperbesar lebih awal di wilayah tertentu.
  const { view } = live.camera;
  const deepest = live.online?.shown ? live.online.ceiling : Infinity;
  const min = Math.max(
    spanLimits.min,
    (view.span * planeScale(view, live.frame ?? live.size)) / deepest,
  );
  return { min, max: Math.min(globeLimits.max, live.home.span * 1.3) };
}

function projections(view, frame) {
  return { globe: globeProjection(view, frame), local: localProjection(view, frame) };
}

function status(text) {
  const el = byId('earthStatus');
  el.hidden = !text;
  el.textContent = text;
}

async function startGlobe() {
  const mine = live;
  if (!webglAvailable()) {
    mine.flat = true;
    mine.dirty = true;
    return status(flatText);
  }
  try {
    // Kanvas baru setiap kali masuk: konteks lama sudah dilepas saat keluar.
    const canvas = byId('earthGlobe').cloneNode(false);
    canvas.classList.remove('ready');
    byId('earthGlobe').replaceWith(canvas);
    const globe = await createGlobe(canvas, {
      level: Math.min(innerWidth, innerHeight) < 600 ? 2 : 3,
      onLost() {
        mine.lost = mine.flat = mine.dirty = true;
        canvas.classList.remove('ready');
      },
      onRestored() {
        mine.lost = mine.flat = false;
        mine.dirty = true;
        canvas.classList.add('ready');
      },
    });
    if (live !== mine) return globe.dispose();
    mine.globe = globe;
    mine.dirty = true;
    draw(0);
    canvas.classList.add('ready');
  } catch (error) {
    if (live !== mine) return;
    console.warn('Bumi 3D tidak dapat dibuka.', error);
    mine.flat = mine.dirty = true;
  }
}

function mount() {
  const stage = byId('earthStage');
  live = {
    stage,
    camera: null,
    globe: null,
    flat: false,
    lost: false,
    home: null,
    local: 0,
    wantLocal: false,
    last: null,
    clock: 0,
    rest: 0,
    raf: 0,
    dirty: true,
    frames: 0,
    pace: 0,
    frame: null,
    tour: null,
    scene: null,
    base: createBase(byId('earthBase')),
    plan: createPlan(byId('earthPlan')),
    online: null,
    plane: null, // proyeksi peta yang tampil pada frame terakhir
    pins: createPins(byId('earthPins')),
    cards: createCards(byId('earthCards')),
    broken: new Set(), // foto yang berkasnya gagal dimuat selama kunjungan ini
  };
  live.camera = createCamera({ ...nusantara, span: 12000 });
  measure();
  live.camera.set(ui.camera ?? live.home);
  live.camera.take(ui.camera || ui.mode !== 'idle' ? 'user' : 'idle');
  live.wantLocal = live.camera.view.span < 700;
  live.local = live.wantLocal ? 1 : 0;
  ui.camera = null;
  live.release = bindGestures(byId('earthSurface'), {
    camera: live.camera,
    scale: () => lens(live.camera.view, live.frame).scale,
    projection: () =>
      projections(live.camera.view, live.frame)[live.local > 0.5 ? 'local' : 'globe'],
    // Titik yang dipilih dibaca dari peta yang sedang terlihat, bukan dari kamera berikutnya.
    shown: () =>
      (live.local > 0.5 && live.plane) ||
      projections(live.camera.view, live.frame)[live.local > 0.5 ? 'local' : 'globe'],
    limits: currentLimits,
    center: () => ({ x: live.frame.x, y: live.frame.y }),
    reduced,
    playing: () => ui.mode === 'tour',
    grab() {
      live.camera.take('user');
      live.rest = 0;
      if (ui.playing) setPlaying(false);
      wake();
    },
    touched: wake,
    changed() {
      live.dirty = true;
    },
    zoomTo(target) {
      if (ui.playing) setPlaying(false);
      live.camera.fly(target, { reduced: reduced(), seconds: 0.45 });
    },
    tap(at) {
      if (ui.pick && at) ui.pick.choose(at);
    },
  });
  live.failed = (ev) => {
    const id = ev.target.closest?.('[data-preview-photo]')?.dataset.previewPhoto;
    if (!id) return;
    live.broken.add(id);
    refreshMemories();
  };
  byId('earthCards').addEventListener('error', live.failed, true);
  live.observer = new ResizeObserver(measure);
  live.observer.observe(stage);
  live.visibility = () => {
    live.last = null;
  };
  document.addEventListener('visibilitychange', live.visibility);
  const mine = live;
  live.online =
    mapProvider()?.attach({
      box: byId('earthMap'),
      controls: byId('earthLayers'),
      changed() {
        mine.dirty = true;
      },
    }) ?? null;
  live.raf = requestAnimationFrame(loop);
  startGlobe();
}

export function unmountTimeline() {
  if (!live) return;
  const old = live;
  live = null;
  ui.playing = false;
  cancelAnimationFrame(old.raf);
  clearTimeout(old.sleep);
  document.removeEventListener('visibilitychange', old.visibility);
  old.observer.disconnect();
  old.release();
  old.pins.clear();
  old.cards.clear();
  byId('earthCards').removeEventListener('error', old.failed, true);
  old.online?.detach();
  old.base.dispose();
  old.plan.dispose();
  old.globe?.dispose();
}

function wake() {
  const tools = live.stage.querySelector('.earth-tools');
  tools.classList.add('awake');
  clearTimeout(live.sleep);
  live.sleep = setTimeout(() => tools.classList.remove('awake'), 2600);
}

export function setPlaying(on) {
  if (!live?.tour || ui.mode !== 'tour') return;
  if (!on) {
    ui.playing = false;
    if (live.camera.owner === 'flight') live.camera.take('user');
    live.dirty = true;
    return syncTour();
  }
  if (ui.time >= live.tour.duration) ui.time = 0;
  const target = evaluate(live.tour, ui.time).camera;
  ui.playing = true;
  // Jam virtual menunggu sampai kamera kembali ke posisi tur.
  if (live.camera.near(target)) live.camera.take('tour');
  else live.camera.fly(target, { reduced: reduced(), then: 'tour' });
  syncTour();
}

export function seek(time) {
  if (!live?.tour) return;
  live.camera.take('tour');
  ui.time = clamp(time, 0, live.tour.duration);
  live.dirty = true;
}
export const tourLength = () => live?.tour?.duration ?? 0;
export function stepScene(direction) {
  const { tour } = live;
  const index = sceneAt(tour, ui.time);
  if (direction > 0 && index === tour.scenes.length - 1) seek(tour.duration);
  else {
    const back = direction < 0 && ui.time - tour.scenes[index].arrive > 1.2;
    // Saat dijeda, langkah mendarat ketika kartu sudah tampil penuh.
    seek(stopTime(tour, back ? index : index + direction) + (ui.playing ? 0 : settle));
  }
  syncTour();
}

const visited = () => selection().places.map((g) => g.place);
const summaryView = (places) =>
  fitView(places, live.frame, live.home, { min: 0.8, pad: narrow() ? 2 : 2.1 });

// Menyusun tur, geometri garis dan tata letak foto sekali untuk data, rentang dan ukuran ini.
function openTour(rows) {
  const places = visited();
  const regions = routeRegions(places);
  const whole = regions.length === 1 && places.length > 1;
  live.tour = { ...buildTour(rows, whole ? summaryView(places) : null), rows, regions };
  live.route = createRoute(live.tour, selection().tracks, { estimates: ui.estimates });
  live.memories = null;
}

// Ruang bebas kontrol, dalam koordinat panggung. Baris penutup tur sudah diperhitungkan.
function cardSpace() {
  const { width, height } = live.size;
  const bar = byId('earthBar'),
    close = byId('tourEnd');
  const strip = close.hidden ? 0 : close.offsetHeight + 4;
  const free = height - (bar.offsetHeight - strip) - (narrow() ? 38 : 48);
  const area = (end) => ({ x: 12, y: 12, w: width - 24, h: free - 12 - (end ? 56 : 0) });
  const { frame } = framing();
  if (narrow()) return { area, frame, blocks: [], main: 196, thumb: 92, few: 1, many: 1 };
  const blocks = [
    { x: width - 150, y: 0, w: 150, h: 230 },
    { x: 0, y: 0, w: 300, h: 78 },
  ];
  const wide = width >= 1100;
  return { area, frame, blocks, main: 224, thumb: 124, few: wide ? 4 : 2, many: wide ? 7 : 4 };
}

const albumName = (photo) => albumById(photo.album)?.name ?? 'Ruang Tunggu';
function refreshMemories() {
  if (!live?.tour) return;
  live.memories = createMemories({
    tour: live.tour,
    route: live.route,
    cards: live.cards,
    places: selection().places,
    photos: lookup('photos'),
    zone: ui.zone,
    album: albumName,
    chosen: ui.shots,
    broken: live.broken,
  });
  live.memories.resize(cardSpace());
  live.dirty = true;
}

// Foto lain dari kunjungan yang sama. Tur dijeda supaya kartunya tidak berganti saat dilihat.
export function nextPhoto(visitId) {
  setPlaying(false);
  ui.shots.set(visitId, (ui.shots.get(visitId) ?? 0) + 1);
  live.dirty = true;
}

export function showSummary(index = 0) {
  const { regions, end } = live.tour;
  setPlaying(false);
  if (end) return flyTo(end.camera);
  [...live.stage.querySelectorAll('[data-earth=region]')].forEach((el, i) =>
    el.setAttribute('aria-pressed', i === index),
  );
  flyTo(summaryView(regions[index].places));
}

// Titik di dalam tur membawa pemutar ke kunjungan terakhir di tempat itu yang sudah dilalui.
export function tourPlace(id) {
  const { scenes } = live.tour;
  const now = sceneAt(live.tour, ui.time);
  const here = scenes.map((s, i) => (s.row.place.id === id ? i : -1)).filter((i) => i >= 0);
  if (!here.length) return;
  setPlaying(false);
  seek(stopTime(live.tour, here.findLast((i) => i <= now) ?? here[0]) + settle);
  syncTour();
}

export function startTour(visitId) {
  const { rows } = selection();
  if (!rows.length) return;
  ui.mode = 'tour';
  ui.panel = null;
  ui.shots = new Map();
  openTour(rows);
  live.scene = null;
  const index = visitId ? rows.findIndex((row) => row.visit.id === visitId) : 0;
  ui.time = stopTime(live.tour, Math.max(0, index));
  drawChrome();
  setPlaying(true);
}

export function stopTour() {
  const scene = live?.tour && evaluate(live.tour, ui.time);
  ui.playing = false;
  if (live) {
    live.tour = live.route = live.memories = null;
    live.cards.clear();
  }
  ui.mode = 'explore';
  live?.camera.take('user');
  if (scene) {
    ui.place = scene.row.place.id;
    ui.visit = scene.row.visit.id;
  }
  drawChrome();
}

export function flyTo(target, options) {
  if (!live) return;
  live.camera.fly(target, { reduced: reduced(), ...options });
  live.dirty = true; // gerak dikurangi tiba seketika, tanpa langkah kamera yang memicu gambar
}
export function flyHome() {
  flyTo(live.home, { then: 'idle' });
}
export function fitAll() {
  const points = selection().places.map((g) => g.place);
  flyTo(fitView(points, live.frame, live.home, { min: 2400, pad: 1.6 }));
}
export function fitPlaces(ids) {
  const points = ids.map((id) => group(id)?.place).filter(Boolean);
  flyTo(fitView(points, live.frame, live.home, { min: 0.6, pad: 2 }));
}
export function zoomBy(factor) {
  const { min, max } = currentLimits();
  const { view } = live.camera;
  flyTo({ ...view, span: clamp(view.span * factor, min, max) }, { seconds: 0.3 });
}

export function openPlace(id, visitId = null) {
  const found = group(id);
  if (!found) return;
  ui.panel = 'place';
  ui.place = id;
  ui.visit = visitId ?? found.visits.at(-1).id;
  // Tetangga hanya memperlebar bingkai bila masih di lingkungan yang sama. Selain itu, tempat
  // tunggal pun turun sampai jalan di sekitarnya terbaca.
  const near = selection()
    .places.filter((g) => g.place.id !== id)
    .map((g) => distanceKm(g.place, found.place))
    .filter((d) => d < 1.5);
  const span = near.length ? clamp(Math.min(...near) * 4, 0.8, 5) : placeSpan(found.place);
  drawChrome();
  flyTo({ ...found.place, span: Math.max(span, placeSpan(found.place)) });
}

// Bentuk jalan dari layanan rute, atas permintaan pengguna dan hanya untuk periode yang tampil.
export function askEstimates(done) {
  const { rows, tracks } = selection();
  live.online?.askRoutes(routePairs(buildTour(rows), tracks), ({ found, failed }) => {
    ui.estimates = found;
    drawChrome();
    done(found.size, failed);
  });
}

export function redraw() {
  if (live) live.dirty = true;
}

export function currentPoint() {
  return live && { ...live.camera.view };
}

function drawPanel() {
  const panel = byId('earthPanel');
  const value = selection();
  let html = '';
  if (ui.panel === 'place' && !group(ui.place)) ui.panel = 'places';
  if (ui.panel === 'places')
    html = placesPanel({ selection: value, query: ui.query, zone: ui.zone });
  if (ui.panel === 'place')
    html = placePanel({
      group: group(ui.place),
      zone: ui.zone,
      selected: ui.visit,
      photos: lookup('photos'),
      journals: lookup('journals'),
      sample: !!ui.sample,
    });
  if (ui.panel === 'choose') html = choosePanel(ui.chosen.map(group).filter(Boolean));
  if (ui.panel === 'period') {
    const { visits = [] } = journeyData();
    const days = new Set(visits.map((v) => visitDate(v, ui.zone)));
    const years = [...new Set([...days].map((d) => d.slice(0, 4)))].sort().reverse();
    ui.month ??= (ui.range.from ?? [...days].sort().at(-1) ?? new Date().toISOString()).slice(0, 7);
    html = periodPanel({ range: ui.range, zone: ui.zone, month: ui.month, days, years });
  }
  if (ui.panel === 'menu')
    html = menuPanel({
      links: ui.links,
      tracks: ui.tracks,
      hasTracks: value.tracks.length > 0,
      hasLinks: value.places.length > 1,
      canEstimate: !!live.online?.routes && value.places.length > 1,
      estimated: ui.estimates.size > 0,
      sample: !!ui.sample,
    });
  const key = ui.panel + (ui.panel === 'place' ? ui.place : '');
  const changed = panel.dataset.key !== key;
  panel.hidden = !html;
  live.stage.toggleAttribute('data-panel', !!html);
  if (!html) {
    delete panel.dataset.key;
    return panel.replaceChildren();
  }
  const top = panel.scrollTop;
  const focused = panel.contains(document.activeElement) && document.activeElement;
  const mark = focused && [focused.dataset.earth, focused.dataset.id];
  panel.innerHTML = html;
  panel.dataset.key = key;
  if (changed) {
    panel.classList.remove('small');
    panel.scrollTop = 0;
    byId('earthPanelTitle').focus({ preventScroll: true });
  } else {
    panel.scrollTop = top;
    if (mark?.[0])
      [...panel.querySelectorAll('[data-earth]')]
        .find((el) => el.dataset.earth === mark[0] && el.dataset.id === mark[1])
        ?.focus({ preventScroll: true });
  }
}

export function searchPlaces(query) {
  ui.query = query;
  byId('earthPlaces').innerHTML = placeRows(selection(), query, ui.zone);
}

const clockText = (s) => {
  const n = Math.floor(s + 0.001);
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
};

export function drawChrome() {
  if (!live) return;
  live.dirty = true;
  live.stage.dataset.mode = ui.mode;
  live.stage.toggleAttribute('data-pick', !!ui.pick);
  byId('earthPick').hidden = !ui.pick;
  const bar = byId('earthBar');
  const value = selection();
  const total = journeyData().visits?.length ?? 0;
  if (ui.mode === 'idle') {
    bar.innerHTML =
      '<button type="button" class="btn green" data-earth="show">Tampilkan kegiatan</button><button type="button" class="text-button" data-earth="months">Foto per bulan</button>';
  } else if (ui.mode === 'explore') {
    const add =
      '<button type="button" class="btn outlined" data-earth="add">Tambah kunjungan</button>';
    const menu =
      '<button type="button" class="btn outlined" data-earth="menu" aria-label="Menu kegiatan">⋯</button>';
    if (!total)
      bar.innerHTML =
        '<p class="earth-message"><strong>Belum ada kunjungan di arsip.</strong> Catat satu tempat, impor riwayat, atau lihat contohnya dulu.</p>' +
        '<button type="button" class="btn green" data-earth="add">Tambah kunjungan</button><button type="button" class="btn outlined" data-earth="sample">Coba perjalanan contoh</button>' +
        menu;
    else {
      const none = !value.rows.length;
      bar.innerHTML =
        `<button type="button" class="btn outlined earth-period" data-earth="period" aria-label="Pilih periode. ${escapeHtml(rangeText(ui.range))}, ${summaryText(value)}"><strong>${escapeHtml(rangeText(ui.range))}</strong><small>${ui.sample ? 'Contoh · ' : ''}${summaryText(value)}</small></button>` +
        (none
          ? '<button type="button" class="btn outlined" data-earth="allTime">Tampilkan semua waktu</button>'
          : '<button type="button" class="btn outlined" data-earth="places">Daftar tempat</button>') +
        `<button type="button" class="btn green" data-earth="play" ${none ? 'disabled title="Tidak ada kunjungan pada periode ini"' : ''}>Putar perjalanan</button>` +
        (ui.sample || narrow() ? '' : add) +
        menu;
    }
  } else {
    const marks = live.tour.scenes
      .map((s) => `<i style="left:${((s.arrive / live.tour.duration) * 100).toFixed(2)}%"></i>`)
      .join('');
    bar.innerHTML = `<div class="tour-buttons"><button type="button" data-earth="restart" aria-label="Ulang dari awal" title="Ulang dari awal">↺</button><button type="button" data-earth="previous" aria-label="Kunjungan sebelumnya" title="Kunjungan sebelumnya">⏮</button><button type="button" class="tour-play" data-earth="toggle"></button><button type="button" data-earth="next" aria-label="Kunjungan berikutnya" title="Kunjungan berikutnya">⏭</button></div>
      <div class="tour-track"><input id="tourSeek" type="range" min="0" max="${live.tour.duration}" step="0.01" aria-label="Posisi dalam tur" /><div class="tour-marks" aria-hidden="true">${marks}</div></div>
      <div class="tour-side"><label><span class="earth-hidden">Kecepatan</span><select id="tourSpeed">${speeds.map((s) => `<option value="${s}"${s === ui.speed ? ' selected' : ''}>${String(s).replace('.', ',')}×</option>`).join('')}</select></label><button type="button" data-earth="exitTour" aria-label="Keluar dari tur" title="Keluar dari tur">×</button></div>
      <div class="tour-info"><span id="tourMoment"></span><span id="tourLegend" class="tour-legend"></span><span id="tourClock"></span></div>
      <div id="tourEnd" class="tour-end" hidden><button type="button" class="btn outlined" data-earth="summary">Lihat rangkuman</button><button type="button" class="btn green" data-earth="restart">Putar ulang</button>${regionButtons()}</div>`;
  }
  byId('earthGap').hidden = true;
  live.scene = null;
  live.legend = null;
  // Foto, album atau tanggal dapat berubah lewat pratinjau, jadi isi kartu disusun ulang.
  live.memories = null;
  if (ui.mode === 'explore' && ui.sample) status('Contoh, tidak disimpan ke arsipmu');
  else if (!live.flat) status('');
  drawPanel();
  syncTour();
}

function regionButtons() {
  const { regions } = live.tour;
  if (regions.length < 2) return '';
  return `<span class="tour-regions" role="group" aria-label="Wilayah perjalanan">${regions
    .map(
      (region, i) =>
        `<button type="button" class="choice" data-earth="region" data-id="${i}" aria-pressed="false">${escapeHtml(region.name)}</button>`,
    )
    .join('')}</span>`;
}

function syncTour() {
  if (ui.mode !== 'tour' || !live?.tour) return;
  const play = live.stage.querySelector('.tour-play');
  const ended = ui.time >= live.tour.duration && !ui.playing;
  const label = ui.playing ? 'Jeda' : ended ? 'Putar ulang' : 'Putar';
  if (play.getAttribute('aria-label') !== label) {
    play.textContent = ui.playing ? '⏸' : ended ? '↻' : '▶';
    play.setAttribute('aria-label', label);
    play.title = label;
  }
  byId('tourEnd').hidden = !ended;
}

function drawLegend({ done, active }) {
  const list = active ? [...done, active] : done;
  const has = (test) =>
    list.some((segment) => segment.pieces.some((piece) => test(piece, segment)));
  const parts = [
    has((p, s) => p.kind === 'link' && !s.loose) && ['link', 'Urutan kunjungan'],
    has((p, s) => p.kind === 'link' && s.loose) && ['loose', 'Urutan belum pasti'],
    has((p) => p.kind === 'estimate') && ['estimate', 'Perkiraan rute'],
    has((p) => p.kind === 'recorded') && ['recorded', 'Lintasan terekam'],
  ].filter(Boolean);
  const key = parts.join();
  if (live.legend === key) return;
  live.legend = key;
  byId('tourLegend').innerHTML = parts
    .map(([kind, text]) => `<span><i class="${kind}" aria-hidden="true"></i>${text}</span>`)
    .join('');
}

function drawTour(state) {
  const { row } = state;
  const time = visitTime(row.visit, ui.zone);
  const label = time.date + ' • ' + time.time;
  const input = byId('tourSeek');
  if (document.activeElement !== input || ui.playing) input.value = ui.time;
  input.setAttribute('aria-valuetext', row.place.name + ', ' + label);
  byId('tourClock').textContent = clockText(ui.time) + ' / ' + clockText(live.tour.duration);
  const gap = byId('earthGap');
  gap.hidden = !state.gap;
  if (gap.textContent !== state.gap) gap.textContent = state.gap;
  const moment = state.arrived ? label : 'Menuju ' + row.place.name;
  const text = byId('tourMoment');
  if (text.textContent !== moment) text.textContent = moment;
  if (state.arrived && live.scene !== state.index) {
    live.scene = state.index;
    byId('earthLive').textContent = row.place.name + '. ' + label;
  }
}

function draw(dt) {
  const { camera, stage } = live;
  const view = camera.view;
  const target = framing().frame;
  const old = live.frame ?? target;
  const k = reduced() || !live.frame ? 1 : 1 - Math.exp(-dt * 7);
  const x = old.x + (target.x - old.x) * k,
    y = old.y + (target.y - old.y) * k;
  const settled = Math.abs(target.x - x) + Math.abs(target.y - y) < 0.4;
  live.frame = settled ? target : { ...target, x, y };
  if (!settled) live.dirty = true;

  // Ambang masuk dan keluar berbeda. Tur memakai satu ambang supaya posisi yang sama selalu serupa.
  if (camera.owner === 'tour') live.wantLocal = view.span < 820;
  else if (view.span < 700) live.wantLocal = true;
  else if (view.span > 950) live.wantLocal = false;
  const goal = live.wantLocal ? 1 : 0;
  if (live.local !== goal) {
    live.local = reduced()
      ? goal
      : clamp(live.local + Math.sign(goal - live.local) * dt * 3.2, 0, 1);
    live.dirty = true;
  }

  // Mengambang 4 px per 8,5 detik, hanya pada bumi diam.
  const floating = camera.owner === 'idle' && ui.mode === 'idle' && !reduced();
  const frame = { ...live.frame };
  live.sway = (live.sway ?? 0) + ((floating ? 1 : 0) - (live.sway ?? 0)) * Math.min(1, dt * 2);
  if (!floating && live.sway < 0.002) live.sway = 0; // sisa ayunan tidak memicu gambar ulang peta
  frame.y += Math.sin((live.clock * Math.PI * 2) / 8.5) * 4 * live.sway;

  const pair = projections(view, frame);
  const a = live.local;
  const k0 = planeScale(view, frame);
  // Selama peta daring tampil, semua anotasi memakai proyeksinya yang sedang berlaku. Dibaca
  // sebelum kamera berikutnya dikirim, supaya sama dengan peta pada frame ini.
  const { online } = live;
  live.plane = a > 0 ? (online?.plane(view) ?? null) : null;
  online?.sync(view, k0, frame, {
    near: ui.mode !== 'idle' && view.span < 3000,
    local: a * a * (3 - 2 * a),
    dt,
    still: reduced(),
  });
  if (live.plane && online.shown) pair.local = live.plane;
  const project = (lat, lon) => {
    if (a === 0) return pair.globe.project(lat, lon);
    const p = pair.local.project(lat, lon);
    // Di bawah batas ini kamera bumi sudah menyentuh permukaan, jadi hanya denah yang sah.
    if (a === 1 || view.span < globeLimits.min) return p;
    const q = pair.globe.project(lat, lon);
    return { x: q.x + (p.x - q.x) * a, y: q.y + (p.y - q.y) * a, visible: q.visible };
  };
  const quiet = ui.mode === 'idle' ? 0 : 1;
  live.quiet = (live.quiet ?? quiet) + (quiet - (live.quiet ?? quiet)) * k;
  if (Math.abs(live.quiet - quiet) > 0.01) live.dirty = true;
  // Denah menutup bumi sepenuhnya, jadi renderer 3D berhenti selama tampilan sekitar aktif.
  if (live.globe && !live.lost && a < 1)
    live.globe.render(view, frame, { time: live.clock, quiet: live.quiet });

  const value = selection();
  const state = ui.mode === 'tour' && live.tour ? evaluate(live.tour, ui.time) : null;
  const shown = ui.mode !== 'idle' && !ui.pick;
  let memories = null;
  // Perkiraan rute penyedia hanya boleh tampil di atas peta penyedia itu.
  const route = state && live.route.at(state, { estimated: online?.shown === 1 && a === 1 });
  if (state) {
    if (!live.memories) refreshMemories();
    memories = live.memories.at(state, {
      own: camera.owner === 'tour',
      project,
      frame,
      still: reduced(),
    });
    live.cards.draw(memories.cards);
    drawLegend(route);
    route.wide = !narrow();
    route.light = a > 0.5 && !(online?.shown > 0.5 && online.dark);
    route.calm = !state.closing && !state.ended;
    if (state.arrived && state.since < 0.7 && !reduced())
      route.pulse = { place: state.row.place, u: state.since / 0.7 };
  }
  const covered = a === 1 && online?.shown === 1 && !!live.plane;
  // Latar luring berhenti digambar begitu peta daring menutupinya.
  if (!covered)
    live.base.draw(view, frame, {
      plane: pair.local,
      globe: pair.globe,
      alpha: a * a * (3 - 2 * a),
      flat: live.flat,
    });
  live.plan.draw(view, frame, {
    project,
    tracks: shown && ui.tracks && !state ? value.tracks : [],
    links: shown && ui.links && !state ? connectors(value) : [],
    route,
    leaders: memories?.leaders,
  });
  if (shown)
    live.pins.draw(value.places, project, frame, {
      active: state ? state.arrived && state.row.place.id : ui.panel === 'place' ? ui.place : null,
      names: a > 0.5 && (!state || value.places.length <= 12),
      // Kartu sudah menyebut nama tempatnya, dan tujuan berikutnya belum perlu disebut.
      named: state && ((id, at) => live.route.seen(id, state) && memories.free(id, at)),
      seen: state && ((id) => live.route.seen(id, state)),
    });
  else live.pins.clear();
  if (ui.pick?.at) ui.pick.mark(project(ui.pick.at.lat, ui.pick.at.lon));

  const radius = globeRadius(view, frame);
  const shadow = byId('earthShadow');
  const far = clamp(
    (live.home.span * 1.02 - Math.abs(view.span - live.home.span) * 3) / live.home.span,
    0,
    1,
  );
  shadow.style.opacity = a ? 0 : far;
  shadow.style.transform = `translate(${live.frame.x}px, ${live.frame.y + radius * 1.115}px) scale(${(radius * 1.25) / 200}, ${radius / 230})`;
  // Di luar bola halaman tetap dapat digulir, karena permukaan sentuh mengikuti piringan bumi.
  const surface = byId('earthSurface');
  const reach = radius * 1.06;
  const full = a > 0 || reach * 2 > Math.min(frame.width, frame.height) * 0.98;
  surface.toggleAttribute('data-full', full);
  surface.style.cssText = full
    ? 'width:100%;height:calc(100% - var(--legal))'
    : `width:${reach * 2}px;height:${reach * 2}px;border-radius:50%;transform:translate(${live.frame.x - reach}px,${live.frame.y - reach}px)`;
  const local = byId('earthLocal');
  local.hidden = a < 0.5 || ui.mode === 'idle';
  const resolution = resolutionOf(pair.local, view.lat);
  const google = online?.shown > 0.5 && a > 0.5;
  const streets = a > 0.5 && !google ? streetState(view, frame, resolution) : '';
  if (!local.hidden) {
    const bar = scaleBar(resolution);
    byId('earthScale').textContent = bar.text;
    byId('earthScale').style.width = bar.width + 'px';
    const note = byId('earthLocalText'),
      text = streetNote(streets, online);
    if (note.textContent !== text) note.textContent = text;
  }
  byId('earthCredit').hidden = !['penuh', 'tepi'].includes(streets);
  if (state) drawTour(state);
  stage.dataset.view = a > 0.5 ? 'sekitar' : 'bumi';
  if (google) stage.dataset.map = 'google';
  else delete stage.dataset.map;
}

// Batas peta luring disebut apa adanya, beserta jalan keluarnya untuk mode ini.
function streetNote(streets, online) {
  if (streets !== 'luar' && streets !== 'tepi') return '';
  const where =
    streets === 'luar' ? 'Belum ada jalan luring di sini.' : 'Peta luring berhenti di garis putus.';
  if (!online) return where + ' Peta luar Bandung tersedia di versi server.';
  if (online.state === 'lokal') return where + ' Pilih Peta untuk memuat Google Maps.';
  return where;
}

// Garis dihitung ulang hanya saat pilihan berubah, bukan pada setiap frame.
function connectors(value) {
  if (live.linked?.rows !== value.rows)
    live.linked = {
      rows: value.rows,
      lines: value.rows
        .slice(1)
        .map((row, i) => [value.rows[i].place, row.place])
        .filter(([a, b]) => a.id !== b.id)
        .map(([a, b]) => connector(a, b)),
    };
  return live.linked.lines;
}

function loop(now) {
  if (!live) return;
  const mine = live;
  try {
    step(now);
  } finally {
    // Didaftarkan paling akhir: pembaruan kamera SDK peta selalu berjalan lebih dulu pada frame
    // berikutnya, jadi garis dan pin membaca proyeksi yang sama dengan peta di bawahnya.
    if (live === mine) live.raf = requestAnimationFrame(loop);
  }
}

function step(now) {
  if (document.body.classList.contains('account-locked') || document.hidden) {
    live.last = null;
    return;
  }
  const gap = live.last === null ? 16 : now - live.last;
  live.last = now;
  const dt = Math.min(0.1, gap / 1000);
  const { camera } = live;
  if (ui.mode === 'tour' && live.tour && camera.owner === 'tour') {
    if (ui.playing) {
      ui.time = Math.min(live.tour.duration, ui.time + dt * ui.speed);
      if (ui.time >= live.tour.duration) {
        ui.playing = false;
        syncTour();
      }
      live.dirty = true;
    }
    if (live.dirty) camera.set(tourCamera());
  } else if (camera.step(dt)) live.dirty = true;
  const calm = !reduced() && ui.mode === 'idle' && !ui.pick;
  if (calm) {
    if (camera.owner === 'user' && !camera.moving) {
      live.rest += dt;
      if (live.rest > 6) camera.take('idle');
    }
    if (camera.owner === 'idle') camera.set({ lon: camera.view.lon - dt * 1.1 });
    live.clock += dt;
    live.dirty = true;
  }
  if (!live.dirty) return;
  live.dirty = false;
  draw(dt);
  adapt(gap);
}

function tourCamera() {
  const state = evaluate(live.tour, ui.time);
  if (!reduced()) return state.camera;
  return state.closing ? live.tour.end.camera : live.tour.scenes[state.index].camera;
}

// Rumput, pohon dan resolusi turun lebih dahulu. Bila tetap tersendat, bumi 2D mengambil alih.
function adapt(gap) {
  if (!live.globe || live.lost || live.local === 1) return;
  live.frames++;
  if (live.frames < 4) return; // kompilasi shader dan unggahan tekstur tidak dihitung
  live.pace = live.pace ? live.pace * 0.85 + gap * 0.15 : gap;
  if (live.frames < 14) return;
  const { level } = live.globe;
  if (live.pace > 30 && level > 0) {
    live.globe.setLevel(live.pace > 90 ? 0 : level - 1);
    live.frames = live.pace = 0;
  } else if (live.pace > 180 && level === 0) {
    live.globe.dispose();
    live.globe = null;
    live.stage.querySelector('#earthGlobe').classList.remove('ready');
    live.flat = live.dirty = true;
    status(flatText);
  }
}

export function timelineInfo() {
  return (
    live && {
      ...live.globe?.info(),
      flat: live.flat,
      camera: { ...live.camera.view },
      owner: live.camera.owner,
      local: live.local,
      map: live.online?.state ?? 'luring',
      shown: live.online?.shown ?? 0,
      time: ui.time,
    }
  );
}

export function renderTimeline() {
  const active = session.view === 'timeline' && !months;
  byId('timelineView').classList.toggle('hidden', !active);
  if (session.view === 'timeline') byId('archiveView').classList.toggle('hidden', active);
  byId('timelineBack').hidden = !showingMonths();
  byId('timelineReturn').hidden = !saved || session.view !== 'journal';
  if (!active) return unmountTimeline();
  if (!live) mount();
  if (ui.mode === 'tour') {
    // Data atau rentang berubah: susun ulang tur, jangan lanjutkan segmen lama.
    const { rows } = selection();
    if (live.tour?.rows !== rows) {
      if (!rows.length) return stopTour();
      const wasPlaying = ui.playing;
      openTour(rows);
      ui.time = Math.min(ui.time, live.tour.duration);
      ui.playing = false;
      drawChrome();
      if (wasPlaying) seek(ui.time);
      return;
    }
  }
  drawChrome();
}
