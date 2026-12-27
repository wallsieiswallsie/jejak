import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import type { Album } from '../model/archive.ts';
import { change, undo } from '../model/history.ts';
import { photoCount } from '../model/library.js';
import { gallery, session } from '../model/session.ts';
import { resetArchiveSelection } from '../photos/archive.ts';
import { uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.ts';
import {
  albumById,
  albumChildren,
  albumColors,
  albumPath,
  albumPhotos,
  albumTone,
  albumTrail,
  folderOptions,
  nameTaken,
} from './queries.ts';

export type Options = string[][];
export const folderMenuView = signal<{
  id: string;
  name: string;
  path: string;
  canUpload: boolean;
  canRemove: boolean;
} | null>(null);
export const folderEditor = signal<{
  key: number;
  id: string | null;
  name: string;
  parent: string;
  tone: number;
  options: Options;
} | null>(null);
export interface FolderFields {
  name: string;
  parent: string;
  tone: string;
}

const empty = (id: string) => !albumChildren(id).length && !photoCount(id, albumPhotos(id).length);

export function folderMenu(id: string | null) {
  const album = albumById(id);
  if (!album) return;
  folderMenuView.publish({
    id: album.id,
    name: album.name,
    path: albumPath(album.parentId),
    canUpload: album.id !== 'demoTravel',
    canRemove: album.id !== 'demoTravel' && empty(album.id),
  });
  showDialog('folderMenu');
}

export function removeFolder(id: string) {
  const album = albumById(id);
  if (!album || !empty(id)) return;
  closeDialog('folderMenu');
  if (session.albumView === id) session.albumView = album.parentId || null;
  change(() => (session.state.albums = session.state.albums.filter((it) => it.id !== id)));
  notify('Album kosong dihapus.', undo);
}

let version = 0;
export function editFolder(id: string | null, parent = albumById(id)?.parentId || '') {
  const album = albumById(id);
  folderEditor.publish({
    key: ++version,
    id: album?.id ?? null,
    name: album?.name ?? '',
    parent,
    tone: album ? albumTone(album) : session.state.albums.length % albumColors.length,
    options: folderOptions({ exclude: album?.id }),
  });
  showDialog('folderEditor', 'folderName');
}

export function folderNameError(id: string | null, name: string, parent: string) {
  const album = albumById(id);
  const value = name.trim();
  if (!value) return 'Masukkan nama album.';
  const same = album && value === album.name && (album.parentId || '') === parent;
  return !same && nameTaken(value, parent || null, album?.id)
    ? 'Nama sudah dipakai di lokasi ini.'
    : null;
}

export function saveFolder(id: string | null, fields: FolderFields) {
  const album: Album | undefined = albumById(id);
  const parentId = fields.parent || null;
  if (album && albumTrail(parentId).some((p) => p.id === album.id)) return;
  const values = { name: fields.name.trim(), parentId, tone: Number(fields.tone) };
  closeDialog('folderEditor');
  gallery.folderSearch = '';
  if (!album && session.albumView !== parentId) {
    session.albumView = parentId;
    gallery.archiveSearch = '';
    resetArchiveSelection();
  }
  change(() => {
    if (album) Object.assign(album, values);
    else session.state.albums.push({ id: uid(), ...values });
  });
  notify(
    album ? 'Pengaturan album diperbarui.' : (parentId ? 'Subalbum' : 'Album') + ' dibuat.',
    undo,
  );
}
