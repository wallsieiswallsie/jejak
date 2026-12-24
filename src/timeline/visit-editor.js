import { change, undo } from '../model/history.js';
import { session } from '../model/session.js';
import { photoMarkup } from '../photos/markup.js';
import { dateKey, validDate } from '../shared/dates.js';
import { byId, escapeHtml, uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';
import { mergePlaces, putPlace, putVisit } from './commands.js';
import { zoneOptions } from './panel.js';
import { parseCoordinate, parsePair, suggestPlaces } from './places.js';
import { locate } from './record.js';
import { drawChrome, flyTo, openPlace, selection, ui } from './stage.js';
import { placeSpan } from './tour.js';
import { dateText, toInstant, visitDate, wallClock } from './time.js';
import { validPoint } from '../model/journey.js';

let form = null; // { mode: 'visit' | 'place', visit, place, photos, journals, accuracy }

const value = (id) => byId(id).value.trim();
const error = (text, id) => {
  byId('visitError').textContent = text;
  if (id) byId(id).focus();
  return false;
};

function drawPlaceFields() {
  const existing = form.mode === 'visit' && byId('visitPlace').value;
  byId('visitPlaceFields').hidden = !!existing;
}

function drawSuggestions() {
  const lat = parseCoordinate(byId('placeLat').value),
    lon = parseCoordinate(byId('placeLon').value);
  const box = byId('placeSuggest');
  box.replaceChildren();
  if (form.accuracy) box.append(`Akurasi lokasi ±${Math.round(form.accuracy)} m. `);
  if (form.mode !== 'visit' || !validPoint(lat, lon)) return;
  const near = suggestPlaces(session.state.places, {
    lat,
    lon,
    name: value('placeName'),
    accuracy: form.accuracy,
  }).slice(0, 3);
  if (!near.length) return;
  box.append('Sudah ada di dekat titik ini: ');
  for (const { place, meters } of near) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'text-button';
    b.textContent = `Gunakan ${place.name} (${Math.round(meters)} m)`;
    b.onclick = () => {
      byId('visitPlace').value = place.id;
      drawPlaceFields();
      byId('visitPlace').focus();
    };
    box.append(b);
  }
}

function setPoint(at) {
  byId('placeLat').value = at.lat.toFixed(6);
  byId('placeLon').value = at.lon.toFixed(6);
  drawSuggestions();
}

function drawPhotos() {
  const query = value('visitPhotoSearch').toLocaleLowerCase('id');
  const rows = session.state.photos
    .filter((p) => !p.isDemo && (!query || p.name.toLocaleLowerCase('id').includes(query)))
    .sort((a, b) => form.photos.has(b.id) - form.photos.has(a.id) || b.date.localeCompare(a.date));
  byId('visitPhotos').innerHTML =
    rows
      .slice(0, 60)
      .map(
        (p) =>
          `<label>${photoMarkup(p, true)}<input type="checkbox" value="${escapeHtml(p.id)}" aria-label="${escapeHtml(p.name)}"${form.photos.has(p.id) ? ' checked' : ''} /></label>`,
      )
      .join('') ||
    `<p class="earth-empty">${query ? 'Tidak ada foto dengan nama itu.' : 'Belum ada foto di arsip.'}</p>`;
  drawCounts();
}

function drawCounts() {
  byId('visitPhotoCount').textContent = form.photos.size ? `(${form.photos.size})` : '';
  byId('visitJournalCount').textContent = form.journals.size ? `(${form.journals.size})` : '';
}

function open(mode) {
  const visit = mode === 'visit';
  byId('visitFields').hidden = !visit;
  byId('visitPlace').closest('label').hidden = !visit;
  byId('visitError').textContent = '';
  byId('placeSuggest').textContent = '';
  byId('placeMergeBox').hidden = visit;
  drawPlaceFields();
  byId('visitDialog').showModal();
}

