import { change, undo } from '../model/history.js';
import { session } from '../model/session.js';
import { journeyLimits } from '../model/journey.js';
import { byId, escapeHtml, uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';
import { putVisit } from './commands.js';
import { suggestPlaces } from './places.js';
import { createRecorder } from './record.js';
import { closeReview, openReview, reviewError } from './review.js';
import { detectStays } from './stays.js';
import { deviceZone, visitTime } from './time.js';

const recorder = createRecorder(drawBadge);
let draft = null;
let drawn = '';

function drawBadge(state) {
  const badge = byId('recordBadge');
  badge.hidden = state.status === 'off';
  if (badge.hidden) return;
  // Tombol dibangun hanya saat status berubah, supaya fokus tidak hilang di setiap sampel.
  if (drawn !== state.status) {
    drawn = state.status;
    badge.innerHTML = `${state.status === 'on' ? '<i aria-hidden="true"></i>' : ''}<span></span>
      <button type="button" class="btn outlined" data-record="${state.status === 'on' ? 'pause">Jeda' : 'resume">Lanjutkan'}</button>
      <button type="button" class="btn green" data-record="stop">Selesai</button>`;
  }
  const points = state.parts.reduce((n, p) => n + p.length, 0);
  badge.querySelector('span').textContent =
    (state.status === 'on' ? 'Merekam lokasi' : 'Rekaman dijeda') +
    ` · ${points} titik` +
    (state.accuracy === null ? '' : ` · akurasi ±${Math.round(state.accuracy)} m`) +
    (state.ignored ? ` · ${state.ignored} titik kurang akurat diabaikan` : '') +
    (state.hidden ? ` · ${state.hidden}× tab tersembunyi` : '') +
    (state.error ? ' · ' + state.error : '');
}

export function openRecorder() {
  if (recorder.state.status !== 'off') return notify('Perekaman sedang berjalan.');
  if (draft) return review();
  openReview({
    title: 'Rekam perjalanan',
    html: `<p>JEJAK membaca lokasi perangkat hanya sesudah kamu menekan Mulai, dan berhenti saat kamu menekan Selesai, keluar akun, atau menutup halaman.</p>
      <ul><li>Biarkan halaman ini terbuka. Browser biasanya menahan lokasi saat layar terkunci atau tab tersembunyi, dan bagian itu akan kosong.</li>
      <li>Titik disimpan sementara di tab ini. Menutup tab menghapus rekaman yang belum disimpan.</li>
      <li>Tidak ada titik yang dikirim ke layanan peta.</li></ul>`,
    actions: [
      { label: 'Batal', run: closeReview },
      {
        label: 'Mulai merekam',
        primary: true,
        run() {
          closeReview();
          recorder.start();
          if (recorder.state.status === 'off') notify(recorder.state.error);
        },
      },
    ],
  });
}

function finish() {
  const parts = recorder.stop();
  if (parts.reduce((n, p) => n + p.length, 0) < 2) {
    draft = null;
    return notify('Belum ada cukup titik lokasi untuk disimpan.');
  }
  draft = { parts, stays: detectStays(parts) };
  review();
}

function review() {
  const zone = deviceZone();
  const rows = draft.stays.map((stay, i) => {
    const near = suggestPlaces(session.state.places, stay);
    const time = visitTime(
      {
        precision: 'time',
        zone,
        start: new Date(stay.start).toISOString(),
        end: new Date(stay.end).toISOString(),
      },
      zone,
    );
    return `<li><label><input type="checkbox" name="keep${i}" /> <span>${time.date}, ${time.time} · ±${stay.accuracy} m</span></label>
      <label>Tempat <select name="place${i}"><option value="">Tempat baru</option>${near
        .map(
          (s) =>
            `<option value="${escapeHtml(s.place.id)}">${escapeHtml(s.place.name)} (${Math.round(s.meters)} m)</option>`,
        )
        .join('')}</select></label>
      <label>Nama <input type="text" name="name${i}" maxlength="120" placeholder="Nama tempat baru" /></label></li>`;
  });
  openReview({
    title: 'Tinjau rekaman',
    html: `<p>Singgah di bawah ini adalah dugaan dari titik lokasi. Centang yang benar. Tempat yang bersebelahan dapat tertukar, jadi periksa namanya.</p>
      ${rows.length ? `<ul class="review-list">${rows.join('')}</ul>` : '<p>Tidak ada singgah lebih dari lima menit. Lintasannya tetap dapat disimpan.</p>'}
      <ul class="review-list"><li><label><input type="checkbox" name="track" checked /> Simpan lintasan terekam. Bagian tanpa data tetap kosong.</label></li></ul>`,
    actions: [
      {
        label: 'Buang rekaman',
        run() {
          if (!confirm('Buang rekaman ini? Titiknya tidak dapat dikembalikan.')) return;
          draft = null;
          closeReview();
        },
      },
      { label: 'Nanti', run: closeReview },
      { label: 'Simpan pilihan', primary: true, run: saveDraft },
    ],
    onClose: () =>
      notify('Rekaman masih menunggu tinjauan. Buka lagi lewat menu, Rekam perjalanan.'),
  });
}

function saveDraft() {
  const field = (name) => byId('reviewBody').querySelector(`[name="${name}"]`);
  let next = session.state,
    saved = 0;
  for (const [i, stay] of draft.stays.entries()) {
    if (!field('keep' + i).checked) continue;
    const placeId = field('place' + i).value;
    const name = field('name' + i).value.trim();
    if (!placeId && !name) {
      reviewError('Isi nama untuk setiap tempat baru yang dicentang.');
      return field('name' + i).focus();
    }
    const place = placeId
      ? undefined
      : {
          id: uid(),
          name,
          region: '',
          lat: stay.lat,
          lon: stay.lon,
          provider: null,
          providerId: null,
        };
    next = putVisit(
      next,
      {
        id: uid(),
        place: placeId || place.id,
        start: new Date(stay.start).toISOString(),
        end: new Date(stay.end).toISOString(),
        precision: 'time',
        zone: deviceZone(),
        source: 'gps',
        sourceId: null,
        note: '',
        photos: [],
        journals: [],
      },
      place,
    );
    saved++;
  }
  const tracks = [];
  if (field('track').checked)
    for (const part of draft.parts)
      for (let i = 0; i < part.length - 1; i += journeyLimits.trackPoints - 1) {
        const points = part.slice(i, i + journeyLimits.trackPoints);
        if (points.length > 1) tracks.push({ id: uid(), source: 'gps', sourceId: null, points });
      }
  if (!saved && !tracks.length) return reviewError('Belum ada yang dipilih untuk disimpan.');
  change(() =>
    Object.assign(session.state, {
      places: next.places,
      visits: next.visits,
      tracks: [...next.tracks, ...tracks],
    }),
  );
  draft = null;
  closeReview();
  notify(saved + ' kunjungan' + (tracks.length ? ' dan lintasan' : '') + ' disimpan.', undo);
}

export function bindRecorder() {
  byId('recordBadge').addEventListener('click', (ev) => {
    const action = ev.target.closest('[data-record]')?.dataset.record;
    if (action === 'pause') recorder.pause();
    if (action === 'resume') recorder.start();
    if (action === 'stop') finish();
  });
  document.addEventListener('visibilitychange', () => document.hidden && recorder.hide());
  window.addEventListener('pagehide', () => recorder.pause());
  window.addEventListener('beforeunload', (ev) => {
    if (recorder.state.status === 'off' && !draft) return;
    ev.preventDefault();
    ev.returnValue = true;
  });
  // Akun terkunci atau keluar: berhenti membaca lokasi dan buang titiknya.
  new MutationObserver(() => {
    if (!document.body.classList.contains('account-locked')) return;
    recorder.stop();
    draft = null;
  }).observe(document.body, { attributeFilter: ['class'] });
}
