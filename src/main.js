import { render } from './ui/render.js';
import { bindStorageSimulation } from './cloud/simulation.js';
import { bindFolders } from './albums/events.js';
import { bindEditorDrag } from './editor/drag.js';
import { bindEditorInputs } from './editor/inputs.js';
import { bindEditorKeyboard } from './editor/keyboard.js';
import { bindEditorLayers } from './editor/layers.js';
import { bindFontsPicker } from './fonts/picker.js';
import { bindJournalCommands } from './journal/commands.js';
import { bindPhotosArchive } from './photos/archive.js';
import { bindPhotosArchiveEvents } from './photos/archive-events.js';
import { bindPhotosImport } from './photos/import.js';
import { bindPhotosMove } from './photos/move.js';
import { bindPhotosPlacement } from './photos/placement.js';
import { bindPhotosPreview } from './photos/preview.js';
import { bindReaderControls } from './reader/controls.js';
import { bindReader } from './reader/reader.js';
import { bindThemes } from './reader/themes.js';
import { bindStickersStudio } from './stickers/studio.js';
import { bindStorageArchive, start } from './storage/archive.js';
import { bindStorageBackup } from './storage/backup.js';
import { bindTimeline } from './timeline/events.js';
import { bindUiCommands } from './ui/commands.js';
import { bindUiDrawers } from './ui/drawers.js';
import { bindUiMenu } from './ui/menu.js';

export function mount(account) {
  bindStorageArchive();
  bindJournalCommands();
  bindReader();
  bindReaderControls();
  bindThemes();
  bindPhotosPlacement();
  bindPhotosArchive();
  bindPhotosArchiveEvents();
  bindPhotosMove();
  bindPhotosPreview();
  bindPhotosImport();
  bindStorageBackup();
  bindUiCommands();
  bindEditorInputs();
  bindEditorDrag();
  bindEditorKeyboard();
  bindEditorLayers();
  bindStickersStudio();
  bindUiDrawers();
  bindUiMenu();
  bindFontsPicker();
  bindFolders();
  bindTimeline();

  return start(render, account);
}

if (document.body.dataset.storage !== 'account') {
  bindStorageSimulation();
  mount();
}
