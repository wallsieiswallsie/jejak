import type { Archive, ID, Item, Side } from './archive.ts';
import { defaultState } from './defaults.js';

export interface Destination {
  journalId: ID;
  spreadId: ID;
  side: Side;
}
export type UploadIntent = {
  kind: 'archive' | 'add' | 'replace';
  album?: ID;
  destination?: string;
  itemId?: ID;
} & Partial<Destination>;

// Only session.state is included in backups. UI and database handles stay local.
export const session = {
  state: defaultState() as unknown as Archive,
  selected: null as ID | null,
  panel: 'style',
  view: 'journal' as 'journal' | 'inbox' | 'albums' | 'timeline',
  pageTarget: 0 as Side,
  albumView: null as ID | null,
  undoStack: [] as Archive[],
  readMode: false,
  coverMode: false,
  selectedIds: new Set<ID>(),
  multiMode: false,
  redoStack: [] as Archive[],
  zoom: 'fit' as 'fit' | number,
  paperScope: 'journal',
  inlineEdit: false,
  editorSingle: false,
  fullSpread: false,
  guides: false,
  resizeFrame: 0,
  readerLogicalLeaf: 0,
  clipboard: [] as Item[],
};

export const storage = {
  loadingArchive: true,
  readFailed: false,
};

export const gallery = {
  replacingPhoto: null as (Destination & { itemId: ID }) | null,
  uploadIntent: null as UploadIntent | null,
  importGeneration: 0,
  failedImports: [] as (File | { driveId: string })[],
  failedDestination: undefined as string | undefined,
  archiveSearch: '',
  archiveSort: 'new',
  folderSearch: '',
  folderSort: 'default',
  archiveMulti: false,
  archiveSelected: new Set<ID>(),
};
