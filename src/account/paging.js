import { library, mergePhotos } from '../model/library.js';
import { session } from '../model/session.js';
import { byId } from '../shared/helpers.js';
import { render } from '../ui/render.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Arsip dapat dipakai sejak halaman pertama. Sisa metadata menyusul tanpa membaca gambar.
export function photoPaging(store) {
  let running = null;

  async function next() {
    for (let n = 1; ; n++) {
      try {
        return await store().next();
      } catch (error) {
        if (n >= 3 || error.status === 401) throw error;
        await wait(500 * 2 ** n);
      }
    }
  }

  async function run() {
    let drawn = performance.now();
    library.failed = false;
    try {
      for (let rows; (rows = await next());) {
        mergePhotos(rows);
        if (session.view === 'journal' || library.complete || performance.now() - drawn < 1500)
          continue;
        drawn = performance.now();
        render();
      }
    } catch (error) {
      library.failed = true;
      throw error;
    } finally {
      running = null;
      // Penyunting teks atau dialog yang terbuka tidak diganggu oleh gambar ulang jurnal.
      if (session.view === 'journal') byId('inboxCount').textContent = inboxCount();
      else render();
    }
  }
  const inboxCount = () =>
    session.state.photos.filter((p) => !p.album && !p.isDemo).length +
    (library.complete ? '' : '+');

  const complete = () => (library.complete ? Promise.resolve() : (running ??= run()));
  const start = () => complete().catch(() => {});
  byId('archiveLoadRetry').onclick = start;
  window.addEventListener('online', start);
  return { complete, start };
}
