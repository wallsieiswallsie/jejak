import { angleBetween, clamp, distanceKm, pathBetween, spanLimits, wrapLon } from './geo.js';

const ease = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

// Satu pemegang kamera pada satu waktu: 'idle', 'user', 'flight' atau 'tour'.
export function createCamera(home) {
  const view = { ...home };
  let owner = 'idle',
    flight = null,
    spin = null;

  function set(next) {
    view.lat = clamp(next.lat ?? view.lat, -85, 85);
    view.lon = wrapLon(next.lon ?? view.lon);
    view.span = clamp(next.span ?? view.span, spanLimits.min, spanLimits.max);
  }
  return {
    view,
    set,
    get owner() {
      return owner;
    },
    get moving() {
      return !!flight || !!spin;
    },
    take(next) {
      if (next !== 'flight') flight?.done?.(false);
      flight = spin = null;
      owner = next;
    },
    fly(target, { seconds, reduced = false, then = 'user', done } = {}) {
      flight?.done?.(false);
      spin = null;
      const from = { ...view };
      const to = { lat: target.lat, lon: target.lon, span: target.span ?? view.span };
      if (reduced) {
        set(to);
        flight = null;
        owner = then;
        done?.(true);
        return;
      }
      const km = distanceKm(from, to);
      const zoom = Math.abs(Math.log(from.span / to.span));
      const peak = Math.max(from.span, to.span, Math.min(km * 1.5, 12000));
      owner = 'flight';
      flight = {
        t: 0,
        seconds: seconds ?? clamp(0.55 + zoom * 0.22 + Math.min(1.4, km / 5000), 0.55, 2.8),
        path: pathBetween(from, to),
        a: Math.log(from.span),
        b: Math.log(to.span),
        peak: Math.log(peak),
        then,
        done,
      };
    },
    // Lemparan setelah drag. Kecepatan dalam derajat per detik, meluruh dalam setengah detik.
    fling(lat, lon) {
      if (Math.hypot(lat, lon) > view.span / 2500) spin = { lat, lon };
    },
    step(dt) {
      if (flight) {
        const f = flight;
        f.t = Math.min(f.seconds, f.t + dt);
        const u = f.t / f.seconds,
          e = ease(u);
        const lift = Math.max(0, f.peak - (f.a + f.b) / 2) * Math.sin(Math.PI * u) ** 2;
        set({ ...f.path(e), span: Math.exp(f.a + (f.b - f.a) * e + lift) });
        if (u >= 1) {
          flight = null;
          owner = f.then;
          f.done?.(true);
        }
        return true;
      }
      if (spin) {
        set({ lat: view.lat + spin.lat * dt, lon: view.lon + spin.lon * dt });
        const k = Math.exp(-dt * 4.5);
        spin.lat *= k;
        spin.lon *= k;
        if (Math.hypot(spin.lat, spin.lon) < view.span / 9000) spin = null;
        return true;
      }
      return false;
    },
    near: (target) =>
      angleBetween(view, target) * 6371 < view.span * 0.002 &&
      Math.abs(Math.log(view.span / target.span)) < 0.01,
  };
}
