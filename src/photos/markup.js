import { escapeHtml } from '../shared/helpers.js';

export function photoMarkup(p, thumb = false) {
  if (!p) return '<div class="photo-art"></div>';
  if (typeof p.sample === 'number') {
    const pos = ['0% 0%', '100% 0%', '0% 100%', '100% 100%'][p.sample];
    return (
      '<div class="photo-art sample-photo" role="img" aria-label="' +
      escapeHtml(p.name) +
      '" style="background-size:200% 200%;background-position:' +
      pos +
      '"></div>'
    );
  }
  return (
    '<div class="photo-art"><img src="' +
    escapeHtml(thumb && p.thumb ? p.thumb : p.data) +
    '" alt="' +
    escapeHtml(p.name) +
    '" ' +
    (thumb ? 'loading="lazy" decoding="async" ' : '') +
    'draggable="false"></div>'
  );
}
