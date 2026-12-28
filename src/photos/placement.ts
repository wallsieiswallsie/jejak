import { fill } from '../editor/templates.ts';
import { closeDialog, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { leafSnapshot } from '../editor/markup.ts';
import { selectOnly } from '../editor/selection.ts';
import type { ID, Journal, Leaf, Photo } from '../model/archive.ts';
import { planPhotos } from '../model/core.js';
import { change, undo } from '../model/history.ts';
import { photoItem } from '../model/items.js';
import { journal, photo } from '../model/queries.ts';
import { gallery, session, type Destination } from '../model/session.ts';
import { uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.ts';
import { resetArchiveSelection } from './archive.ts';
import { activeDestination, resolveDestination, selectDestination } from './destination.ts';

interface Slot {
  leaf: number;
  x: number;
  y: number;
  w: number;
}
interface Plan {
  slots: Slot[];
  extra: number;
  starts: number;
  overlap?: boolean;
}
interface Placement {
  photos: Photo[];
  incoming: Photo[];
  journalId: ID;
  name: string;
  leaf: number;
  fresh: boolean;
}
export const newJournal = '__new';
export const placementView = signal<
  | (Placement & {
      journals: { id: ID; name: string }[];
      pages: Leaf[];
      sheets: { n: number; slots: Slot[] }[];
      plan: string;
      label: string;
    })
  | null
>(null);

export function addPhoto(id: ID) {
  const p = photo(id);
  if (!p) return;
  const replacement = gallery.replacingPhoto;
  gallery.replacingPhoto = null;
  if (replacement) {
    const dest = resolveDestination(replacement);
    const existing = dest?.j.spreads[dest.i].items.find(
      (x) => x.id === replacement.itemId && !x.locked && (x.type === 'photo' || x.type === 'shape'),
    );
    if (!dest || !existing) {
      notify('Foto tujuan sudah tidak tersedia.');
      return;
    }
    change(() => {
      const items = dest.j.spreads[dest.i].items;
      items[items.indexOf(existing)] = fill(existing, id);
      selectDestination(dest.j, dest.leaf);
      selectOnly(existing);
    });
    notify('Foto diganti.', undo);
    return;
  }
  const dest = resolveDestination(activeDestination());
  if (!dest) return;
  const plan: Plan = planPhotos(dest.j, dest.leaf, 1);
  change(() => applyPhotoPlan(dest.j, [p], plan));
  notify('Foto ditempel di halaman ' + (plan.starts + 1) + '.', undo);
}

export function applyPhotoPlan(j: Journal, photos: Photo[], plan: Plan) {
  for (let i = 0; i < plan.extra; i++)
    j.spreads.push({ id: uid(), title: 'Halaman foto', items: [] });
  const items = plan.slots.map((slot, i) => {
    const it = photoItem(slot.leaf % 2, slot.x, slot.y, slot.w, photos[i].id, '', 0);
    j.spreads[Math.floor(slot.leaf / 2)].items.push(it);
    return it;
  });
  selectDestination(j, plan.starts);
  selectOnly(items[0]);
  resetArchiveSelection();
}

const target = ({ journalId, name }: Placement): Journal | undefined =>
  journalId === newJournal
    ? {
        id: newJournal,
        name: name || 'Jurnal baru',
        cover: '#465d48',
        paper: 'plain',
        pageColor: '#fff9e9',
        spreads: [{ id: 'new', title: 'Halaman 1–2', items: [] }],
      }
    : session.state.journals.find((j) => j.id === journalId);

const planFor = (j: Journal, { leaf, photos, fresh }: Placement): Plan =>
  planPhotos(j, leaf, photos.length, fresh || leaf === j.spreads.length * 2);

function show(state: Placement) {
  const j = target(state);
  if (!j) return;
  const total = j.spreads.length * 2;
  state = { ...state, leaf: Math.max(0, Math.min(state.leaf, total)) };
  const plan = planFor(j, state);
  const leaves = [...new Set(plan.slots.map((slot) => slot.leaf + 1))];
  placementView.publish({
    ...state,
    journals: session.state.journals.map(({ id, name }) => ({ id, name })),
    pages: Array.from({ length: total }, (_, n) => leafSnapshot(j, n) as Leaf),
    sheets: leaves
      .slice(0, 6)
      .map((n) => ({ n, slots: plan.slots.filter((slot) => slot.leaf === n - 1) })),
    plan:
      'Halaman ' +
      leaves.join(', ') +
      (plan.extra ? ' · Tambah ' + plan.extra * 2 + ' halaman' : '') +
      (plan.overlap ? ' · Ruang kosong terbatas, foto baru mungkin menutupi objek lama.' : ''),
    label:
      leaves.length > 1
        ? 'Tempel ' + state.photos.length + ' foto'
        : 'Tempel di halaman ' + leaves[0],
  });
}

export function openPlacement(
  ids: ID[],
  incoming: Photo[] = [],
  dest: Partial<Destination> = activeDestination(),
) {
  const photos = ids.flatMap((id) => photo(id) ?? incoming.find((p) => p.id === id) ?? []);
  if (!photos.length) return;
  const found = resolveDestination(dest);
  show({
    photos,
    incoming,
    journalId: found?.j.id ?? journal().id,
    leaf: found?.leaf ?? session.state.spread * 2 + session.pageTarget,
    fresh: false,
    name: '',
  });
  showDialog('placementDialog');
}

export function adjustPlacement(
  fields: Partial<Pick<Placement, 'journalId' | 'leaf' | 'fresh' | 'name'>>,
) {
  const state = placementView.read();
  if (!state) return;
  show({ ...state, ...(fields.journalId ? { leaf: 0 } : {}), ...fields });
}

export function confirmPlacement() {
  const state = placementView.read();
  const j = state && target(state);
  if (!state || !j) return;
  const plan = planFor(j, state);
  change(() => {
    let destination = j;
    if (state.journalId === newJournal) {
      destination = {
        ...j,
        id: uid(),
        name: state.name.trim(),
        spreads: [{ id: uid(), title: 'Halaman baru', items: [] }],
      };
      session.state.journals.push(destination);
    }
    session.state.photos.push(...state.incoming);
    applyPhotoPlan(destination, state.photos, plan);
  });
  closeDialog('placementDialog');
  notify(state.photos.length + ' foto ditempel mulai halaman ' + (plan.starts + 1) + '.', undo);
}
