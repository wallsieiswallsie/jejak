import { createCoastWater } from './coast.js';
import {
  dropRoute,
  inside,
  inViewport,
  mix,
  onPlane,
  panoramaLoop,
  wanderRoute,
} from './theme-geometry.js';
import { createMotion } from './theme-motion.js';

const between = (min, max) => mix(min, max, Math.random());
const percent = (part) => part * 100 + '%';
const loop = (duration, delay = 0) => ({ duration, delay, iterations: Infinity });

function add(parent, className, tag = 'div') {
  const element = document.createElement(tag);
  element.className = className;
  parent.append(element);
  return element;
}

function addImage(parent, className, image) {
  const copy = image.cloneNode();
  copy.className = className;
  parent.append(copy);
  return copy;
}

const polygonPath = (points) =>
  'polygon(' + points.map((point) => point.map(percent).join(' ')).join(',') + ')';

// Places a cutout so its pivot sits on a point of the photograph.
function pin(element, { ratio, pivot }, [x, y], width, planeRatio) {
  const height = (width / ratio) * planeRatio;
  Object.assign(element.style, {
    width: percent(width),
    aspectRatio: ratio,
    left: percent(x - pivot[0] * width),
    top: percent(y - pivot[1] * height),
    transformOrigin: pivot.map(percent).join(' '),
  });
}

// Shared lifecycle. A scene supplies its layout, its motion and a complete resting picture.
function createScene(root, { images, assets }, focus, build) {
  const motion = createMotion(),
    plane = add(root, 'scene-plane');
  addImage(plane, 'scene-base', images.base);
  const parts = build(plane);
  let mode = null,
    space = null;

  function restart() {
    motion.clear();
    if (mode === 'still') parts.rest?.(space);
    if (mode === 'moving') parts.animate(space, motion);
  }

  return {
    layout(room) {
      const box = room.plane(assets.base.ratio, focus);
      for (const side of ['left', 'top', 'width', 'height']) plane.style[side] = box[side] + 'px';
      space = { ...room, box };
      parts.layout?.(space);
      restart();
    },
    set(next) {
      if (next === mode) return;
      const resume = next === 'moving' && mode === 'paused' && motion.size;
      mode = next;
      root.classList.toggle('still', mode === 'still');
      if (mode === 'paused') {
        motion.pause();
        parts.pause?.();
      } else if (resume) motion.play();
      else restart();
    },
    destroy() {
      motion.clear();
      parts.destroy?.();
      root.remove();
    },
  };
}

