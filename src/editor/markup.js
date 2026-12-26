import { getSelected, itemLabel } from './selection.js';
import { fontFamilies } from '../fonts/catalog.js';
import { journal, photo, spread, stickerAsset } from '../model/queries.js';
import { session } from '../model/session.js';
import { photoMarkup } from '../photos/markup.js';
import { escapeHtml, round } from '../shared/helpers.js';
import { imageSource } from '../shared/media.js';

function elementStyle(it) {
  return (
    '--x:' +
    round(it.x) +
    '%;--y:' +
    round(it.y) +
    '%;--w:' +
    round(it.w) +
    '%;--rot:' +
    (it.rot || 0) +
    'deg;--color:' +
    escapeHtml(it.color || '#514b40') +
    ';--font:' +
    (it.size || 7) +
    ';--family:' +
    (fontFamilies[it.font] || fontFamilies.hand) +
    ';--ratio:' +
    (it.ratio || 1.6) +
    ';--stroke-width:' +
    (it.stroke || 0) +
    'px;--stroke-color:' +
    escapeHtml(it.strokeColor || '#495e4c') +
    ';--photo-ratio:' +
    (it.photoRatio || 1.35) +
    ';--fit:' +
    (it.fit === 'contain' ? 'contain' : 'cover') +
    ';--pos-x:' +
    (it.cropX ?? 50) +
    '%;--pos-y:' +
    (it.cropY ?? 50) +
    '%;--photo-zoom:' +
    (it.photoZoom ?? 100) / 100 +
    ';--flip-x:' +
    (it.flipX ? -1 : 1) +
    ';--flip-y:' +
    (it.flipY ? -1 : 1) +
    ';opacity:' +
    (it.opacity ?? (it.type === 'tape' ? 78 : 100)) / 100 +
    ';text-align:' +
    (['left', 'center', 'right', 'justify'].includes(it.align)
      ? it.align
      : ['sticker', 'label'].includes(it.type)
        ? 'center'
        : 'left') +
    ';font-weight:' +
    (it.bold || it.type === 'label' ? '700' : 'normal') +
    ';font-style:' +
    (it.italic ? 'italic' : 'normal') +
    ';text-decoration:' +
    (it.underline ? 'underline' : 'none') +
    ';letter-spacing:' +
    (it.spacing ?? 0) * 0.01 +
    'em;line-height:' +
    (it.lineHeight || 1.18) +
    ';'
  );
}

export function itemMarkup(it, index, staticMode = false, thumbnail = false) {
  let html = '',
    type = 'item-' + it.type;
  if (it.type === 'text') html = escapeHtml(it.text);
  if (it.type === 'photo') {
    html =
      photoMarkup(photo(it.photo), thumbnail) +
      '<div class="photo-caption">' +
      escapeHtml(it.caption || '') +
      '</div>';
    type += ' ' + (['bare', 'circle', 'film'].includes(it.frame) ? it.frame : '');
  }
  if (it.type === 'sticker' || it.type === 'label') html = escapeHtml(it.text);
  if (it.type === 'customSticker') {
    const a = stickerAsset(it.stickerId);
    html = a
      ? '<img ' + imageSource(a.data) + ' alt="' + escapeHtml(a.name) + '" draggable="false">'
      : '';
  }
  if (it.type === 'shape')
    type += ' ' + (['ellipse', 'line', 'rounded'].includes(it.shape) ? it.shape : '');
  const active = !staticMode && getSelected().some((x) => x.id === it.id);
  const handles = staticMode
    ? ''
    : '<div class="selection-chrome" aria-hidden="true" style="display:' +
      (active && !it.locked && !session.readMode ? 'block' : 'none') +
      '"><span class="handle nw" data-handle="nw"></span><span class="handle ne" data-handle="ne"></span><span class="handle sw" data-handle="sw"></span><span class="handle se" data-handle="se"></span><span class="handle rotate" data-handle="rotate">↻</span></div>';
  return (
    '<div class="item ' +
    type +
    (active ? ' selected' : '') +
    (!staticMode && it.locked ? ' locked' : '') +
    (it.font === 'hand' ? ' hand' : '') +
    '" ' +
    (staticMode
      ? ''
      : 'data-item="' +
        escapeHtml(it.id) +
        '" tabindex="' +
        (session.readMode ? -1 : 0) +
        '" role="button" aria-label="' +
        escapeHtml(itemLabel(it)) +
        '" ') +
    'style="' +
    elementStyle(it) +
    'z-index:' +
    (10 + index) +
    '"><div class="element-content">' +
    html +
    '</div>' +
    handles +
    (!staticMode && it.locked ? '<span class="item-lock">Terkunci</span>' : '') +
    '</div>'
  );
}

export function pageDesign(p) {
  const j = journal(),
    o = spread().pageOverrides?.[p] || {};
  return {
    paper: o.paper ?? j.paper,
    color: o.color ?? j.pageColor,
  };
}
