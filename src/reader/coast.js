import { createCoastRenderer } from './coast-gl.js';
import { coastWeather } from './coast-waves.js';

const frameMs = 1000 / 30;
const pixelBudget = 480000;

export function waterSize(box, ratio, quality) {
  const width = box.width * 0.25,
    height = box.height * 0.9,
    scale = Math.min(ratio, 1.5, Math.sqrt(pixelBudget / (width * height))) * quality;
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
}

// The owning theme already watches visibility, media queries and viewport size.
export function createCoastWater(plane, images, stage) {
  let renderer = null,
    box,
    frame = null,
    previous = null,
    elapsed = 0,
    due = 0,
    quality = 1,
    sampleStart = 0,
    frames = 0,
    failed = false,
    shown = false;

  function pause() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = previous = null;
    due = frames = 0;
  }

  function release() {
    pause();
    plane.classList.remove('coast-active');
    renderer?.destroy();
    renderer = null;
    shown = false;
  }

  function fallback() {
    failed = true;
    release();
  }

  function draw() {
    renderer.draw(...waterSize(box, window.devicePixelRatio, quality), elapsed);
    if (shown) return;
    shown = true;
    plane.append(renderer.canvas);
    plane.classList.add('coast-active');
  }

  function tick(now) {
    // The still picture stays until the shaders have compiled in the background.
    if (!shown && !renderer.ready()) {
      frame = requestAnimationFrame(tick);
      return;
    }
    if (now + 0.5 >= due) {
      const turning = stage.classList.contains('turning');
      const interval = turning ? frameMs * 2 : frameMs;
      due = now - due > interval ? now + interval : due + interval;
      if (previous !== null) elapsed += Math.min(now - previous, 100) / 1000;
      previous = now;

      // Ignore page turns and resize stalls when estimating sustained throughput.
      if (turning) frames = 0;
      else if (++frames === 1) sampleStart = now;
      else if (now - sampleStart >= 2000) {
        const fps = ((frames - 1) * 1000) / (now - sampleStart);
        if (fps < 24) quality = Math.max(0.6, quality - 0.2);
        frames = 0;
      }
      try {
        draw();
      } catch {
        fallback();
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  }

  return {
    layout(next) {
      box = next;
      frames = 0;
      if (shown && frame !== null) {
        try {
          draw();
        } catch {
          fallback();
        }
      }
    },
    set(mode) {
      if (mode === 'still') return release();
      if (mode === 'paused') return pause();
      if (failed || frame !== null) return;
      try {
        renderer ??= createCoastRenderer(images, coastWeather, fallback);
        frame = requestAnimationFrame(tick);
      } catch {
        fallback();
      }
    },
    destroy: release,
  };
}
