import { webglAvailable } from '../globe/renderer.js';
import { readConfig } from './config.js';
import { forgetGoogleMap, openGoogleMap } from './google-map.js';
import { askRoutes } from './directions.js';
import { loadMaps, onDenied, wasDenied } from './loader.js';

const memory = 'jejak-peta';
const names = { lokal: 'Lokal', peta: 'Peta', satelit: 'Satelit' };
const titles = {
  lokal: 'Peta OpenStreetMap luring',
  peta: 'Peta Google',
  satelit: 'Satelit Google dengan label',
};

function remembered() {
  try {
    const value = localStorage.getItem(memory);
    return Object.hasOwn(names, value ?? '') ? value : null;
  } catch {
    return null;
  }
}
function remember(value) {
  try {
    localStorage.setItem(memory, value);
  } catch {
    // Penyimpanan diblokir: pilihan hanya berlaku sampai halaman ditutup.
  }
}

let choice = null; // null berarti pengguna belum pernah memilih
let config = null; // janji konfigurasi, dibaca sekali per halaman

function consent(then) {
  let dialog = document.getElementById('mapConsent');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'mapConsent';
    dialog.className = 'earth-dialog';
    dialog.setAttribute('aria-labelledby', 'mapConsentTitle');
    dialog.innerHTML = `<div class="modalhead"><h2 id="mapConsentTitle">Aktifkan peta Google?</h2>
        <button type="button" class="icon-btn" value="tutup" aria-label="Tutup">×</button></div>
      <p>Peta jalan akan dimuat dari Google. Google dapat mengetahui wilayah peta yang kamu lihat, alamat IP dan jenis browsermu.</p>
      <p>JEJAK tidak mengirim foto, catatan, nama tempat, tanggal atau isi jurnal. Pilihan ini diingat di browser ini dan dapat diubah kapan saja lewat tombol Lokal.</p>
      <p class="earth-hint"><a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Kebijakan Privasi Google</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener">Ketentuan Google Maps</a></p>
      <div class="dialog-actions"><button type="button" class="btn outlined" value="tutup">Tetap lokal</button><button type="button" class="btn green" value="ya">Aktifkan</button></div>`;
    document.body.append(dialog);
  }
  dialog.onclick = (ev) => {
    const { value } = ev.target.closest('button') ?? {};
    if (!value) return;
    dialog.close();
    if (value === 'ya') then();
  };
  dialog.showModal();
}

