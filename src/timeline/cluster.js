// Pengelompokan sementara di layar, dihitung setelah penyaringan sisi belakang bumi.
export function clusterPins(points, radius = 46) {
  const cells = new Map();
  const clusters = [];
  const key = (x, y) => Math.floor(x / radius) + ':' + Math.floor(y / radius);
  for (const p of points) {
    let best,
      near = radius * radius;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const c of cells.get(key(p.x + dx * radius, p.y + dy * radius)) ?? []) {
          const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
          if (d < near) {
            near = d;
            best = c;
          }
        }
    if (best && !p.solo && !best.solo) best.items.push(p);
    else {
      const c = { x: p.x, y: p.y, solo: p.solo, items: [p] };
      clusters.push(c);
      const k = key(p.x, p.y);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(c);
    }
  }
  return clusters;
}