function fillPlace(place) {
  byId('placeName').value = place?.name ?? '';
  byId('placeRegion').value = place?.region ?? '';
  byId('placeLat').value = place?.lat ?? '';
  byId('placeLon').value = place?.lon ?? '';
}

export function openVisit({ visit: visitId, place: placeId = '' } = {}) {
  if (ui.sample) return notify('Tutup perjalanan contoh dulu untuk mengubah arsipmu.');
  const visit = session.state.visits.find((v) => v.id === visitId);
  form = {
    mode: 'visit',
    visit,
    photos: new Set(visit?.photos),
    journals: new Set(visit?.journals),
    accuracy: 0,
  };
  byId('visitHeading').textContent = visit ? 'Ubah kunjungan' : 'Tambah kunjungan';
  byId('visitSave').textContent = visit ? 'Simpan perubahan' : 'Simpan kunjungan';
  const places = [...session.state.places].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  byId('visitPlace').innerHTML =
    '<option value="">Tempat baru…</option>' +
    places
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name + (p.region ? ' · ' + p.region : ''))}</option>`,
      )
      .join('');
  byId('visitPlace').value = visit?.place ?? placeId;
  byId('visitPlaceNote').textContent =
    'Tentukan lokasi: pilih titik di peta, pakai lokasi perangkat, atau isi koordinat.';
  fillPlace(null);
  const zone = visit ? visit.zone : ui.zone;
  byId('visitZone').innerHTML =
    (visit && !zone && visit.precision === 'time'
      ? '<option value="">Belum diketahui</option>'
      : '') + zoneOptions(zone ?? (visit?.precision === 'date' ? ui.zone : null));
  const shown = zone ?? ui.zone;
  const start = visit?.precision === 'time' ? wallClock(Date.parse(visit.start), shown) : null;
  const end = visit?.end ? wallClock(Date.parse(visit.end), shown) : null;
  byId('visitDate').value =
    start?.date ?? visit?.start ?? (ui.range.kind === 'day' ? ui.range.from : dateKey());
  byId('visitStart').value = start?.time ?? '';
  byId('visitEnd').value = end?.time ?? '';
  const later = !!end && end.date !== start.date;
  byId('visitNextDay').checked = later;
  byId('visitEndDate').hidden = !later;
  byId('visitEndDate').value = end?.date ?? '';
  byId('visitNote').value = visit?.note ?? '';
  form.before = clockFields();
  byId('visitPhotosBox').open = form.photos.size > 0;
  byId('visitPhotoSearch').value = '';
  drawPhotos();
  byId('visitJournals').innerHTML =
    session.state.journals
      .filter((j) => !j.isDemo || form.journals.has(j.id))
      .map(
        (j) =>
          `<label class="checkbox-field"><input type="checkbox" value="${escapeHtml(j.id)}"${form.journals.has(j.id) ? ' checked' : ''} /> ${escapeHtml(j.name)}</label>`,
      )
      .join('') || '<p class="earth-empty">Belum ada jurnal pribadi.</p>';
  open('visit');
}

export function openPlaceEditor(id) {
  if (ui.sample) return;
  const place = session.state.places.find((p) => p.id === id);
  const visits = session.state.visits.filter((v) => v.place === id).length;
  form = { mode: 'place', place, photos: new Set(), journals: new Set(), accuracy: 0 };
  byId('visitHeading').textContent = 'Ubah tempat';
  byId('visitSave').textContent = 'Simpan tempat';
  byId('visitPlaceNote').textContent =
    visits > 1
      ? `Tempat ini dipakai ${visits} kunjungan. Perubahan nama dan titik berlaku untuk semuanya. Untuk satu kunjungan saja, tutup lalu pilih Pisahkan.`
      : 'Perubahan berlaku untuk satu kunjungan di tempat ini.';
  fillPlace(place);
  const others = session.state.places.filter((p) => p.id !== id);
  const near = new Map(
    suggestPlaces(others, { ...place, accuracy: 200 }).map((s) => [s.place.id, s.meters]),
  );
  others.sort(
    (a, b) =>
      (near.get(a.id) ?? Infinity) - (near.get(b.id) ?? Infinity) ||
      a.name.localeCompare(b.name, 'id'),
  );
  byId('placeMerge').innerHTML =
    '<option value="">Jangan gabungkan</option>' +
    others
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${near.has(p.id) ? ` (${Math.round(near.get(p.id))} m)` : ''}</option>`,
      )
      .join('');
  open('place');
  byId('placeMergeBox').hidden = !others.length;
}

