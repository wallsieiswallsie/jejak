import { clamp, wrapLon } from './geo.js';

// Semua input pengguna masuk lewat satu permukaan. host menyediakan camera, projection() dan lens().
export function bindGestures(surface, host) {
  const points = new Map();
  let travel = 0,
    last = null,
    pinch = null;
  const local = (ev) => {
    const box = surface.offsetParent.getBoundingClientRect();
    return { x: ev.clientX - box.left, y: ev.clientY - box.top };
  };

  function pan(dx, dy) {
    const { view } = host.camera;
    const scale = (host.scale() * Math.PI) / 180;
    const lon = -dx / scale / Math.max(0.2, Math.cos((view.lat * Math.PI) / 180));
    const lat = dy / scale;
    host.camera.set({ lat: view.lat + lat, lon: view.lon + lon });
    return { lat, lon };
  }
  // Zoom menuju titik di bawah kursor, bukan selalu ke tengah.
  function zoomAt(at, factor) {
    const { view } = host.camera;
    const before = host.projection().unproject(at.x, at.y);
    host.camera.set({ span: clamp(view.span * factor, host.limits().min, host.limits().max) });
    const after = before && host.projection().unproject(at.x, at.y);
    if (after)
      host.camera.set({
        lat: view.lat + clamp(before.lat - after.lat, -30, 30),
        lon: view.lon + clamp(wrapLon(before.lon - after.lon), -60, 60),
      });
  }

  const pair = () => {
    const [a, b] = [...points.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      d: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  };
  const handlers = {
    pointerdown(ev) {
      if (ev.button > 0) return;
      surface.setPointerCapture(ev.pointerId);
      points.set(ev.pointerId, local(ev));
      if (points.size === 1) travel = 0;
      if (points.size === 2) pinch = pair();
      last = null;
      host.grab();
    },
    pointermove(ev) {
      const from = points.get(ev.pointerId);
      if (!from) return;
      const to = local(ev);
      points.set(ev.pointerId, to);
      if (points.size === 1) {
        const dx = to.x - from.x,
          dy = to.y - from.y;
        travel += Math.hypot(dx, dy);
        if (travel > 4) {
          host.touched();
          const moved = pan(dx, dy);
          const dt = Math.max(0.008, (ev.timeStamp - (last?.at ?? ev.timeStamp - 16)) / 1000);
          last = { at: ev.timeStamp, lat: moved.lat / dt, lon: moved.lon / dt };
        }
      } else if (points.size === 2) {
        const next = pair();
        travel = 99;
        host.touched();
        pan(next.x - pinch.x, next.y - pinch.y);
        zoomAt(next, pinch.d / next.d);
        pinch = next;
      }
      host.changed();
    },
    pointerup(ev) {
      if (!points.delete(ev.pointerId)) return;
      if (points.size) return;
      if (travel <= 4) host.tap(host.shown().unproject(local(ev).x, local(ev).y));
      else if (last && ev.timeStamp - last.at < 60 && !host.reduced())
        host.camera.fling(clamp(last.lat, -120, 120), clamp(last.lon, -120, 120));
      host.changed();
    },
    pointercancel(ev) {
      points.delete(ev.pointerId);
    },
    wheel(ev) {
      ev.preventDefault();
      host.grab();
      host.touched();
      const lines = ev.deltaMode === 1 ? 18 : 1;
      zoomAt(local(ev), Math.exp(clamp(ev.deltaY * lines, -160, 160) * 0.0022));
      host.changed();
    },
    dblclick(ev) {
      const at = host.shown().unproject(local(ev).x, local(ev).y);
      host.touched();
      if (at)
        host.zoomTo({ ...at, span: Math.max(host.limits().min, host.camera.view.span * 0.42) });
    },
    keydown(ev) {
      const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
        ev.key
      ];
      if (step && !host.playing()) {
        host.grab();
        pan(step[0] * 60, step[1] * 60);
      } else if (['+', '=', '-'].includes(ev.key)) {
        host.grab();
        zoomAt(host.center(), ev.key === '-' ? 1.35 : 0.74);
      } else return;
      ev.preventDefault();
      host.touched();
      host.changed();
    },
  };
  for (const [name, fn] of Object.entries(handlers))
    surface.addEventListener(name, fn, name === 'wheel' ? { passive: false } : undefined);
  return () => {
    for (const [name, fn] of Object.entries(handlers)) surface.removeEventListener(name, fn);
    points.clear();
  };
}
