import { layoutBook, renderBook } from '../editor/book.ts';
import { leafSnapshot } from '../editor/markup.ts';
import { readerNav, readerStageView, readingPages } from './views.ts';
import { fitPage } from '../model/core.js';
import { journal } from '../model/queries.ts';
import { session } from '../model/session.ts';
import { byId, clamp } from '../shared/helpers.js';
import { prefetchImages } from '../shared/media.js';
import { save } from '../storage/archive.js';

export function scheduleGeometry() {
  cancelAnimationFrame(session.resizeFrame);
  session.resizeFrame = requestAnimationFrame(() => {
    if (session.view === 'journal') {
      if (session.readMode) {
        const one = readerIsSingle();
        if (one !== readerSingle) {
          abortReaderTurn();
          renderReader();
        } else sizeReader();
      } else layoutBook();
    }
  });
}

// Reading mode uses real page faces, with a hinged sheet over the next spread.
const readerMedia = matchMedia('(max-width: 680px)');

let readerLeaf = 0,
  readerSingle = false,
  readerTurn = null,
  readerGesture = null,
  readerFrame = 0;

const readerTotal = () => journal().spreads.length * 2;

const readerIsSingle = () =>
  innerWidth <= 680 ||
  fitPage(
    byId('readerExperience').clientWidth - 16,
    Math.max(0, byId('readerStage').parentElement.clientHeight - 16),
    2,
  ) < 300;

const readerStep = () => (readerSingle ? 1 : 2);

function sizeReader() {
  const shelf = byId('readerStage').parentElement,
    n = readerStep();
  const w = fitPage(shelf.clientWidth - 16, Math.max(0, shelf.clientHeight - 16), n) * n;
  const next = {
    single: readerSingle,
    cover: journal().cover || '#465d48',
    width: Math.min(w, n === 1 ? 475 : 960) + 'px',
  };
  const now = readerStageView.read();
  if (Object.keys(next).some((key) => next[key] !== now[key])) readerStageView.publish(next);
}

const readerLimit = () => Math.max(0, readerTotal() - readerStep());

function normalizeReaderLeaf(n) {
  return clamp(Math.floor(n / readerStep()) * readerStep(), 0, readerLimit());
}

function readerBase(left, right) {
  return (right == null ? [left] : [left, right]).map((n) => leafSnapshot(journal(), n));
}

function updateReaderNav() {
  const total = readerTotal(),
    last = Math.min(total, readerLeaf + readerStep());
  readerNav.publish({
    title: journal().name,
    spread: journal().spreads[Math.floor(readerLeaf / 2)]?.title || '',
    position:
      (readerStep() === 1 ? 'Hal. ' + (readerLeaf + 1) : 'Hal. ' + (readerLeaf + 1) + '–' + last) +
      ' dari ' +
      total,
    last,
    total,
    prev: readerLeaf > 0,
    next: readerLeaf < readerLimit(),
  });
}
export function renderReader() {
  if (!session.readMode) return;

  readerSingle = readerIsSingle();
  readerLeaf = normalizeReaderLeaf(session.readerLogicalLeaf);
  readingPages.publish({ base: readerBase(readerLeaf, readerSingle ? null : readerLeaf + 1) });
  sizeReader();
  updateReaderNav();
  prefetchAround(Math.floor(readerLeaf / 2));
}

// Hanya halaman di sebelah yang disiapkan. Sisa jurnal dimuat ketika benar-benar didekati.
function prefetchAround(index) {
  const { photos, stickers = [] } = session.state;
  const items = [1, -1].flatMap((step) => journal().spreads[index + step]?.items ?? []);
  prefetchImages(
    items.map((item) => {
      const photo = item.type === 'photo' && photos.find((p) => p.id === item.photo);
      if (photo) return photo.preview ?? photo.data;
      return stickers.find((sticker) => sticker.id === item.stickerId)?.data;
    }),
  );
}

export function abortReaderTurn() {
  cancelAnimationFrame(readerFrame);
  readerTurn = null;
  readerGesture = null;
}

function beginReaderTurn(dir) {
  if (!session.readMode || readerTurn) return false;
  const target = readerLeaf + dir * readerStep();
  if (target < 0 || target > readerLimit()) return false;
  const one = readerSingle;
  let base, front, back, side;
  if (one) {
    base = readerBase(target, null);
    front = readerLeaf;
    back = null;
    side = 'left';
  } else if (dir > 0) {
    base = readerBase(readerLeaf, target + 1);
    front = readerLeaf + 1;
    back = target;
    side = 'right';
  } else {
    base = readerBase(target, readerLeaf + 1);
    front = readerLeaf;
    back = target + 1;
    side = 'left';
  }
  readingPages.publish({
    base,
    turn: {
      side,
      dir,
      front: leafSnapshot(journal(), front),
      back: back == null ? undefined : leafSnapshot(journal(), back),
    },
  });
  readerTurn = {
    dir,
    target,
    progress: 0,
    animating: false,
  };
  paintReaderTurn(0);
  return true;
}

