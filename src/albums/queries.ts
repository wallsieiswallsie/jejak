import type { Album, ID } from '../model/archive.ts';
import { getAlbumTrail } from '../model/core.js';
import { albumColors, albumNameKey } from '../model/gallery.js';
import { session } from '../model/session.ts';

export { albumColors };

export const albumById = (id: ID | null | undefined) =>
  session.state.albums.find((a) => a.id === id);

export const albumPhotos = (id?: ID | null) => session.state.photos.filter((p) => p.album === id);

export const albumChildren = (id?: ID | null) =>
  session.state.albums.filter((a) => (a.parentId || null) === (id || null));

export const albumTrail = (id?: ID | null): Album[] => getAlbumTrail(session.state.albums, id);

export const albumPath = (id?: ID | null) =>
  albumTrail(id)
    .map((a) => a.name)
    .join(' / ') || 'Semua album';

const demoTones: Record<ID, number> = { travel: 0, daily: 1, campus: 2, demoTravel: 3 };
export const albumTone = (a: Album) => a.tone ?? demoTones[a.id] ?? 0;

export const nameTaken = (name: string, parent: ID | null | undefined, except?: ID | null) =>
  albumChildren(parent).some((a) => a.id !== except && albumNameKey(a.name) === albumNameKey(name));

export function folderOptions({
  exclude,
  photosOnly = false,
}: { exclude?: ID | null; photosOnly?: boolean } = {}) {
  return session.state.albums
    .filter(
      (a) =>
        (!photosOnly || a.id !== 'demoTravel') &&
        (!exclude || !albumTrail(a.id).some((b) => b.id === exclude)),
    )
    .map((a) => [a.id, albumPath(a.id)])
    .sort((a, b) => a[1].localeCompare(b[1], 'id', { numeric: true }));
}
