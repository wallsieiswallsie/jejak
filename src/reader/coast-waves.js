// Scale: one photograph pixel (2560 wide plane) is about 1.8 cm of a small tropical beach.
// Shore frame: x runs from the sea to the land, y runs along the waterline. Zero is mean sea level.
export const shoreFrame = {
  origin: [404, 0],
  landward: [0.915, 0.4035],
  sea: -560,
  land: 184,
  top: -128,
  length: 1312,
};

// Art direction. Pixels and seconds, see docs/tema-mode-baca.md.
export const coastWeather = {
  gravity: 540,
  // Seconds between two arrivals, inside a set and between sets.
  interval: [5.2, 7.6],
  lull: [8.2, 10],
  // Crest height offshore and how much each wave departs from it.
  height: 6.6,
  variation: 0.27,
  // Radians away from straight towards the beach.
  spread: 0.14,
  // Seconds from trough to trough for the main swell.
  width: [2.3, 3.1],
  gust: [6, 18],
  wind: 1,
  // Seconds until sand looks dry again.
  drying: 17,
};

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// omega² = g k tanh(k h). Short waves are slowed by capillary-free finite depth only.
export const dispersion = (k, depth, gravity) => Math.sqrt(gravity * k * Math.tanh(k * depth));

export const waveSlots = 4;

// Irregular arrivals. Sets of three to five waves grow and fade, then the sea rests.
export function createSwell(weather, random) {
  const between = ([from, to]) => from + (to - from) * random();
  const waves = [];
  let left = 0,
    count = 0,
    next = 0.4;

  function schedule() {
    if (!left) {
      count = left = 3 + Math.floor(random() * 3);
    }
    // The middle of a set is the strongest.
    const place = (count - left + 0.5) / count,
      strength = 0.8 + 0.3 * Math.sin(Math.PI * place) + weather.variation * (random() * 2 - 1);
    waves.push({
      at: next,
      height: weather.height * strength,
      width: between(weather.width),
      angle: weather.spread * (random() * 2 - 1),
      bend: random() * Math.PI * 2,
      reach: 360 + 420 * random(),
    });
    left--;
    next += between(left ? weather.interval : weather.lull);
  }

  return {
    // Writes the waves crossing the offshore boundary into two flat uniform arrays.
    fill(time, shape, bend) {
      while (waves.length && waves[0].at < time - 8) waves.shift();
      while (waves.length < waveSlots) schedule();
      for (let i = 0; i < waveSlots; i++) {
        const wave = waves[i];
        shape[i * 4] = wave.at + 1.6;
        shape[i * 4 + 1] = wave.height;
        shape[i * 4 + 2] = wave.width;
        shape[i * 4 + 3] = Math.sin(wave.angle);
        bend[i * 2] = wave.bend;
        bend[i * 2 + 1] = wave.reach;
      }
    },
  };
}

// One local gust at a time. It crosses the water and leaves it calm again.
export function createGusts(weather, random) {
  const between = ([from, to]) => from + (to - from) * random();
  let start = between([1, 5]),
    lane = random(),
    life = 7;
  return {
    fill(time, gust) {
      if (time > start + life) {
        start = time + between(weather.gust) - life * 0.5;
        lane = random();
        life = between([5.5, 8.5]);
      }
      const t = (time - start) / life;
      gust[0] = -180 + 760 * t;
      gust[1] = -260 + 760 * lane + 620 * t;
      gust[2] = t > 0 && t < 1 ? Math.sin(Math.PI * t) ** 2 * weather.wind : 0;
    },
  };
}

// Directional spectrum of the short waves that ride on the swell: chop, ripples, capillaries.
// Packed as [kx, ky, omega, phase] and [height, wind share]. Directions fan around the wind.
export function rippleSpectrum(weather, random, count = 22) {
  const waves = new Float32Array(count * 4),
    sizes = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1),
      length = 150 * (15 / 150) ** t * (0.88 + 0.24 * random()),
      k = (Math.PI * 2) / length,
      // Longer chop keeps to the wind. Short ripples cross each other.
      turn = 0.5 + (random() * 2 - 1) * (1.5 + 0.6 * t) + (i % 3 === 2 ? Math.PI * 0.8 : 0);
    waves[i * 4] = k * Math.cos(turn);
    waves[i * 4 + 1] = k * Math.sin(turn);
    waves[i * 4 + 2] = dispersion(k, 22, weather.gravity);
    waves[i * 4 + 3] = random() * Math.PI * 2;
    sizes[i * 2] = 0.021 / k / (1 + 2.2 * t);
    sizes[i * 2 + 1] = t * t;
  }
  return { waves, sizes, count };
}
