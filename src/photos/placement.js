import { selectOnly } from '../editor/selection.js';
import { miniLeaf } from '../journal/sidebar.js';
import { planPhotos } from '../model/core.js';
import { change, undo } from '../model/history.js';
import { photoItem } from '../model/items.js';
import { journal, photo } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { resetArchiveSelection } from './archive.js';
import { activeDestination, resolveDestination, selectDestination } from './destination.js';
import { photoMarkup } from './markup.js';
import { byId, escapeHtml, uid } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';

let placement = null;

export function addPhoto(id) {
  const p = photo(id);
  if (!p) return;
  const replacement = gallery.replacingPhoto;
  gallery.replacingPhoto = null;
  if (replacement) {
    const dest = resolveDestination(replacement),
      existing = dest?.j.spreads[dest.i].items.find(
        (x) => x.id === replacement.itemId && !x.locked && x.type === 'photo',
      );
    if (!existing) {
      notify('Foto tujuan sudah tidak tersedia.');
      return;
    }
    change(() => {
      existing.photo = id;
      selectDestination(dest.j, dest.leaf);
      selectOnly(existing);
    });
    notify('Foto diganti.', undo);
    return;
  }
  const dest = activeDestination(),
    resolved = resolveDestination(dest);
  if (!resolved) return;
  const plan = planPhotos(resolved.j, resolved.leaf, 1);
  change(() => applyPhotoPlan(resolved.j, [p], plan));
  notify('Foto ditempel di halaman ' + (plan.starts + 1) + '.', undo);
}

export function applyPhotoPlan(j, photos, plan) {
  for (let i = 0; i < plan.extra; i++)
    j.spreads.push({
      id: uid(),
      title: 'Halaman foto',
      items: [],
    });
  const items = plan.slots.map((slot, i) => {
    const it = photoItem(slot.leaf % 2, slot.x, slot.y, slot.w, photos[i].id, '', 0);
    j.spreads[Math.floor(slot.leaf / 2)].items.push(it);
    return it;
  });
  selectDestination(j, plan.starts);
  selectOnly(items[0]);
  resetArchiveSelection();
}

export function openPlacement(ids, incoming = [], dest = activeDestination()) {
  const photos = ids.map((id) => photo(id) || incoming.find((p) => p.id === id)).filter(Boolean);
  if (!photos.length) return;
  const d = resolveDestination(dest) || {
    j: journal(),
    leaf: session.state.spread * 2 + session.pageTarget,
  };
  placement = {
    photos,
    incoming,
    journalId: d.j.id,
    leaf: d.leaf,
    fresh: false,
  };
  byId('placementJournal').innerHTML =
    session.state.journals
      .map((j) => '<option value="' + escapeHtml(j.id) + '">' + escapeHtml(j.name) + '</option>')
      .join('') + '<option value="__new">+ Jurnal baru</option>';
  byId('placementJournal').value = d.j.id;
  byId('placementFresh').checked = false;
  byId('placementFresh').disabled = false;
  byId('placementNewName').value = '';
  renderPlacement();
  byId('placementDialog').showModal();
}

function placementTarget() {
  return placement.journalId === '__new'
    ? {
        id: '__new',
        name: byId('placementNewName').value || 'Jurnal baru',
        cover: '#465d48',
        paper: 'plain',
        pageColor: '#fff9e9',
        spreads: [
          {
            id: 'new',
            title: 'Halaman 1–2',
            items: [],
          },
        ],
      }
    : session.state.journals.find((j) => j.id === placement.journalId);
}

