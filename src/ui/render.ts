import { currentView, inbox, journalInfo } from '../app/signal.ts';
import { renderBook } from '../editor/book.ts';
import { renderPanel } from '../editor/inspector.ts';
import { renderContext } from '../editor/toolbar.ts';
import { renderSidebar } from '../journal/sidebar.ts';
import { journal } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { renderArchive, unsorted } from '../photos/archive.ts';
import { renderReader } from '../reader/reader.js';
import { syncTheme } from '../reader/themes.js';
import { renderTimeline, showingMonths } from '../timeline/stage.js';

export function render() {
  currentView.publish(session.view);
  inbox.publish(unsorted());
  const j = journal();
  journalInfo.publish({
    name: j.name,
    reading: session.readMode,
    demo: !!j.isDemo,
    cover: session.coverMode,
    undo: !!session.undoStack.length,
    redo: !!session.redoStack.length,
  });
  if (session.view === 'journal') {
    renderSidebar();
    renderBook();
    if (session.readMode) {
      renderReader();
    } else {
      renderContext();
      renderPanel();
    }
  } else if (session.view !== 'timeline' || showingMonths()) renderArchive();
  renderTimeline();
  syncTheme();
}
