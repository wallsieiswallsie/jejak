import { coveredShare, layoutCards, leader, visibleShare } from './annotate.js';
import { clamp, globeProjection, localProjection } from './geo.js';
import { visitPhotos } from './photo-pick.js';
import { mixCard, thumbHeight } from './tour-cards.js';
import { ease, evaluate, stopTime } from './tour.js';

const chain = 8;

// Menentukan kartu foto mana yang tampil pada waktu t, posisinya dan garis penunjuknya.
// Tata letak dihitung pada kamera pemberhentian, lalu diinterpolasi selama perpindahan.
export function createMemories({
  tour,
  route,
  cards,
  places,
  photos,
  zone,
  album,
  chosen,
  broken,
}) {
  const { scenes } = tour;
  const picks = new Map(),
    layouts = new Map();
  let live = new Map(); // sisi kartu selama pengguna menggerakkan kamera sendiri
  let space = null;

  const pick = (i) => {
    if (!picks.has(i)) {
      const { visit } = scenes[i].row;
      const found = visitPhotos(visit, photos);
      picks.set(i, { ...found, list: found.list.filter((p) => !broken.has(p.id)) });
    }
    return picks.get(i);
  };
  const content = (i) => {
    const { row } = scenes[i];
    const mine = pick(i);
    const index = mine.list.length ? (chosen.get(row.visit.id) ?? 0) % mine.list.length : 0;
    return { row, zone, pick: mine, index, album };
  };

  function earlier(index, count) {
    const out = [];
    for (let i = index - 1; i >= 0 && out.length < count; i--) if (pick(i).list.length) out.push(i);
    return out;
  }
  // Rangkuman memilih foto merata dari seluruh perjalanan, tidak hanya dari bagian akhirnya.
  function spread(count) {
    const all = earlier(scenes.length - 1, Infinity);
    if (all.length <= count) return all;
    return Array.from(
      { length: count },
      (_, k) => all[count === 1 ? 0 : Math.round((k * (all.length - 1)) / (count - 1))],
    );
  }

  function items(index, end, project) {
    const list = [index, ...(end ? spread(space.many) : earlier(index, space.few))];
    return list.map((i) => {
      const { place } = scenes[i].row;
      const main = i === index;
      const w = main ? space.main : space.thumb;
      return {
        id: i,
        ...project(place.lat, place.lon),
        w,
        h: main ? cards.height(content(i), w) : thumbHeight(w),
        main,
      };
    });
  }

  const inside = (p, { width, height }) =>
    p.visible && p.x > 0 && p.y > 0 && p.x < width && p.y < height;

  function arrange(list, state, end, project, frame, before) {
    const nodes = [];
    for (const { place } of places) {
      const p = project(place.lat, place.lon);
      if (inside(p, frame) && nodes.push(p) >= 80) break;
    }
    const path = [];
    // Segmen berikutnya ikut dihitung agar kartu aktif tidak menutup garis yang akan tumbuh.
    const next = end ? null : route.segment(state.index + 1);
    for (const segment of [...route.at(state).done.slice(-12), ...(next ? [next] : [])])
      for (const { points } of segment.pieces) {
        const step = Math.max(1, Math.floor(points.length / 24));
        let last = null;
        for (let i = 0; i < points.length; i += step) {
          const p = project(...points[i]);
          if (last?.visible && p.visible) {
            const n = clamp(Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 40), 1, 14);
            for (let k = 1; k <= n; k++)
              path.push({
                x: last.x + ((p.x - last.x) * k) / n,
                y: last.y + ((p.y - last.y) * k) / n,
              });
          }
          last = p;
        }
      }
    return layoutCards(
      list.filter((item) => inside(item, frame)),
      { area: space.area(end), blocks: space.blocks, nodes, path },
      before,
    );
  }

  // Rantai pendek menjaga sisi kartu dari satu kunjungan ke berikutnya, dan tetap sama saat seek.
  function layout(index, end = false) {
    const key = end ? 'akhir' : index;
    if (!layouts.has(key)) {
      const view = end ? tour.end.camera : scenes[index].camera;
      const { frame } = space;
      const { project } = (view.span < 820 ? localProjection : globeProjection)(view, frame);
      const before = end ? layout(index) : index % chain ? layout(index - 1) : new Map();
      const state = evaluate(tour, stopTime(tour, index));
      layouts.set(key, arrange(items(index, end, project), state, end, project, frame, before));
    }
    return layouts.get(key);
  }

  function entries(state, own, project, frame, still) {
    const { index, travel, closing } = state;
    const list = [];
    const add = (i, place, big, alpha = 1, lead = 1) =>
      place && list.push({ i, place, big, alpha, lead });
    // Foto baru muncul sesudah garis penunjuknya selesai ditarik. Keduanya memakai waktu virtual.
    const lead = still ? 1 : clamp(state.since / 0.23, 0, 1);
    const reveal = still ? 1 : clamp((state.since - 0.2) / 0.28, 0, 1);
    if (!own) {
      const end = state.ended;
      const now = items(index, end, project).filter((item) => state.arrived || !item.main);
      live = arrange(now, state, end, project, frame, live);
      for (const { id, main } of now)
        add(id, live.get(id), main ? 1 : 0, main ? reveal : 1, main ? lead : 1);
      return list;
    }
    const now = layout(index);
    if (state.arrived) {
      const last = closing ? layout(index, true) : null;
      const e = ease(closing);
      for (const [i, place] of now) {
        const next = last?.get(i);
        const main = i === index;
        add(
          i,
          next ? mixCard(place, next, e) : place,
          main ? 1 : 0,
          main ? reveal : last && !next ? 1 - closing * 2 : 1,
          main ? lead : 1,
        );
      }
      for (const [i, place] of last ?? [])
        if (!now.has(i)) add(i, place, i === index ? 1 : 0, closing * 2 - 1);
      live = last && closing > 0.5 ? last : now;
      return list;
    }
    const e = ease(travel);
    const old = layout(index - 1);
    for (const [i, place] of old) {
      const next = now.get(i);
      const main = i === index - 1;
      const photo = pick(i).list.length > 0;
      if (next && photo) add(i, mixCard(place, next, e), main ? 1 - e : 0);
      else add(i, place, main ? 1 : 0, 1 - travel * 2.5);
    }
    for (const [i, place] of now) if (i !== index && !old.has(i)) add(i, place, 0, travel * 2 - 1);
    live = now;
    return list;
  }

  return {
    // Panggung berubah ukuran atau isi foto berubah.
    resize(next) {
      space = next;
      picks.clear();
      layouts.clear();
      cards.reset();
    },
    photos: pick,
    at(state, { own, project, frame, still }) {
      const area = space.area(state.closing > 0);
      const drawn = [],
        leaders = [],
        taken = [];
      const list = entries(state, own, project, frame, still);
      list.sort((a, b) => b.big - a.big || b.i - a.i);
      list.forEach(({ i, place, big, alpha, lead }, order) => {
        const { lat, lon } = scenes[i].row.place;
        const p = project(lat, lon);
        if (!inside(p, frame)) return; // di balik bumi atau di luar layar
        const card = { x: p.x + place.dx, y: p.y + place.dy, w: place.w, h: place.h };
        let shown = clamp(alpha, 0, 1);
        shown *= clamp((visibleShare(card, area) - 0.55) / 0.35, 0, 1);
        shown *= 1 - clamp(coveredShare(card, taken) * 6, 0, 1);
        if (shown > 0.3) taken.push(card);
        drawn.push({ content: content(i), card, big, alpha: shown, order: list.length - order });
        const line = leader(p, card, i === state.index && state.arrived ? 12 : 8);
        const strength =
          i === state.index && alpha < 1 && lead <= 1 && state.arrived
            ? clamp((visibleShare(card, area) - 0.55) / 0.35, 0, 1)
            : shown;
        if (line && lead > 0 && strength > 0.02)
          leaders.push({
            from: line.from,
            to: {
              x: line.from.x + (line.to.x - line.from.x) * lead,
              y: line.from.y + (line.to.y - line.from.y) * lead,
            },
            alpha: strength,
          });
      });
      const shown = drawn.filter((entry) => entry.alpha > 0.3);
      const named = new Set(shown.map((entry) => entry.content.row.place.id));
      // Label nama hanya untuk tempat tanpa kartu, bila ruang di kanannya kosong.
      const free = (id, { x, y }) =>
        !named.has(id) &&
        x + 130 < frame.width &&
        !coveredShare({ x: x + 16, y: y - 14, w: 114, h: 28 }, taken);
      return { cards: drawn, leaders, free };
    },
  };
}
