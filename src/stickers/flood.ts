// Connected colour selection shared with the sticker studio, independent of raster size.
export function flood(
  { width: w, height: h, data }: ImageData,
  tolerance: number,
  seed?: [number, number],
  corners?: number[][],
) {
  const queue = new Int32Array(w * h),
    seen = new Uint8Array(w * h);
  let head = 0,
    tail = 0;
  const index = (x: number, y: number) =>
    Math.min(w - 1, Math.max(0, Math.floor(x))) + w * Math.min(h - 1, Math.max(0, Math.floor(y)));
  const sources = seed
    ? [index((seed[0] * w) / 100, (seed[1] * h) / 100)]
    : (
        corners || [
          [0, 0],
          [w - 1, 0],
          [0, h - 1],
          [w - 1, h - 1],
        ]
      ).map(([x, y]) => index(x, y));
  const colors = sources
    .filter((i) => data[4 * i + 3] > 40)
    .map((i) => data.slice(i * 4, i * 4 + 3));
  function add(i: number) {
    if (i < 0 || i >= w * h || seen[i]) return;
    seen[i] = 1;
    const j = i * 4;
    if (
      data[j + 3] >= 20 &&
      !colors.some(
        (c) =>
          (data[j] - c[0]) ** 2 + (data[j + 1] - c[1]) ** 2 + (data[j + 2] - c[2]) ** 2 <=
          tolerance ** 2,
      )
    )
      return;
    data[j + 3] = 0;
    queue[tail++] = i;
  }
  if (seed) add(sources[0]);
  else {
    for (let i = 0; i < w; i++) {
      add(i);
      add((h - 1) * w + i);
    }
    for (let i = 0; i < h; i++) {
      add(i * w);
      add(i * w + w - 1);
    }
  }
  while (head < tail) {
    const i = queue[head++];
    if (i % w) add(i - 1);
    if (i % w < w - 1) add(i + 1);
    add(i - w);
    add(i + w);
  }
}
