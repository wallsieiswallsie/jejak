import { photoMarkup } from '../photos/markup.js';
import { dateLabel } from '../shared/dates.js';
import { escapeHtml } from '../shared/helpers.js';
import { photoLabel } from './photo-pick.js';
import { durationText, visitTime } from './time.js';

const mix = (a, b, u) => a + (b - a) * u;
export const thumbHeight = (width) => Math.round(((width - 10) * 2) / 3 + 32);

function shotHtml(visit, { list, source }, index) {
  if (!list.length) return '';
  const photo = list[index];
  const more =
    list.length > 1
      ? `<button type="button" class="tour-more" data-earth="nextPhoto" data-id="${escapeHtml(visit.id)}" aria-label="Foto ${index + 1} dari ${list.length}. Lihat berikutnya">${index + 1}/${list.length} ›</button>`
      : '';
  return `<div class="tour-shot"><button type="button" data-preview-photo="${escapeHtml(photo.id)}" aria-label="Buka foto ${escapeHtml(photo.name)}">${photoMarkup(photo, true)}</button><span class="tour-kind">${photoLabel(photo, source)}</span>${more}</div>`;
}

function cardHtml({ row, zone, pick, index, album }) {
  const time = visitTime(row.visit, zone);
  const length = durationText(row.visit);
  const photo = pick.list[index];
  // Tanggal pengambilan hanya disebut bila sudah terverifikasi, terpisah dari jam kunjungan.
  const taken = photo?.dateSource === 'capture' ? 'Diambil ' + dateLabel(photo.date) + ' · ' : '';
  return `${shotHtml(row.visit, pick, index)}<h2>${escapeHtml(row.place.name)}</h2>
    <div class="tour-text"><p>${escapeHtml(time.date)}</p><p>${escapeHtml(time.time)}${length ? ' · ' + length : ''}</p>${
      row.orderUnknown ? '<p>Urutan pada hari ini belum pasti.</p>' : ''
    }${photo ? `<p class="tour-file">${taken}${escapeHtml(photo.name)} · ${escapeHtml(album(photo))}</p>` : ''}</div>`;
}

// Satu elemen per kunjungan yang tampil. Isi dibuat sekali, setiap frame hanya mengubah gayanya.
export function createCards(root) {
  const used = new Map();
  const heights = new Map();

  function create(content) {
    const el = document.createElement('article');
    el.className = 'tour-card active';
    el.innerHTML = cardHtml(content);
    return el;
  }
  return {
    height(content, width) {
      const key = content.row.visit.id + '|' + width;
      if (!heights.has(key)) {
        const el = create(content);
        el.style.cssText = `width:${width}px;visibility:hidden`;
        root.append(el);
        heights.set(key, el.offsetHeight);
        el.remove();
      }
      return heights.get(key);
    },
    draw(list) {
      const keep = new Set();
      for (const { content, card, big, alpha, order } of list) {
        const { id } = content.row.visit;
        keep.add(id);
        let el = used.get(id);
        if (!el) {
          el = create(content);
          el.dataset.visit = id;
          el.dataset.photo = content.index;
          root.append(el);
          used.set(id, el);
        } else if (el.dataset.photo !== String(content.index)) {
          el.dataset.photo = content.index;
          const focused = el.contains(document.activeElement);
          el.innerHTML = cardHtml(content);
          if (focused) el.querySelector('.tour-more')?.focus({ preventScroll: true });
        }
        el.classList.toggle('active', big > 0.5);
        el.style.cssText = `width:${card.w.toFixed(1)}px;height:${card.h.toFixed(1)}px;transform:translate(${card.x.toFixed(1)}px,${card.y.toFixed(1)}px);opacity:${alpha.toFixed(3)};z-index:${order};--big:${big.toFixed(3)}${alpha < 0.02 ? ';visibility:hidden' : ''}`;
      }
      for (const [id, el] of used)
        if (!keep.has(id)) {
          el.remove();
          used.delete(id);
        }
    },
    // Data atau foto berubah: isi dan ukuran disusun ulang pada frame berikutnya.
    reset() {
      heights.clear();
      for (const el of used.values()) el.dataset.photo = '';
    },
    clear() {
      heights.clear();
      for (const el of used.values()) el.remove();
      used.clear();
    },
  };
}

export const mixCard = (a, b, u) => ({
  dx: mix(a.dx, b.dx, u),
  dy: mix(a.dy, b.dy, u),
  w: mix(a.w, b.w, u),
  h: mix(a.h, b.h, u),
});
