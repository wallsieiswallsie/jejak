import { layoutBook, renderBook } from '../editor/book.js';
import { itemMarkup } from '../editor/markup.js';
import { fitPage } from '../model/core.js';
import { journal } from '../model/queries.js';
import { session } from '../model/session.js';
import { byId, clamp, escapeHtml } from '../shared/helpers.js';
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
  const stage = byId('readerStage'),
    shelf = stage.parentElement,
    n = readerStep();
  const w = fitPage(shelf.clientWidth - 16, Math.max(0, shelf.clientHeight - 16), n) * n;
  stage.style.width = Math.min(w, n === 1 ? 475 : 960) + 'px';
}

const readerLimit = () => Math.max(0, readerTotal() - readerStep());

function normalizeReaderLeaf(n) {
  return clamp(Math.floor(n / readerStep()) * readerStep(), 0, readerLimit());
}

function readerPage(n, side, face = false) {
  const j = journal(),
    s = j.spreads[Math.floor(n / 2)],
    p = n % 2;
  if (!s) return '';
  const o = s.pageOverrides?.[p] || {},
    paper = o.paper ?? j.paper,
    color = o.color ?? j.pageColor;
  const content = s.items
    .map((it, i) => (it.page === p && !it.hidden ? itemMarkup(it, i, true) : ''))
    .join('');
  return (
    '<div class="page reader-page ' +
    side +
    (face ? ' reader-face-page' : '') +
    '" data-paper="' +
    escapeHtml(paper) +
    '" style="--page-bg:' +
    escapeHtml(color) +
    '" aria-label="Halaman ' +
    (n + 1) +
    '">' +
    content +
    '<div class="page-num">' +
    (n + 1) +
    '</div></div>'
  );
}

function readerBase(left, right) {
  return (
    '<div class="reader-base">' +
    readerPage(left, right == null && left % 2 ? 'right' : 'left') +
    (right == null ? '' : readerPage(right, 'right')) +
    '</div>'
  );
}

function updateReaderNav() {
  const total = readerTotal(),
    last = Math.min(total, readerLeaf + readerStep());
  byId('readerTitle').textContent = journal().name;
  byId('readerSpreadName').textContent = journal().spreads[Math.floor(readerLeaf / 2)]?.title || '';
  byId('readerPosition').textContent =
    (readerStep() === 1 ? 'Hal. ' + (readerLeaf + 1) : 'Hal. ' + (readerLeaf + 1) + '–' + last) +
    ' dari ' +
    total;
  byId('readerProgress').setAttribute('aria-valuemax', total);
  byId('readerProgress').setAttribute('aria-valuenow', last);
  byId('readerProgress').firstElementChild.style.width = (last / total) * 100 + '%';
  byId('readerPrev').disabled = readerLeaf === 0;
  byId('readerNext').disabled = readerLeaf >= readerLimit();
}

export function renderReader() {
  if (!session.readMode) return;
  byId('readerExperience').hidden = false;
  readerSingle = readerIsSingle();
  readerLeaf = normalizeReaderLeaf(session.readerLogicalLeaf);
  const stage = byId('readerStage');
  stage.classList.toggle('single', readerSingle);
  stage.classList.remove('turning');
  stage.style.setProperty('--cover', journal().cover || '#465d48');
  stage.innerHTML = readerBase(readerLeaf, readerSingle ? null : readerLeaf + 1);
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
  const one = readerSingle,
    stage = byId('readerStage');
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
  const frontMarkup = readerPage(front, side, true),
    backMarkup =
      back == null
        ? '<div class="reader-blank"></div>'
        : readerPage(back, dir > 0 ? 'left' : 'right', true);
  stage.innerHTML =
    base +
    '<div class="reader-turn-under"></div><div class="reader-sheet ' +
    (dir > 0 ? 'forward' : 'backward') +
    '" aria-hidden="true"><div class="turn-face turn-front">' +
    frontMarkup +
    '</div><div class="turn-face turn-back">' +
    backMarkup +
    '</div></div>';
  stage.classList.add('turning');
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

const readerStage = byId('readerStage');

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

export function bindReader() {
  readerStage.addEventListener('pointerdown', (ev) => {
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
  readerStage.addEventListener('pointermove', (ev) => {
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
  readerStage.addEventListener('pointerup', (ev) => finishReaderGesture(ev));
  readerStage.addEventListener('pointercancel', (ev) => finishReaderGesture(ev, true));
  readerStage.addEventListener('lostpointercapture', (ev) => finishReaderGesture(ev, true));
  readerMedia.addEventListener('change', scheduleGeometry);
  window.addEventListener('resize', () => {
    if (session.readMode && readerTurn) {
      abortReaderTurn();
      renderReader();
    }
    scheduleGeometry();
  });
  new ResizeObserver(scheduleGeometry).observe(byId('bookArea'));
  new ResizeObserver(scheduleGeometry).observe(byId('readerStage').parentElement);
}