function rainCafe(root, content) {
  const { assets, images } = content;
  return createScene(root, content, 0, (plane) => {
    const steams = images.steam
      ? ['scene-steam', 'scene-steam scene-steam-back'].map((name) =>
          addImage(plane, name, images.steam),
        )
      : [];

    const glass = add(plane, 'scene-glass'),
      lights = assets.base.lights.map(([x, y, width, color]) => {
        const light = add(glass, 'scene-light');
        Object.assign(light.style, {
          left: percent(x),
          top: percent(y),
          width: percent(width),
          color,
        });
        return light;
      }),
      sweep = add(plane, 'scene-sweep'),
      drops = images.droplet
        ? Array.from({ length: 14 }, (_, i) => ({
            trail: i >= 8 && add(glass, 'scene-trail'),
            drop: addImage(glass, 'scene-drop', images.droplet),
            range:
              i < 8
                ? { size: [3, 6], fall: [10, 36] }
                : i < 12
                  ? { size: [7, 10], fall: [35, 100] }
                  : { size: [11, 15], fall: [90, 200] },
          }))
        : [];
    glass.style.clipPath = polygonPath(assets.droplet.polygon);

    return {
      layout({ box, viewport }) {
        const steam = assets.steam,
          show = steams.length && inViewport(viewport, onPlane(box, steam.anchor));
        steams.forEach((element, i) => {
          pin(element, steam, steam.anchor, i ? 0.06 : 0.075, assets.base.ratio);
          element.hidden = !show;
        });
      },
      animate({ box, isClear }, motion) {
        steams.forEach((element, i) => {
          const flip = i ? -1 : 1,
            pose = (x, wide, tall) =>
              'translateX(' + x + 'px) scale(' + flip * wide + ',' + tall + ')';
          motion.run(
            element,
            [
              { transform: pose(0, 0.7, 0.86), opacity: 0 },
              { transform: pose(2 * flip, 0.84, 0.94), opacity: 0.3, offset: 0.36 },
              { transform: pose(4 * flip, 0.98, 1), opacity: 0.18, offset: 0.68 },
              { transform: pose(7 * flip, 1.15, 1.08), opacity: 0 },
            ],
            loop(6800, i * -3400),
          );
        });

        lights.forEach((light, i) =>
          motion.run(
            light,
            [0.05, 0.4, 0.05].map((opacity) => ({ opacity, easing: 'ease-in-out' })),
            loop(4300 + i * 1100, -i * 1350),
          ),
        );
        let firstSweep = true;
        motion.repeat(sweep, () => {
          const delay = firstSweep ? 850 : between(6000, 19000);
          firstSweep = false;
          return {
            frames: [
              { transform: 'translateX(-60%) skewX(-20deg)', opacity: 0 },
              { transform: 'translateX(-21%) skewX(-20deg)', opacity: 0.121, offset: 0.26 },
              { transform: 'translateX(60%) skewX(-20deg)', opacity: 0.068, offset: 0.5 },
              { transform: 'translateX(140%) skewX(-20deg)', opacity: 0.116, offset: 0.74 },
              { transform: 'translateX(187%) skewX(-20deg)', opacity: 0 },
            ],
            options: { duration: 6000, delay },
          };
        });
        drops.forEach(({ drop, trail, range }, i) => {
          let first = true;
          motion.repeat(drop, () => {
            const route = dropRoute(assets.droplet.polygon, box, isClear, Math.random, range);
            if (!route) return null;
            const { x, y, size, fall } = route,
              delay = first ? ((i * 7) % 15) * 290 : between(300, 2800),
              duration = between(3300, 6200),
              dry = trail ? between(2000, 4000) : 0,
              options = { duration: duration + dry, delay },
              steps = [0, 0, 0.04, 0.82, 1],
              offsets = [0, 0.12, trail ? 0.32 : 0.58, 0.88, 1].map(
                (t) => (t * duration) / options.duration,
              ),
              timing = (i) => ({
                offset: offsets[i],
                easing: i === 2 ? 'cubic-bezier(.5,0,.8,.7)' : 'linear',
              });
            first = false;
            drop.style.width = size + 'px';
            if (trail) {
              Object.assign(trail.style, {
                left: x + size * 0.325 + 'px',
                top: y + size * 0.75 + 'px',
                width: size * 0.35 + 'px',
                height: fall + 'px',
              });
              motion.run(
                trail,
                [
                  ...steps.map((part, i) => ({
                    ...timing(i),
                    transform: 'scaleY(' + part + ')',
                    opacity: part ? 0.18 : 0,
                  })),
                  { transform: 'scaleY(1)', opacity: 0 },
                ],
                options,
              );
            }
            return {
              frames: steps.map((part, i) => ({
                ...timing(i),
                transform: 'translate(' + x + 'px,' + (y + fall * part) + 'px)',
                opacity: [0, 0.8, 0.8, 0.75, 0][i],
              })),
              options,
            };
          });
        });
      },
    };
  });
}

function morningCoast(root, content) {
  const { assets, images } = content;
  return createScene(root, content, 0.5, (plane) => {
    if (images.wetSand) addImage(plane, 'scene-wet', images.wetSand);
    if (images.sea) addImage(plane, 'scene-sea', images.sea);
    if (images.foam) addImage(plane, 'scene-foam', images.foam);
    const palm = images.palmShadow && addImage(plane, 'scene-palm', images.palmShadow),
      water = createCoastWater(plane, images, document.getElementById('readerStage'));
    return {
      layout({ box, viewport }) {
        water.layout(box);
        if (!palm) return;
        // The branch hangs from the visible corner, even when the photograph is cropped.
        const right = (viewport.width - box.left) / box.width,
          top = -box.top / box.height;
        pin(palm, assets.palmShadow, [right, top], 0.3, assets.base.ratio);
      },
      animate: () => water.set('moving'),
      pause: () => water.set('paused'),
      rest: () => water.set('still'),
      destroy: water.destroy,
    };
  });
}

