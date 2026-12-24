// Owns every animation of one scene, so pausing or leaving never depends on separate timers.
export function createMotion() {
  const active = new Set();
  let paused = false;

  function run(element, frames, options, done) {
    const animation = element.animate(frames, options);
    active.add(animation);
    animation.onfinish = () => {
      active.delete(animation);
      done?.();
    };
    if (paused) animation.pause();
    return animation;
  }

  // Each round asks for fresh values. Returning null ends the sequence until the next layout.
  function repeat(element, next) {
    const round = next();
    if (round) run(element, round.frames, round.options, () => repeat(element, next));
  }

  return {
    run,
    repeat,
    get size() {
      return active.size;
    },
    pause() {
      paused = true;
      for (const animation of active) animation.pause();
    },
    play() {
      paused = false;
      for (const animation of active) animation.play();
    },
    clear() {
      paused = false;
      for (const animation of active) {
        animation.onfinish = null;
        animation.cancel();
      }
      active.clear();
    },
  };
}
