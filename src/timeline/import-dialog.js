import { change, undo } from '../model/history.js';
import { session } from '../model/session.js';
import { readPhoto } from '../photos/import.js';
import { byId, escapeHtml, uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';
import { putVisit } from './commands.js';
import { importLimit, planImport, readTimeline, UnsupportedFormat } from './google.js';
import { readMetadata } from './photo-metadata.js';
import { suggestPlaces } from './places.js';
import { zoneOptions } from './panel.js';
import { closeReview, openReview, reviewError } from './review.js';
import { dateText, deviceZone, toInstant, visitTime, wallClock } from './time.js';
import { distanceKm } from './geo.js';

const body = () => byId('reviewBody');
const field = (name) => body().querySelector(`[name="${name}"]`);

/* ---------- Google Maps Timeline ---------- */
export function chooseTimeline() {
  openReview({
    title: 'Impor Google Maps Timeline',
    html: `<p>Pilih berkas JSON yang kamu ekspor dari Timeline di aplikasi Google Maps pada ponsel. Ini impor satu kali, bukan sinkronisasi.</p>
      <p>Berkas dibaca di perangkat ini. Kamu melihat ringkasannya dulu, dan tidak ada yang tersimpan sebelum disetujui. Format Google dapat berubah, jadi berkas yang tidak dikenali akan ditolak dengan penjelasan.</p>`,
    actions: [
      { label: 'Batal', run: closeReview },
      { label: 'Pilih berkas', primary: true, run: () => byId('timelineFile').click() },
    ],
  });
}

async function readFile(file) {
  if (file.size > importLimit) return reviewError('Berkas lebih dari 80 MB dan tidak dibaca.');
  const abort = new AbortController();
  openReview({
    title: 'Membaca Timeline',
    html: '<p>Memeriksa berkas di perangkat ini…</p><progress max="1" value="0" aria-label="Kemajuan"></progress>',
    actions: [{ label: 'Batalkan', run: () => byId('reviewDialog').close() }],
    onClose: () => abort.abort(),
  });
  try {
    const text = await file.text();
    abort.signal.throwIfAborted();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new UnsupportedFormat('Berkas ini rusak atau bukan JSON.');
    }
    const parsed = await readTimeline(data, {
      signal: abort.signal,
      progress: (n) => (body().querySelector('progress').value = n),
    });
    if (!parsed.visits.length && !parsed.points.length)
      throw new UnsupportedFormat(
        'Tidak ada kunjungan atau jalur yang dapat dibaca di berkas ini.',
      );
    reviewTimeline(parsed);
  } catch (error) {
    if (abort.signal.aborted) return notify('Impor dibatalkan. Arsip tidak berubah.');
    openReview({
      title: 'Berkas tidak dapat diimpor',
      html: `<p>${escapeHtml(error instanceof UnsupportedFormat ? error.message : 'Berkas tidak dapat dibaca.')}</p><p>Arsipmu tidak berubah.</p>`,
      actions: [
        { label: 'Tutup', run: closeReview },
        { label: 'Pilih berkas lain', primary: true, run: () => byId('timelineFile').click() },
      ],
    });
  }
}

