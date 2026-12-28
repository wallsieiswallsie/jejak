import { Studio } from './Studio.tsx';
import { Fragment, useEffect } from 'react';
import { commitOn } from '../shared/commit.ts';
import {
  commitField,
  editorClick,
  editorInput,
  endSlide,
  cancelSlide,
  layerDrag,
  uploadToJournal,
} from './commands.ts';
import { layerTarget, panelView, type Panel } from './views.ts';
import { PhotoArt, MediaImage } from '../photos/PhotoArt.tsx';
import { pageColors, coverColors } from './palette.js';
import {
  Fields,
  Section,
  Choices,
  Sides,
  Actions,
  alignments,
  ordering,
} from './InspectorFields.tsx';
function Swatches({ colors, field, value }: { colors: string[][]; field: string; value: string }) {
  return (
    <div className="swatches">
      {colors.map(([name, c]) => (
        <button
          key={name}
          className={'swatch ' + (c === value ? 'active' : '')}
          {...{ ['data-' + field]: c }}
          style={{ background: c }}
          title={name}
          aria-label={name}
          aria-pressed={c === value}
        />
      ))}
    </div>
  );
}
function Design({ state: s }: { state: Panel }) {
  return (
    <>
      <Section title="Sampul buku">
        <Swatches colors={coverColors} field="cover" value={s.cover} />
      </Section>
      <Section title="Edit kertas">
        <Choices
          values={[
            ['journal', 'Semua halaman'],
            ['page', 'Halaman aktif'],
          ]}
          field="paperScope"
          current={s.paperScope}
        />
        {s.paperScope === 'page' ? (
          <Sides page={s.pageTarget} />
        ) : (
          <p>Berlaku untuk semua halaman.</p>
        )}
      </Section>
      <Section title="Warna kertas">
        <Swatches colors={pageColors} field="paper-color" value={s.design.color} />
        <label className="field">
          Warna khusus
          <input data-custom-paper="" type="color" defaultValue={s.design.color} />
        </label>
      </Section>
      <Section title="Jenis kertas">
        <div className="paper-grid">
          {[
            ['plain', 'Polos'],
            ['lined', 'Bergaris'],
            ['grid', 'Kotak'],
            ['dot', 'Titik'],
          ].map(([v, n]) => (
            <button
              key={v}
              data-paper={v}
              className={'paper-option ' + (s.design.paper === v ? 'active' : '')}
            >
              <div className={'paper-sample ' + v} />
              {n}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Tema cepat">
        <div className="choice-row">
          {[
            ['vintage', 'Vintage'],
            ['botanic', 'Botanical'],
            ['minimal', 'Minimal'],
            ['blush', 'Blush'],
          ].map(([id, name]) => (
            <button key={id} className="choice" data-theme={id}>
              {name}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Kelola spread">
        <label className="field">
          <input
            data-spread-title=""
            maxLength={255}
            defaultValue={s.title}
            aria-label="Judul spread"
          />
        </label>
        <Actions
          values={[
            ['spreadEarlier', 'Naik urutan'],
            ['spreadLater', 'Turun urutan'],
            ['deleteSpread', 'Hapus spread'],
          ]}
        />
      </Section>
    </>
  );
}
function Assets({ state: s }: { state: Panel }) {
  if (s.panel === 'photos')
    return (
      <>
        <Section title="Foto kenangan">
          <p>
            {s.replacing
              ? 'Pilih pengganti untuk ' +
                (s.selected[0]?.label || 'bingkai') +
                ' di halaman ' +
                s.page +
                '.'
              : 'Tambahkan ke halaman ' + s.page + '.'}
          </p>
          <Sides page={s.pageTarget} />
          <button
            className="btn green full"
            style={{ marginTop: 10 }}
            id="uploadJournal"
            onClick={uploadToJournal}
          >
            {s.replacing ? 'Pilih file pengganti' : 'Tambah foto dari perangkat'}
          </button>
          {s.replacing && (
            <button className="mini-btn" data-action="cancelReplace">
              Batal ganti foto
            </button>
          )}
        </Section>
        {[false, true].map((demo) => {
          const photos = s.photos.filter((p) => !!p.isDemo === demo);
          return (
            <Section key={String(demo)} title={demo ? 'Foto contoh' : 'Foto saya'}>
              <div className="photo-grid">
                {photos.map((p) => (
                  <button
                    key={p.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('application/jejak-photo', p.id)}
                    className="picker-item"
                    data-pick-photo={p.id}
                  >
                    <PhotoArt photo={p} thumb />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
              {!demo && !photos.length && (
                <div className="empty-note">Belum ada foto pribadi. Tambahkan foto pertamamu.</div>
              )}
            </Section>
          );
        })}
      </>
    );
  return (
    <>
      <Section title="Stiker saya">
        <button className="btn green full" data-action="stickerStudio">
          + Buat stiker baru
        </button>
        <p style={{ marginTop: 9 }}>
          Buat dari foto, gambar tangan, atau tulisanmu. Hasil PNG transparan bisa digunakan lagi.
        </p>
        {s.stickers.length ? (
          <div className="sticker-gallery">
            {s.stickers.map((a) => (
              <div key={a.id} className="sticker-asset">
                <button data-pick-sticker={a.id}>
                  <MediaImage source={a.data} name={a.name} />
                  <span>{a.name}</span>
                </button>
                <div className="asset-actions">
                  <button data-download-sticker={a.id}>Unduh</button>
                  <button data-archive-sticker={a.id}>Sembunyikan</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-note">Koleksi pribadimu masih kosong. Buat kreasi pertama.</div>
        )}
      </Section>
      <Section title="Halaman tujuan">
        <Sides page={s.pageTarget} />
      </Section>
    </>
  );
}
const icons = ['\u25a7', '\u2702', '\u25b1', '\u25b0', '\u25cc', '\u25c9', '\u25a3', '\u25a1'];
function Layers({ state: s }: { state: Panel }) {
  const over = layerTarget.useValue();
  return (
    <Section title="Urutan objek">
      <p>Seret baris untuk mengubah urutan. Lapisan teratas berada paling depan.</p>
      <Actions values={ordering} />
      {['kiri', 'kanan', 'ganda'].map((name, i) => (
        <Fragment key={name}>
          <div className="layer-page-title">Halaman {name}</div>
          <div className="layer-list">
            {s.layers
              .filter((x) => (x.item.scope === 'spread' ? 2 : x.item.page) === i)
              .map(({ item: it, label, selected }) => (
                <div
                  key={it.id}
                  draggable
                  className={
                    'layer-row ' +
                    (selected ? 'selected ' : '') +
                    (it.hidden ? 'hidden-layer ' : '') +
                    (over === it.id ? 'drag-over' : '')
                  }
                  data-layer-row={it.id}
                  onDragStart={(e) => layerDrag.start(e, it.id)}
                  onDragOver={(e) => layerDrag.over(e, it.id)}
                  onDrop={(e) => layerDrag.drop(e, it.id)}
                  onDragEnd={layerDrag.end}
                >
                  <button className="layer-select" data-layer={it.id} title={label}>
                    <span className="layer-icon">
                      {it.type === 'photo'
                        ? icons[0]
                        : it.type === 'customSticker'
                          ? icons[1]
                          : it.type === 'text'
                            ? 'Aa'
                            : it.type === 'shape'
                              ? icons[2]
                              : icons[3]}
                    </span>
                    <span>
                      {label}
                      {it.group ? ' · Grup' : ''}
                    </span>
                  </button>
                  <button
                    className="layer-action"
                    data-layer-visible={it.id}
                    aria-label={(it.hidden ? 'Tampilkan ' : 'Sembunyikan ') + label}
                  >
                    {it.hidden ? icons[4] : icons[5]}
                  </button>
                  <button
                    className="layer-action"
                    data-layer-lock={it.id}
                    aria-label={(it.locked ? 'Buka kunci ' : 'Kunci ') + label}
                  >
                    {it.locked ? icons[6] : icons[7]}
                  </button>
                </div>
              ))}
          </div>
        </Fragment>
      ))}
    </Section>
  );
}
function Edit({ state: s }: { state: Panel }) {
  const list = s.selected,
    first = list[0];
  return (
    <>
      {first ? (
        <>
          <div className="selected-head">
            {list.length > 1 ? list.length + ' objek terpilih' : <span>{first.label}</span>}
            <button className="text-button" data-action="deselect">
              Batal
            </button>
          </div>
          {list.length > 1 ? (
            <>
              <Section title="Atur bersama">
                <Actions
                  values={[
                    ['group', 'Grup'],
                    ['ungroup', 'Lepas grup'],
                    ...alignments,
                    ['duplicate', 'Duplikat'],
                    ['lock', 'Kunci / buka'],
                    ['remove', 'Hapus'],
                  ]}
                />
              </Section>
              <Section title="Halaman tujuan">
                <Sides page={s.pageTarget} items />
              </Section>
            </>
          ) : (
            <Fields it={first.item} demo={first.demo} />
          )}
        </>
      ) : (
        <Section title="Halaman aktif">
          <Sides page={s.pageTarget} />
        </Section>
      )}
      <Section title="Tambahkan elemen">
        <div className="element-grid">
          <button data-add="text">
            <b>Aa</b>Teks
          </button>
          <button data-add="photo">
            <b>▧</b>Foto
          </button>
          <button data-add="label">
            <b>▤</b>Label
          </button>
          <button data-add="tape">
            <b>▰</b>Selotip
          </button>
        </div>
      </Section>
      <Section title="Bentuk dasar">
        <div className="choice-row">
          <button className="choice" data-shape="rect">
            ▭ Kotak
          </button>
          <button className="choice" data-shape="ellipse">
            ○ Lingkaran
          </button>
          <button className="choice" data-shape="line">
            ━ Garis
          </button>
          <button className="choice" data-shape="rounded">
            ▢ Rounded
          </button>
        </div>
      </Section>
      <Section title="Stiker pribadi">
        <button className="btn outlined full" data-action="stickerStudio">
          ✂ Buat stiker sendiri
        </button>
        <button className="text-button" data-panel="stickers" style={{ marginTop: 10 }}>
          Buka koleksi stiker saya
        </button>
      </Section>
      {!first && (
        <p className="empty-note">
          Ketuk objek untuk mengeditnya. Geser sudut untuk resize dan pegangan atas untuk rotasi.
        </p>
      )}
    </>
  );
}
const commit = commitOn(commitField);
export function Inspector() {
  const s = panelView.useValue();
  useEffect(() => {
    // Penggeser dapat dilepas di luar panel.
    document.addEventListener('pointerup', endSlide);
    document.addEventListener('pointercancel', cancelSlide);
    document.addEventListener('keydown', cancelSlide, true);
    return () => {
      document.removeEventListener('pointerup', endSlide);
      document.removeEventListener('pointercancel', cancelSlide);
      document.removeEventListener('keydown', cancelSlide, true);
    };
  }, []);
  return (
    <>
      <div className="tabs" id="inspectorTabs" onClick={editorClick}>
        {[
          ['style', 'Gaya'],
          ['element', 'Edit'],
          ['photos', 'Foto'],
          ['layers', 'Lapisan'],
          ['stickers', 'Stiker'],
        ].map(([id, title]) => (
          <button
            key={id}
            data-panel={id}
            className={s?.panel === id ? 'active' : ''}
            aria-pressed={s?.panel === id}
          >
            {title}
          </button>
        ))}
      </div>
      <div id="panel" ref={commit} onClick={editorClick} onInput={editorInput}>
        {s && <Studio s={s} />}
        {s && s.panel !== 'studio' && (
          <Fragment key={s.revision}>
            {s.panel === 'style' ? (
              <Design state={s} />
            ) : s.panel === 'photos' || s.panel === 'stickers' ? (
              <Assets state={s} />
            ) : s.panel === 'layers' ? (
              <Layers state={s} />
            ) : (
              <Edit state={s} />
            )}
          </Fragment>
        )}
      </div>
    </>
  );
}
