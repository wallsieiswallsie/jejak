import { signal } from '../app/signal.ts';
import { session } from '../model/session.ts';
import { byId } from '../shared/helpers.js';
import { createGarden } from './garden.js';
import { gardenZones } from './garden-route.js';
import { readerThemes } from './theme-assets.js';
import { coverPlane, inside } from './theme-geometry.js';
import { sceneBuilders } from './theme-scenes.js';
import {
  createThemeSwitcher,
  defaultTheme,
  resolveTheme,
  readTheme,
  saveTheme,
  rememberImages,
} from './theme-switcher.js';

// The only owner of reading scenery. Scenes live outside #readerStage, so turning a page never
// rebuilds them. Only the browser remembers the choice, independently of the journal.
const desktop = matchMedia('screen and (min-width: 1200px) and (orientation: landscape)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const decoded = new Map();
const storage = () => window.localStorage;
const builders = { garden: createGarden, ...sceneBuilders };

let scene = null,
  outgoing = null,
  fade = null,
  resizeFrame = 0;

const wanted = () => session.readMode && session.view === 'journal' && desktop.matches;
const mode = () => (calm.matches ? 'still' : document.hidden ? 'paused' : 'moving');

async function decode({ src }) {
  const image = new Image();
  image.alt = '';
  image.draggable = false;
  image.src = src;
  await image.decode();
  return image;
}

// A broken layer is left out. A broken photograph rejects, which leaves the plain reader.
async function load(id) {
  if (decoded.has(id)) return decoded.get(id);
  const { base, ...layers } = readerThemes[id].assets,
    images = { base: await decode(base) };
  await Promise.allSettled(
    Object.entries(layers).map(async ([name, asset]) => {
      images[name] = await decode(asset);
    }),
  );
  return images;
}

// Free room around the book and its controls, measured again whenever the window changes.
function measure() {
  const viewport = { width: innerWidth, height: innerHeight },
    box = (element) => element.getBoundingClientRect(),
    book = box(byId('readerStage')),
    header = box(document.querySelector('.reader-header')),
    controls = box(document.querySelector('.reader-navigation')),
    hint = box(document.querySelector('.reader-instruction'));
  return {
    viewport,
    plane: (ratio, focus) => coverPlane(viewport, ratio, focus),
    sides: gardenZones(viewport, book, header, { gap: 30, width: 60 }),
    isClear: (point, gap = 0) =>
      !inside(book, point, gap + 24) &&
      ![header, controls, hint].some((rect) => inside(rect, point, gap + 12)),
  };
}

function dropOutgoing() {
  if (fade) fade.onfinish = null;
  fade?.cancel();
  fade = null;
  outgoing?.destroy();
  outgoing = null;
}

function clear() {
  dropOutgoing();
  scene?.destroy();
  scene = null;
  delete document.body.dataset.scene;
  document.body.classList.remove('theme-on');
}

function mount(id, images) {
  rememberImages(decoded, id, readerThemes[id].assets, images);
  dropOutgoing();
  const root = document.createElement('div');
  root.className = 'scene scene-' + id;
  outgoing = scene;
  outgoing?.set('paused');
  scene = builders[id](root, { assets: readerThemes[id].assets, images });
  byId('readerScenery').append(root);
  document.body.dataset.scene = id;
  document.body.classList.add('theme-on');
  scene.layout(measure());
  scene.set(mode());
  if (calm.matches) {
    dropOutgoing();
    return;
  }
  fade = root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
  fade.onfinish = dropOutgoing;
  if (document.hidden) fade.pause();
}

const switcher = createThemeSwitcher({ load, mount, clear });

export function syncTheme() {
  if (!wanted()) {
    themeMenu.publish(false);
    switcher.release();
    return;
  }
  switcher.request(themeSelection.read());
  if (calm.matches) dropOutgoing();
  else if (document.hidden) fade?.pause();
  else if (fade?.playState === 'paused') fade.play();
  scene?.set(mode());
}

export const themeMenu = signal(false);
export const themeSelection = signal(defaultTheme);
export function chooseTheme(value) {
  const id = resolveTheme(readerThemes, value);
  themeSelection.publish(id);
  saveTheme(id, storage);
  syncTheme();
}
// Mesin suasana memiliki isi #readerScenery serta penanda scene pada body.
export function bindThemes() {
  const abort = new AbortController();
  const { signal: until } = abort;
  themeSelection.publish(readTheme(readerThemes, storage));
  desktop.addEventListener('change', syncTheme, { signal: until });
  calm.addEventListener('change', syncTheme, { signal: until });
  document.addEventListener('visibilitychange', syncTheme, { signal: until });
  window.addEventListener(
    'resize',
    () => {
      // The reader resizes its book in the frame requested just before this one.
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => scene?.layout(measure()));
    },
    { signal: until },
  );
  return () => {
    abort.abort();
    cancelAnimationFrame(resizeFrame);
    switcher.release();
  };
}
