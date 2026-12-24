// Kunci browser dan ID peta memang untuk dikirim ke browser. Kunci Routes tidak pernah keluar dari Node.
export function mapsConfig(env = process.env) {
  const read = (name) => (env[name] ?? '').trim();
  return {
    browserKey: read('JEJAK_MAPS_BROWSER_KEY'),
    mapId: read('JEJAK_MAPS_MAP_ID'),
    routesKey: read('JEJAK_ROUTES_SERVER_KEY'),
  };
}

export const publicMaps = ({ browserKey, mapId, routesKey }) => ({
  key: browserKey,
  mapId: browserKey && mapId,
  routes: !!(browserKey && routesKey),
});

// Mengikuti panduan CSP ketat Maps JavaScript API. Dipakai hanya bila kunci peta diisi.
export function mapsPolicy(nonce) {
  const google = 'https://*.googleapis.com https://*.gstatic.com https://*.google.com';
  return [
    `script-src 'nonce-${nonce}' 'strict-dynamic' https: 'unsafe-eval' blob:`,
    'worker-src blob:',
    'frame-src https://*.google.com',
    `connect-src 'self' ${google} data: blob:`,
    `img-src 'self' ${google} https://*.googleusercontent.com data: blob:`,
  ].join('; ');
}

export const withNonce = (html, nonce) => html.replaceAll('<script>', `<script nonce="${nonce}">`);
