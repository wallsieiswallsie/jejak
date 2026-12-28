import { project, onLeaf, validArt, validLinks } from './editorial.js';
import { copyJourney, validJourney } from './journey.js';
import { mediaId } from '../shared/media.js';

const PAGE_RATIO = 0.76;

/** @param {Date | number | string} [value] */
export const localDate = (value = new Date()) => {
  const d = new Date(value);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
};

export const fitPage = (width, height, count = 1) =>
  Math.max(0, Math.min(width / count, height * PAGE_RATIO));

export const copyState = (s) => ({
  ...s,
  journals: JSON.parse(JSON.stringify(s.journals)),
  albums: s.albums.map((a) => ({
    ...a,
  })),
  photos: s.photos.map((p) => ({
    ...p,
  })),
  stickers: (s.stickers || []).map((a) => ({
    ...a,
  })),
  ...copyJourney(s),
});

export const basicState = (s) =>
  !!(
    s &&
    Array.isArray(s.journals) &&
    s.journals.length &&
    s.journals.every(
      (j) =>
        j &&
        Array.isArray(j.spreads) &&
        j.spreads.length &&
        j.spreads.every((sp) => sp && Array.isArray(sp.items)),
    ) &&
    Array.isArray(s.photos) &&
    Array.isArray(s.albums) &&
    (!s.stickers || Array.isArray(s.stickers))
  );

export function getAlbumTrail(albums, id) {
  const byId = new Map(albums.map((a) => [a.id, a])),
    seen = new Set(),
    trail = [];
  while (id && byId.has(id) && !seen.has(id)) {
    seen.add(id);
    const a = byId.get(id);
    trail.push(a);
    id = a.parentId;
  }
  return trail.reverse();
}

export function validFolders(albums, photos, references = false) {
  const known = new Map(albums.map((a) => [a.id, a])),
    owners = new Map(photos.map((p) => [p.id, p.album])),
    done = new Set();
  for (const a of albums) {
    if (
      a.coverZoom != null &&
      (!Number.isFinite(a.coverZoom) || a.coverZoom < 1 || a.coverZoom > 2.5)
    )
      return false;
    if (a.tone != null && (!Number.isInteger(a.tone) || a.tone < 0 || a.tone > 5)) return false;
    if ([a.coverX, a.coverY].some((v) => v != null && (!Number.isFinite(v) || v < 0 || v > 100)))
      return false;
    if (a.coverPhoto != null && (owners.get(a.coverPhoto) !== a.id || a.coverImage != null))
      return false;
    if (
      a.coverImage != null &&
      (typeof a.coverImage !== 'string' ||
        !(
          (references && mediaId(a.coverImage)) ||
          /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(a.coverImage)
        ))
    )
      return false;
    const visiting = new Set();
    let id = a.id;
    while (id != null && !done.has(id)) {
      if (!known.has(id) || visiting.has(id)) return false;
      visiting.add(id);
      id = known.get(id).parentId;
    }
    visiting.forEach((k) => done.add(k));
  }
  return true;
}

