import { albumCover } from './cards.js';
import { albumById, albumPhotos } from './queries.js';
import { change, undo } from '../model/history.js';
import { photoMarkup } from '../photos/markup.js';
import { fileData } from '../shared/files.js';
import { coverBackground, coverQuality, coverSize } from '../shared/image-settings.js';
import { byId, escapeHtml, queryAll } from '../shared/helpers.js';
import { notify } from '../ui/toast.js';

let coverSession = 0;

export function pickCover(a, initial) {
  const dlg = byId('albumCoverDialog'),
    file = byId('coverFile'),
    list = albumPhotos(a.id);
  const x = byId('coverX'),
    y = byId('coverY'),
    z = byId('coverZoom'),
    saveBtn = byId('coverApply'),
    msg = byId('coverHint');
  const activeSession = ++coverSession;
  let draft = {
      ...a,
    },
    readId = 0;
  byId('coverTarget').textContent = a.name;
  file.value = '';
  saveBtn.disabled = false;
  byId('coverChoices').innerHTML = list
    .map(
      (p) =>
        '<button aria-label="' +
        escapeHtml(p.name) +
        '" data-pick="' +
        escapeHtml(p.id) +
        '">' +
        photoMarkup(p, true) +
        '</button>',
    )
    .join('');
  byId('coverChoices').hidden = !list.length;
  byId('coverEmpty').hidden = !!list.length;
  const redraw = () => {
    byId('coverStage').innerHTML = albumCover(draft, list);
    byId('coverSliders').hidden =
      !(draft.coverImage || list.length) ||
      (typeof (list.find((p) => p.id === draft.coverPhoto) || list[0])?.sample === 'number' &&
        !draft.coverImage);
    x.value = draft.coverX ?? 50;
    y.value = draft.coverY ?? 50;
    z.value = draft.coverZoom ?? 1;
    syncAxes();
    queryAll('[data-pick]', byId('coverChoices')).forEach((b) =>
      b.setAttribute('aria-pressed', String(draft.coverPhoto === b.dataset.pick)),
    );
    byId('coverAuto').setAttribute('aria-pressed', String(!draft.coverPhoto && !draft.coverImage));
    msg.textContent = draft.coverPhoto
      ? 'Foto album dipilih.'
      : draft.coverImage
        ? 'Khusus sampul. Jumlah foto tetap.'
        : 'Otomatis mengikuti foto pertama di album.';
  };
  const choose = (id, image) => {
    readId++;
    saveBtn.disabled = false;
    draft = {
      ...a,
      coverPhoto: id || null,
      coverImage: image || null,
      coverX: 50,
      coverY: 50,
      coverZoom: 1,
    };
    redraw();
    dlg.scrollTop = 0;
  };
  function syncAxes() {
    const img = byId('coverStage').querySelector('img');
    if (!img) {
      x.disabled = y.disabled = true;
      return;
    }
    if (!img.naturalWidth) {
      img.onload = syncAxes;
      return;
    }
    const ratio = img.naturalWidth / img.naturalHeight;
    x.disabled = +z.value === 1 && ratio <= 1.5;
    y.disabled = +z.value === 1 && ratio >= 1.5;
  }
  x.oninput =
    y.oninput =
    z.oninput =
      () => {
        draft.coverZoom = +z.value;
        syncAxes();
        draft.coverX = +x.value;
        draft.coverY = +y.value;
        const el = byId('coverStage').firstElementChild;
        el.style.setProperty('--cz', z.value);
        el.style.setProperty('--cx', x.value + '%');
        el.style.setProperty('--cy', y.value + '%');
      };
  byId('coverAuto').onclick = () => choose();
  byId('coverChoices').onclick = (ev) => {
    const b = ev.target.closest('[data-pick]');
    if (b) choose(b.dataset.pick);
  };
  byId('coverDevice').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    file.value = '';
    const ticket = ++readId;
    msg.textContent = 'Menyiapkan gambar…';
    saveBtn.disabled = true;
    const current = () => activeSession === coverSession && ticket === readId && dlg.open;
    try {
      if (!/^image\/(jpeg|png|webp|avif|gif)$/i.test(f.type)) throw Error();
      const img = new Image();
      img.src = await fileData(f);
      await img.decode();
      if (!current()) return;
      const c = document.createElement('canvas'),
        scale = Math.min(1, coverSize / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = c.getContext('2d');
      ctx.fillStyle = coverBackground;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', coverQuality / 100);
      if (!data.startsWith('data:image/jpeg;base64,')) throw Error();
      choose(null, data);
    } catch {
      if (current()) {
        msg.textContent = 'Gambar gagal dibaca. Coba JPG, PNG, WebP, GIF atau AVIF.';
        saveBtn.disabled = false;
      }
    }
  };
  saveBtn.onclick = () => {
    if (!albumById(a.id)) return;
    const { coverPhoto = null, coverImage = null, coverX = 50, coverY = 50, coverZoom = 1 } = draft;
    dlg.close();
    change(() =>
      Object.assign(a, {
        coverPhoto,
        coverImage,
        coverX,
        coverY,
        coverZoom,
      }),
    );
    notify('Sampul diperbarui.', undo);
  };
  dlg.onclose = () => {
    readId++;
    byId('coverStage').replaceChildren();
    byId('coverChoices').replaceChildren();
    file.value = '';
    file.onchange =
      saveBtn.onclick =
      x.oninput =
      y.oninput =
      z.oninput =
      byId('coverAuto').onclick =
      byId('coverChoices').onclick =
        null;
  };
  if (initial) choose(initial);
  else redraw();
  dlg.showModal();
  dlg.scrollTop = 0;
}
