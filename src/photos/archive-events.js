import { undo } from '../model/history.js';
import { gallery } from '../model/session.js';
import { openPlacement } from './placement.js';
import { byId } from '../shared/helpers.js';

export function bindPhotosArchiveEvents() {
  byId('archivePaste').onclick = () => openPlacement([...gallery.archiveSelected]);
  byId('archiveUndo').onclick = byId('archiveUndoSingle').onclick = undo;
}
