import { photoMarkup } from '../photos/markup.js';
import { dateKey } from '../shared/dates.js';
import { escapeHtml } from '../shared/helpers.js';
import {
  addDays,
  commonZones,
  dateText,
  durationText,
  monthName,
  visitTime,
  zoneLabel,
} from './time.js';

const esc = escapeHtml;
const button = (action, label, cls = 'btn outlined', data = '') =>
  `<button type="button" class="${cls}" data-earth="${action}" ${data}>${label}</button>`;

function head(title, sub = '', back = '') {
  return `<header class="earth-panel-head">${back ? button(back, '←', 'icon-btn', 'aria-label="Kembali ke daftar tempat"') : ''}
    <div><h2 id="earthPanelTitle" tabindex="-1">${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
    <button type="button" class="icon-btn earth-sheet" data-earth="sheet" aria-label="Perkecil atau perbesar panel">⌄</button>
    ${button('closePanel', '×', 'icon-btn', 'aria-label="Tutup panel"')}</header>`;
}

export function placeRows(selection, query, zone) {
  const q = query.trim().toLocaleLowerCase('id');
  const found = selection.places.filter(
    ({ place }) => !q || (place.name + ' ' + place.region).toLocaleLowerCase('id').includes(q),
  );
  if (!found.length) return '<p class="earth-empty">Tidak ada tempat yang cocok.</p>';
  return (
    '<ul class="earth-list">' +
    found
      .slice(0, 400)
      .map(({ place, visits }) => {
        const last = visits.at(-1);
        return `<li>${button(
          'place',
          `<strong>${esc(place.name)}</strong><small>${esc(
            [place.region, visits.length + ' kunjungan', visitTime(last, zone).date]
              .filter(Boolean)
              .join(' · '),
          )}</small>`,
          'earth-row',
          `data-id="${esc(place.id)}"`,
        )}</li>`;
      })
      .join('') +
    '</ul>' +
    (found.length > 400 ? '<p class="earth-empty">Ketik nama untuk mempersempit daftar.</p>' : '')
  );
}

function uncertainRows(selection, zone) {
  if (!selection.uncertain.length) return '';
  return `<section class="earth-uncertain"><h3>Jam tidak diketahui</h3>
    <p>Tanggalnya cocok, tetapi belum tentu berada di rentang jam ini. Tidak ikut dihitung atau diputar.</p>
    <ul>${selection.uncertain
      .map(
        ({ place, visit }) =>
          `<li>${button('edit', esc(place.name) + ' · ' + visitTime(visit, zone).date, 'text-button', `data-id="${esc(visit.id)}"`)}</li>`,
      )
      .join('')}</ul></section>`;
}

export function placesPanel({ selection, query, zone }) {
  return (
    head(
      'Daftar tempat',
      selection.places.length + ' tempat · ' + selection.rows.length + ' kunjungan',
    ) +
    `<input type="search" id="earthSearch" value="${esc(query)}" placeholder="Cari tempat dalam arsip" aria-label="Cari tempat dalam arsip" />
     <div id="earthPlaces">${placeRows(selection, query, zone)}</div>` +
    uncertainRows(selection, zone)
  );
}

// Asal titik disebut apa adanya. Titik tempat bukan klaim bahwa setiap foto diambil tepat di sana.
function pointSource(place, visits, sample) {
  if (sample) return 'Titik contoh dari OpenStreetMap.';
  if (place.provider) return 'Dari impor yang kamu tinjau.';
  const sources = new Set(visits.map((visit) => visit.source));
  if (sources.has('photo')) return 'Berasal dari GPS foto sumber.';
  if (sources.has('device')) return 'Berasal dari rekaman perangkat.';
  return 'Diisi manual.';
}

