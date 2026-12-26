import { randomBytes } from 'node:crypto';

const style = `body{font:16px/1.6 system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;
background:#f7f4ec;color:#2f3a2f}main{max-width:26rem;padding:2rem;text-align:center}h1{font-size:1.25rem}`;

const callback = `
const text = document.querySelector('p');
const query = new URLSearchParams(location.search);
// Kode dan state segera hilang dari riwayat browser.
history.replaceState(null, '', location.pathname);
const channel = new BroadcastChannel('jejak-storage');
async function finish() {
  if (query.get('error')) return ['Koneksi dibatalkan. Tidak ada yang berubah.', 'OAUTH_DENIED'];
  const response = await fetch(location.pathname.replace(/callback$/, 'complete'), {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-jejak': 'account' },
    body: JSON.stringify({ code: query.get('code') ?? '', state: query.get('state') ?? '' }),
  });
  const body = await response.json();
  if (response.ok) return ['Google Drive terhubung. Jendela ini boleh ditutup.', null];
  return [body.error.message, body.error.code];
}
finish().catch(() => ['Server belum dapat dihubungi. Coba hubungkan lagi.', 'OFFLINE']).then(([message, code]) => {
  text.textContent = message;
  channel.postMessage({ type: 'drive', code, message });
  if (!code) setTimeout(() => window.close(), 1200);
});`;

const picker = `
const text = document.querySelector('p');
const channel = new BroadcastChannel('jejak-storage');
const done = (files) => { channel.postMessage({ type: 'picked', files }); window.close();
  text.textContent = 'Selesai. Jendela ini boleh ditutup.'; };
async function open() {
  const response = await fetch(location.pathname + '-token', { method: 'POST', headers: { 'x-jejak': 'account' } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error.message);
  const { token, key, appId } = body.data;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.onload = () => gapi.load('picker', { callback: resolve, onerror: reject });
    script.onerror = () => reject(new Error('Google Picker tidak dapat dimuat.'));
    document.head.append(script);
  });
  const view = new google.picker.DocsView(google.picker.ViewId.DOCS_IMAGES)
    .setMimeTypes('image/jpeg,image/png,image/webp');
  new google.picker.PickerBuilder().addView(view).setAppId(appId).setDeveloperKey(key).setOAuthToken(token)
    .enableFeature(google.picker.Feature.MULTISELECT_ENABLED).setMaxItems(50).setLocale('id').setOrigin(location.origin)
    .setCallback((data) => {
      if (data.action === google.picker.Action.PICKED) done(data.docs.map((doc) => ({ id: doc.id })));
      if (data.action === google.picker.Action.CANCEL) done([]);
    }).build().setVisible(true);
}
open().catch((error) => { text.textContent = error.message; });`;

function page(h, title, script, policy) {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${title}</title><style nonce="${nonce}">${style}</style>
<main><h1>${title}</h1><p role="status">Sebentar...</p></main>
<script nonce="${nonce}">${script}</script></html>`;
  return h
    .response(html)
    .type('text/html')
    .header('Referrer-Policy', 'no-referrer')
    .header('X-Content-Type-Options', 'nosniff')
    .header(
      'Content-Security-Policy',
      `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; ` +
        policy(nonce),
    );
}

export const callbackPage = (h) =>
  page(
    h,
    'Menghubungkan Google Drive',
    callback,
    (nonce) => `script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'`,
  );

// Skrip Google hanya dimuat di jendela ini. Halaman utama JEJAK tidak mengizinkan asal Google.
export const pickerPage = (h) =>
  page(
    h,
    'Memilih foto dari Google Drive',
    picker,
    (nonce) =>
      `script-src 'nonce-${nonce}' https://apis.google.com; style-src 'unsafe-inline'; ` +
      `connect-src 'self' https://*.googleapis.com; img-src https: data:; ` +
      `frame-src https://docs.google.com https://drive.google.com https://accounts.google.com`,
  );
