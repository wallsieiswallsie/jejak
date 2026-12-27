const parallel = 6;
const attempts = 3;
const temporary = (error) => !error.status || [429, 503, 423].includes(error.status);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Memuat gambar yang mendekati layar, menggabungkan permintaan sama, membatalkan yang tidak lagi
// dibutuhkan, dan menyimpan blob dengan batas byte. Satu loader hanya untuk satu akun dan sesi.
/**
 * @param {(...args: any[]) => Promise<any>} request
 * @param {{ limit?: number, onError?: (error: any, id: string) => void, direct?: (id: string) => unknown }} [options]
 */
export function mediaLoader(request, { limit = 96 * 1024 * 1024, onError, direct } = {}) {
  const cache = new Map(); // id ke { url, blob }, urutan Map adalah urutan pemakaian
  const jobs = new Map(); // id ke { promise, controller, images, pinned }
  const queue = [];
  let active = 0;
  let size = 0;
  let closed = false;
  let signed = !!direct;

  const shown = (id) => document.querySelector('img[data-media="' + id + '"]');

  function trim() {
    for (const [id, { url, blob }] of cache) {
      if (size <= limit) return;
      // URL yang masih dipakai elemen di halaman tidak boleh dicabut.
      if (shown(id)) continue;
      URL.revokeObjectURL(url);
      cache.delete(id);
      size -= blob.size;
    }
  }

  function keep(id, blob) {
    const entry = { url: URL.createObjectURL(blob), blob };
    cache.set(id, entry);
    size += blob.size;
    trim();
    return entry;
  }

  function touch(id) {
    const entry = cache.get(id);
    if (entry) {
      cache.delete(id);
      cache.set(id, entry);
    }
    return entry;
  }

  // Alamat sementara membaca langsung dari JEJAK Cloud. Bila CORS atau jaringannya gagal,
  // sisa sesi memakai proxy server supaya gambar tetap terbuka.
  async function download(id, signal) {
    if (signed && direct(id)) {
      const { url } = await request('media/' + id + '/url', 'POST', undefined, { signal });
      if (url) {
        try {
          const response = await fetch(url, {
            signal,
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            cache: 'no-store',
          });
          if (response.ok) return await response.blob();
        } catch (error) {
          if (signal.aborted) throw error;
        }
        signed = false;
      }
    }
    return request('media/' + id, 'GET', undefined, { signal });
  }

  async function fetchMedia(id, signal) {
    for (let n = 1; ; n++) {
      try {
        return await download(id, signal);
      } catch (error) {
        if (signal.aborted || n >= attempts || !temporary(error)) throw error;
        await wait(300 * 2 ** n * (0.5 + Math.random() / 2));
      }
    }
  }

  function pump() {
    while (active < parallel && queue.length) {
      queue.sort((a, b) => b.priority - a.priority);
      const job = queue.shift();
      if (job.controller.signal.aborted) continue;
      active++;
      fetchMedia(job.id, job.controller.signal)
        .then((blob) => {
          jobs.delete(job.id);
          if (closed) throw new DOMException('Ditutup', 'AbortError');
          job.resolve(keep(job.id, blob));
        })
        .catch((error) => {
          jobs.delete(job.id);
          job.reject(error);
        })
        .finally(() => {
          active--;
          pump();
        });
    }
  }

  function load(id, { image, priority = 1, pinned = false } = {}) {
    const entry = touch(id);
    if (entry) return Promise.resolve(entry);
    if (closed) return Promise.reject(new DOMException('Ditutup', 'AbortError'));
    let job = jobs.get(id);
    if (!job) {
      job = {
        id,
        images: new Set(),
        controller: new AbortController(),
        priority,
        ...Promise.withResolvers(),
      };
      job.promise.catch(() => {});
      jobs.set(id, job);
      queue.push(job);
      queueMicrotask(pump);
    }
    job.priority = Math.max(job.priority, priority);
    job.pinned ||= pinned;
    if (image) job.images.add(image);
    return job.promise;
  }

  function release(image) {
    const job = jobs.get(image.dataset.media);
    if (!job) return;
    job.images.delete(image);
    if (job.images.size || job.pinned) return;
    jobs.delete(job.id);
    job.controller.abort();
    job.reject(new DOMException('Tidak dibutuhkan', 'AbortError'));
  }

  function show(image) {
    const id = image.dataset.media;
    const ready = touch(id);
    if (ready) {
      image.dataset.state = 'ready';
      if (image.src !== ready.url) image.src = ready.url;
      return;
    }
    image.dataset.state = 'loading';
    load(id, { image, priority: 2 })
      .then(({ url }) => {
        if (image.dataset.media !== id) return;
        image.dataset.state = 'ready';
        image.src = url;
      })
      .catch((error) => {
        if (error.name === 'AbortError' && !error.status) return;
        image.dataset.state = 'failed';
        onError?.(error, id);
      });
  }

  const visible = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) {
          release(target);
          continue;
        }
        if (target.dataset.state !== 'ready') show(target);
        else visible.unobserve(target);
      }
    },
    { rootMargin: '300px' },
  );
  const images = (node) =>
    node.nodeType !== 1
      ? []
      : [
          ...(node.matches('img[data-media]') ? [node] : []),
          ...node.querySelectorAll('img[data-media]'),
        ];
  function added(image) {
    // Yang sudah ada di memori dipasang sebelum digambar, jadi render ulang editor tidak berkedip.
    if (cache.has(image.dataset.media)) show(image);
    else visible.observe(image);
  }
  const watcher = new MutationObserver((records) => {
    for (const { removedNodes } of records)
      for (const node of removedNodes)
        for (const image of images(node))
          if (!image.isConnected) {
            visible.unobserve(image);
            release(image);
          }
    for (const { addedNodes } of records)
      for (const node of addedNodes)
        for (const image of images(node)) if (image.isConnected) added(image);
  });

  return {
    start() {
      watcher.observe(document.body, { childList: true, subtree: true });
      images(document.body).forEach(added);
    },
    url: async (id) => (await load(id, { pinned: true, priority: 3 })).url,
    blob: async (id) => (await load(id, { pinned: true, priority: 3 })).blob,
    // Ekspor membaca berkas asli sekali jalan tanpa mengisi memori gambar layar.
    read: async (id, signal = new AbortController().signal) =>
      cache.get(id)?.blob ?? fetchMedia(id, signal),
    prefetch(ids) {
      for (const id of ids) if (!cache.has(id)) load(id, { pinned: true, priority: 0 });
    },
    forget(ids) {
      for (const id of ids) {
        const entry = cache.get(id);
        if (!entry) continue;
        cache.delete(id);
        size -= entry.blob.size;
        URL.revokeObjectURL(entry.url);
        document.querySelectorAll('img[data-media="' + id + '"]').forEach(show);
      }
    },
    retry() {
      document.querySelectorAll('img[data-state=failed]').forEach(show);
    },
    stats: () => ({ entries: cache.size, bytes: size, pending: jobs.size }),
    close() {
      closed = true;
      watcher.disconnect();
      visible.disconnect();
      for (const job of jobs.values()) job.controller.abort();
      for (const { url } of cache.values()) URL.revokeObjectURL(url);
      cache.clear();
      jobs.clear();
      size = 0;
    },
  };
}