const clockFields = () =>
  ['visitDate', 'visitStart', 'visitEnd', 'visitEndDate', 'visitZone']
    .map((id) => byId(id).value)
    .join('|') + byId('visitNextDay').checked;

function readPlace() {
  const name = value('placeName'),
    lat = parseCoordinate(byId('placeLat').value),
    lon = parseCoordinate(byId('placeLon').value);
  if (!name) return error('Beri nama tempat ini.', 'placeName');
  if (!(Math.abs(lat) <= 90)) return error('Lintang harus angka antara -90 dan 90.', 'placeLat');
  if (!(Math.abs(lon) <= 180)) return error('Bujur harus angka antara -180 dan 180.', 'placeLon');
  return {
    provider: null,
    providerId: null,
    ...form.place,
    id: form.place?.id ?? uid(),
    name,
    region: value('placeRegion'),
    lat,
    lon,
  };
}

function readTime() {
  // Tanpa perubahan jam, detik asli dari GPS atau impor dipertahankan.
  if (form.visit && clockFields() === form.before) {
    const { start, end, precision, zone } = form.visit;
    return { start, end, precision, zone };
  }
  const date = value('visitDate'),
    from = value('visitStart'),
    to = value('visitEnd'),
    zone = byId('visitZone').value || null;
  if (!validDate(date)) return error('Pilih tanggal kunjungan.', 'visitDate');
  if (!from) {
    if (to) return error('Isi jam datang dulu, atau kosongkan jam pulang.', 'visitStart');
    return { start: date, end: null, precision: 'date', zone: null };
  }
  const start = toInstant(date, from, zone ?? ui.zone);
  let end = null;
  if (to) {
    const last = byId('visitNextDay').checked ? value('visitEndDate') : date;
    if (!validDate(last)) return error('Pilih tanggal pulang.', 'visitEndDate');
    end = toInstant(last, to, zone ?? ui.zone);
    if (end < start)
      return error(
        'Jam pulang lebih awal dari jam datang. Centang Pulang pada tanggal lain bila melewati tengah malam.',
        'visitEnd',
      );
  }
  return {
    start: new Date(start).toISOString(),
    end: end === null ? null : new Date(end).toISOString(),
    precision: 'time',
    zone,
  };
}

function submit() {
  if (form.mode === 'place') {
    const into = byId('placeMerge').value;
    const place = readPlace();
    if (!place) return;
    const next = into ? mergePlaces(session.state, place.id, into) : putPlace(session.state, place);
    byId('visitDialog').close();
    change(() => Object.assign(session.state, next));
    openPlace(into || place.id);
    notify(into ? 'Tempat digabungkan.' : 'Tempat diperbarui.', undo);
    return;
  }
  const chosen = byId('visitPlace').value;
  const place = chosen ? null : readPlace();
  if (!chosen && !place) return;
  const time = readTime();
  if (!time) return;
  const visit = {
    source: 'manual',
    sourceId: null,
    ...form.visit,
    ...time,
    id: form.visit?.id ?? uid(),
    place: chosen || place.id,
    note: byId('visitNote').value.trim(),
    photos: [...form.photos],
    journals: [...form.journals],
  };
  if (visit.photos.length > 200) return error('Paling banyak 200 foto untuk satu kunjungan.');
  const old = form.visit;
  byId('visitDialog').close();
  change(() => Object.assign(session.state, putVisit(session.state, visit, place)));
  // Kunjungan yang jatuh di luar filter tetap tersimpan, dan pengguna diberi tahu.
  if (selection().rows.some((r) => r.visit.id === visit.id)) {
    openPlace(visit.place, visit.id);
    notify(old ? 'Kunjungan diperbarui.' : 'Kunjungan ditambahkan.', undo);
  } else
    notify(
      'Kunjungan ' +
        dateText(visitDate(visit, ui.zone)) +
        ' tersimpan di luar periode yang tampil.',
      undo,
    );
}