function renderPlacement() {
  if (!placement) return;
  const j = placementTarget();
  if (!j) return;
  byId('placementNewLabel').hidden = placement.journalId !== '__new';
  const total = j.spreads.length * 2;
  placement.leaf = Math.max(0, Math.min(placement.leaf, total));
  byId('placementPages').innerHTML =
    Array.from(
      {
        length: total,
      },
      (_, n) =>
        '<button type="button" class="destination-page ' +
        (placement.leaf === n ? 'active' : '') +
        '" data-destination-leaf="' +
        n +
        '" aria-pressed="' +
        (placement.leaf === n) +
        '">' +
        miniLeaf(j, n) +
        '<span>Hal. ' +
        (n + 1) +
        '</span></button>',
    ).join('') +
    '<button type="button" class="destination-page ' +
    (placement.leaf === total ? 'active' : '') +
    '" data-destination-leaf="' +
    total +
    '"><span class="blank-mini">+</span><span>2 halaman baru</span></button>';
  byId('placementPhotos').innerHTML =
    placement.photos
      .slice(0, 6)
      .map((p) => photoMarkup(p, true))
      .join('') +
    (placement.photos.length > 6 ? '<span>+' + (placement.photos.length - 6) + '</span>' : '');
  byId('placementCount').textContent = placement.photos.length + ' foto';
  const plan = planPhotos(
    j,
    placement.leaf,
    placement.photos.length,
    placement.fresh || placement.leaf === total,
  );
  placement.plan = plan;
  const leaves = [...new Set(plan.slots.map((x) => x.leaf + 1))];
  byId('placementPlan').textContent =
    'Halaman ' +
    leaves.join(', ') +
    (plan.extra ? ' · Tambah ' + plan.extra * 2 + ' halaman' : '') +
    (plan.overlap ? ' · Ruang kosong terbatas, foto baru mungkin menutupi objek lama.' : '');
  byId('placementLayout').innerHTML = leaves
    .slice(0, 6)
    .map(
      (n) =>
        '<div class="placement-sheet" aria-label="Halaman ' +
        n +
        '">' +
        plan.slots
          .filter((x) => x.leaf === n - 1)
          .map((x) => '<span style="left:' + x.x + '%;top:' + x.y + '%;width:' + x.w + '%"></span>')
          .join('') +
        '<small>' +
        n +
        '</small></div>',
    )
    .join('');
  byId('confirmPlacement').textContent =
    leaves.length > 1
      ? 'Tempel ' + placement.photos.length + ' foto'
      : 'Tempel di halaman ' + leaves[0];
}

export function bindPhotosPlacement() {
  byId('placementJournal').onchange = (ev) => {
    placement.journalId = ev.target.value;
    placement.leaf = 0;
    renderPlacement();
  };
  byId('placementPages').onclick = (ev) => {
    const b = ev.target.closest('[data-destination-leaf]');
    if (b) {
      placement.leaf = Number(b.dataset.destinationLeaf);
      renderPlacement();
    }
  };
  byId('placementFresh').onchange = (ev) => {
    placement.fresh = ev.target.checked;
    renderPlacement();
  };
  byId('placementCancel').onclick = () => byId('placementDialog').close();
  byId('placementDialog').addEventListener('close', () => (placement = null));
  byId('confirmPlacement').onclick = () => {
    if (!placement) return;
    const request = placement,
      j = placementTarget();
    if (request.journalId === '__new' && !byId('placementNewName').value.trim()) {
      byId('placementNewName').focus();
      return;
    }
    const plan = planPhotos(
      j,
      request.leaf,
      request.photos.length,
      request.fresh || request.leaf === j.spreads.length * 2,
    );
    let target = j;
    change(() => {
      if (request.journalId === '__new') {
        target = {
          ...j,
          id: uid(),
          name: byId('placementNewName').value.trim(),
          spreads: [
            {
              id: uid(),
              title: 'Halaman baru',
              items: [],
            },
          ],
        };
        session.state.journals.push(target);
      }
      session.state.photos.push(...request.incoming);
      applyPhotoPlan(target, request.photos, plan);
    });
    byId('placementDialog').close();
    notify(request.photos.length + ' foto ditempel mulai halaman ' + (plan.starts + 1) + '.', undo);
  };
}