function reviewTimeline(parsed) {
  const zone = deviceZone();
  const times = [...parsed.visits.map((v) => v.start), ...parsed.points.map((p) => p[0])];
  const first = times.reduce((a, b) => Math.min(a, b)),
    last = times.reduce((a, b) => Math.max(a, b));
  const from = wallClock(first, zone).date,
    to = wallClock(last, zone).date;
  const choices = {};
  let plan;
  openReview({
    title: 'Tinjau impor',
    html: `<p>Format ${parsed.format}. Data ${dateText(from)} sampai ${dateText(to)}.</p>
      <div class="earth-pair"><label class="field">Dari<input type="date" name="from" value="${from}" min="${from}" max="${to}" /></label>
      <label class="field">Sampai<input type="date" name="to" value="${to}" min="${from}" max="${to}" /></label></div>
      <label class="checkbox-field"><input type="checkbox" name="paths" checked /> Sertakan jalur bersampel (${parsed.points.length} titik)</label>
      <div id="importCounts" class="review-figures" role="status"></div><div id="importNotes"></div>`,
    actions: [
      { label: 'Batal', run: closeReview },
      {
        label: 'Impor',
        primary: true,
        run() {
          count(); // pilihan tempat terakhir ikut dihitung sebelum menyimpan
          if (plan.tooMany)
            return reviewError('Jumlahnya melebihi batas arsip. Pilih rentang yang lebih pendek.');
          if (!plan.counts.visits && !plan.counts.tracks)
            return reviewError('Tidak ada data baru pada rentang ini.');
          const { places, visits, tracks } = plan.next;
          change(() => Object.assign(session.state, { places, visits, tracks }));
          closeReview();
          notify(plan.counts.visits + ' kunjungan diimpor.', undo);
        },
      },
    ],
  });
  const count = () => {
    reviewError('');
    plan = planImport(session.state, parsed, {
      range: { from: field('from').value, to: field('to').value },
      zone,
      choices,
      paths: field('paths').checked,
      uid,
    });
    const c = plan.counts;
    byId('importCounts').innerHTML = [
      [c.places, 'tempat'],
      [c.visits, 'kunjungan baru'],
      [c.tracks, 'potongan jalur'],
      [c.duplicates, 'sudah ada, dilewati'],
      [c.ambiguous, 'tempat perlu dipastikan'],
      [c.failed, 'gagal dibaca'],
    ]
      .map(([n, text]) => `<div><strong>${n}</strong>${text}</div>`)
      .join('');
    byId('importNotes').innerHTML =
      (c.unknownZone
        ? `<p>${c.unknownZone} kunjungan tidak menyebut zona waktu asal. Jamnya akan ditandai dan dapat dikoreksi.</p>`
        : '') +
      (plan.ambiguous.length
        ? `<h3>Mungkin tempat yang sama</h3><ul class="review-list">${plan.ambiguous
            .slice(0, 60)
            .map(
              (a) =>
                `<li><label>${escapeHtml(a.label || 'Titik ' + a.lat.toFixed(4) + ', ' + a.lon.toFixed(4))}
              <select data-key="${escapeHtml(a.key)}"><option value="">Buat tempat baru</option>${a.near
                .slice(0, 5)
                .map(
                  (s) =>
                    `<option value="${escapeHtml(s.place.id)}"${choices[a.key] === s.place.id ? ' selected' : ''}>Gunakan ${escapeHtml(s.place.name)} (${Math.round(s.meters)} m)</option>`,
                )
                .join('')}</select></label></li>`,
            )
            .join(
              '',
            )}</ul>${plan.ambiguous.length > 60 ? '<p>Sisanya dibuat sebagai tempat baru. Kamu dapat menggabungkannya nanti.</p>' : ''}`
        : '') +
      '<p class="earth-hint">Berkas Google tidak menyimpan nama tempat. Beri nama lewat Ubah tempat setelah impor. Impor ulang tidak menimpa koreksimu.</p>';
  };
  body().onchange = (ev) => {
    if (ev.target.dataset.key) choices[ev.target.dataset.key] = ev.target.value;
    else count();
  };
  count();
}

/* ---------- Metadata foto ---------- */
const archivePhotos = () =>
  session.state.photos.filter((p) => !p.isDemo && p.data?.startsWith('data:image/'));

export function chooseMetadata() {
  const local = archivePhotos().length;
  openReview({
    title: 'Baca lokasi dari foto',
    html: `<p>JEJAK hanya membaca koordinat GPS, waktu pengambilan dan offset zona dari berkas asli, di perangkat ini. Hasilnya kamu tinjau sebelum ditautkan.</p>
      <p>Berkas asli yang disimpan di arsip dapat tetap memuat metadata itu. Banyak aplikasi pesan menghapus lokasi foto sebelum kamu menerimanya.</p>`,
    actions: [
      { label: 'Batal', run: closeReview },
      ...(local
        ? [{ label: `Periksa ${local} foto di arsip`, run: () => scan(archivePhotos(), true) }]
        : []),
      { label: 'Pilih berkas foto', primary: true, run: () => byId('metadataFile').click() },
    ],
  });
}