// Dialog menutup selama memilih titik, isiannya tetap ada di formulir.
function pick() {
  const draft = form;
  const mark = byId('earthPickMark');
  byId('visitDialog').close();
  ui.pick = {
    at: null,
    mark(p) {
      mark.hidden = !p.visible;
      mark.style.transform = `translate(${p.x}px, ${p.y}px)`;
    },
    choose(at) {
      ui.pick.at = at;
      byId('earthPick').querySelector('.green').disabled = false;
      byId('earthPickText').textContent =
        at.lat.toFixed(5) + ', ' + at.lon.toFixed(5) + '. Perbesar untuk lebih teliti.';
      drawChrome();
    },
    finish(at) {
      ui.pick = null;
      mark.hidden = true;
      drawChrome();
      form = draft;
      form.accuracy = 0;
      if (at) setPoint(at);
      byId('visitDialog').showModal();
      byId('placePick').focus();
    },
  };
  byId('earthPick').querySelector('.green').disabled = true;
  byId('earthPickText').textContent = 'Sentuh titik kunjungan di bumi atau peta.';
  drawChrome();
  byId('earthSurface').focus({ preventScroll: true });
  // Koreksi dimulai dari titik yang sudah ada, pada skala jalan.
  const lat = parseCoordinate(byId('placeLat').value),
    lon = parseCoordinate(byId('placeLon').value);
  if (validPoint(lat, lon)) {
    ui.pick.choose({ lat, lon });
    flyTo({ lat, lon, span: placeSpan({ lat, lon }) });
  }
}

export function bindVisitDialog() {
  byId('visitClose').onclick = byId('visitCancel').onclick = () => byId('visitDialog').close();
  byId('visitForm').onsubmit = (ev) => {
    ev.preventDefault();
    submit();
  };
  byId('visitPlace').onchange = drawPlaceFields;
  byId('visitNextDay').onchange = (ev) => {
    byId('visitEndDate').hidden = !ev.target.checked;
    if (ev.target.checked) byId('visitEndDate').value ||= value('visitDate');
  };
  byId('visitPhotoSearch').oninput = drawPhotos;
  const toggle = (set) => (ev) => {
    form[set][ev.target.checked ? 'add' : 'delete'](ev.target.value);
    drawCounts();
  };
  byId('visitPhotos').onchange = toggle('photos');
  byId('visitJournals').onchange = toggle('journals');
  for (const id of ['placeLat', 'placeLon', 'placeName'])
    byId(id).onchange = (ev) => {
      const pair = id === 'placeLat' && parsePair(ev.target.value);
      if (id !== 'placeName') form.accuracy = 0;
      if (pair) setPoint(pair);
      else drawSuggestions();
    };
  byId('placePick').onclick = pick;
  byId('placeHere').onclick = async (ev) => {
    const button = ev.currentTarget,
      mine = form;
    button.disabled = true;
    byId('placeSuggest').textContent = 'Mencari lokasi perangkat…';
    try {
      const at = await locate();
      if (form !== mine) return;
      form.accuracy = at.accuracy;
      setPoint(at);
    } catch (reason) {
      if (form === mine) byId('placeSuggest').textContent = reason.message;
    } finally {
      button.disabled = false;
    }
  };
}