function sunsetTrain(root, content) {
  const { assets, images } = content;
  return createScene(root, content, 0, (plane) => {
    const view = add(plane, 'scene-window'),
      tracks = [],
      table = add(plane, 'scene-table'),
      rays = [0.12, 0.18].map((peak) => ({ element: add(table, 'scene-ray'), peak }));
    const { windowWidth } = assets.base;
    view.style.width = percent(windowWidth);

    function panorama(name, speed, scale, top) {
      if (!images[name]) return;
      const rail = add(view, 'scene-rail'),
        track = add(rail, 'scene-panorama');
      if (name !== 'farLandscape') track.classList.add('cutout');
      for (let i = 0; i < 2; i++) addImage(track, 'scene-landscape', images[name]);
      tracks.push({ rail, track, speed, scale, top, ratio: assets[name].ratio });
    }
    panorama('farLandscape', 5, 1.37, -0.36);
    if (images.farLandscape) {
      const sun = add(view, 'scene-sun');
      sun.style.left = percent(0.057 / windowWidth);
      sun.style.width = percent(0.09 / windowWidth);
    }
    panorama('nearFields', 45, 1.37, -0.36);
    panorama('foregroundGrass', 150, 0.22, 0.79);
    return {
      animate({ box }, motion) {
        for (const { rail, track, speed, scale, top, ratio } of tracks) {
          const height = box.height * scale,
            width = height * ratio,
            overlap = width * 0.1,
            { step, from, to, duration } = panoramaLoop(width, overlap, speed);
          Object.assign(track.style, {
            height: height + 'px',
            top: box.height * top + 'px',
            width: width + 'px',
          });
          track.style.setProperty('--step', step + 'px');
          track.style.setProperty('--blend', overlap + 'px');
          motion.run(
            track,
            [from, to].map((x) => ({ transform: 'translateX(' + x + 'px)' })),
            loop(duration),
          );
          motion.run(
            rail,
            [0, -1.3, 0].map((y) => ({
              transform: 'translateY(' + y + 'px)',
              easing: 'ease-in-out',
            })),
            loop(3200),
          );
        }
        rays.forEach(({ element, peak }, i) => {
          let first = true;
          motion.repeat(element, () => {
            const delay = first ? i * 1800 : between(3500, 7600);
            first = false;
            return {
              frames: [
                { transform: 'translateY(-175%) rotate(18deg)', opacity: 0 },
                { opacity: peak, offset: 0.25 },
                { opacity: peak - 0.06, offset: 0.31 },
                { opacity: peak, offset: 0.37 },
                { opacity: peak - 0.05, offset: 0.48 },
                { opacity: peak, offset: 0.54 },
                { opacity: peak - 0.07, offset: 0.6 },
                { opacity: peak, offset: 0.67 },
                { transform: 'translateY(550%) rotate(18deg)', opacity: 0 },
              ],
              options: { duration: 7400, delay },
            };
          });
        });
      },
    };
  });
}

function fireflyCamp(root, content) {
  const { assets, images } = content;
  return createScene(root, content, 0.2, (plane) => {
    const lantern = assets.base.lantern,
      lights = [
        [lantern, 0.07, 1, 0.15, 0.45, 5300],
        [[0.1, 0.5], 0.24, 0.8, 0.12, 0.3, 7200],
        [lantern, 0.55, 1, 0.08, 0.18, 8900],
      ].map(([[x, y], width, aspectRatio, min, max, duration]) => {
        const glow = add(plane, 'scene-glow');
        Object.assign(glow.style, {
          left: percent(x),
          top: percent(y),
          width: percent(width),
          aspectRatio,
          opacity: (min + max) / 2,
        });
        return { glow, min, max, duration };
      }),
      fern = images.fern && addImage(plane, 'scene-fern', images.fern),
      flies = Array.from({ length: 12 }, (_, i) => {
        const fly = add(root, 'scene-firefly');
        const size = i < 5 ? 2 : i < 10 ? 3 + (i % 2) : 5 + (i % 2);
        fly.style.width = size + 'px';
        if (i >= 10) fly.style.filter = 'blur(1px)';
        return fly;
      });

    function route(space, i) {
      const { left, right } = space.sides,
        lamp = onPlane(space.box, lantern),
        reach = space.box.width * 0.075,
        flame = {
          left: lamp.x - reach,
          right: lamp.x + reach,
          top: lamp.y - reach * 1.5,
          bottom: lamp.y + reach,
        };
      const zone = i % 3 ? right || left : left || right;
      return (
        zone &&
        wanderRoute(zone, (point, gap) => space.isClear(point, gap) && !inside(flame, point))
      );
    }
    const at = ({ x, y }) => 'translate(' + x + 'px,' + y + 'px)';

    return {
      layout({ box, viewport }) {
        for (const { glow } of lights) glow.hidden = !inViewport(viewport, onPlane(box, lantern));
        if (!fern) return;
        const right = Math.min(1, (viewport.width - box.left) / box.width),
          bottom = (viewport.height - box.top) / box.height;
        pin(fern, assets.fern, [right - 0.005, bottom + 0.02], 0.14, assets.base.ratio);
      },
      animate(space, motion) {
        lights.forEach(({ glow, min, max, duration }, i) => {
          motion.run(
            glow,
            [0.4, 1, 0.18, 0.73, 0, 0.4].map((part) => ({
              opacity: mix(min, max, part),
              easing: 'ease-in-out',
            })),
            loop(duration, -i * 270),
          );
        });
        if (fern) {
          motion.run(
            fern,
            [-0.7, 1.6, 0.6, 1.05, -1.6, -0.2, -0.7].map((angle) => ({
              transform: 'rotate(' + angle + 'deg)',
              easing: 'ease-in-out',
            })),
            loop(13500, -4000),
          );
        }
        flies.forEach((fly, i) => {
          let first = true;
          motion.repeat(fly, () => {
            const points = route(space, i);
            if (!points) return null;
            const pulses = i % 2 ? 3 : 2,
              last = points.length - 1,
              delay = first ? i * between(180, 380) : between(500, 5000);
            first = false;
            return {
              frames: points.map((point, step) => ({
                transform: at(point),
                opacity:
                  (i < 5 ? 0.48 : 1) *
                  Math.sin((Math.PI * step) / last) *
                  (0.62 + 0.38 * Math.cos((Math.PI * 2 * pulses * step) / last)),
              })),
              options: {
                duration:
                  i < 5
                    ? between(15000, 19000)
                    : i < 10
                      ? between(10000, 14000)
                      : between(7500, 9500),
                delay,
              },
            };
          });
        });
      },
      rest(space) {
        flies.forEach((fly, i) => {
          const points = i < 8 && route(space, i);
          fly.style.transform = points ? at(points[0]) : '';
          fly.classList.toggle('resting', Boolean(points));
        });
      },
    };
  });
}

