import { setTimeout as wait } from 'node:timers/promises';
import { problem, transient } from './errors.js';

// Backoff eksponensial dengan jitter penuh. Retry-After dari provider menjadi batas bawah.
export async function retry(
  work,
  { attempts = 4, base = 300, limit = 8000, when = transient } = {},
) {
  for (let n = 1; ; n++) {
    try {
      return await work(n);
    } catch (error) {
      if (n >= attempts || !when(error)) throw error;
      const backoff = Math.random() * Math.min(limit, base * 2 ** n);
      await wait(Math.min(limit, Math.max(backoff, (error.retryAfter ?? 0) * 1000)));
    }
  }
}

// Membatasi transfer bersamaan sehingga memori tidak tumbuh mengikuti jumlah permintaan.
export function limiter(max, waiting = max * 25) {
  let active = 0;
  const queue = [];
  return async function run(work) {
    if (active >= max) {
      if (queue.length >= waiting) throw problem('PROVIDER_LIMIT');
      await new Promise((resolve) => queue.push(resolve));
    } else active++;
    try {
      return await work();
    } finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}
