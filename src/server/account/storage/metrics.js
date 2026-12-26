import { problemCode } from './errors.js';

// Hanya angka agregat. Tidak ada token, nama berkas, ID pengguna, koordinat atau URL.
export function createMetrics() {
  const counts = new Map();
  function add(name, ms) {
    const entry = counts.get(name) ?? { count: 0, totalMs: 0, maxMs: 0 };
    entry.count++;
    if (ms !== undefined) {
      entry.totalMs += ms;
      entry.maxMs = Math.max(entry.maxMs, ms);
    }
    counts.set(name, entry);
  }
  return {
    count: (...parts) => add(parts.join('.')),
    async time(provider, action, work) {
      const start = performance.now();
      try {
        const result = await work();
        add(provider + '.' + action + '.ok', performance.now() - start);
        return result;
      } catch (error) {
        const code = problemCode(error) ?? 'OTHER';
        add(provider + '.' + action + '.' + code, performance.now() - start);
        throw error;
      }
    },
    drain() {
      const rows = [...counts].map(([name, { count, totalMs, maxMs }]) => ({
        name,
        count,
        avgMs: Math.round(totalMs / count),
        maxMs: Math.round(maxMs),
      }));
      counts.clear();
      return rows;
    },
  };
}
