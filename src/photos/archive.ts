import { signal } from '../app/signal.ts';
import { albumCard, albumCount, albumCover, type Cover, type FolderCard } from '../albums/cards.ts';
import { albumById, albumChildren, albumPhotos, albumTrail } from '../albums/queries.ts';
import type { Photo } from '../model/archive.ts';
import { orderedPhotos, photoMonths } from '../model/gallery.js';
import { library } from '../model/library.js';
import { gallery, session } from '../model/session.ts';
import { mediaService } from './source.ts';

export interface GalleryState {
  groups: { title?: string; photos: Photo[] }[];
  empty?: { title: string; hint: string };
  multi: boolean;
  chosen: ReadonlySet<string>;
}
interface Folders {
  active?: Cover;
  trail: { id: string; name: string }[];
  results: FolderCard[];
  searching: boolean;
}
export const galleryView = signal<GalleryState>({ groups: [], multi: false, chosen: new Set() });
export const folders = signal<Folders | null>(null);

const initial = {
  title: '',
  subtitle: '',
  upload: 'Tambah foto',
  canUpload: true,
  create: '+ Album baru',
  nested: false,
  albums: false,
  tools: false,
  manage: false,
  controls: false,
  here: false,
  search: '',
  sort: 'new',
  folderSearch: '',
  folderSort: 'default',
  multi: false,
  selected: 0,
  canUndo: false,
  canMove: false,
  complete: true,
  failed: false,
  loaded: 0,
  total: 0,
};
export const archiveView = signal(initial);

let visible: string[] = [];

const titles = {
  inbox: ['Ruang Tunggu', 'Foto baru menunggu di sini sampai kamu memilih album.'],
  albums: ['Album', 'Kelompokkan foto tanpa menggandakan file.'],
  timeline: ['Linimasa', 'Kenangan menurut tanggal. Tanggal berkas dapat dikoreksi.'],
};

function filteredPhotos(): Photo[] {
  const personal = session.state.photos.filter((p) => !p.isDemo);
  const photos = session.albumView
    ? session.state.photos.filter((p) => p.album === session.albumView)
    : session.view === 'inbox'
      ? personal.filter((p) => !p.album)
      : personal;
  return orderedPhotos(photos, gallery.archiveSearch, gallery.archiveSort);
}

function folderState(): Folders {
  const album = albumById(session.albumView);
  const query = album ? '' : gallery.folderSearch.trim().toLocaleLowerCase('id');
  const list = query
    ? session.state.albums.filter((it) => it.name.toLocaleLowerCase('id').includes(query))
    : albumChildren(session.albumView);
  if (!album && gallery.folderSort === 'name')
    list.sort((x, y) => x.name.localeCompare(y.name, 'id', { numeric: true }));
  return {
    active: album ? albumCover(album, albumPhotos(album.id)) : undefined,
    trail: album ? albumTrail(album.id).map(({ id, name }) => ({ id, name })) : [],
    results: list.map((it) => albumCard(it, !!query)),
    searching: !!query,
  };
}

function emptyText(inAlbum: boolean, hasChildren: boolean) {
  if (!library.complete)
    return ['Foto masih dimuat', 'Hasilnya muncul begitu daftar foto selesai dibaca.'];
  if (gallery.archiveSearch) return ['Tidak ada hasil', 'Coba kata kunci lain.'];
  if (session.view === 'inbox') return ['Ruang Tunggu masih kosong', titles.inbox[1]];
  return [
    hasChildren ? 'Belum ada foto langsung di sini' : 'Belum ada foto',
    inAlbum
      ? 'Pilih “Tambah foto” untuk mengisi album ini atau buat subalbum.'
      : 'Tambahkan foto kenangan dari perangkatmu.',
  ];
}

const monthTitle = (month: string) =>
  new Date(month + '-01T12:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

export function renderArchive() {
  if (session.albumView && !albumById(session.albumView)) {
    session.albumView = null;
    gallery.archiveSearch = '';
    resetArchiveSelection();
  }
  const view = session.view === 'journal' ? 'inbox' : session.view;
  const albums = view === 'albums';
  const album = albumById(session.albumView);
  const overview = albums && !album;
  const list = albums ? folderState() : null;
  const direct = album ? albumPhotos(album.id).length : 0;
  const photos = overview ? [] : filteredPhotos();
  visible = photos.map((p) => p.id);

  folders.publish(list);
  const state: GalleryState = {
    groups: [],
    multi: gallery.archiveMulti && !overview,
    chosen: new Set(overview ? [] : gallery.archiveSelected),
  };
  if (!overview && !photos.length) {
    const [title, hint] = emptyText(!!album, !!album && !!list?.results.length);
    state.empty = { title, hint };
  } else if (!overview) {
    const snapshot = photos.map((p) => ({ ...p }));
    state.groups =
      view === 'timeline'
        ? photoMonths(snapshot).map(({ month, photos }: { month: string; photos: Photo[] }) => ({
            title: monthTitle(month),
            photos,
          }))
        : [{ photos: snapshot }];
  }
  galleryView.publish(state);

  let [title, subtitle] = titles[view];
  if (album) {
    title = album.name;
    subtitle = albumCount(direct, list?.results.length ?? 0);
  } else if (albums)
    subtitle =
      albumChildren(null).length +
      ' album utama · ' +
      session.state.albums.filter((it) => it.parentId).length +
      ' subalbum';
  archiveView.publish({
    title,
    subtitle,
    upload: album ? '+ Tambah foto' : 'Tambah foto',
    canUpload: !overview && album?.id !== 'demoTravel',
    create: album ? '+ Subalbum' : '+ Album baru',
    nested: !!album,
    albums,
    tools: overview,
    manage: !!album,
    controls: !overview && !(album && !direct && !gallery.archiveMulti),
    here: !!direct,
    search: gallery.archiveSearch,
    sort: gallery.archiveSort,
    folderSearch: gallery.folderSearch,
    folderSort: gallery.folderSort,
    multi: gallery.archiveMulti,
    selected: gallery.archiveSelected.size,
    canUndo: !!session.undoStack.length,
    canMove: !!mediaService()?.canMove(),
    complete: library.complete,
    failed: library.failed,
    loaded: library.loaded,
    total: library.total,
  });
}

export function togglePhotoSelection(id: string) {
  if (!gallery.archiveSelected.delete(id)) gallery.archiveSelected.add(id);
  renderArchive();
}
export function resetArchiveSelection() {
  gallery.archiveSelected.clear();
  gallery.archiveMulti = false;
}
type Filters = Pick<
  typeof gallery,
  'archiveSearch' | 'archiveSort' | 'folderSearch' | 'folderSort'
>;
export function filterArchive(fields: Partial<Filters>) {
  Object.assign(gallery, fields);
  renderArchive();
}
export function toggleMulti() {
  gallery.archiveMulti = !gallery.archiveMulti;
  if (!gallery.archiveMulti) gallery.archiveSelected.clear();
  renderArchive();
}
export function cancelSelection() {
  resetArchiveSelection();
  renderArchive();
}
export function selectAll() {
  for (const id of visible) gallery.archiveSelected.add(id);
  renderArchive();
}

// Jumlah di menu. Tanda + berarti daftar foto akun belum lengkap.
export const unsorted = () =>
  session.state.photos.filter((p) => !p.album && !p.isDemo).length + (library.complete ? '' : '+');