// references hanya untuk keadaan akun saat berjalan. Berkas cadangan wajib memuat gambarnya sendiri.
export function validateBackup(s, { references = false } = {}) {
  const image = (value) =>
    typeof value === 'string' &&
    (value.startsWith('data:image/') || (references && !!mediaId(value)));
  if (!basicState(s)) return false;
  const ids = (a) =>
    a.every((x) => x && typeof x.id === 'string' && x.id.length) &&
    new Set(a.map((x) => x.id)).size === a.length;
  if (!ids(s.journals) || !ids(s.photos) || !ids(s.albums) || !ids(s.stickers || [])) return false;
  const photos = new Set(s.photos.map((p) => p.id)),
    albums = new Set(s.albums.map((a) => a.id)),
    stickers = new Set((s.stickers || []).map((a) => a.id));
  if (
    !s.photos.every(
      (p) =>
        typeof p.name === 'string' &&
        typeof p.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(p.date) &&
        (!p.album || albums.has(p.album)) &&
        (p.isDemo || image(p.data)),
    )
  )
    return false;
  if (
    !s.albums.every((a) => typeof a.name === 'string') ||
    !(s.stickers || []).every((a) => typeof a.name === 'string' && image(a.data))
  )
    return false;
  if (!validFolders(s.albums, s.photos, references) || !validJourney(s)) return false;
  return s.journals.every(
    (j) =>
      typeof j.name === 'string' &&
      ids(j.spreads) &&
      j.spreads.every(
        (sp) =>
          ids(sp.items) &&
          validLinks(sp.items) &&
          sp.items.every(
            (it) =>
              [0, 1].includes(it.page) &&
              [undefined, 'page', 'spread'].includes(it.scope) &&
              (it.art === undefined || validArt(it.art)) &&
              ['text', 'photo', 'label', 'tape', 'sticker', 'customSticker', 'shape'].includes(
                it.type,
              ) &&
              ['x', 'y', 'w'].every((k) => Number.isFinite(it[k])) &&
              (it.type !== 'photo' || photos.has(it.photo)) &&
              (it.type !== 'customSticker' || stickers.has(it.stickerId)),
          ),
      ),
  );
}

export // Batch placement uses only empty leaves. Existing objects are never overwritten or moved.
function planPhotos(j, leaf, n, fresh = false) {
  const total = j.spreads.length * 2,
    slots = [],
    additional = [];
  if (n === 1 && !fresh && leaf < total) {
    const items = j.spreads[Math.floor(leaf / 2)].items
      .filter((it) => onLeaf(it, leaf % 2) && !it.hidden)
      .map((it) => project(it, leaf % 2));
    if (!items.length)
      return {
        slots: [
          {
            leaf,
            x: 12,
            y: 20,
            w: 76,
          },
        ],
        extra: 0,
        starts: leaf,
      };
    // Conservative visual bounds, favouring an empty corner. Existing overlap is never modified.
    const overlaps = (a, b) =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const occupied = items.map((it) => ({
      x: it.x - 3,
      y: it.y - 3,
      w: it.w + 6,
      h:
        it.type === 'photo'
          ? (it.w * 0.76) / (it.photoRatio || 1.35) + 14
          : it.type === 'text'
            ? Math.max(
                18,
                (it.size || 7) *
                  0.76 *
                  (Math.ceil(
                    String(it.text || '').length / Math.max(1, (it.w / (it.size || 7)) * 1.7),
                  ) +
                    1),
              )
            : it.type === 'shape'
              ? (it.w * 0.76) / (it.ratio || 1.6) + 5
              : 22,
    }));
    for (const w of [70, 55, 42, 32]) {
      const h = (w * 0.76) / 1.35 + 12;
      for (let y = 5; y + h <= 96; y += 8)
        for (let x = 5; x + w <= 96; x += 8)
          if (
            !occupied.some((b) =>
              overlaps(
                {
                  x,
                  y,
                  w,
                  h,
                },
                b,
              ),
            )
          )
            return {
              slots: [
                {
                  leaf,
                  x,
                  y,
                  w,
                },
              ],
              extra: 0,
              starts: leaf,
            };
    }
    return {
      slots: [
        {
          leaf,
          x: 12,
          y: 28,
          w: 75,
        },
      ],
      extra: 0,
      starts: leaf,
      overlap: true,
    };
  }
  let next = total;
  if (
    !fresh &&
    leaf < total &&
    !j.spreads[Math.floor(leaf / 2)].items.some((it) => onLeaf(it, leaf % 2))
  )
    additional.push(leaf);
  if (!fresh && leaf >= total) next = Math.max(total, leaf);
  while (slots.length < n) {
    const p = additional.length ? additional.shift() : next++;
    const remaining = n - slots.length,
      num = Math.min(2, remaining);
    for (let k = 0; k < num; k++)
      slots.push({
        leaf: p,
        x: 13,
        y: num === 1 ? 20 : 4 + k * 47,
        w: 74,
      });
  }
  const last = Math.max(...slots.map((s) => s.leaf));
  return {
    slots,
    extra: Math.max(0, Math.ceil((last + 1 - total) / 2)),
    starts: slots[0].leaf,
  };
}