async function scan(items, archived) {
  let stop = false;
  openReview({
    title: 'Memeriksa foto',
    html: '<p>Membaca metadata…</p><progress max="1" value="0" aria-label="Kemajuan"></progress>',
    actions: [{ label: 'Batalkan', run: () => byId('reviewDialog').close() }],
    onClose: () => (stop = true),
  });
  const found = [];
  let empty = 0;
  for (const [i, item] of items.entries()) {
    try {
      const blob = archived ? dataBlob(item.data) : item;
      const meta = await readMetadata(blob);
      if (meta.lat === null) empty++;
      else found.push({ item, meta });
    } catch {
      empty++;
    }
    if (stop) return;
    body().querySelector('progress').value = (i + 1) / items.length;
    if (i % 10 === 9) await new Promise((resolve) => setTimeout(resolve));
  }
  reviewPhotos(found, empty, archived);
}

function dataBlob(url) {
  const comma = url.indexOf(',');
  const bytes = Uint8Array.from(atob(url.slice(comma + 1)), (c) => c.charCodeAt(0));
  return new Blob([bytes]);
}

// Kunjungan yang sudah ada diusulkan bila foto diambil di dekatnya selama kunjungan itu.
function visitsNear(meta, zone) {
  if (!meta.time) return [];
  const ms = toInstant(meta.date, meta.time, meta.zone ?? zone);
  const places = new Map(session.state.places.map((p) => [p.id, p]));
  return session.state.visits.filter(
    (v) =>
      v.precision === 'time' &&
      ms >= Date.parse(v.start) - 900000 &&
      ms <= Date.parse(v.end ?? v.start) + 900000 &&
      distanceKm(places.get(v.place), meta) < 0.3,
  );
}

function reviewPhotos(found, empty, archived) {
  if (!found.length)
    return openReview({
      title: 'Tidak ada lokasi',
      html: `<p>${empty} foto diperiksa dan tidak ada koordinat GPS yang dapat dibaca. Kamu tetap dapat menautkan foto lewat Tambah kunjungan.</p>`,
      actions: [{ label: 'Tutup', primary: true, run: closeReview }],
    });
  const places = new Map(session.state.places.map((p) => [p.id, p]));
  const zone = deviceZone();
  const unknown = found.some((f) => f.meta.time && !f.meta.zone);
  const rows = found.slice(0, 200).map(({ item, meta }, i) => {
    const near = suggestPlaces(session.state.places, meta);
    const visits = visitsNear(meta, zone);
    return `<li><label><input type="checkbox" name="keep${i}" ${meta.date ? 'checked' : 'disabled'} /> <span><strong>${escapeHtml(item.name)}</strong><br />${
      meta.date
        ? dateText(meta.date) +
          ', ' +
          meta.time.slice(0, 5).replace(':', '.') +
          (meta.zone ? ' UTC' + meta.zone : ' · zona tidak tercatat')
        : 'Waktu pengambilan tidak ada. Tautkan manual lewat Tambah kunjungan.'
    }<br />${meta.lat.toFixed(5)}, ${meta.lon.toFixed(5)}</span></label>
      <label>Tujuan <select name="target${i}">${visits
        .map(
          (v) =>
            `<option value="v:${escapeHtml(v.id)}">Kunjungan ${escapeHtml(places.get(v.place).name)}, ${visitTime(v, zone).time}</option>`,
        )
        .join('')}${near
        .map(
          (s) =>
            `<option value="p:${escapeHtml(s.place.id)}">Momen baru di ${escapeHtml(s.place.name)} (${Math.round(s.meters)} m)</option>`,
        )
        .join('')}<option value="">Momen di tempat baru</option></select></label>
      <label>Nama <input type="text" name="name${i}" maxlength="120" placeholder="Nama tempat baru" /></label></li>`;
  });
  openReview({
    title: 'Tinjau lokasi foto',
    html: `<p>${found.length} foto punya lokasi${empty ? `, ${empty} tidak` : ''}. Satu foto hanya membuktikan satu saat, jadi lama kunjungan tidak diperkirakan.</p>
      ${unknown ? `<label class="field">Zona waktu untuk foto tanpa zona<select name="zone">${zoneOptions(zone)}</select></label>` : ''}
      <ul class="review-list">${rows.join('')}</ul>${found.length > 200 ? '<p>Menampilkan 200 foto pertama. Ulangi untuk sisanya.</p>' : ''}
      ${archived ? '' : '<p class="earth-hint">Foto yang dicentang juga ditambahkan ke Ruang Tunggu bila belum ada di arsip.</p>'}`,
    actions: [
      { label: 'Batal', run: closeReview },
      {
        label: 'Tautkan pilihan',
        primary: true,
        run: () => savePhotos(found.slice(0, 200), archived),
      },
    ],
  });
}

