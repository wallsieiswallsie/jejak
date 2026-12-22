import { itemMarkup, pageDesign } from './markup.js';
import { fitPage } from '../model/core.js';
import { journal, spread } from '../model/queries.js';
import { session } from '../model/session.js';
import { byId, escapeHtml } from '../shared/helpers.js';

function measureBook() {
  const a = byId('bookArea'),
    style = getComputedStyle(a),
    width = Math.max(
      0,
      a.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 12,
    ),
    height = Math.max(
      0,
      a.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 12,
    );
  const one = innerWidth <= 680 || fitPage(width, height, 2) < 300;
  return {
    width,
    height,
    one,
  };
}

export function layoutBook() {
  const b = byId('book'),
    m = measureBook();
  session.editorSingle = m.one;
  document.body.classList.toggle('single-editor', session.editorSingle);
  b.classList.toggle('single', session.editorSingle);
  if (session.coverMode) return;
  const count = session.editorSingle ? 1 : 2,
    fit = fitPage(m.width, m.height, count),
    manual = (m.width / count) * (Number(session.zoom) / 100);
  const pageWidth = Math.max(1, session.zoom === 'fit' ? fit : manual);
  b.style.width = pageWidth * count + 12 + 'px';
  b.style.maxWidth = 'none';
  b.querySelectorAll('.page').forEach((el) => {
    el.classList.toggle('active-leaf', Number(el.dataset.page) === session.pageTarget);
  });
  updatePageIndicator();
}

export function updatePageIndicator() {
  const total = journal().spreads.length * 2,
    leaf = session.state.spread * 2 + session.pageTarget;
  byId('pageIndicator').textContent = session.editorSingle
    ? 'Hal. ' + (leaf + 1) + ' dari ' + total
    : 'Hal. ' +
      (session.state.spread * 2 + 1) +
      '–' +
      (session.state.spread * 2 + 2) +
      ' dari ' +
      total;
  byId('prevSpread').disabled = session.editorSingle ? leaf === 0 : session.state.spread === 0;
  byId('nextSpread').disabled = session.editorSingle
    ? leaf === total - 1
    : session.state.spread === journal().spreads.length - 1;
}

export function renderBook() {
  const j = journal(),
    s = spread(),
    book = byId('book');
  book.classList.toggle('cover-view', session.coverMode);
  book.style.setProperty('--cover', j.cover);
  book.classList.toggle('reading', session.readMode);
  if (session.coverMode) {
    book.style.width = '100%';
    book.style.maxWidth = '360px';
    book.innerHTML =
      '<div class="front-cover"><div class="cover-emblem">❦</div><h2>' +
      escapeHtml(j.name) +
      '</h2><div class="cover-sub">JURNAL PRIBADI</div><div class="cover-small-bottom">jejak.</div></div>';
    return;
  }
  book.innerHTML = [0, 1]
    .map((p) => {
      const design = pageDesign(p);
      return (
        '<div class="page ' +
        (p === 0 ? 'left' : 'right') +
        (p === session.pageTarget ? ' active-page active-leaf' : '') +
        '" data-page="' +
        p +
        '" data-paper="' +
        escapeHtml(design.paper) +
        '" style="--page-bg:' +
        escapeHtml(design.color) +
        '">' +
        s.items.map((it, i) => (it.page === p && !it.hidden ? itemMarkup(it, i) : '')).join('') +
        '<div class="guide vertical"></div><div class="guide horizontal"></div><div class="page-num">' +
        (session.state.spread * 2 + p + 1) +
        '</div></div>'
      );
    })
    .join('');
  layoutBook();
}
