import { defaultState } from './defaults.js';

// Only session.state is included in backups. UI and database handles stay local.
export const session = {
  state: defaultState(),
  selected: null,
  panel: 'style',
  view: 'journal',
  pageTarget: 0,
  albumView: null,
  undoStack: [],
  dialogAction: null,
  readMode: false,
  coverMode: false,
  selectedIds: new Set(),
  multiMode: false,
  redoStack: [],
  zoom: 'fit',
  paperScope: 'journal',
  inlineEdit: false,
  editorSingle: false,
  resizeFrame: 0,
  readerLogicalLeaf: 0,
  clipboard: [],
};

export const storage = {
  loadingArchive: true,
  readFailed: false,
};

export const gallery = {
  replacingPhoto: null,
  uploadIntent: null,
  importGeneration: 0,
  failedImports: [],
  archiveSearch: '',
  archiveMulti: false,
  archiveSelected: new Set(),
  movingIds: [],
  previewPhotoId: null,
};
