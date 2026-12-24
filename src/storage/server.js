import { validateBackup } from '../model/core.js';
import { copyJourney } from '../model/journey.js';

// Gallery entries are flat, journey rows are never mutated. Keep a snapshot without cloning the image strings.
function gallerySnapshot(state) {
  return {
    ...Object.fromEntries(
      ['photos', 'albums', 'stickers'].map((key) => [
        key,
        (state[key] ?? []).map((row) => ({ ...row })),
      ]),
    ),
    ...copyJourney(state),
  };
}
function unchanged(rows, previous) {
  return (
    rows.length === previous.length &&
    rows.every((row, i) => {
      const old = previous[i];
      return (
        Object.keys(row).length === Object.keys(old).length &&
        Object.keys(row).every((k) => row[k] === old[k])
      );
    })
  );
}

export function serverStore() {
  let revision, gallery;
  async function request(method, body) {
    const response = await fetch('/api/archive', {
      method,
      mode: 'same-origin',
      redirect: 'error',
      headers: { 'X-Jejak': 'archive', 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      const error = new Error('Gagal mengakses arsip.');
      error.status = response.status;
      throw error;
    }
    return response.json();
  }
  return {
    async read() {
      const data = await request('GET');
      if (
        !Number.isSafeInteger(data.revision) ||
        data.revision < 0 ||
        (data.revision === 0 ? data.state !== null : !validateBackup(data.state))
      ) {
        throw new Error('Respons arsip tidak valid.');
      }
      revision = data.revision;
      gallery = data.state && gallerySnapshot(data.state);
      return data.state;
    },
    async write(state) {
      const next = gallerySnapshot(state);
      const body = { revision, state: { ...state } };
      if (gallery) {
        body.reuse = Object.keys(next).filter((key) => unchanged(next[key], gallery[key]));
        for (const key of body.reuse) delete body.state[key];
      }
      const data = await request('PUT', JSON.stringify(body));
      if (data.revision !== revision + 1) throw new Error('Revisi tidak valid.');
      revision = data.revision;
      gallery = next;
    },
  };
}
