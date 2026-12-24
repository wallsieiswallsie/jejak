// Pemuat resmi Maps JavaScript API. Satu janji untuk satu halaman, dan hanya dipanggil sesudah
// pengguna mengizinkan peta daring.
const address = 'https://maps.googleapis.com/maps/api/js';
const callback = 'jejakMapsReady';
let pending = null;
let denied = false;
const listeners = new Set();

export function mapsUrl({ key, mapId = '' }) {
  const query = new URLSearchParams({
    key,
    v: 'quarterly',
    loading: 'async',
    callback,
    language: 'id',
    region: 'ID',
    auth_referrer_policy: 'origin',
  });
  if (mapId) query.set('map_ids', mapId);
  return address + '?' + query;
}

// Kunci ditolak, domain tidak diizinkan, penagihan mati atau kuota habis dilaporkan lewat kait ini.
export function onDenied(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const wasDenied = () => denied;

export function loadMaps(config, { timeout = 15000 } = {}) {
  if (denied) return Promise.reject(new Error('ditolak'));
  pending ??= start(config, timeout).catch((error) => {
    pending = null; // percobaan berikutnya memuat ulang skrip
    throw error;
  });
  return pending;
}

async function start(config, timeout) {
  window.gm_authFailure = () => {
    denied = true;
    for (const listener of listeners) listener();
  };
  if (!window.google?.maps?.importLibrary) {
    const script = document.createElement('script');
    try {
      await new Promise((resolve, reject) => {
        window[callback] = resolve;
        script.src = mapsUrl(config);
        script.async = true;
        // CSP server memakai nonce. Google meneruskan nonce yang sama ke skrip turunannya.
        script.nonce = document.querySelector('script[nonce]')?.nonce ?? '';
        script.onerror = () => reject(new Error('jaringan'));
        setTimeout(() => reject(new Error('waktu habis')), timeout);
        document.head.append(script);
      });
    } catch (error) {
      script.remove();
      throw error;
    } finally {
      window[callback] = () => {};
    }
  }
  return google.maps.importLibrary('maps');
}