function analogArchive(root, content) {
  const { images } = content;
  // Loose homes along the light on the left and beside the camera.
  const homes = [
    { x: 0.02, y: 0.12, size: 0.17 },
    { x: 0.05, y: 0.42, size: 0.13 },
    { x: 0.04, y: 0.62, size: 0.1 },
    { x: 0.15, y: 0.24, size: 0.12 },
    { x: 0.24, y: 0.05, size: 0.2 },
    { x: 0.03, y: 0.31, size: 0.06 },
    { x: 0.12, y: 0.55, size: 0.08 },
  ];
  return createScene(root, content, 0.5, (plane) => {
    const blinds = images.blindShadow && addImage(plane, 'scene-blinds', images.blindShadow),
      sunlight = add(plane, 'scene-sunlight');
    const motes = images.dust
      ? homes.map(({ x, y, size }) => {
          const mote = addImage(plane, 'scene-dust', images.dust);
          Object.assign(mote.style, { left: percent(x), top: percent(y), width: percent(size) });
          return mote;
        })
      : [];
    const sheen = add(add(plane, 'scene-film'), 'scene-sheen');
    return {
      animate(space, motion) {
        const distance = space.box.width * 0.005;
        if (blinds)
          motion.run(
            blinds,
            [-1, 1, -1].map((t) => ({
              opacity: 0.59 + t * 0.025,
              transform:
                'translate(' + -0.515 * t * distance + 'px,' + 0.857 * t * distance + 'px)',
              easing: 'ease-in-out',
            })),
            loop(30000),
          );
        motion.run(
          sunlight,
          [0.02, 0.075, 0.02].map((opacity) => ({ opacity, easing: 'ease-in-out' })),
          loop(18500),
        );
        motes.forEach((mote, i) => {
          let first = true;
          motion.repeat(mote, () => {
            const drift = between(15, 35),
              angle = between(0, 360),
              x = between(-20, 20),
              y = between(-30, 30),
              at = (part) =>
                'translate(' +
                (x + drift * part) +
                'px,' +
                (y - drift * 0.7 * part + 12 * Math.sin(2 * Math.PI * part)) +
                'px) rotate(' +
                angle +
                'deg)';
            const duration = between(14000, 24000) / (i >= 5 ? 1.5 : 1),
              delay = first ? (-duration * i) / homes.length : between(0, 2500);
            first = false;
            return {
              frames: [
                { transform: at(0), opacity: 0 },
                { transform: at(0.25), opacity: 0.55 },
                { transform: at(0.5), opacity: 0.9, offset: 0.5 },
                { transform: at(0.75), opacity: 0.55 },
                { transform: at(1), opacity: 0 },
              ],
              options: { duration, delay },
            };
          });
        });
        let first = true;
        motion.repeat(sheen, () => {
          const delay = first ? 3500 : between(4500, 11500);
          first = false;
          return {
            frames: [
              { transform: 'translateY(-110%)', opacity: 0 },
              { opacity: 0.16, offset: 0.3 },
              { opacity: 0.16, offset: 0.7 },
              { transform: 'translateY(175%)', opacity: 0 },
            ],
            options: { duration: 4500, delay, easing: 'ease-in-out' },
          };
        });
      },
    };
  });
}

export const sceneBuilders = {
  'rain-cafe': rainCafe,
  'morning-coast': morningCoast,
  'sunset-train': sunsetTrain,
  'firefly-camp': fireflyCamp,
  'analog-archive': analogArchive,
};
