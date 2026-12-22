import { updatePageIndicator } from '../editor/book.js';
import { itemMarkup } from '../editor/markup.js';
import { journal } from '../model/queries.js';
import { session } from '../model/session.js';
import { byId, escapeHtml } from '../shared/helpers.js';

let sidebarJournalId = null,
  thumbSignatures = new Map();

export function renderSidebar() {
  const j = journal();
  byId('journalList').innerHTML =
    session.state.journals
      .map(
        (j) =>
          '<button class="journal-item ' +
          (j.id === session.state.active ? 'active' : '') +
          '" data-journal="' +
          escapeHtml(j.id) +
          '" aria-pressed="' +
          (j.id === session.state.active) +
          '"><span class="cover-small" style="background:' +
          escapeHtml(j.cover) +
          '">✳</span><span class="journal-meta"><b>' +
          escapeHtml(j.name) +
          '</b><small>' +
          j.spreads.length * 2 +
          ' halaman' +
          (j.isDemo ? ' · Contoh' : '') +
          '</small></span></button>',
      )
      .join('') +
    (j.isDemo
      ? '<button class="btn outlined full" data-action="copyDemo">Salin sebagai jurnal saya</button>'
      : '');
  const container = byId('spreadList');
  if (sidebarJournalId !== j.id) {
    container.replaceChildren();
    thumbSignatures.clear();
    sidebarJournalId = j.id;
  }
  const existing = new Map(Array.from(container.children).map((el) => [el.dataset.spreadId, el]));
  j.spreads.forEach((sp, i) => {
    let row = existing.get(sp.id);
    if (!row) {
      row = document.createElement('button');
      row.className = 'spread-item';
      row.dataset.spreadId = sp.id;
      row.innerHTML =
        '<span class="spread-thumb" aria-hidden="true"></span><span class="spread-meta"><strong></strong><small></small></span>';
    }
    row.dataset.spread = i;
    row.classList.toggle('active', i === session.state.spread);
    row.setAttribute('aria-pressed', String(i === session.state.spread));
    row.querySelector('strong').textContent = sp.title;
    row.querySelector('small').textContent = 'Hal. ' + (i * 2 + 1) + '–' + (i * 2 + 2);
    const sig = JSON.stringify([j.paper, j.pageColor, sp.pageOverrides, sp.items, i]);
    if (thumbSignatures.get(sp.id) !== sig) {
      row.querySelector('.spread-thumb').innerHTML = miniLeaf(j, i * 2) + miniLeaf(j, i * 2 + 1);
      thumbSignatures.set(sp.id, sig);
    }
    if (container.children[i] !== row) container.insertBefore(row, container.children[i] || null);
    existing.delete(sp.id);
  });
  for (const [id, row] of existing) {
    row.remove();
    thumbSignatures.delete(id);
  }
  byId('journalTitle').textContent = j.name;
  byId('journalTitle').title = j.name;
  byId('journalSubtitle').textContent = j.isDemo ? 'JURNAL CONTOH' : 'KOLEKSI SAYA';
  updatePageIndicator();
  byId('undo').disabled = !session.undoStack.length;
  byId('redo').disabled = !session.redoStack.length;
}

export function miniLeaf(j, n) {
  const sp = j.spreads[Math.floor(n / 2)],
    p = n % 2,
    pd = sp?.pageOverrides?.[p] || {},
    paper = pd.paper ?? j.paper ?? 'plain',
    color = pd.color ?? j.pageColor ?? '#fff9e9';
  return (
    '<span class="mini-leaf page ' +
    (p ? 'right' : 'left') +
    '" data-paper="' +
    escapeHtml(paper) +
    '" style="--page-bg:' +
    escapeHtml(color) +
    '" aria-hidden="true">' +
    (sp?.items || [])
      .map((it, i) => (it.page === p && !it.hidden ? itemMarkup(it, i, true, true) : ''))
      .join('') +
    '<span class="page-num">' +
    (n + 1) +
    '</span></span>'
  );
}
