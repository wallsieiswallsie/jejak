import { cardTargets } from './views.ts';
import { photoLabel } from './photo-pick.js';
import { durationText, visitTime } from './time.js';
import { dateLabel } from '../shared/dates.js';
const mix = (a, b, u) => a + (b - a) * u;
export const thumbHeight = (width) => Math.round(((width - 10) * 2) / 3 + 32);

// Satu elemen per kunjungan yang tampil. Isi dibuat sekali, setiap frame hanya mengubah gayanya.
export function createCards(root) {
  const used = new Map();
  const heights = new Map();

  // Geometry belongs to the animation loop. React only renders changed card content.
  const targets = new Map();
  let nextKey = 0;
  function update(el, { row, zone, pick, index, album }) {
    const photo = pick.list[index];
    targets.set(el, {
      el,
      key: targets.get(el)?.key ?? ++nextKey,
      visit: row.visit.id,
      place: row.place.name,
      time: visitTime(row.visit, zone),
      duration: durationText(row.visit),
      uncertain: !!row.orderUnknown,
      photo: photo ? { ...photo } : undefined,
      index,
      total: pick.list.length,
      album: photo ? album(photo) : '',
      kind: photo ? photoLabel(photo, pick.source) : '',
      taken: photo?.dateSource === 'capture' ? dateLabel(photo.date) : '',
    });
    cardTargets.publish([...targets.values()]);
  }
  function remove(el) {
    if (targets.delete(el)) cardTargets.publish([...targets.values()]);
    el.remove();
  }
  function create(content) {
    const el = document.createElement('article');
    el.className = 'tour-card active';
    update(el, content);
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
        remove(el);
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
          update(el, content);
          if (focused) el.querySelector('.tour-more')?.focus({ preventScroll: true });
        }
        el.classList.toggle('active', big > 0.5);
        el.style.cssText = `width:${card.w.toFixed(1)}px;height:${card.h.toFixed(1)}px;transform:translate(${card.x.toFixed(1)}px,${card.y.toFixed(1)}px);opacity:${alpha.toFixed(3)};z-index:${order};--big:${big.toFixed(3)}${alpha < 0.02 ? ';visibility:hidden' : ''}`;
      }
      for (const [id, el] of used)
        if (!keep.has(id)) {
          remove(el);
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
      if (targets.size) {
        targets.clear();
        cardTargets.publish([]);
      }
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
