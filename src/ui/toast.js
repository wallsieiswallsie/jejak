import { byId } from '../shared/helpers.js';

export const notify = (msg, onUndo = null) => {
  const t = byId('toast');
  t.replaceChildren(document.createTextNode(msg));
  if (onUndo) {
    const b = document.createElement('button');
    b.textContent = 'Urungkan';
    b.onclick = onUndo;
    t.append(b);
  }
  t.style.display = 'flex';
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => (t.style.display = 'none'), onUndo ? 7500 : 3400);
};
