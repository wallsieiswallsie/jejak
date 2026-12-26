import { albumChildren, albumPath, albumPhotos, albumStyle, albumTone } from './queries.js';
import { photoMarkup } from '../photos/markup.js';
import { library, photoCount } from '../model/library.js';
import { escapeHtml } from '../shared/helpers.js';

function albumArt(a) {
  const designs = [
    '<circle cx="202" cy="57" r="20"/><path d="M-5 137Q50 67 109 114T249 90T320 93M-5 149Q77 113 120 136T225 110T311 121M0 164Q78 128 167 152T315 125M94 72l9 5 9-8m2-8 7 4 7-7"/>',
    '<path d="M126 135h60m-65-6q-4 10 32 10t40-10zM129 89q0 39 14 40h24q12 0 13-40zM180 93q29-7 14 12l-15 5M150 80q-12-11 0-20t-1-20M161 79q-9-9 1-16t0-16M47 138q17-24 39-26m-21 6q-24-4-21-26q16 3 21 26m15-5q14-23 23-13-2 13-23 13M224 124l8-16 8 16m-8-16v34"/>',
    '<path d="M66 139h166M85 137V88l65-32 65 32v49M80 89h140L150 49zM105 100v28m9-28v28m23-28v28m9-28v28m23-28v28m9-28v28m18-28v28M150 48V28l23 6-23 5M72 132h155M45 136v-26q-15-18 1-33 15 15 0 33m204 25v-25q-15-18 1-33 15 15 0 33"/>',
    '<circle cx="150" cy="94" r="38"/><path d="M78 94h144M95 106h110m-97 12h84m-74 12h64M150 26v17m-53 0 15 15m90-15-15 15"/>',
    '<path d="M132 161q42-48 20-104m5 55q25-39 52-29-17 31-52 29m-4-18q-36 3-46-25 25-7 46 25m0-27q-30-19-5-40 23 15 5 40m-5 70q-26-26-64-16 19 21 64 16"/>',
    '<path d="M169 40a51 51 0 1 0 33 75 55 55 0 0 1-33-75zM211 47v20m-10-10h20m-42 23v14m-7-7h14M85 112v16m-8-8h16"/>',
  ];
  return (
    '<svg viewBox="0 0 300 200" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
    (designs[albumTone(a)] || designs[0]) +
    '</svg>'
  );
}

export function albumCover(a, list = albumPhotos(a.id)) {
  const p = a.coverImage
    ? {
        data: a.coverImage,
        name: a.name,
      }
    : list.find((p) => p.id === a.coverPhoto) || (library.complete ? list[0] : null);
  return (
    '<div class="folder-image" style="' +
    albumStyle(a) +
    ';--cx:' +
    (a.coverX ?? 50) +
    '%;--cz:' +
    (a.coverZoom ?? 1) +
    ';--cy:' +
    (a.coverY ?? 50) +
    '%">' +
    (p ? photoMarkup(p, true) : albumArt(a)) +
    '</div>'
  );
}

// Selama daftar foto masih dimuat, jumlahnya memakai hitungan server.
export const albumCount = (n, k) => n + ' foto' + (k ? ' · ' + k + ' subalbum' : '');

export function albumCard(a, searching) {
  const list = albumPhotos(a.id),
    count = albumChildren(a.id).length,
    total = photoCount(a.id, list.length),
    id = escapeHtml(a.id),
    name = escapeHtml(a.name);
  return (
    '<article class="folder-card" style="' +
    albumStyle(a) +
    '"><button class="folder-open" data-open-album="' +
    id +
    '" aria-label="Buka ' +
    name +
    ', ' +
    albumCount(total, count) +
    '">' +
    albumCover(a, list) +
    '<span class="folder-name">' +
    name +
    '</span><span class="folder-count">' +
    albumCount(total, count) +
    '</span>' +
    (searching
      ? '<span class="folder-path">' + escapeHtml(albumPath(a.parentId)) + '</span>'
      : '') +
    '</button><button class="folder-more icon-btn" data-folder-menu="' +
    id +
    '" aria-label="Kelola ' +
    name +
    '">⋯</button></article>'
  );
}
