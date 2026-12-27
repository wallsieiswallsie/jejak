import { inbox } from '../app/signal.ts';
import { library, mergePhotos } from '../model/library.js';
import { session } from '../model/session.ts';
import { unsorted } from '../photos/archive.ts';
import { render } from '../ui/render.ts';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Pages {
  next(): Promise<unknown[] | null>;
}
let retry: (() => void) | null = null;
export const retryPaging = () => retry?.();

// Arsip dapat dipakai sejak halaman pertama. Sisa metadata menyusul tanpa membaca gambar.
export function photoPaging(store: () => Pages) {
  let running: Promise<void> | null = null;

  async function next() {
    for (let n = 1; ; n++) {
      try {
        return await store().next();
      } catch (error) {
        if (n >= 3 || (error as { status?: number }).status === 401) throw error;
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
      if (session.view === 'journal') inbox.publish(unsorted());
      else render();
    }
  }

  const complete = () => (library.complete ? Promise.resolve() : (running ??= run()));
  const start = () => void complete().catch(() => {});
  retry = start;
  window.addEventListener('online', start);
  return { complete, start };
}
