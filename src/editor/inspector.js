import { button, choices, control, positionControls, rangeField, swatches } from './controls.js';
import { pageDesign } from './markup.js';
import { coverColors, pageColors } from './palette.js';
import { getSelected, itemLabel } from './selection.js';
import { fontOptions } from '../fonts/catalog.js';
import { journal, photo, spread, stickerAssets } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { photoMarkup } from '../photos/markup.js';
import { byId, escapeHtml, queryAll } from '../shared/helpers.js';
import { imageSource } from '../shared/media.js';

function layerPanel() {
  const list = getSelected(),
    groups = [0, 1]
      .map(
        (p) =>
          '<div class="layer-page-title">Halaman ' +
          (p === 0 ? 'kiri' : 'kanan') +
          '</div><div class="layer-list">' +
          spread()
            .items.filter((x) => x.page === p)
            .slice()
            .reverse()
            .map(
              (it) =>
                '<div draggable="true" class="layer-row ' +
                (list.some((x) => x.id === it.id) ? 'selected ' : '') +
                (it.hidden ? 'hidden-layer' : '') +
                '" data-layer-row="' +
                escapeHtml(it.id) +
                '"><button class="layer-select" data-layer="' +
                escapeHtml(it.id) +
                '" title="' +
                escapeHtml(itemLabel(it)) +
                '"><span class="layer-icon">' +
                (it.type === 'photo'
                  ? '▧'
                  : it.type === 'customSticker'
                    ? '✂'
                    : it.type === 'text'
                      ? 'Aa'
                      : it.type === 'shape'
                        ? '▱'
                        : '▰') +
                '</span><span>' +
                escapeHtml(itemLabel(it)) +
                (it.group ? ' · Grup' : '') +
                '</span></button><button class="layer-action" data-layer-visible="' +
                escapeHtml(it.id) +
                '" aria-label="' +
                (it.hidden ? 'Tampilkan' : 'Sembunyikan') +
                ' ' +
                escapeHtml(itemLabel(it)) +
                '">' +
                (it.hidden ? '◌' : '◉') +
                '</button><button class="layer-action" data-layer-lock="' +
                escapeHtml(it.id) +
                '" aria-label="' +
                (it.locked ? 'Buka kunci' : 'Kunci') +
                ' ' +
                escapeHtml(itemLabel(it)) +
                '">' +
                (it.locked ? '▣' : '□') +
                '</button></div>',
            )
            .join('') +
          '</div>',
      )
      .join('');
  return control(
    'Urutan objek',
    '<p>Seret baris untuk mengubah urutan. Lapisan teratas berada paling depan.</p><div class="layer-actions">' +
      button('forward', 'Naik') +
      button('backward', 'Turun') +
      button('front', 'Teratas') +
      button('back', 'Terbawah') +
      '</div>' +
      groups,
  );
}

function stickerGallery() {
  const assets = stickerAssets().filter((x) => !x.archived);
  return control(
    'Stiker saya',
    '<button class="btn green full" data-action="stickerStudio">+ Buat stiker baru</button><p style="margin-top:9px">Buat dari foto, gambar tangan, atau tulisanmu. Hasil PNG transparan bisa digunakan lagi.</p>' +
      (assets.length
        ? '<div class="sticker-gallery">' +
          assets
            .map(
              (a) =>
                '<div class="sticker-asset"><button data-pick-sticker="' +
                escapeHtml(a.id) +
                '"><img ' +
                imageSource(a.data) +
                ' alt="' +
                escapeHtml(a.name) +
                '"><span>' +
                escapeHtml(a.name) +
                '</span></button><div class="asset-actions"><button data-download-sticker="' +
                escapeHtml(a.id) +
                '">Unduh</button><button data-archive-sticker="' +
                escapeHtml(a.id) +
                '">Sembunyikan</button></div></div>',
            )
            .join('') +
          '</div>'
        : '<div class="empty-note">Koleksi pribadimu masih kosong. Buat kreasi pertama.</div>'),
  );
}

