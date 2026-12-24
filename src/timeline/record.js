// Lokasi perangkat hanya dibaca sesudah tindakan pengguna. Tidak ada pemanggilan saat modul dimuat.
export const poorAccuracy = 100;

export function locationError(error) {
  if (error?.code === 1)
    return 'Izin lokasi ditolak. Izinkan lokasi untuk halaman ini di pengaturan browser, atau pilih titik secara manual.';
  if (error?.code === 3) return 'Lokasi terlalu lama ditemukan. Coba di tempat yang lebih terbuka.';
  if (error?.code === 2) return 'Perangkat belum dapat menentukan lokasi.';
  return 'Browser ini tidak menyediakan lokasi untuk halaman ini. Pilih titik secara manual.';
}

export function locate(geo = navigator.geolocation) {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(new Error(locationError()));
    geo.getCurrentPosition(
      ({ coords }) =>
        resolve({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy }),
      (error) => reject(new Error(locationError(error))),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

export function createRecorder(changed, geo = globalThis.navigator?.geolocation) {
  let watch = null;
  const state = {
    status: 'off', // off | on | paused
    parts: [],
    accuracy: null,
    ignored: 0,
    error: '',
    hidden: 0,
  };
  const last = () => state.parts.at(-1);
  function cut() {
    if (last()?.length) state.parts.push([]);
  }
  function release() {
    if (watch !== null) geo.clearWatch(watch);
    watch = null;
  }
  function listen() {
    cut();
    watch = geo.watchPosition(
      ({ coords, timestamp }) => {
        state.error = '';
        state.accuracy = coords.accuracy;
        const t = Math.round(timestamp);
        const previous = state.parts.findLast((p) => p.length)?.at(-1);
        if (coords.accuracy > poorAccuracy || (previous && t <= previous[0])) state.ignored++;
        else
          last().push([
            t,
            Number(coords.latitude.toFixed(6)),
            Number(coords.longitude.toFixed(6)),
            Math.round(coords.accuracy),
          ]);
        changed(state);
      },
      (error) => {
        state.error = locationError(error);
        if (error.code === 1) {
          release();
          state.status = 'paused';
        }
        changed(state);
      },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 },
    );
  }
  return {
    state,
    get watching() {
      return watch !== null;
    },
    start() {
      if (state.status === 'on') return;
      if (!geo) {
        state.error = locationError();
        return changed(state);
      }
      if (state.status === 'off')
        Object.assign(state, { parts: [[]], ignored: 0, hidden: 0, accuracy: null, error: '' });
      state.status = 'on';
      listen();
      changed(state);
    },
    pause() {
      if (state.status !== 'on') return;
      release();
      state.status = 'paused';
      changed(state);
    },
    // Browser dapat menahan lokasi saat tab tersembunyi. Potongan baru mencegah garis palsu.
    hide() {
      if (state.status !== 'on') return;
      state.hidden++;
      cut();
      changed(state);
    },
    stop() {
      release();
      state.status = 'off';
      const parts = state.parts.filter((p) => p.length);
      state.parts = [];
      changed(state);
      return parts;
    },
  };
}
