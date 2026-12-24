import { estimateKey } from '../route.js';
import { requestRoute } from './config.js';

export const maxPairs = 10;
const modes = {
  DRIVE: 'Mobil',
  TWO_WHEELER: 'Sepeda motor',
  WALK: 'Jalan kaki',
  BICYCLE: 'Sepeda',
};
let running = null;

// Satu permintaan per pasangan, berurutan, dan hanya sesudah pengguna menekan tombol kirim.
// Permintaan baru membatalkan yang lama supaya balasan terlambat tidak menimpa hasil terbaru.
export async function estimateRoutes(pairs, mode, { request = requestRoute, progress } = {}) {
  running?.abort();
  const mine = (running = new AbortController());
  const found = new Map();
  let failed = 0;
  for (const [i, { from, to }] of pairs.slice(0, maxPairs).entries()) {
    progress?.(i + 1);
    try {
      found.set(estimateKey(from, to), await request({ from, to, mode }, mine.signal));
    } catch (error) {
      if (mine.signal.aborted) return null;
      failed++;
      if (error.message === 'batas') break;
    }
    if (mine.signal.aborted) return null;
  }
  running = null;
  return { found, failed };
}

export function askRoutes(pairs, done) {
  const unique = [...new Map(pairs.map((p) => [estimateKey(p.from, p.to), p])).values()];
  let dialog = document.getElementById('routeConsent');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'routeConsent';
    dialog.className = 'earth-dialog';
    dialog.setAttribute('aria-labelledby', 'routeConsentTitle');
    document.body.append(dialog);
    dialog.addEventListener('close', () => running?.abort());
  }
  const over = unique.length > maxPairs;
  dialog.innerHTML = `<div class="modalhead"><h2 id="routeConsentTitle">Perkirakan rute lewat jalan</h2>
      <button type="button" class="icon-btn" value="tutup" aria-label="Tutup">×</button></div>
    ${
      !unique.length
        ? '<p>Tidak ada pasangan kunjungan yang bisa diperkirakan pada periode ini. Lintasan yang sudah terekam tidak diganti.</p>'
        : over
          ? `<p>Periode ini berisi ${unique.length} pasangan tempat. Paling banyak ${maxPairs} pasangan sekali jalan, jadi pilih periode yang lebih pendek dulu.</p>`
          : `<p>Koordinat ${unique.length} pasangan tempat akan dikirim ke Google Routes lewat server JEJAK. Nama tempat, waktu, foto dan catatan tidak ikut dikirim.</p>
    <p>Hasilnya perkiraan jalan yang mungkin, bukan bukti jalan yang pernah kamu lalui. Garis ini hanya tampil di atas peta Google dan tidak disimpan ke arsip.</p>
    <label class="field">Moda<select id="routeMode">${Object.entries(modes)
      .map(([id, name]) => `<option value="${id}">${name}</option>`)
      .join('')}</select></label>`
    }
    <p id="routeStatus" class="earth-hint" role="status"></p>
    <div class="dialog-actions"><button type="button" class="btn outlined" value="tutup">Batal</button>${
      unique.length && !over
        ? '<button type="button" class="btn green" value="kirim">Kirim dan perkirakan</button>'
        : ''
    }</div>`;
  dialog.onclick = async (ev) => {
    const button = ev.target.closest('button');
    if (button?.value === 'tutup') dialog.close();
    if (button?.value !== 'kirim') return;
    button.disabled = true;
    const status = dialog.querySelector('#routeStatus');
    const result = await estimateRoutes(unique, dialog.querySelector('#routeMode').value, {
      progress: (n) => (status.textContent = `Meminta rute ${n} dari ${unique.length}…`),
    });
    if (!result) return;
    if (!result.found.size) {
      button.disabled = false;
      status.textContent = 'Rute tidak dapat diperkirakan. Coba lagi atau pilih moda lain.';
      return;
    }
    dialog.close();
    done(result);
  };
  dialog.showModal();
}