export function placePanel({ group, zone, selected, photos, journals, sample }) {
  const { place, visits } = group;
  const items = visits
    .map((visit) => {
      const time = visitTime(visit, zone);
      const open = visit.id === selected;
      const pictures = visit.photos.map((id) => photos.get(id)).filter(Boolean);
      const linked = visit.journals.map((id) => journals.get(id)).filter(Boolean);
      const data = `data-id="${esc(visit.id)}"`;
      const length = durationText(visit);
      return `<li class="earth-visit${open ? ' open' : ''}">
        <button type="button" class="earth-row" data-earth="visit" ${data} aria-expanded="${open}">
          <strong>${esc(time.date)}</strong><small>${esc(time.time)}${length ? ' · ' + length : ''}</small></button>
        ${
          open
            ? `${visit.note ? `<p class="earth-note">${esc(visit.note)}</p>` : ''}
          ${
            pictures.length
              ? `<div class="earth-photos">${pictures
                  .slice(0, 12)
                  .map(
                    (p) =>
                      `<button type="button" data-preview-photo="${esc(p.id)}" aria-label="Pratinjau ${esc(p.name)}">${photoMarkup(p, true)}</button>`,
                  )
                  .join(
                    '',
                  )}</div>${pictures.length > 12 ? `<small>${pictures.length - 12} foto lagi di menu Ubah</small>` : ''}`
              : ''
          }
          ${linked.map((j) => button('journal', 'Buka jurnal ' + esc(j.name), 'text-button', `data-id="${esc(j.id)}"`)).join('')}
          <div class="earth-actions">${button('playFrom', 'Putar dari sini', 'btn outlined', data)}
          ${
            sample
              ? ''
              : button('edit', 'Ubah', 'btn outlined', data) +
                (visits.length > 1 ? button('split', 'Pisahkan', 'btn outlined', data) : '') +
                button('remove', 'Hapus', 'btn outlined', data)
          }</div>`
            : ''
        }</li>`;
    })
    .join('');
  return (
    head(
      place.name,
      [place.region, visits.length + ' kunjungan dalam periode ini'].filter(Boolean).join(' · '),
      'places',
    ) +
    `<p class="earth-hint earth-spot">Lokasi kunjungan: ${place.lat.toFixed(5)}, ${place.lon.toFixed(5)}<br />${pointSource(place, visits, sample)}</p>` +
    `<ol class="earth-visits">${items}</ol>` +
    (sample
      ? ''
      : `<div class="earth-actions">${button('visitHere', 'Tambah kunjungan', 'btn outlined', `data-id="${esc(place.id)}"`)}
         ${button('editPlace', 'Ubah tempat', 'btn outlined', `data-id="${esc(place.id)}"`)}</div>`)
  );
}

export function choosePanel(groups) {
  return (
    head(
      groups.length + ' tempat di titik ini',
      'Titiknya terlalu dekat untuk dipisahkan di layar.',
    ) +
    '<ul class="earth-list">' +
    groups
      .map(
        ({ place, visits }) =>
          `<li>${button('place', `<strong>${esc(place.name)}</strong><small>${visits.length} kunjungan</small>`, 'earth-row', `data-id="${esc(place.id)}"`)}</li>`,
      )
      .join('') +
    '</ul>'
  );
}

export function zoneOptions(selected) {
  const known = commonZones.map(([zone, name]) => [zone, name + ' · ' + zone.split('/')[1]]);
  const rest = (Intl.supportedValuesOf?.('timeZone') ?? []).filter(
    (z) => !commonZones.some(([zone]) => zone === z),
  );
  const all = [
    ...known,
    ['UTC', 'UTC'],
    ...rest.filter((z) => z !== 'UTC').map((z) => [z, z.replaceAll('_', ' ')]),
  ];
  if (selected && !all.some(([z]) => z === selected))
    all.unshift([selected, /^[+-]/.test(selected) ? 'UTC' + selected : selected]);
  return all
    .map(
      ([z, name]) =>
        `<option value="${esc(z)}"${z === selected ? ' selected' : ''}>${esc(name)}</option>`,
    )
    .join('');
}

function calendar(month, days, range) {
  const [y, m] = month.split('-').map(Number);
  const first = month + '-01';
  const lead = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  let cells = '<span></span>'.repeat(lead);
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) {
    const busy = days.has(d);
    const chosen = range.kind !== 'all' && d >= range.from && d <= range.to;
    cells += button(
      'day',
      String(Number(d.slice(8))),
      'earth-day' + (busy ? ' busy' : '') + (chosen ? ' chosen' : ''),
      `data-id="${d}" aria-label="${dateText(d)}${busy ? ', ada kegiatan' : ''}" aria-pressed="${chosen}"`,
    );
  }
  return `<div class="earth-calendar"><div class="earth-calendar-head">
    ${button('month', '‹', 'icon-btn', 'data-id="-1" aria-label="Bulan sebelumnya"')}
    ${button('wholeMonth', monthName(m) + ' ' + y, 'text-button', `data-id="${month}" aria-label="Pilih seluruh ${monthName(m)} ${y}"`)}
    ${button('month', '›', 'icon-btn', 'data-id="1" aria-label="Bulan berikutnya"')}</div>
    <div class="earth-week" aria-hidden="true">${['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="earth-days">${cells}</div></div>`;
}

