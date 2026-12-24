import { clamp } from '../shared/helpers.js';

// Clearance covers the cover edge, the page lifting towards the viewer and the swaying stems.
const bookGap = 44;
const controlGap = 16;
const minWidth = 130;
const minHeight = 200;

// Free space beside the book, below the title and above the bottom edge.
export function gardenZones(viewport, book, header, { gap = bookGap, width = minWidth } = {}) {
  const top = header.bottom + controlGap,
    bottom = viewport.height - controlGap;
  const zone = (left, right) =>
    right - left >= width && bottom - top >= minHeight ? { left, right, top, bottom } : null;
  return {
    left: zone(0, book.left - gap),
    right: zone(book.right + gap, viewport.width),
  };
}

export const inZone = (zone, point, margin = 0) =>
  point.x >= zone.left + margin &&
  point.x <= zone.right - margin &&
  point.y >= zone.top + margin &&
  point.y <= zone.bottom - margin;

const mix = (a, b, t) => a + (b - a) * t;
const degrees = (dx, dy) => (Math.atan2(dy, dx) * 180) / Math.PI + 90;
const nearest = (angle, from) => angle - 360 * Math.round((angle - from) / 360);

function curve(from, bend, to, t) {
  return {
    x: mix(mix(from.x, bend.x, t), mix(bend.x, to.x, t), t),
    y: mix(mix(from.y, bend.y, t), mix(bend.y, to.y, t), t),
  };
}

// One short arc to a blossom, slowing down before landing. Angles assume a head-up image.
export function landingRoute(zone, perch, size, restAngle, random = Math.random) {
  const steps = 28,
    half = size / 2;
  const from = {
    x: -size,
    y: clamp(perch.y - mix(120, 220, random()), zone.top + half, zone.bottom - half),
  };
  const bend = {
    x: mix(from.x, zone.right, mix(0.65, 0.85, random())),
    y: clamp(from.y - mix(10, 60, random()), zone.top + half, zone.bottom - half),
  };
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const time = i / steps,
      calm = 1 - time,
      point = curve(from, bend, perch, 1 - Math.pow(calm, 1.9));
    return {
      x: Math.min(point.x, zone.right - half),
      y: clamp(
        point.y + Math.sin(time * 19) * 7 * calm,
        zone.top + half,
        Math.max(perch.y, zone.bottom - half),
      ),
      offset: time,
    };
  });
  let angle = 70;
  points.forEach((point, i) => {
    const next = points[Math.min(i + 1, steps)],
      dx = next.x - point.x,
      dy = next.y - point.y;
    if (dx || dy) angle = mix(angle, nearest(degrees(dx, dy), angle), 0.25);
    point.angle = mix(angle, nearest(restAngle, angle), Math.pow(point.offset, 4));
  });
  return points;
}

// Leaving is a separate, quicker arc towards the nearest edge instead of a rewound landing.
export function leavingRoute(zone, perch, size, restAngle, random = Math.random) {
  const steps = 20,
    half = size / 2;
  const to = {
    x: -size,
    y: clamp(perch.y - mix(150, 280, random()), zone.top + half, zone.bottom - half),
  };
  const bend = { x: perch.x, y: clamp(to.y - 20, zone.top + half, zone.bottom - half) };
  let angle = restAngle;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const time = i / steps,
      point = curve(perch, bend, to, Math.pow(time, 1.6)),
      ahead = curve(perch, bend, to, Math.pow(Math.min(1, time + 0.05), 1.6)),
      dx = ahead.x - point.x,
      dy = ahead.y - point.y;
    if (dx || dy) angle = mix(angle, nearest(degrees(dx, dy), angle), 0.3);
    return { ...point, angle, offset: time };
  });
}

// Stays near the foliage. Hover, short dart, hover, exit: abrupt moves and still pauses, unlike the butterfly.
export function dragonflyRoute(zone, viewportWidth, size, random = Math.random) {
  const half = size / 2 + 4;
  const x = (f) => mix(zone.left + half, zone.right - half, f),
    y = (f) => mix(zone.top + half, mix(zone.top, zone.bottom, 0.45), f);
  const outside = viewportWidth + size,
    first = { x: x(mix(0.35, 0.65, random())), y: y(mix(0.45, 0.9, random())) },
    second = { x: x(mix(0, 0.25, random())), y: y(mix(0.1, 0.4, random())) },
    entry = { x: outside, y: y(random()) },
    exit = { x: outside, y: y(mix(0, 0.5, random())) };
  const dart = 'cubic-bezier(.3,.05,.2,1)';
  const frames = [];
  let clock = 0,
    angle = -90;
  const add = (point, duration, easing) => {
    clock += duration;
    frames.push({ ...point, angle, at: clock, easing });
  };
  const turn = (from, to) => {
    angle = nearest(degrees(to.x - from.x, to.y - from.y), angle);
  };
  const hover = (point, duration) => {
    for (const lift of [-3, 2, 0]) {
      add({ x: point.x, y: point.y + lift }, duration / 3, 'ease-in-out');
    }
  };
  turn(entry, first);
  add(entry, 0, dart);
  add(first, 900, 'ease-in-out');
  hover(first, 2100);
  turn(first, second);
  add(first, 180, dart);
  add(second, 420, 'ease-in-out');
  hover(second, 2700);
  turn(second, exit);
  add(second, 220, 'cubic-bezier(.5,0,.8,.6)');
  add(exit, 800, 'linear');
  return {
    duration: clock,
    points: frames.map(({ at, ...point }) => ({ ...point, offset: at / clock })),
  };
}
