export const byId = (id) => document.getElementById(id),
  queryAll = (s, r = document) => Array.from(r.querySelectorAll(s));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const clone = (o) => JSON.parse(JSON.stringify(o));

export const escapeHtml = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export const round = (v) => Math.round(v * 10) / 10;
