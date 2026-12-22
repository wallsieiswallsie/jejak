import { getAlbumTrail } from '../model/core.js';
import { albumColors, albumNameKey } from '../model/gallery.js';
import { session } from '../model/session.js';
import { escapeHtml } from '../shared/helpers.js';

export { albumColors };

export const albumById = (id) => session.state.albums.find((a) => a.id === id);

export const albumPhotos = (id) => session.state.photos.filter((p) => p.album === id);

export const albumChildren = (id) =>
  session.state.albums.filter((a) => (a.parentId || null) === (id || null));

export const albumTrail = (id) => getAlbumTrail(session.state.albums, id);

export const albumPath = (id) =>
  albumTrail(id)
    .map((a) => a.name)
    .join(' / ') || 'Semua album';

export const albumTone = (a) =>
  a.tone ??
  {
    travel: 0,
    daily: 1,
    campus: 2,
    demoTravel: 3,
  }[a.id] ??
  0;

export const albumStyle = (a) => {
  const [, tab, paper, pen] = albumColors[albumTone(a)] || albumColors[0];
  return '--tab:' + tab + ';--tint:' + paper + ';--pen:' + pen;
};

export const nameTaken = (name, parent, except) =>
  albumChildren(parent).some((a) => a.id !== except && albumNameKey(a.name) === albumNameKey(name));

export function folderOptions({ exclude, photosOnly = false } = {}) {
  return session.state.albums
    .filter(
      (a) =>
        (!photosOnly || a.id !== 'demoTravel') &&
        (!exclude || !albumTrail(a.id).some((b) => b.id === exclude)),
    )
    .map((a) => [a.id, albumPath(a.id)])
    .sort((a, b) =>
      a[1].localeCompare(b[1], 'id', {
        numeric: true,
      }),
    )
    .map(
      ([id, label]) => '<option value="' + escapeHtml(id) + '">' + escapeHtml(label) + '</option>',
    )
    .join('');
}