async function savePhotos(found, archived) {
  reviewError('');
  const zone = field('zone')?.value ?? deviceZone();
  const picks = [];
  for (const [i, entry] of found.entries()) {
    if (!field('keep' + i).checked) continue;
    const target = field('target' + i).value,
      name = field('name' + i).value.trim();
    if (!target && !name) {
      reviewError('Isi nama untuk setiap tempat baru yang dicentang.');
      return field('name' + i).focus();
    }
    picks.push({ ...entry, target, name });
  }
  if (!picks.length) return reviewError('Belum ada foto yang dipilih.');
  const button = byId('reviewActions').querySelector('.green');
  button.disabled = true;
  const incoming = [];
  let next = session.state,
    failed = 0,
    linked = 0;
  const fresh = new Map(); // nama yang sama dan berdekatan dalam satu tinjauan memakai satu tempat
  for (const { item, meta, target, name } of picks) {
    let id = item.id;
    if (!archived) {
      try {
        const read = await readPhoto(item, '');
        const old = session.state.photos.find(
          (p) => p.name === read.name && (p.data === read.data || p.fileDate === read.fileDate),
        );
        if (!old) incoming.push(read);
        id = (old ?? read).id;
      } catch {
        failed++;
        continue;
      }
    }
    if (target.startsWith('v:')) {
      const visit = next.visits.find((v) => v.id === target.slice(2));
      if (!visit.photos.includes(id))
        next = putVisit(next, { ...visit, photos: [...visit.photos, id] });
      linked++;
      continue;
    }
    let place;
    if (!target) {
      const known = fresh.get(name.toLocaleLowerCase('id'));
      place = known && distanceKm(known, meta) < 0.3 ? known : null;
      if (!place) {
        place = {
          id: uid(),
          name,
          region: '',
          lat: meta.lat,
          lon: meta.lon,
          provider: null,
          providerId: null,
        };
        fresh.set(name.toLocaleLowerCase('id'), place);
      }
    }
    const own = meta.zone ?? zone;
    const start = new Date(toInstant(meta.date, meta.time, own)).toISOString();
    next = putVisit(
      next,
      {
        id: uid(),
        place: place?.id ?? target.slice(2),
        start,
        end: null,
        precision: 'time',
        zone: own,
        source: 'photo',
        sourceId: id,
        note: '',
        photos: [id],
        journals: [],
      },
      place,
    );
    linked++;
  }
  if (!byId('reviewDialog').open) return; // dibatalkan selama foto dibaca
  if (!linked) {
    button.disabled = false;
    return reviewError('Tidak ada foto yang dapat dibaca. Gunakan JPEG, PNG atau WebP.');
  }
  const { places, visits, tracks } = next;
  change(() => {
    session.state.photos.push(...incoming);
    Object.assign(session.state, { places, visits, tracks });
  });
  closeReview();
  notify(linked + ' foto ditautkan' + (failed ? ` · ${failed} gagal.` : '.'), undo);
}

export function bindImports() {
  byId('timelineFile').onchange = (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (file) readFile(file);
  };
  byId('metadataFile').onchange = (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (files.length) scan(files, false);
  };
}