function paintReaderTurn(p) {
  if (!readerTurn) return;
  const stage = byId('readerStage'),
    sheet = stage.querySelector('.reader-sheet');
  readerTurn.progress = clamp(p, 0, 1);
  const progress = readerTurn.progress,
    shade = Math.sin(Math.PI * progress);
  sheet.style.transform = 'rotateY(' + (readerTurn.dir > 0 ? -180 : 180) * progress + 'deg)';
  stage.style.setProperty('--turn-shadow', shade * 0.46);
  stage.style.setProperty('--under-shadow', shade * 0.26);
}

function settleReaderTurn(commit) {
  if (!readerTurn) return;
  const turn = readerTurn,
    start = turn.progress,
    end = commit ? 1 : 0;
  turn.animating = true;
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0
    : 570 * Math.abs(end - start);
  const begin = performance.now();
  function tick(now) {
    if (readerTurn !== turn || !session.readMode) return;
    const t = duration ? Math.min(1, (now - begin) / duration) : 1,
      f = 1 - Math.pow(1 - t, 3);
    paintReaderTurn(start + (end - start) * f);
    if (t < 1) {
      readerFrame = requestAnimationFrame(tick);
      return;
    }
    if (commit) {
      const side = readerSingle ? 0 : session.readerLogicalLeaf % 2;
      session.readerLogicalLeaf = turn.target + side;
      readerLeaf = turn.target;
      session.state.spread = Math.floor(session.readerLogicalLeaf / 2);
      session.pageTarget = session.readerLogicalLeaf % 2;
      save();
      renderBook();
    }
    readerTurn = null;
    renderReader();
  }
  readerFrame = requestAnimationFrame(tick);
}

export function requestReaderTurn(dir) {
  if (beginReaderTurn(dir)) settleReaderTurn(true);
}

let readerStage;

function finishReaderGesture(ev, cancel = false) {
  const g = readerGesture;
  if (!g || g.id !== ev.pointerId) return;
  readerGesture = null;
  const dx = ev.clientX - g.x,
    dy = ev.clientY - g.y;
  if (g.dir && readerTurn) {
    const quick = performance.now() - g.started < 340 && -dx * g.dir > 38;
    settleReaderTurn(!cancel && (readerTurn.progress > 0.22 || quick));
  } else if (!cancel && Math.abs(dx) < 8 && Math.abs(dy) < 8) {
    const rect = readerStage.getBoundingClientRect(),
      fraction = (ev.clientX - rect.left) / rect.width;
    if (fraction > 0.82) requestReaderTurn(1);
    else if (fraction < 0.18) requestReaderTurn(-1);
  }
}

// Mesin gestur dan pembalikan kertas. React memasangnya sekali dan melepasnya saat unmount.
export function bindReader(stage) {
  readerStage = stage;
  const abort = new AbortController();
  const { signal } = abort;
  const on = (name, run) => stage.addEventListener(name, run, { signal });
  on('pointerdown', (ev) => {
    if (!session.readMode || readerTurn || !ev.isPrimary || ev.button !== 0) return;
    readerGesture = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      started: performance.now(),
      dir: 0,
    };
    readerStage.setPointerCapture(ev.pointerId);
  });
  on('pointermove', (ev) => {
    const g = readerGesture;
    if (!g || g.id !== ev.pointerId) return;
    const dx = ev.clientX - g.x,
      dy = ev.clientY - g.y;
    if (!g.dir) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        readerGesture = null;
        return;
      }
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy)) return;
      g.dir = dx < 0 ? 1 : -1;
      if (!beginReaderTurn(g.dir)) {
        readerGesture = null;
        return;
      }
    }
    if (readerTurn && !readerTurn.animating) {
      ev.preventDefault();
      paintReaderTurn(
        clamp((-dx * g.dir) / (readerStage.clientWidth * (readerSingle ? 0.82 : 0.52)), 0, 1),
      );
    }
  });
  on('pointerup', (ev) => finishReaderGesture(ev));
  on('pointercancel', (ev) => finishReaderGesture(ev, true));
  on('lostpointercapture', (ev) => finishReaderGesture(ev, true));
  readerMedia.addEventListener('change', scheduleGeometry, { signal });
  window.addEventListener(
    'resize',
    () => {
      if (session.readMode && readerTurn) {
        abortReaderTurn();
        renderReader();
      }
      scheduleGeometry();
    },
    { signal },
  );
  const observer = new ResizeObserver(scheduleGeometry);
  observer.observe(byId('bookArea'));
  observer.observe(stage.parentElement);
  return () => {
    abort.abort();
    observer.disconnect();
    cancelAnimationFrame(session.resizeFrame);
    abortReaderTurn();
  };
}
