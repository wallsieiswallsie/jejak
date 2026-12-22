import { escapeHtml, round } from '../shared/helpers.js';

export function swatches(colors, type, active) {
  return (
    '<div class="swatches">' +
    colors
      .map(
        ([name, c]) =>
          '<button class="swatch ' +
          (c === active ? 'active' : '') +
          '" data-' +
          type +
          '="' +
          c +
          '" style="background:' +
          c +
          '" title="' +
          escapeHtml(name) +
          '" aria-label="' +
          escapeHtml(name) +
          '"></button>',
      )
      .join('') +
    '</div>'
  );
}

export function control(section, body) {
  return '<div class="control-section"><h3>' + section + '</h3>' + body + '</div>';
}

export function choices(values, field, current) {
  return (
    '<div class="choice-row">' +
    values
      .map(
        ([v, n]) =>
          '<button class="choice ' +
          (v === current ? 'active' : '') +
          '" data-choice="' +
          field +
          '" data-value="' +
          v +
          '">' +
          escapeHtml(n) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}

export function button(action, label, title = '', cls = '') {
  return (
    '<button class="mini-btn ' +
    cls +
    '" data-action="' +
    action +
    '" title="' +
    escapeHtml(title || label) +
    '" aria-label="' +
    escapeHtml(title || label) +
    '">' +
    label +
    '</button>'
  );
}

export function rangeField(label, key, value, min, max, step = 1, suffix = '') {
  return (
    '<label class="field">' +
    label +
    ' <span class="range-value">' +
    round(value) +
    suffix +
    '</span><input type="range" data-range="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    value +
    '"></label>'
  );
}

function numberField(label, key, value, min, max, step = 0.5) {
  return (
    '<label class="field">' +
    label +
    '<input type="number" data-number="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    round(value) +
    '"></label>'
  );
}

export function positionControls(it) {
  return (
    '<div class="field-grid">' +
    numberField('X (%)', 'x', it.x, 0, 100) +
    numberField('Y (%)', 'y', it.y, 0, 100) +
    numberField('Lebar (%)', 'w', it.w, 5, 100) +
    numberField('Rotasi (°)', 'rot', it.rot || 0, -360, 360, 1) +
    '</div><label class="style-label">Rata ke halaman</label><div class="layer-actions">' +
    button('alignLeft', 'Kiri') +
    button('alignCenter', 'Tengah') +
    button('alignRight', 'Kanan') +
    button('alignTop', 'Atas') +
    button('alignMiddle', 'Tengah V') +
    button('alignBottom', 'Bawah') +
    '</div>' +
    choices(
      [
        ['0', 'Halaman kiri'],
        ['1', 'Halaman kanan'],
      ],
      'itemPage',
      String(it.page),
    )
  );
}
