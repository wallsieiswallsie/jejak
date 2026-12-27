import { clusterPins } from './cluster.js';

// Satu tombol DOM per tempat atau cluster yang terlihat, tidak pernah per sampel GPS.
export function createPins(root) {
  const used = new Map();

  function button(key) {
    let el = used.get(key);
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      const mark = document.createElement('span');
      mark.className = 'pin-mark';
      mark.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'pin-name';
      el.append(mark, name);
      root.append(el);
      used.set(key, el);
    }
    return el;
  }
  return {
    draw(groups, project, frame, { active, names, named = null, seen = null, limit = 160 }) {
      const visible = [];
      for (const group of groups) {
        const p = project(group.place.lat, group.place.lon);
        if (
          !p.visible ||
          p.x < -30 ||
          p.y < -30 ||
          p.x > frame.width + 30 ||
          p.y > frame.height + 50
        )
          continue;
        visible.push({ x: p.x, y: p.y, group, solo: group.place.id === active });
      }
      // Tempat aktif tidak pernah tersembunyi di dalam cluster.
      visible.sort((a, b) => b.solo - a.solo);
      // Dalam tur setiap titik adalah lingkaran kecil, jadi hanya yang benar-benar bertumpuk disatukan.
      const clusters = clusterPins(visible, seen ? 12 : undefined);
      const keep = new Set();
      const few = names || clusters.length <= 6;
      for (const c of clusters.slice(0, limit)) {
        const first = c.items[0].group;
        const many = c.items.length > 1;
        const label = few && (!named || named(first.place.id, c));
        const key = (many ? 'c:' : 'p:') + first.place.id;
        keep.add(key);
        const el = button(key);
        const state = [
          c.items.length,
          first.visits.length,
          first.place.name,
          c.solo,
          label,
          seen && c.items.some((item) => seen(item.group.place.id)),
        ].join('|');
        if (el.dataset.state !== state) {
          el.dataset.state = state;
          const visited = seen && c.items.some((item) => seen(item.group.place.id));
          el.className =
            'earth-pin' +
            (many ? ' cluster' : '') +
            (c.solo ? ' active' : '') +
            (seen ? (visited ? ' node' : ' node later') : '');
          el.dataset.earth = many ? 'cluster' : 'place';
          el.firstChild.textContent = many ? c.items.length : '';
          el.lastChild.textContent = many || !(label || (c.solo && !named)) ? '' : first.place.name;
          el.setAttribute(
            'aria-label',
            many
              ? c.items.length + ' tempat berdekatan. Perbesar.'
              : first.place.name + ', ' + first.visits.length + ' kunjungan',
          );
        }
        el.members = c.items.map((item) => item.group.place.id);
        el.dataset.id = first.place.id;
        el.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px)`;
      }
      for (const [key, el] of used)
        if (!keep.has(key)) {
          el.remove();
          used.delete(key);
        }
      return clusters.length;
    },
    clear() {
      for (const el of used.values()) el.remove();
      used.clear();
    },
  };
}
