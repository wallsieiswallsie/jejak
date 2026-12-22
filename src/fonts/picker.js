import { fontFamilies, fontGroups } from './catalog.js';
import { item } from '../model/queries.js';
import { byId, clamp, escapeHtml, queryAll } from '../shared/helpers.js';

const fontSelectSelectors = ['select[data-text-font]', 'select[data-field="font"]', '#stickerFont'];

let fontPickerContext = null,
  fontActiveIndex = 0,
  fontRows = [],
  fontObserver = null;

let recentFonts = [];

const fontLabel = (id) => fontGroups.flatMap((g) => g[1]).find((f) => f[0] === id)?.[1] || id;

function enhanceFontSelects() {
  if (!byId('fontDialog') || !byId('fontDialog').showModal) return;
  for (const selector of fontSelectSelectors)
    for (const select of queryAll(selector)) {
      if (select.dataset.enhanced === 'true') continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'font-picker-trigger';
      b.textContent = fontLabel(select.value);
      b.setAttribute('aria-label', 'Jenis huruf: ' + fontLabel(select.value));
      b.setAttribute('aria-haspopup', 'listbox');
      b.onclick = (ev) => {
        ev.preventDefault();
        openFontPicker(select, selector);
      };
      select.insertAdjacentElement('afterend', b);
      select.dataset.enhanced = 'true';
      select.classList.add('native-font-fallback');
      select.addEventListener('change', () => {
        b.textContent = fontLabel(select.value);
        b.setAttribute('aria-label', 'Jenis huruf: ' + fontLabel(select.value));
      });
    }
}

function openFontPicker(select, selector) {
  const text = select.id === 'stickerFont' ? byId('stickerText').value : item()?.text;
  fontPickerContext = {
    select,
    selector,
    selected: select.value,
    sample: String(text || 'Cerita kecil hari ini')
      .replace(/\s+/g, ' ')
      .slice(0, 42),
  };
  byId('fontSearch').value = '';
  renderFontRows();
  byId('fontDialog').showModal();
  byId('fontSearch').focus();
}

function renderFontRows() {
  if (!fontPickerContext) return;
  const q = byId('fontSearch').value.trim().toLowerCase();
  const groups = recentFonts.length
    ? [['Terakhir dipakai', recentFonts.map((id) => [id, fontLabel(id)])], ...fontGroups]
    : fontGroups;
  let idx = 0;
  const markup = groups
    .map(([group, fonts]) => {
      const matches = fonts.filter(
        ([, label]) => !q || label.toLowerCase().includes(q) || group.toLowerCase().includes(q),
      );
      if (!matches.length) return '';
      return (
        '<div class="font-group" role="group" aria-label="' +
        escapeHtml(group) +
        '"><div class="font-group-label">' +
        escapeHtml(group) +
        '</div>' +
        matches
          .map(
            ([id, label]) =>
              '<div role="option" id="font-option-' +
              idx +
              '" class="font-row" data-font-id="' +
              escapeHtml(id) +
              '" data-font-index="' +
              idx++ +
              '" aria-selected="' +
              (id === fontPickerContext.selected) +
              '"><span>' +
              escapeHtml(label) +
              '</span><span class="font-sample">' +
              escapeHtml(fontPickerContext.sample) +
              '</span></div>',
          )
          .join('') +
        '</div>'
      );
    })
    .join('');
  byId('fontList').innerHTML = markup || '<p class="empty-note">Font tidak ditemukan.</p>';
  fontRows = queryAll('.font-row', byId('fontList'));
  fontActiveIndex = Math.max(
    0,
    fontRows.findIndex((row) => row.dataset.fontId === fontPickerContext.selected),
  );
  setFontHighlight(fontActiveIndex, false);
  fontObserver?.disconnect();
  if ('IntersectionObserver' in window) {
    fontObserver = new IntersectionObserver(
      (entries) => {
        for (const ent of entries)
          if (ent.isIntersecting) {
            ent.target.querySelector('.font-sample').style.fontFamily =
              fontFamilies[ent.target.dataset.fontId];
            fontObserver.unobserve(ent.target);
          }
      },
      {
        root: byId('fontList'),
        rootMargin: '44px',
      },
    );
    fontRows.forEach((row) => fontObserver.observe(row));
  } else
    fontRows
      .slice(0, 8)
      .forEach(
        (row) =>
          (row.querySelector('.font-sample').style.fontFamily = fontFamilies[row.dataset.fontId]),
      );
}

function setFontHighlight(n, scroll = true) {
  if (!fontRows.length) {
    byId('fontSearch').removeAttribute('aria-activedescendant');
    return;
  }
  fontActiveIndex = clamp(n, 0, fontRows.length - 1);
  fontRows.forEach((row, i) => row.classList.toggle('highlight', i === fontActiveIndex));
  const row = fontRows[fontActiveIndex];
  byId('fontSearch').setAttribute('aria-activedescendant', row.id);
  if (scroll)
    row.scrollIntoView({
      block: 'nearest',
    });
}

function applyFont(id) {
  const ctx = fontPickerContext;
  if (!ctx || !Object.hasOwn(fontFamilies, id)) return;
  recentFonts = [id, ...recentFonts.filter((x) => x !== id)].slice(0, 6);
  try {
    localStorage.setItem('jejak-recent-fonts', JSON.stringify(recentFonts));
  } catch {}
  byId('fontDialog').close();
  if (ctx.select.value !== id) {
    ctx.select.value = id;
    ctx.select.dispatchEvent(
      new Event('input', {
        bubbles: true,
      }),
    );
    ctx.select.dispatchEvent(
      new Event('change', {
        bubbles: true,
      }),
    );
  }
}

const fontMutation = new MutationObserver(enhanceFontSelects);

export function bindFontsPicker() {
  try {
    const v = JSON.parse(localStorage.getItem('jejak-recent-fonts') || '[]');
    if (Array.isArray(v))
      recentFonts = v.filter((id) => Object.hasOwn(fontFamilies, id)).slice(0, 6);
  } catch {}
  byId('fontSearch').oninput = renderFontRows;
  byId('fontSearch').onkeydown = (ev) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ev.key)) {
      ev.preventDefault();
      setFontHighlight(
        ev.key === 'Home'
          ? 0
          : ev.key === 'End'
            ? fontRows.length - 1
            : fontActiveIndex + (ev.key === 'ArrowDown' ? 1 : -1),
      );
    } else if (ev.key === 'Enter' && fontRows.length) {
      ev.preventDefault();
      applyFont(fontRows[fontActiveIndex].dataset.fontId);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      byId('fontDialog').close();
    }
  };
  byId('fontList').onclick = (ev) => {
    const row = ev.target.closest('[data-font-id]');
    if (row) applyFont(row.dataset.fontId);
  };
  byId('fontNative').onclick = () => {
    const ctx = fontPickerContext;
    if (!ctx) return;
    byId('fontDialog').close();
    ctx.select.classList.remove('native-font-fallback');
    ctx.select.nextElementSibling.hidden = true;
    ctx.select.focus();
  };
  byId('fontDialog').addEventListener('close', () => {
    fontObserver?.disconnect();
    const ctx = fontPickerContext;
    fontPickerContext = null;
    if (ctx) {
      const node = document.querySelector(ctx.selector);
      if (node?.classList.contains('native-font-fallback'))
        node.nextElementSibling?.focus({
          preventScroll: true,
        });
    }
  });
  fontMutation.observe(byId('contextToolbar'), {
    childList: true,
    subtree: true,
  });
  fontMutation.observe(byId('panel'), {
    childList: true,
    subtree: true,
  });
  enhanceFontSelects();
}
