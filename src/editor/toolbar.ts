import { session } from '../model/session.ts';
import { getSelected, itemLabel } from './selection.ts';
import { toolbar } from './views.ts';

export function renderContext() {
  const items = getSelected();
  toolbar.publish({
    items: items.map((item) => ({ ...item })),
    label: items.length === 1 ? itemLabel(items[0]) : '',
    multi: session.multiMode,
    canPaste: !!session.clipboard.length,
    undo: !!session.undoStack.length,
    redo: !!session.redoStack.length,
    page: session.state.spread * 2 + session.pageTarget + 1,
  });
}
