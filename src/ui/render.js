import { renderBook } from '../editor/book.js';
import { renderPanel } from '../editor/inspector.js';
import { renderContext } from '../editor/toolbar.js';
import { renderSidebar } from '../journal/sidebar.js';
import { journal } from '../model/queries.js';
import { library } from '../model/library.js';
import { session } from '../model/session.js';
import { renderArchive } from '../photos/archive.js';
import { renderReader } from '../reader/reader.js';
import { syncTheme } from '../reader/themes.js';
import { renderTimeline, showingMonths } from '../timeline/stage.js';
import { byId, queryAll } from '../shared/helpers.js';

export function render() {
  byId('journalView').classList.toggle('hidden', session.view !== 'journal');
  byId('archiveView').classList.toggle('hidden', session.view === 'journal');
  byId('inboxCount').textContent =
    session.state.photos.filter((p) => !p.album && !p.isDemo).length +
    (library.complete ? '' : '+');
  queryAll('.topnav button').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === session.view);
    b.setAttribute('aria-current', b.dataset.view === session.view ? 'page' : 'false');
  });
  byId('coverView').textContent = session.coverMode ? 'Buka buku' : 'Lihat sampul';
  byId('print').hidden = session.view !== 'journal';
  byId('coverView').hidden = session.view !== 'journal';
  byId('duplicateSpread').hidden = session.view !== 'journal';
  byId('copyDemo').hidden = session.view !== 'journal' || !journal().isDemo;
  byId('menuCopyDemo').hidden = session.view !== 'journal' || !journal().isDemo;
  byId('headerRead').hidden = session.view !== 'journal';
  document.body.classList.toggle('archive-mode', session.view !== 'journal');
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
