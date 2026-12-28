import { pagerInfo } from '../app/signal.ts';
import { fitPage } from '../model/core.js';
import { journal } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { leafSnapshot } from './markup.ts';
import { getSelected } from './selection.ts';
import { bookLayout, bookView } from './views.ts';

// Hanya membaca ukuran. Kelas dan gaya buku ditulis React dari bookLayout.
function measureBook() {
  const area = document.getElementById('bookArea')!;
  const style = getComputedStyle(area);
  const width = Math.max(
    0,
    area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 12,
  );
  const height = Math.max(
    0,
    area.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 12,
  );
  return {
    width,
    height,
    one: !session.fullSpread && (innerWidth <= 680 || fitPage(width, height, 2) < 300),
  };
}

function setLayout(next: ReturnType<typeof bookLayout.read>) {
  const now = bookLayout.read();
  if ((Object.keys(next) as (keyof typeof next)[]).some((key) => next[key] !== now[key]))
    bookLayout.publish(next);
}

export function layoutBook() {
  const { width, height, one } = measureBook();
  session.editorSingle = one;
  const count = one ? 1 : 2;
  const manual = (width / count) * (Number(session.zoom) / 100);
  const page = Math.max(1, session.zoom === 'fit' ? fitPage(width, height, count) : manual);
  setLayout({
    single: one,
    width: session.coverMode ? '100%' : page * count + 12 + 'px',
    zoom: String(session.zoom),
    cover: journal().cover,
  });
  if (!session.coverMode) updatePageIndicator();
}

export function updatePageIndicator() {
  const { spread } = session.state;
  const total = journal().spreads.length * 2;
  const leaf = spread * 2 + session.pageTarget;
  const one = session.editorSingle;
  pagerInfo.publish({
    label:
      (one ? 'Hal. ' + (leaf + 1) : 'Hal. ' + (spread * 2 + 1) + '–' + (spread * 2 + 2)) +
      ' dari ' +
      total,
    first: one ? leaf === 0 : spread === 0,
    last: one ? leaf === total - 1 : spread === total / 2 - 1,
  });
}

let revision = 0;
export function renderBook(draft?: import('../model/archive.ts').Item) {
  const j = journal();
  if (session.coverMode) bookView.publish({ cover: j.name });
  else {
    const first = session.state.spread * 2;
    bookView.publish({
      pages: [leafSnapshot(j, first, true, draft), leafSnapshot(j, first + 1, true, draft)],
      active: session.pageTarget,
      reading: session.readMode,
      selected: new Set(getSelected().map((it) => it.id)),
      version: ++revision,
    });
  }
  layoutBook();
}
