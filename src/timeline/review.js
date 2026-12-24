import { byId, escapeHtml } from '../shared/helpers.js';

let closed = null;

// Satu dialog tinjau untuk rekaman, metadata foto dan impor. Tidak ada yang tersimpan sebelum aksi.
export function openReview({ title, html, actions, onClose = null }) {
  const dialog = byId('reviewDialog');
  byId('reviewHeading').textContent = title;
  byId('reviewBody').onchange = null;
  byId('reviewBody').innerHTML = html;
  byId('reviewError').textContent = '';
  byId('reviewActions').innerHTML = actions
    .map(
      ({ label, primary, disabled }, i) =>
        `<button type="button" class="btn ${primary ? 'green' : 'outlined'}" data-index="${i}"${disabled ? ' disabled' : ''}>${escapeHtml(label)}</button>`,
    )
    .join('');
  byId('reviewActions').onclick = (ev) => {
    const button = ev.target.closest('button');
    if (button) actions[Number(button.dataset.index)].run();
  };
  closed = onClose;
  if (!dialog.open) dialog.showModal();
}

export function closeReview() {
  closed = null;
  byId('reviewDialog').close();
  byId('reviewBody').replaceChildren();
}

export const reviewError = (text) => (byId('reviewError').textContent = text);

export function bindReview() {
  byId('reviewClose').onclick = () => byId('reviewDialog').close();
  byId('reviewDialog').addEventListener('close', () => {
    const fn = closed;
    closed = null;
    byId('reviewBody').replaceChildren();
    fn?.();
  });
}