// Satu pengendali per panggung. host: { box, controls, changed }.
export function attachLayer(host) {
  let state = 'periksa'; // periksa | kosong | lokal | siap | memuat | tampil | gagal
  let settings = null,
    adapter = null,
    reason = '',
    alpha = 0,
    alive = true,
    attempt = 0,
    timer = 0,
    watch = 0;
  choice ??= remembered();
  const online = () => choice === 'peta' || choice === 'satelit';

  function set(next, why = '') {
    if (!alive) return;
    state = next;
    reason = why;
    draw();
    host.changed();
  }

  function draw() {
    const { controls } = host;
    if (state === 'periksa' || state === 'kosong') {
      controls.innerHTML =
        state === 'kosong' ? '<small>Peta daring belum diatur di server.</small>' : '';
      return;
    }
    const focused = controls.contains(document.activeElement)
      ? document.activeElement.dataset.layer
      : null;
    const active = online() ? choice : 'lokal';
    controls.innerHTML =
      `<div class="earth-layers" role="group" aria-label="Lapisan peta">${Object.entries(names)
        .map(
          ([id, name]) =>
            `<button type="button" data-layer="${id}" aria-pressed="${id === active}" title="${titles[id]}">${name}</button>`,
        )
        .join('')}</div>` +
      (state === 'memuat' ? '<small role="status">Memuat peta Google…</small>' : '') +
      (state === 'gagal'
        ? `<small role="alert">${reason}</small><button type="button" class="text-button" data-layer="ulang">Coba lagi</button>`
        : '');
    if (focused) controls.querySelector(`[data-layer="${focused}"]`)?.focus();
  }

  function close() {
    attempt++;
    clearTimeout(timer);
    clearInterval(watch);
    adapter?.close();
    adapter = null;
    alpha = 0;
    host.box.hidden = true;
  }

  function fail(why) {
    close();
    set('gagal', why);
  }
  const denied =
    'Google menolak permintaan peta. Periksa kunci, domain, penagihan atau kuota. Peta lokal dipakai.';

  async function open() {
    const mine = ++attempt;
    set('memuat');
    try {
      const library = await loadMaps(settings);
      if (!alive || mine !== attempt) return; // pengguna sudah pindah tampilan
      host.box.hidden = false;
      host.box.style.opacity = 0;
      const next = openGoogleMap(library, {
        parent: host.box,
        mapId: settings.mapId,
        webgl: webglAvailable(),
        changed: host.changed,
        ready() {
          if (mine !== attempt || state !== 'memuat') return;
          clearTimeout(timer);
          if (next.broken()) return fail(denied);
          set('tampil');
          // Dialog galat dapat muncul beberapa detik sesudah ubin pertama.
          let checks = 0;
          watch = setInterval(() => {
            if (next.broken()) fail(denied);
            else if (++checks > 20) clearInterval(watch);
          }, 500);
        },
      });
      adapter = next;
      adapter.setType(choice);
      timer = setTimeout(() => {
        if (mine === attempt && state === 'memuat')
          fail('Ubin peta tidak kunjung datang. Peta lokal dipakai.');
      }, 20000);
      host.changed();
    } catch {
      if (alive && mine === attempt)
        fail(
          wasDenied()
            ? denied
            : 'Peta Google tidak dapat dimuat. Periksa koneksi. Peta lokal dipakai.',
        );
    }
  }

  function choose(next) {
    if (next === 'ulang') {
      if (wasDenied()) return location.reload();
      forgetGoogleMap();
      return set('siap');
    }
    const go = () => {
      choice = next;
      remember(next);
      if (next === 'lokal') {
        close();
        set('lokal');
      } else if (adapter) {
        adapter.setType(next);
        draw();
        host.changed();
      } else set('siap');
    };
    if (next !== 'lokal' && !online()) consent(go);
    else go();
  }

  const click = (ev) => {
    const { layer } = ev.target.closest('[data-layer]')?.dataset ?? {};
    if (layer) choose(layer);
  };
  host.controls.addEventListener('click', click);
  const release = onDenied(() => {
    if (state === 'memuat' || state === 'tampil') fail(denied);
  });
  (config ??= readConfig()).then(
    (found) => {
      settings = found;
      set(!found.key ? 'kosong' : online() ? 'siap' : 'lokal');
    },
    () => {
      config = null;
      set('kosong');
    },
  );

  return {
    get state() {
      return state;
    },
    get shown() {
      return alpha;
    },
    // Rute penyedia hanya ditawarkan bila server mendukung dan peta Google sudah diizinkan.
    get routes() {
      return !!settings?.routes && online();
    },
    get dark() {
      return choice === 'satelit';
    },
    askRoutes: (pairs, done) => askRoutes(pairs, done),
    get ceiling() {
      return adapter?.ceiling ?? Infinity;
    },
    measure: (at) => adapter?.measure(at) ?? null,
    plane: (view) => (state === 'tampil' ? (adapter?.plane(view) ?? null) : null),
    // Dipanggil setiap frame yang digambar. `near` = skala sudah mendekati tampilan peta.
    sync(view, k, frame, { near, local, dt, still }) {
      if (state === 'siap' && near) open();
      if (!adapter) return;
      if (local > 0 || near) adapter.move(view, k, frame);
      const goal = state === 'tampil' ? 1 : 0;
      const next = still ? goal : Math.min(goal, alpha + dt * 4);
      if (next !== alpha) {
        alpha = next;
        host.changed();
      }
      const opacity = alpha * local;
      host.box.style.opacity = opacity.toFixed(3);
      host.box.style.visibility = opacity || state === 'memuat' ? '' : 'hidden';
    },
    detach() {
      alive = false;
      close();
      release();
      host.controls.removeEventListener('click', click);
      host.controls.replaceChildren();
    },
  };
}
