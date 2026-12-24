// Scenery is laid out on one photograph plane. Anchors, polygons and layers are fractions of it.
export function coverPlane(viewport, ratio, focus = 0.5) {
  const width = Math.max(viewport.width, viewport.height * ratio),
    height = width / ratio;
  return {
    left: (viewport.width - width) * focus,
    top: (viewport.height - height) / 2,
    width,
    height,
  };
}

export const onPlane = (plane, [x, y]) => ({
  x: plane.left + x * plane.width,
  y: plane.top + y * plane.height,
});

export const inside = (rect, { x, y }, margin = 0) =>
  x >= rect.left - margin &&
  x <= rect.right + margin &&
  y >= rect.top - margin &&
  y <= rect.bottom + margin;

export const inViewport = (viewport, point, margin = 0) =>
  inside({ left: 0, top: 0, right: viewport.width, bottom: viewport.height }, point, -margin);

export function inPolygon(polygon, [x, y]) {
  let within = false;
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon.at(i - 1);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  });
  return within;
}

export const mix = (a, b, t) => a + (b - a) * t;

// Picks a raindrop that starts and fades on the glass, clear of the book and controls.
export function dropRoute(
  polygon,
  plane,
  isClear,
  random = Math.random,
  { size: sizes = [6, 13], fall: falls = [35, 110] } = {},
) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const start = [random(), random()].map((part, axis) => {
      const values = polygon.map((point) => point[axis]);
      return mix(Math.min(...values), Math.max(...values), part);
    });
    const size = mix(...sizes, random()),
      fall = mix(...falls, random()),
      wide = size / plane.width,
      end = [start[0], start[1] + (fall + size * 1.5) / plane.height];
    const corners = [start, end].flatMap(([x, y]) => [
      [x - wide, y],
      [x + wide, y],
    ]);
    if (
      corners.every((point) => inPolygon(polygon, point)) &&
      isClear(onPlane(plane, start), size) &&
      isClear(onPlane(plane, end), size) &&
      [0.25, 0.5, 0.75].every((t) =>
        isClear(onPlane(plane, [start[0], mix(start[1], end[1], t)]), size),
      )
    )
      return { x: start[0] * plane.width, y: start[1] * plane.height, size, fall };
  }
  return null;
}

// A wandering curve that stays inside one free zone. Every sample is checked, not just the ends.
export function wanderRoute(zone, isClear, random = Math.random) {
  const steps = 14,
    pick = () => ({
      x: mix(zone.left, zone.right, random()),
      y: mix(zone.top, zone.bottom, random()),
    });
  for (let attempt = 0; attempt < 40; attempt++) {
    const from = pick(),
      reach = mix(60, 150, random()),
      turn = random() * Math.PI * 2,
      bend = {
        x: from.x + Math.cos(turn) * reach,
        y: from.y + Math.sin(turn) * reach,
      },
      to = {
        x: bend.x + Math.cos(turn + 1.4) * reach,
        y: bend.y + Math.sin(turn + 1.4) * reach,
      };
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return {
        x: mix(mix(from.x, bend.x, t), mix(bend.x, to.x, t), t),
        y: mix(mix(from.y, bend.y, t), mix(bend.y, to.y, t), t),
      };
    });
    if (points.every((point) => inside(zone, point) && isClear(point, 6))) return points;
  }
  return null;
}

// Two overlapping copies of a panorama. The visible part starts past the blended edge, so the
// first and last frame of the loop show the same picture.
export function panoramaLoop(width, overlap, speed) {
  const step = width - overlap;
  return { step, from: -overlap, to: -overlap - step, duration: (step / speed) * 1000 };
}