export function renderPanel() {
  queryAll('#inspectorTabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.panel === session.panel);
    b.setAttribute('aria-pressed', String(b.dataset.panel === session.panel));
  });
  const j = journal(),
    list = getSelected(),
    it = list.length === 1 ? list[0] : null;
  if (session.panel === 'style') {
    const pd =
      session.paperScope === 'journal'
        ? {
            paper: j.paper,
            color: j.pageColor,
          }
        : pageDesign(session.pageTarget);
    byId('panel').innerHTML =
      control('Sampul buku', swatches(coverColors, 'cover', j.cover)) +
      control(
        'Edit kertas',
        choices(
          [
            ['journal', 'Semua halaman'],
            ['page', 'Halaman aktif'],
          ],
          'paperScope',
          session.paperScope,
        ) +
          (session.paperScope === 'page'
            ? choices(
                [
                  ['0', 'Kiri'],
                  ['1', 'Kanan'],
                ],
                'pageTarget',
                String(session.pageTarget),
              )
            : '<p>Berlaku untuk semua halaman.</p>'),
      ) +
      control(
        'Warna kertas',
        swatches(pageColors, 'paper-color', pd.color) +
          '<label class="field">Warna khusus<input data-custom-paper type="color" value="' +
          escapeHtml(pd.color) +
          '"></label>',
      ) +
      control(
        'Jenis kertas',
        '<div class="paper-grid">' +
          [
            ['plain', 'Polos'],
            ['lined', 'Bergaris'],
            ['grid', 'Kotak'],
            ['dot', 'Titik'],
          ]
            .map(
              ([v, n]) =>
                '<button data-paper="' +
                v +
                '" class="paper-option ' +
                (pd.paper === v ? 'active' : '') +
                '"><div class="paper-sample ' +
                v +
                '"></div>' +
                n +
                '</button>',
            )
            .join('') +
          '</div>',
      ) +
      control(
        'Tema cepat',
        '<div class="choice-row"><button class="choice" data-theme="vintage">Vintage</button><button class="choice" data-theme="botanic">Botanical</button><button class="choice" data-theme="minimal">Minimal</button><button class="choice" data-theme="blush">Blush</button></div>',
      ) +
      control(
        'Kelola spread',
        '<label class="field"><input data-spread-title maxlength="255" value="' +
          escapeHtml(spread().title) +
          '" maxlength="60"></label><div class="layer-actions">' +
          button('spreadEarlier', 'Naik urutan') +
          button('spreadLater', 'Turun urutan') +
          button('deleteSpread', 'Hapus spread', '', 'danger') +
          '</div>',
      );
  } else if (session.panel === 'photos') {
    byId('panel').innerHTML =
      control(
        'Foto kenangan',
        '<p>' +
          (gallery.replacingPhoto
            ? 'Pilih foto pengganti atau batalkan.'
            : 'Tambahkan ke halaman ' + (session.state.spread * 2 + session.pageTarget + 1)) +
          '.</p>' +
          choices(
            [
              ['0', 'Kiri'],
              ['1', 'Kanan'],
            ],
            'pageTarget',
            String(session.pageTarget),
          ) +
          '<button class="btn green full" style="margin-top:10px" id="uploadJournal">' +
          (gallery.replacingPhoto ? 'Pilih file pengganti' : 'Tambah foto dari perangkat') +
          '</button>' +
          (gallery.replacingPhoto ? button('cancelReplace', 'Batal ganti foto') : ''),
      ) +
      control(
        'Foto saya',
        '<div class="photo-grid">' +
          session.state.photos
            .filter((p) => !p.isDemo)
            .map(
              (p) =>
                '<button class="picker-item" data-pick-photo="' +
                escapeHtml(p.id) +
                '">' +
                photoMarkup(p, true) +
                '<span>' +
                escapeHtml(p.name) +
                '</span></button>',
            )
            .join('') +
          '</div>' +
          (session.state.photos.some((p) => !p.isDemo)
            ? ''
            : '<div class="empty-note">Belum ada foto pribadi. Tambahkan foto pertamamu.</div>'),
      ) +
      control(
        'Foto contoh',
        '<div class="photo-grid">' +
          session.state.photos
            .filter((p) => p.isDemo)
            .map(
              (p) =>
                '<button class="picker-item" data-pick-photo="' +
                escapeHtml(p.id) +
                '">' +
                photoMarkup(p, true) +
                '<span>' +
                escapeHtml(p.name) +
                '</span></button>',
            )
            .join('') +
          '</div>',
      );
  } else if (session.panel === 'layers') byId('panel').innerHTML = layerPanel();
  else if (session.panel === 'stickers')
    byId('panel').innerHTML =
      stickerGallery() +
      control(
        'Halaman tujuan',
        choices(
          [
            ['0', 'Kiri'],
            ['1', 'Kanan'],
          ],
          'pageTarget',
          String(session.pageTarget),
        ),
      );
  else {
    let additions =
      control(
        'Tambahkan elemen',
        '<div class="element-grid"><button data-add="text"><b>Aa</b>Teks</button><button data-add="photo"><b>▧</b>Foto</button><button data-add="label"><b>▤</b>Label</button><button data-add="tape"><b>▰</b>Selotip</button></div>',
      ) +
      control(
        'Bentuk dasar',
        '<div class="choice-row"><button class="choice" data-shape="rect">▭ Kotak</button><button class="choice" data-shape="ellipse">○ Lingkaran</button><button class="choice" data-shape="line">━ Garis</button><button class="choice" data-shape="rounded">▢ Rounded</button></div>',
      ) +
      control(
        'Stiker pribadi',
        '<button class="btn outlined full" data-action="stickerStudio">✂ Buat stiker sendiri</button><button class="text-button" data-panel="stickers" style="margin-top:10px">Buka koleksi stiker saya</button>',
      );
    if (!list.length) {
      byId('panel').innerHTML =
        control(
          'Halaman aktif',
          choices(
            [
              ['0', 'Kiri'],
              ['1', 'Kanan'],
            ],
            'pageTarget',
            String(session.pageTarget),
          ),
        ) +
        additions +
        '<p class="empty-note">Ketuk objek untuk mengeditnya. Geser sudut untuk resize dan pegangan atas untuk rotasi.</p>';
      return;
    }
    if (list.length > 1) {
      byId('panel').innerHTML =
        '<div class="selected-head">' +
        list.length +
        ' objek terpilih<button class="text-button" data-action="deselect">Batal</button></div>' +
        control(
          'Atur bersama',
          '<div class="layer-actions">' +
            button('group', 'Grup') +
            button('ungroup', 'Lepas grup') +
            button('alignLeft', 'Kiri') +
            button('alignCenter', 'Tengah') +
            button('alignRight', 'Kanan') +
            button('alignTop', 'Atas') +
            button('alignMiddle', 'Tengah V') +
            button('alignBottom', 'Bawah') +
            button('duplicate', 'Duplikat') +
            button('lock', 'Kunci / buka') +
            button('remove', 'Hapus', '', 'danger') +
            '</div>',
        ) +
        control(
          'Halaman tujuan',
          choices(
            [
              ['0', 'Kiri'],
              ['1', 'Kanan'],
            ],
            'itemPage',
            String(session.pageTarget),
          ),
        ) +
        additions;
      return;
    }
    let fields =
      '<div class="selected-head"><span>' +
      escapeHtml(itemLabel(it)) +
      '</span><button class="text-button" data-action="deselect">Batal</button></div>';
    if (it.locked) {
      byId('panel').innerHTML =
        fields +
        control(
          'Objek terkunci',
          '<p>Posisi dan isi dilindungi dari perubahan.</p><button class="btn green full" data-action="lock">Buka kunci</button>',
        ) +
        additions;
      return;
    }
    if (['text', 'label', 'sticker'].includes(it.type))
      fields += control(
        'Isi teks',
        '<label class="field"><textarea data-field="text" aria-label="Isi teks">' +
          escapeHtml(it.text) +
          '</textarea></label>',
      );
    if (it.type === 'text')
      fields += control(
        'Tipografi',
        '<label class="field">Jenis huruf<select data-field="font">' +
          fontOptions(it.font) +
          '</select></label><div class="layer-actions">' +
          button('bold', 'B', 'Tebal', it.bold ? 'active' : '') +
          button('italic', '<i>I</i>', 'Miring', it.italic ? 'active' : '') +
          button('underline', '<u>U</u>', 'Garis bawah', it.underline ? 'active' : '') +
          '</div>' +
          choices(
            [
              ['left', 'Kiri'],
              ['center', 'Tengah'],
              ['right', 'Kanan'],
              ['justify', 'Rata'],
            ],
            'align',
            it.align || 'left',
          ) +
          rangeField('Ukuran huruf', 'size', it.size || 7, 2, 30, 0.5) +
          rangeField('Jarak huruf', 'spacing', it.spacing || 0, -5, 25, 1) +
          rangeField('Jarak baris', 'lineHeight', it.lineHeight || 1.18, 0.8, 2.4, 0.05),
      );
    if (it.type === 'photo')
      fields += control(
        'Foto & bingkai',
        '<label class="field">Keterangan<input data-field="caption" value="' +
          escapeHtml(it.caption || '') +
          '"></label>' +
          choices(
            [
              ['polaroid', 'Polaroid'],
              ['bare', 'Tanpa frame'],
              ['film', 'Film'],
              ['circle', 'Lingkaran'],
            ],
            'frame',
            it.frame || 'polaroid',
          ) +
          '<label class="style-label" style="margin-top:12px">Rasio gambar</label>' +
          choices(
            [
              ['1.35', 'Landscape'],
              ['1', 'Persegi'],
              ['0.75', 'Portrait'],
            ],
            'photoRatio',
            String(it.photoRatio || 1.35),
          ) +
          (photo(it.photo)?.isDemo
            ? ''
            : rangeField('Zoom foto', 'photoZoom', it.photoZoom ?? 100, 100, 250, 5, '%') +
              rangeField('Crop horizontal', 'cropX', it.cropX ?? 50, 0, 100, 1, '%') +
              rangeField('Crop vertikal', 'cropY', it.cropY ?? 50, 0, 100, 1, '%') +
              choices(
                [
                  ['cover', 'Isi frame'],
                  ['contain', 'Muat utuh'],
                ],
                'fit',
                it.fit || 'cover',
              )) +
          '<div class="layer-actions">' +
          button('flipX', 'Balik H') +
          button('flipY', 'Balik V') +
          '</div><button class="outlined full" data-action="replacePhoto">Ganti foto</button>',
      );
    if (it.type === 'shape')
      fields += control(
        'Bentuk',
        '<label class="field">Warna isi<input type="color" data-field="color" value="' +
          escapeHtml(it.color) +
          '"></label>' +
          rangeField('Rasio bentuk', 'ratio', it.ratio || 1.6, 0.35, 8, 0.05) +
          rangeField('Garis tepi', 'stroke', it.stroke || 0, 0, 10, 1, 'px') +
          '<label class="field">Warna garis<input type="color" data-field="strokeColor" value="' +
          escapeHtml(it.strokeColor || '#495e4c') +
          '"></label>',
      );
    else if (['text', 'sticker', 'label', 'tape'].includes(it.type))
      fields += control(
        'Warna',
        '<label class="field">Warna elemen<input type="color" data-field="color" value="' +
          escapeHtml(it.color || '#5e7457') +
          '"></label>' +
          (it.type === 'sticker' ? rangeField('Ukuran', 'size', it.size || 14, 3, 30, 0.5) : ''),
      );
    fields += control(
      'Posisi & transformasi',
      positionControls(it) +
        rangeField('Transparansi', 'opacity', it.opacity ?? 100, 0, 100, 1, '%'),
    );
    fields += control(
      'Pengaturan objek',
      '<div class="layer-actions">' +
        button('duplicate', 'Duplikat') +
        button('forward', 'Naik') +
        button('backward', 'Turun') +
        button('front', 'Teratas') +
        button('back', 'Terbawah') +
        button('lock', 'Kunci') +
        button('remove', 'Hapus', '', 'danger') +
        '</div>',
    );
    byId('panel').innerHTML = fields + additions;
  }
}
