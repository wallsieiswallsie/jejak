import { button } from './controls.js';
import { getSelected, itemLabel } from './selection.js';
import { fontOptions } from '../fonts/catalog.js';
import { session } from '../model/session.js';
import { byId, escapeHtml } from '../shared/helpers.js';

export function renderContext() {
  const list = getSelected(),
    it = list.length === 1 ? list[0] : null,
    unlocked = list.filter((x) => !x.locked);
  let h = '';
  if (!list.length) {
    h =
      '<div class="context-additions"><button class="tool" data-add="text">Aa <span>Teks</span></button><button class="tool" data-add="photo">▧ <span>Foto</span></button><button class="tool" data-action="openShapes">▱ <span>Bentuk</span></button><button class="tool" data-action="stickerStudio">✂ <span>Stiker</span></button><button class="tool" data-add="tape">▰ <span>Selotip</span></button>' +
      button(
        'toggleMulti',
        'Pilih banyak',
        'Pilih beberapa objek',
        session.multiMode ? 'active' : '',
      ) +
      (session.clipboard.length ? button('paste', 'Tempel', 'Tempel objek yang disalin') : '') +
      button('openStudio', 'Studio', 'Buka panel studio') +
      '</div>';
  } else {
    h =
      '<span class="context-label">' +
      (list.length > 1 ? list.length + ' objek' : escapeHtml(itemLabel(it).slice(0, 24))) +
      '</span>';
    if (it?.type === 'text' && !it.locked)
      h +=
        '<select class="compact-select" data-text-font aria-label="Jenis huruf">' +
        fontOptions(it.font) +
        '</select><input type="number" class="text-size-mini" data-number="size" min="2" max="30" step=".5" value="' +
        (it.size || 7) +
        '" aria-label="Ukuran huruf">' +
        button('bold', 'B', 'Tebal', it.bold ? 'active' : '') +
        button('italic', '<i>I</i>', 'Miring', it.italic ? 'active' : '') +
        button('underline', '<u>U</u>', 'Garis bawah', it.underline ? 'active' : '') +
        '<input class="context-color" type="color" data-field="color" value="' +
        escapeHtml(it.color || '#514b40') +
        '" aria-label="Warna teks">';
    if (it?.type === 'photo' && !it.locked)
      h +=
        button('replacePhoto', 'Ganti') +
        button('cropPhoto', 'Potong') +
        button('framePhoto', 'Bingkai');
    if (list.length > 1 && unlocked.length)
      h += button('group', 'Grup') + button('openAlignment', 'Perataan');
    if (list.some((x) => x.group)) h += button('ungroup', 'Pisah', 'Lepas grup');
    h +=
      button('openEdit', 'Edit', 'Buka pengaturan objek') +
      button('openObjectOptions', 'Lainnya', 'Pengaturan lanjutan');
  }
  h +=
    '<div class="toolbar-history"><button class="mini-btn" data-action="toolbarUndo" aria-label="Urungkan" ' +
    (!session.undoStack.length ? 'disabled' : '') +
    '>↶</button><button class="mini-btn" data-action="toolbarRedo" aria-label="Ulangi perubahan" ' +
    (!session.redoStack.length ? 'disabled' : '') +
    '>↷</button></div>';
  byId('contextToolbar').innerHTML = h;
  byId('canvasStatus').textContent = list.length
    ? list.length + ' objek · Halaman ' + (session.state.spread * 2 + session.pageTarget + 1)
    : 'Halaman ' + (session.state.spread * 2 + session.pageTarget + 1) + ' aktif';
}
