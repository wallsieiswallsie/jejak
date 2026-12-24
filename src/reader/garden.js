import { byId } from '../shared/helpers.js';
import { dragonflyRoute, gardenZones, inZone, landingRoute, leavingRoute } from './garden-route.js';

const restAngle = -18;

function buildFlower(name, asset, image) {
  const box = document.createElement('div');
  box.className = 'garden-flower garden-' + name;
  box.style.aspectRatio = asset.ratio;
  box.style.transformOrigin = asset.pivot.map((part) => part * 100 + '%').join(' ');
  image.className = 'garden-cutout';
  box.append(image);
  return { box, asset };
}

function buildInsect(name, asset) {
  const body = document.createElement('div');
  body.className = 'garden-insect garden-' + name;
  body.style.aspectRatio = asset.ratio;
  body.style.setProperty('--insect', 'url("' + asset.src + '")');
  body.style.setProperty('--hinge-left', asset.hinge[0] * 100 + '%');
  body.style.setProperty('--hinge-right', asset.hinge[1] * 100 + '%');
  for (const part of ['wing-left', 'wing-right', 'body']) {
    const layer = document.createElement('div');
    layer.className = 'garden-insect-part garden-' + part;
    body.append(layer);
  }
  return body;
}

function freeZones() {
  return gardenZones(
    { width: innerWidth, height: innerHeight },
    byId('readerStage').getBoundingClientRect(),
    document.querySelector('.reader-header').getBoundingClientRect(),
  );
}

const place = ({ x, y, angle }) =>
  'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%) rotate(' + angle + 'deg)';

const between = (min, max) => min + Math.random() * (max - min);

export function createGarden(root, { assets, images }) {
  const flowers = {},
    insects = {};
  let mode = null,
    visit = 0,
    timer = 0,
    flight = null;

  images.base.className = 'garden-base';
  root.append(images.base);
  for (const name of ['butterfly', 'dragonfly']) {
    if (images[name]) insects[name] = buildInsect(name, assets[name]);
  }
  if (insects.dragonfly) root.append(insects.dragonfly);
  for (const [key, name] of [
    ['whiteFlowers', 'white-flowers'],
    ['asters', 'asters'],
    ['astersFront', 'asters-front'],
  ]) {
    if (!images[key]) continue;
    flowers[key] = buildFlower(name, assets[key], images[key]);
    root.append(flowers[key].box);
  }
  // Sharing the flower's box keeps a resting butterfly attached to the swaying stem.
  if (insects.butterfly && flowers.asters) flowers.asters.box.append(insects.butterfly);

  function clearVisit() {
    visit++;
    clearTimeout(timer);
    flight?.cancel();
    flight = null;
    for (const insect of Object.values(insects)) insect.classList.remove('visible', 'flying');
  }

  function fly(insect, points, duration, origin = { x: 0, y: 0 }) {
    const frames = points.map(({ x, y, angle, offset, easing }) => ({
      transform: place({ x: x - origin.x, y: y - origin.y, angle }),
      offset,
      easing: easing || 'linear',
    }));
    insect.style.transform = frames.at(-1).transform;
    insect.classList.add('visible', 'flying');
    flight = insect.animate(frames, { duration });
    return flight.finished;
  }

  const wait = (ms) =>
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms);
    });

  function butterflySpot(insect) {
    const zone = freeZones().left,
      flower = flowers.asters;
    if (!zone || !flower || !insect) return null;
    const { box, asset } = flower,
      origin = { x: box.offsetLeft, y: box.offsetTop },
      size = Math.max(insect.offsetWidth, insect.offsetHeight);
    const perches = asset.perches
      .map(([x, y]) => ({ x: origin.x + x * box.offsetWidth, y: origin.y + y * box.offsetHeight }))
      .filter((point) => inZone(zone, point, size / 2));
    if (!perches.length) return null;
    return { zone, origin, size, perch: perches[Math.floor(Math.random() * perches.length)] };
  }

  async function visitButterfly(active) {
    const insect = insects.butterfly,
      spot = butterflySpot(insect);
    if (!spot) return;
    const { zone, origin, size, perch } = spot;
    await fly(insect, landingRoute(zone, perch, size, restAngle), between(3600, 4600), origin);
    if (!active()) return;
    insect.classList.remove('flying');
    await wait(between(9000, 14000));
    if (!active()) return;
    await fly(insect, leavingRoute(zone, perch, size, restAngle), between(2600, 3300), origin);
    if (active()) insect.classList.remove('visible', 'flying');
  }

  async function visitDragonfly(active) {
    const insect = insects.dragonfly,
      zone = freeZones().right;
    if (!zone || !insect) return;
    const size = Math.max(insect.offsetWidth, insect.offsetHeight),
      { points, duration } = dragonflyRoute(zone, innerWidth, size);
    await fly(insect, points, duration);
    if (active()) insect.classList.remove('visible', 'flying');
  }

  // One visitor at a time, with quiet reading time in between.
  async function hostVisitors(delay) {
    clearVisit();
    if (!insects.butterfly && !insects.dragonfly) return;
    const id = visit,
      active = () => id === visit;
    try {
      await wait(delay);
      while (active()) {
        await visitButterfly(active);
        if (!active()) return;
        await wait(between(11000, 19000));
        if (!active()) return;
        await visitDragonfly(active);
        if (!active()) return;
        await wait(between(15000, 26000));
      }
    } catch (error) {
      // Cancelling a flight rejects its promise when the scene closes or the window changes.
      if (error.name !== 'AbortError') throw error;
    }
  }

  function restButterfly() {
    clearVisit();
    const spot = butterflySpot(insects.butterfly);
    if (!spot) return;
    const { origin, perch } = spot;
    insects.butterfly.style.transform = place({
      x: perch.x - origin.x,
      y: perch.y - origin.y,
      angle: restAngle,
    });
    insects.butterfly.classList.add('visible');
  }

  function animate(delay) {
    if (mode === 'moving') hostVisitors(delay);
    else if (mode === 'still') restButterfly();
    else clearVisit();
  }

  return {
    // Book and flowers move with the window, so a route in progress is no longer safe.
    layout: () => animate(2500),
    set(next) {
      if (next === mode) return;
      mode = next;
      root.classList.toggle('moving', mode === 'moving');
      animate(1200);
    },
    destroy() {
      clearVisit();
      root.remove();
    },
  };
}
