import { closeDialog, showDialog } from '../../app/dialogs.ts';
import { estimateKey } from '../route.js';
import { requestRoute } from './config.js';
import { routeView } from './views.ts';

export const maxPairs = 10;
let running = null;
let version = 0;

// Satu permintaan per pasangan, berurutan, dan hanya sesudah pengguna menekan tombol kirim.
// Permintaan baru membatalkan yang lama supaya balasan terlambat tidak menimpa hasil terbaru.
export async function estimateRoutes(pairs, mode, { request = requestRoute, progress } = {}) {
  running?.abort();
  const mine = (running = new AbortController());
  const found = new Map();
  let failed = 0;
  for (const [i, { from, to }] of pairs.slice(0, maxPairs).entries()) {
    progress?.(i + 1);
    try {
      found.set(estimateKey(from, to), await request({ from, to, mode }, mine.signal));
    } catch (error) {
      if (mine.signal.aborted) return null;
      failed++;
      if (error.message === 'batas') break;
    }
    if (mine.signal.aborted) return null;
  }
  running = null;
  return { found, failed };
}

export function askRoutes(pairs, done) {
  const unique = [...new Map(pairs.map((p) => [estimateKey(p.from, p.to), p])).values()];
  const count = unique.length;
  async function send(mode) {
    routeView.patch({ busy: true });
    const result = await estimateRoutes(unique, mode, {
      progress: (n) => routeView.patch({ status: `Meminta rute ${n} dari ${count}…` }),
    });
    if (!result) return;
    if (!result.found.size)
      return routeView.patch({
        busy: false,
        status: 'Rute tidak dapat diperkirakan. Coba lagi atau pilih moda lain.',
      });
    closeDialog('routeConsent');
    done(result);
  }
  routeView.publish({
    version: ++version,
    count,
    max: maxPairs,
    status: '',
    busy: false,
    send,
    cancel: () => running?.abort(),
  });
  showDialog('routeConsent');
}
