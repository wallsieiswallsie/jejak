import { earthRadius, globeRadius } from './geo.js';
import { landRings } from './land-rings.js';
import { resizeCanvas } from './plan.js';
import { drawStreets, streetColors, streetsCover } from './streets.js';

// Latar di bawah garis, pin dan kartu. Kanvas ini terpisah dari anotasi, jadi peta daring dapat
// menggantikannya tanpa menyentuh garis perjalanan.
const colors = { sea: '#c4dee6', land: streetColors.land, shore: '#93aebb' };

export const resolutionOf = (plane, lat) =>
  (earthRadius * 1000 * Math.cos((lat * Math.PI) / 180)) / plane.k;

// Jalan luring mulai terbaca di bawah resolusi ini. Di atasnya potongan kota hanya beberapa piksel.
export const streetResolution = 45;

export function streetState(view, frame, resolution) {
  if (resolution > streetResolution) return 'jauh';
  const reach = ((Math.min(frame.width, frame.height) / 2) * resolution) / 111000;
  if (streetsCover(view.lat, view.lon, -reach * 0.4)) return 'penuh';
  return streetsCover(view.lat, view.lon, reach) ? 'tepi' : 'luar';
}

export function createBase(canvas) {
  const ctx = canvas.getContext('2d');
  let last = '';

  function drawLand(view, frame, plane, resolution) {
    const { width, height } = frame;
    ctx.fillStyle = colors.land;
    ctx.fillRect(0, 0, width, height);
    // Garis pantai 1:10m masih bermakna sampai beberapa puluh kilometer.
    const mapped = Math.min(1, Math.max(0, (resolution - 33) / 44));
    if (!mapped) return;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * mapped;
    ctx.fillStyle = colors.sea;
    ctx.fillRect(0, 0, width, height);
    const reach = ((resolution / 1000 / 111) * Math.hypot(width, height)) / 1.4 + 0.5;
    const lonReach = reach / Math.max(0.09, Math.cos((view.lat * Math.PI) / 180));
    ctx.beginPath();
    for (const { points, box, size } of landRings()) {
      if (box[0] > view.lat + reach || box[2] < view.lat - reach) continue;
      const middle = (box[1] + box[3]) / 2;
      const gap = Math.abs(((((view.lon - middle + 180) % 360) + 360) % 360) - 180);
      if (gap > (box[3] - box[1]) / 2 + lonReach) continue;
      if ((size * 111000) / resolution < 2) continue;
      for (let i = 0; i < points.length; i += 2) {
        const p = plane.project(points[i], points[i + 1]);
        if (i) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      }
      ctx.closePath();
    }
    ctx.fillStyle = colors.land;
    ctx.fill('evenodd');
    ctx.strokeStyle = colors.shore;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  // Bumi dua dimensi untuk perangkat tanpa WebGL 2: proyeksi sama, data daratan sama.
  function drawFlatGlobe(view, frame, projection) {
    const r = globeRadius(view, frame);
    const { x, y } = frame;
    const shade = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
    shade.addColorStop(0, '#6da3ab');
    shade.addColorStop(0.65, '#2f6b83');
    shade.addColorStop(1, '#1d4660');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.clip();
    ctx.beginPath();
    const detail = r / 400;
    for (const { points, size } of landRings()) {
      if (size * detail < 0.5) continue;
      const step = Math.max(1, Math.round(Math.min(points.length / 40, 5 / detail)));
      let any = false;
      const path = [];
      for (let i = 0; i < points.length; i += 2 * step) {
        const p = projection.project(points[i], points[i + 1], 1);
        if (p.visible) any = true;
        else {
          // Titik di balik cakrawala ditarik ke tepi piringan supaya poligon tetap tertutup.
          const d = Math.hypot(p.x - x, p.y - y) || 1;
          p.x = x + ((p.x - x) / d) * r * 1.02;
          p.y = y + ((p.y - y) / d) * r * 1.02;
        }
        path.push(p);
      }
      if (!any) continue;
      path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
    }
    ctx.fillStyle = '#8fa65c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 236, 210, 0.75)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  return {
    // `plane` null berarti hanya bumi 2D yang mungkin perlu digambar.
    draw(view, frame, { plane, globe, alpha, flat }) {
      const key = [
        view.lat,
        view.lon,
        view.span,
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        alpha,
        !!flat && alpha < 1,
        devicePixelRatio,
      ].join();
      if (key === last) return;
      last = key;
      const ratio = resizeCanvas(canvas, frame);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, frame.width, frame.height);
      if (flat && alpha < 1) drawFlatGlobe(view, frame, globe);
      if (!alpha) return;
      const resolution = resolutionOf(plane, view.lat);
      ctx.globalAlpha = alpha;
      drawLand(view, frame, plane, resolution);
      if (resolution < streetResolution) drawStreets(ctx, plane, frame, resolution, ratio);
      ctx.globalAlpha = 1;
    },
    dispose() {
      canvas.width = canvas.height = 1;
    },
  };
}
