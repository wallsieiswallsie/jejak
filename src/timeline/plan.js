import { earthRadius } from './geo.js';

const colors = {
  route: '#b4552f',
  link: '#5c6f5f',
  path: '#bed36b',
  estimate: '#6fbcf0',
  edge: '#33421f',
  softEdge: '#7b8c46',
  node: '#fff8df',
};

export function niceStep(value) {
  const base = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 5, 10].find((n) => n * base >= value) * base;
}
export const distanceText = (km) =>
  km < 1
    ? Math.round(km * 1000) + ' m'
    : km.toLocaleString('id-ID', { maximumFractionDigits: km < 10 ? 1 : 0 }) + ' km';

// `resolution` = meter per piksel CSS pada bidang yang benar-benar tampil.
export function scaleBar(resolution) {
  const km = niceStep((resolution / 1000) * 70);
  return { km, width: (km * 1000) / resolution, text: distanceText(km) };
}

export function resizeCanvas(canvas, frame) {
  const ratio = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(frame.width * ratio),
    h = Math.round(frame.height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return ratio;
}

// Bagian yang tampak dari sebuah garis. `skip` menjaga fase garis putus-putus tetap tertambat pada
// titik awal, dan bagian jauh di luar layar tidak pernah dikirim ke kanvas.
export function visibleRuns(points, project, frame, margin = 60) {
  const runs = [];
  let last = null,
    length = 0,
    run = null;
  for (const [lat, lon] of points) {
    const p = project(lat, lon);
    if (last && p.visible && last.visible) {
      const dx = p.x - last.x,
        dy = p.y - last.y;
      let a = 0,
        b = 1;
      for (const [from, d, size] of [
        [last.x, dx, frame.width],
        [last.y, dy, frame.height],
      ]) {
        const p0 = -margin - from,
          p1 = size + margin - from;
        if (!d) {
          if (p0 > 0 || p1 < 0) b = -1;
        } else {
          a = Math.max(a, Math.min(p0 / d, p1 / d));
          b = Math.min(b, Math.max(p0 / d, p1 / d));
        }
      }
      const step = Math.hypot(dx, dy);
      if (a <= b) {
        if (!run || a > 0) {
          run = { skip: length + step * a, points: [[last.x + dx * a, last.y + dy * a]] };
          runs.push(run);
        }
        run.points.push([last.x + dx * b, last.y + dy * b]);
        if (b < 1) run = null;
      } else run = null;
      length += step;
    } else run = null;
    last = p;
  }
  return runs;
}

export function createPlan(canvas) {
  const ctx = canvas.getContext('2d');

  function stroke(runs, dash, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    const period = dash.reduce((n, d) => n + d, 0);
    for (const run of runs) {
      ctx.lineDashOffset = period ? run.skip % period : 0;
      ctx.beginPath();
      run.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Tepi seluruh jalur digambar lebih dulu supaya persimpangan tidak memotong warna utamanya.
  function drawRoute(route, frame, project) {
    const { wide, calm, active, light } = route;
    const edge = light ? colors.softEdge : colors.edge;
    const list = [...route.done, ...(active ? [active] : [])].map((segment) => ({
      quiet: segment !== active && calm,
      loose: segment.loose,
      pieces: segment.pieces.map((piece) => ({
        kind: piece.kind,
        runs: visibleRuns(piece.points, project, frame),
      })),
    }));
    const pass = (quiet, extra, color) => {
      const width = (wide ? 6 : 4.5) - (quiet ? 1 : 0);
      for (const segment of list)
        if (segment.quiet === quiet)
          for (const { kind, runs } of segment.pieces)
            stroke(
              runs,
              kind === 'recorded'
                ? []
                : kind === 'estimate'
                  ? [width * 4, width * 1.6]
                  : segment.loose
                    ? [0.1, width * 2.4]
                    : [width * 1.9, width * 2.1],
              width + extra,
              kind === 'estimate' && !extra ? colors.estimate : color,
            );
    };
    for (const quiet of [true, false]) {
      ctx.globalAlpha = quiet ? 0.8 : 1;
      pass(quiet, 2.4, edge);
      pass(quiet, 0, colors.path);
    }
    ctx.globalAlpha = 1;
    if (active?.head) {
      const p = project(...active.head);
      if (p.visible) dot(p, wide ? 5 : 4, colors.node, colors.edge, 2);
    }
    if (route.pulse) {
      const { place, u } = route.pulse;
      const p = project(place.lat, place.lon);
      if (p.visible) {
        ctx.globalAlpha = (1 - u) * 0.7;
        ctx.strokeStyle = colors.node;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 11 + 16 * u, 0, 7);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  function dot(p, r, fill, ring, width) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ring;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  // Garis penunjuk: dari tepi titik ke sisi bingkai, dengan tepi gelap agar terbaca di latar terang.
  function drawLeaders(leaders, light) {
    for (const { from, to, alpha } of leaders) {
      ctx.globalAlpha = alpha;
      for (const [width, color] of [
        [light ? 4.5 : 4, light ? '#fffaf0' : 'rgba(51, 66, 31, 0.62)'],
        [1.8, light ? '#66753c' : '#fffaf0'],
      ]) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function line(points, project) {
    let open = false;
    for (const [lat, lon] of points) {
      const p = project(lat, lon);
      if (!p.visible) open = false;
      else if (open) ctx.lineTo(p.x, p.y);
      else {
        ctx.moveTo(p.x, p.y);
        open = true;
      }
    }
  }

  return {
    draw(view, frame, { project, tracks = [], links = [], route = null, leaders = [] }) {
      const ratio = resizeCanvas(canvas, frame);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, frame.width, frame.height);
      ctx.lineJoin = ctx.lineCap = 'round';
      if (links.length) {
        ctx.beginPath();
        for (const link of links) line(link, project);
        ctx.setLineDash([2, 8]);
        ctx.strokeStyle = 'rgba(250, 247, 236, 0.9)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = colors.link;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (tracks.length) {
        // Satu piksel layar cukup untuk satu sampel. Sisanya dilewati agar rekaman panjang ringan.
        const tolerance =
          (view.span / Math.min(frame.width, frame.height) / earthRadius) * (180 / Math.PI);
        ctx.beginPath();
        for (const track of tracks) {
          const kept = [];
          let last;
          for (const point of track) {
            if (
              last &&
              Math.abs(point[1] - last[1]) < tolerance &&
              Math.abs(point[2] - last[2]) < tolerance
            )
              continue;
            kept.push([point[1], point[2]]);
            last = point;
          }
          line(kept, project);
        }
        ctx.strokeStyle = 'rgba(255, 252, 243, 0.9)';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = colors.route;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (route) drawRoute(route, frame, project);
      drawLeaders(leaders, route?.light);
    },
    dispose() {
      canvas.width = canvas.height = 1;
    },
  };
}
