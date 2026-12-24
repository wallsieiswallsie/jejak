// Konfigurasi peta datang dari server saat berjalan, bukan dari build. Mode akun memakai API-nya.
const account = () => document.body.dataset.storage === 'account';
export const mapsPath = () => (account() ? '/api/v1/maps' : '/api/maps');

export async function readConfig() {
  const response = await fetch(mapsPath(), { cache: 'no-store', credentials: 'same-origin' });
  if (!response.ok) throw new Error('Konfigurasi peta tidak terbaca.');
  const body = await response.json();
  const { key = '', mapId = '', routes = false } = body.data ?? body;
  return { key, mapId, routes };
}

export async function requestRoute({ from, to, mode }, signal) {
  const spot = ({ lat, lon }) => ({ lat, lon });
  const response = await fetch(mapsPath() + '/route', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Jejak': account() ? 'account' : 'archive' },
    body: JSON.stringify({ from: spot(from), to: spot(to), mode }),
    signal,
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'batas' : 'gagal');
  const body = await response.json();
  return (body.data ?? body).points;
}
