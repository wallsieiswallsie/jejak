// Bentuk dan sebaran vegetasi orisinal. Seed tetap membuat bumi yang sama setiap kali dibuka.
import { BufferAttribute, IcosahedronGeometry } from '../../vendor/three.js';

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// R helai rumput, G rumpun, B variasi luas. Semua kanal bersambung di keempat sisi.
export function noisePixels(size = 256) {
  const next = random(20261223);
  const data = new Uint8Array(size * size * 4);
  function layer(cells) {
    const grid = Float32Array.from({ length: cells * cells }, next);
    return (x, y) => {
      const u = (x / size) * cells,
        v = (y / size) * cells;
      const i = Math.floor(u),
        j = Math.floor(v);
      const s = (u - i) ** 2 * (3 - 2 * (u - i)),
        t = (v - j) ** 2 * (3 - 2 * (v - j));
      const at = (a, b) => grid[(b % cells) * cells + (a % cells)];
      return (
        (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) +
        (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t
      );
    };
  }
  const fine = layer(128),
    blade = layer(64),
    clump = layer(28),
    tuft = layer(13),
    wide = layer(6),
    patch = layer(17);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = 255 * (fine(x, y) * 0.55 + blade(x, y) * 0.45);
      data[i + 1] = 255 * (clump(x, y) * 0.55 + tuft(x, y) * 0.45);
      data[i + 2] = 255 * (wide(x, y) * 0.5 + patch(x, y) * 0.5);
      data[i + 3] = 255;
    }
  return data;
}

// Tajuk: beberapa gumpalan dalam satu mesh. Hutan boreal memakai kerucut bertingkat.
export function crown(conifer) {
  const next = random(conifer ? 91 : 37);
  const blobs = conifer
    ? [
        [0, 0.35, 0, 0.62, 0.42],
        [0, 0.85, 0, 0.46, 0.42],
        [0, 1.32, 0, 0.28, 0.46],
      ]
    : [
        [0, 0.52, 0, 0.72, 0.62],
        [0.55, 0.34, 0.2, 0.5, 0.44],
        [-0.42, 0.36, 0.42, 0.52, 0.46],
        [-0.1, 0.32, -0.58, 0.5, 0.42],
      ];
  const positions = [],
    normals = [];
  blobs.forEach(([x, y, z, r, h], n) => {
    const g = new IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const push = new Map();
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i)];
      const key = v.map((c) => c.toFixed(3)).join();
      if (!push.has(key)) push.set(key, 0.8 + next() * 0.42);
      const k = push.get(key);
      const taper = conifer ? 1 - 0.55 * Math.max(0, v[1]) : 1;
      positions.push(x + v[0] * r * k * taper, y + v[1] * h * k, z + v[2] * r * k * taper);
      normals.push(v[0], v[1] * 1.15 + 0.12, v[2]);
    }
    g.dispose();
  });
  return {
    position: new BufferAttribute(new Float32Array(positions), 3),
    normal: new BufferAttribute(new Float32Array(normals), 3),
  };
}

// sample(u, v) mengembalikan { forest, coast, height } dari peta yang sama dengan permukaan.
export function plant(count, sample, lift) {
  const next = random(4021);
  const kinds = [
    { spot: [], trait: [] },
    { spot: [], trait: [] },
  ];
  let placed = 0;
  for (let tries = 0; tries < count * 60 && placed < count; tries++) {
    const y = next() * 2 - 1;
    const lon = next() * 360 - 180;
    const lat = (Math.asin(y) * 180) / Math.PI;
    const s = sample((lon + 180) / 360, 0.5 - lat / 180);
    // Hutan rapat berkelompok, padang rumput hanya sesekali ditumbuhi.
    if (s.coast < 1.6 || next() > s.forest ** 1.7 * 0.92 + 0.006 * (s.forest > 0.1)) continue;
    const boreal = Math.abs(lat) > 47 + next() * 8;
    const c = Math.cos((lat * Math.PI) / 180);
    const o = (lon * Math.PI) / 180;
    const size =
      (boreal ? 0.0105 : 0.0125) * (0.62 + next() * 0.85) * Math.min(1, 0.55 + s.coast / 9);
    const kind = kinds[boreal ? 1 : 0];
    kind.spot.push(c * Math.cos(o), y, -c * Math.sin(o), lift(s.height));
    kind.trait.push(size, next() * 6.283, boreal ? 0.65 + next() * 0.35 : next() * 0.75, next());
    placed++;
  }
  return kinds.map(({ spot, trait }) => ({
    spot: new Float32Array(spot),
    trait: new Float32Array(trait),
    count: spot.length / 4,
  }));
}
