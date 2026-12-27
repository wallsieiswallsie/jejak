import type { Journal, Side } from '../model/archive.ts';
import { journal, spread } from '../model/queries.ts';
import { gallery, session, type Destination } from '../model/session.ts';

export const activeDestination = (): Destination => ({
  journalId: journal().id,
  spreadId: spread().id,
  side: session.pageTarget,
});

export function clearPhotoIntent() {
  gallery.replacingPhoto = null;
  gallery.uploadIntent = null;
  gallery.importGeneration++;
}

export function resolveDestination(d: Partial<Destination> | null | undefined) {
  const j = session.state.journals.find((x) => x.id === d?.journalId);
  const i = j?.spreads.findIndex((x) => x.id === d?.spreadId) ?? -1;
  return j && i >= 0 ? { j, i, leaf: i * 2 + (d?.side ?? 0) } : null;
}

export function selectDestination(j: Journal, leaf: number) {
  session.state.active = j.id;
  session.state.spread = Math.floor(leaf / 2);
  session.pageTarget = (leaf % 2) as Side;
  session.view = 'journal';
  session.albumView = null;
  session.coverMode = false;
  session.readMode = false;
  session.panel = 'element';
}
