import { journal, spread } from '../model/queries.js';
import { gallery, session } from '../model/session.js';

export const activeDestination = () => ({
  journalId: journal().id,
  spreadId: spread().id,
  side: session.pageTarget,
});

export function clearPhotoIntent() {
  gallery.replacingPhoto = null;
  gallery.uploadIntent = null;
  gallery.importGeneration++;
}

export function resolveDestination(d) {
  const j = session.state.journals.find((x) => x.id === d?.journalId),
    i = j?.spreads.findIndex((x) => x.id === d.spreadId);
  return j && i >= 0
    ? {
        j,
        i,
        leaf: i * 2 + d.side,
      }
    : null;
}

export function selectDestination(j, leaf) {
  session.state.active = j.id;
  session.state.spread = Math.floor(leaf / 2);
  session.pageTarget = leaf % 2;
  session.view = 'journal';
  session.albumView = null;
  session.coverMode = false;
  session.readMode = false;
  document.body.classList.remove('read-mode');
  session.panel = 'element';
}