export function periodPanel({ range, zone, month, days, years }) {
  const at = range.kind === 'all' ? { from: '', to: '' } : range;
  return (
    head('Pilih periode', 'Hari bertitik punya kegiatan.') +
    `<div class="earth-chips">${button('allTime', 'Semua waktu', 'choice' + (range.kind === 'all' ? ' active' : ''), `aria-pressed="${range.kind === 'all'}"`)}
      ${years.map((y) => button('year', y, 'choice' + (range.kind === 'year' && range.from.startsWith(y) ? ' active' : ''), `data-id="${y}"`)).join('')}</div>
    ${calendar(month, days, range)}
    <form id="earthRange" class="earth-range"><h3>Rentang khusus</h3>
      <div><label>Dari<input type="date" name="from" value="${at.from}" required max="9999-12-31" /></label>
      <label>Jam<input type="time" name="fromTime" value="${at.fromTime ?? ''}" /></label></div>
      <div><label>Sampai<input type="date" name="to" value="${at.to}" required max="9999-12-31" /></label>
      <label>Jam<input type="time" name="toTime" value="${at.toTime ?? ''}" /></label></div>
      <label>Zona waktu filter<select id="earthZone">${zoneOptions(zone)}</select></label>
      <p id="earthRangeError" role="alert"></p>
      <button class="btn green full">Terapkan rentang</button></form>
    <p class="earth-hint">Batas tanggal dihitung dalam ${esc(zoneLabel(zone))}. Jam di kartu tetap memakai waktu setempat kunjungan.</p>`
  );
}

export function menuPanel({ links, tracks, hasTracks, hasLinks, sample, canEstimate, estimated }) {
  const item = (action, title, text) =>
    `<li>${button(action, `<strong>${title}</strong><small>${text}</small>`, 'earth-row')}</li>`;
  const toggle = (action, title, on, text) =>
    `<li><button type="button" class="earth-row" data-earth="${action}" aria-pressed="${on}"><strong>${on ? '✓ ' : ''}${title}</strong><small>${text}</small></button></li>`;
  return (
    head('Kegiatan') +
    '<ul class="earth-list">' +
    (sample
      ? item('leaveSample', 'Tutup perjalanan contoh', 'Kembali ke arsipmu.')
      : item('add', 'Tambah kunjungan', 'Pilih tempat, tanggal, catatan dan foto.') +
        item('record', 'Rekam perjalanan', 'Memakai lokasi perangkat selama halaman ini terbuka.') +
        item(
          'photosMeta',
          'Baca lokasi dari foto',
          'Foto diperiksa di perangkat, lalu kamu tinjau.',
        ) +
        item(
          'import',
          'Impor Google Maps Timeline',
          'Berkas JSON hasil ekspor, dibaca di perangkat.',
        )) +
    (hasTracks
      ? toggle('tracks', 'Lintasan terekam', tracks, 'Hanya bagian yang benar-benar terekam.')
      : '') +
    (hasLinks
      ? toggle(
          'links',
          'Penghubung antartempat',
          links,
          'Garis putus-putus sesuai urutan. Bukan rute yang dilalui.',
        )
      : '') +
    (canEstimate
      ? item(
          'estimate',
          'Perkirakan rute lewat jalan',
          'Bentuk jalan yang mungkin dari Google, untuk periode ini saja.',
        )
      : '') +
    (estimated ? item('forgetRoutes', 'Hapus perkiraan rute', 'Kembali ke garis urutan.') : '') +
    item('months', 'Foto per bulan', 'Semua foto menurut tanggal.') +
    item('hide', 'Sembunyikan kegiatan', 'Kembali ke bumi tanpa penanda.') +
    '</ul>'
  );
}

export const today = dateKey;
