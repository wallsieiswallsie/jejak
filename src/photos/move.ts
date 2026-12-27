import { folderOptions, albumById, albumColors, nameTaken } from '../albums/queries.ts';
import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { change, undo } from '../model/history.ts';
import { photo } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.ts';
import { resetArchiveSelection } from './archive.ts';

export const newAlbum = '__new';
export interface MoveFields {
  target: string;
  parent: string;
  name: string;
}
export const moveView = signal<{
  key: number;
  ids: string[];
  initial: MoveFields;
  albums: string[][];
  parents: string[][];
} | null>(null);
let version = 0;

export function openMove(ids: string[], create = false) {
  const moving = ids.filter((id) => photo(id) && !photo(id)?.isDemo);
  if (!moving.length) {
    notify('Foto contoh tidak dapat dipindahkan.');
    return;
  }
  moveView.publish({
    key: ++version,
    ids: moving,
    initial: { target: create ? newAlbum : '', parent: session.albumView || '', name: '' },
    albums: folderOptions({ photosOnly: true }),
    parents: folderOptions(),
  });
  showDialog('moveAlbumDialog');
}

export function moveNameError({ target, parent, name }: MoveFields) {
  if (target !== newAlbum) return null;
  if (!name.trim()) return 'Masukkan nama album.';
  return nameTaken(name.trim(), parent || null) ? 'Nama sudah dipakai di lokasi ini.' : null;
}

export function movePhotos(list: string[], { target, parent, name }: MoveFields) {
  const ids = new Set(list);
  let reverted = false;
  change(() => {
    if (target === newAlbum) {
      target = uid();
      session.state.albums.push({
        id: target,
        name: name.trim(),
        parentId: parent || null,
        tone: session.state.albums.length % albumColors.length,
      });
    }
    for (const p of session.state.photos) {
      if (!ids.has(p.id) || p.isDemo) continue;
      const previous = albumById(p.album);
      if (previous && previous.id !== target && previous.coverPhoto === p.id) {
        Object.assign(previous, { coverPhoto: null, coverZoom: 1, coverX: 50, coverY: 50 });
        reverted = true;
      }
      p.album = target;
    }
    resetArchiveSelection();
    gallery.archiveSearch = '';
  });
  closeDialog('moveAlbumDialog');
  notify(
    ids.size + ' foto dipindahkan.' + (reverted ? ' Sampul asal kembali otomatis.' : ''),
    undo,
  );
}
