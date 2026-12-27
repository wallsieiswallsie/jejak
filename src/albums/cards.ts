import { library, photoCount } from '../model/library.js';
import type { Album, Photo } from '../model/archive.ts';
import { albumChildren, albumPath, albumPhotos, albumTone } from './queries.ts';

export interface Cover {
  tone: number;
  x: number;
  y: number;
  zoom: number;
  photo?: Photo;
}
export interface FolderCard {
  id: string;
  name: string;
  count: string;
  path?: string;
  image: Cover;
}

export function albumCover(a: Album, list: Photo[] = albumPhotos(a.id)): Cover {
  const p = a.coverImage
    ? { id: a.id, date: '', data: a.coverImage, name: a.name }
    : list.find((p) => p.id === a.coverPhoto) || (library.complete ? list[0] : null);
  return {
    tone: albumTone(a),
    x: a.coverX ?? 50,
    y: a.coverY ?? 50,
    zoom: a.coverZoom ?? 1,
    photo: p ? { ...p } : undefined,
  };
}

// Selama daftar foto masih dimuat, jumlahnya memakai hitungan server.
export const albumCount = (photos: number, children: number) =>
  photos + ' foto' + (children ? ' · ' + children + ' subalbum' : '');

export function albumCard(a: Album, searching: boolean): FolderCard {
  const list: Photo[] = albumPhotos(a.id);
  return {
    id: a.id,
    name: a.name,
    count: albumCount(photoCount(a.id, list.length), albumChildren(a.id).length),
    path: searching ? albumPath(a.parentId) : undefined,
    image: albumCover(a, list),
  };
}
