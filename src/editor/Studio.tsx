import { Crop } from './Crop.tsx';
import { useState } from 'react';
import type { Art, Item } from '../model/archive.ts';
import { session } from '../model/session.ts';
import { spread, photo } from '../model/queries.ts';
import { change } from '../model/history.ts';
import { action, addElement } from './actions.ts';
import { openPanel } from './commands.ts';
import { outlines, oval } from './geometry.ts';
import {
  patchArt,
  reletter,
  scope,
  resetPhoto,
  pickFrame,
  targets,
  applyLook,
  detach,
  toggle,
  put,
} from './studio.ts';
import { effects, looks, materials } from './effects.ts';
import { shape } from './templates.ts';
import { itemLabel } from './selection.ts';
import { Nodes } from './Nodes.tsx';
import { Collage, Elements, Journey, Library } from './Collection.tsx';
import type { Panel } from './views.ts';
const menu = [
  'Kolase',
  'Bingkai',
  'Gambar',
  'Teks',
  'Elemen',
  'Perjalanan',
  'Kertas',
  'Aset Saya',
  'Arsip / Foto',
  'Stiker',
  'Lapisan',
];
export function Studio({ s }: { s: Panel }) {
  const [section, go] = useState('Kolase');
  const it = s.selected[0]?.item,
    editable = it && !it.locked && s.selected.length === 1;
  function pick(v: string) {
    if (v === 'Arsip / Foto' || v === 'Stiker' || v === 'Lapisan')
      return openPanel(v === 'Stiker' ? 'stickers' : v === 'Lapisan' ? 'layers' : 'photos');
    go(v);
    openPanel('studio');
  }
  return (
    <div className="art-tools">
      <div className="studio-nav">
        <button id="open-collage" className="primary" onClick={() => pick('Kolase')}>
          Kolase
        </button>
        <select
          aria-label="Alat Studio"
          value={s.panel === 'studio' ? section : ''}
          onChange={(e) => pick(e.target.value)}
        >
          <option disabled value="">
            Alat Studio
          </option>
          {menu.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {(s.panel === 'element' || s.panel === 'style') && (
        <div className="duet">
          <button aria-pressed={session.fullSpread} onClick={() => toggle('fullSpread')}>
            Bentangan
          </button>
          <button aria-pressed={session.guides} onClick={() => toggle('guides')}>
            Panduan
          </button>
        </div>
      )}
      {s.panel === 'studio' &&
        (section === 'Kolase' ? (
          <Collage />
        ) : section === 'Perjalanan' ? (
          <Journey />
        ) : section === 'Aset Saya' ? (
          <Library />
        ) : section === 'Elemen' ? (
          <Elements />
        ) : section === 'Teks' ? (
          <button onClick={() => addElement('text')}>Tambah teks</button>
        ) : section === 'Kertas' ? (
          <>
            <button onClick={() => openPanel('style')}>Warna dan pola</button>
            <div className="duet">
              {Object.entries(materials).map(([k, [name, color]]) => (
                <button
                  key={k}
                  onClick={() => {
                    const t = shape(session.pageTarget, 0, 0, 100, 100, color.slice(0, 7), {
                      material: k,
                    });
                    t.locked = true;
                    change(() => {
                      session.coverMode = false;
                      spread().items.unshift(t);
                    });
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </>
        ) : editable && (it.type === 'shape' || it.type === 'photo' || it.type === 'text') ? (
          <Advanced key={it.id} it={it} expand={section} />
        ) : (
          <>
            <p>
              Tambahkan bingkai, lalu pilih foto. Untuk mengubah foto yang ada, pilih fotonya
              dahulu.
            </p>
            <div className="duet">
              {Object.entries(outlines).map(([name, points]) => (
                <button
                  key={name}
                  onClick={() =>
                    put(
                      shape(
                        session.pageTarget,
                        15,
                        22,
                        70,
                        ['Persegi', 'Lingkaran'].includes(name) ? 53.2 : 38,
                        '#c8cbb8',
                        { points, slot: true, smooth: name === 'Blob' },
                      ),
                    )
                  }
                >
                  {name}
                </button>
              ))}
            </div>
            <button
              onClick={() =>
                put(
                  shape(session.pageTarget, 15, 22, 70, 53, '#c8cbb8', { glyph: 'A', slot: true }),
                )
              }
            >
              Huruf / angka
            </button>
          </>
        ))}
      {s.panel === 'element' && s.selected.length > 0 && (
        <>
          <div className="duet">
            <button
              disabled={!s.selected.some((x) => !x.item.locked)}
              aria-pressed={it?.scope === 'spread'}
              onClick={() => scope('spread')}
            >
              Dua halaman
            </button>
            <button onClick={() => pick('Aset Saya')}>Simpan aset</button>
          </div>
          {it?.type === 'text' && it.scope === 'spread' && it.x < 50 && it.x + it.w > 50 && (
            <p role="status">Teks melintasi lipatan tengah.</p>
          )}
          {editable && <Advanced key={it.id} it={it} expand="" />}
        </>
      )}
    </div>
  );
}
function Advanced({ it, expand }: { it: Item; expand: string }) {
  const a = it.art || {},
    image = it.type === 'photo',
    text = it.type === 'text',
    form = it.type === 'shape';
  const [preview, togglePreview] = useState(false);
  const [level, area] = useState('selection'),
    [look, style] = useState('Old Memories');
  const number = (key: keyof Art, label: string, min = 0, max = 100, d = 0, step = 1) => (
    <label key={key}>
      {label}
      <input
        key={String(a[key])}
        type="number"
        min={min}
        max={max}
        step={step}
        defaultValue={Number(a[key] ?? d)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          if (e.target.value !== '' && e.target.validity.valid && +e.target.value !== (a[key] ?? d))
            patchArt({ [key]: +e.target.value });
        }}
      />
    </label>
  );
  const flag = (k: keyof Art, name: string) => (
    <button aria-pressed={!!a[k]} onClick={() => patchArt({ [k]: !a[k] })}>
      {name}
    </button>
  );
  const list = (k: keyof Art, label: string, values: Record<string, string>) => (
    <label>
      {label}
      <select
        value={String(a[k] || '')}
        onChange={(e) => patchArt({ [k]: e.target.value || undefined })}
      >
        <option value="">Tanpa</option>
        {Object.entries(values).map(([v, s]) => (
          <option value={v} key={v}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
  const color = (k: keyof Art, label: string) => (
    <label>
      {label}
      <input
        key={String(a[k])}
        type="color"
        defaultValue={String(a[k] || '#435444')}
        onBlur={(e) => {
          if (e.target.value !== (a[k] || '#435444')) patchArt({ [k]: e.target.value });
        }}
      />
    </label>
  );
  const peers = spread().items.filter((o) => o.id !== it.id);
  const refs = (items: Item[]) => Object.fromEntries(items.map((x) => [x.id, itemLabel(x)]));
  const photos = targets(level).filter((t) => t.type === 'photo' && !t.locked).length;
  return (
    <>
      {form && !a.route && !a.open && (
        <button className="primary" onClick={pickFrame}>
          Isi dengan foto
        </button>
      )}
      {image && (
        <div className="duet">
          <button onClick={() => action('replacePhoto')}>Ganti isi</button>
          <button onClick={resetPhoto}>Reset isi</button>
        </div>
      )}
      {image && (
        <details className="crop-tools" onToggle={(e) => togglePreview(e.currentTarget.open)}>
          <summary>Atur foto</summary>
          {preview && (
            <>
              <Crop it={it} />
              <p>Geser foto untuk memangkas. Atur zoom dan posisi presisi di Foto & bingkai.</p>
              <button
                onClick={() =>
                  document.querySelector<HTMLElement>('#panel [data-range="photoZoom"]')?.focus()
                }
              >
                Zoom dan posisi
              </button>
            </>
          )}
        </details>
      )}
      {a.band && (
        <label>
          Ubah kata pada bilah
          <input
            key={peers.map((o) => o.art?.glyph).join('') + a.glyph}
            maxLength={24}
            defaultValue={spread()
              .items.filter((x) => x.page === it.page && x.art?.band && x.art?.glyph)
              .sort((a, b) => a.y - b.y)
              .map((t) => t.art?.glyph)
              .join('')}
            onBlur={(e) => {
              if (e.target.value !== e.target.defaultValue) reletter(it, e.target.value);
            }}
          />
        </label>
      )}
      {form && a.route && (
        <details>
          <summary>Diagram perjalanan</summary>
          {number('zoom', 'Zoom peta', 1, 10, 1)}
          {a.route === 'visits' && flag('pins', 'Pin foto')}
        </details>
      )}
      {(image || form || text) && (
        <>
          <details open={expand === 'Bingkai' || undefined}>
            <summary>Bingkai & kontur</summary>
            <div className="duet">
              {Object.entries(outlines).map(([name, points]) => (
                <button
                  key={name}
                  onClick={() => {
                    patchArt({
                      points,
                      glyph: undefined,
                      smooth: name === 'Blob',
                      open: false,
                      ...(text ? { mode: 'flow' } : {}),
                    });
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            {!text && (
              <>
                <label>
                  Huruf atau angka
                  <input
                    key={a.glyph}
                    maxLength={30}
                    defaultValue={a.glyph || ''}
                    onBlur={(e) => {
                      if (e.target.value !== (a.glyph || ''))
                        patchArt({ glyph: e.target.value || undefined });
                    }}
                  />
                </label>
                {list('face', 'Huruf', { serif: 'Serif', 'sans-serif': 'Sans', monospace: 'Mono' })}
                {flag('band', 'Sambung ke bilah foto')}
                {flag('invert', 'Balik mask')}
                {image && (
                  <>
                    {number('outline', 'Garis luar', 0, 10)}
                    {color('edge', 'Warna garis')}
                  </>
                )}
                {number('feather', 'Tepi lembut', 0, 15)}
                {number('expand', 'Ekspansi', -20, 20)}
              </>
            )}
            <label>
              Bidang kedua
              <select
                value=""
                onChange={(e) =>
                  patchArt({
                    second: outlines[e.target.value].map(([x, y]) => [20 + x * 0.6, 20 + y * 0.6]),
                    op: 'subtract',
                  })
                }
              >
                <option disabled value="">
                  Tambahkan
                </option>
                {Object.keys(outlines).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {a.second &&
              list('op', 'Operasi', {
                union: 'Gabung',
                subtract: 'Kurangi',
                intersect: 'Irisan',
                exclude: 'Kecualikan',
              })}
            <button
              onClick={() =>
                patchArt({
                  points: undefined,
                  second: undefined,
                  op: undefined,
                  open: undefined,
                  glyph: undefined,
                  strokes: undefined,
                  wand: undefined,
                  edges: undefined,
                  invert: false,
                  band: false,
                })
              }
            >
              Lepas mask
            </button>
          </details>
          <details open={expand === 'Gambar' || undefined}>
            <summary>Gambar & simpul{image ? ' · perspektif' : ''}</summary>
            <Nodes
              art={a}
              photo={image}
              source={it.type === 'photo' ? photo(it.photo) : undefined}
            />
            {form && (
              <div className="duet">
                {flag('open', 'Jalur terbuka')}
                {flag('dashed', 'Putus-putus')}
                {flag('arrow', 'Panah')}
              </div>
            )}
            {image && (
              <>
                {number('angle', 'Putar isi', -360, 360)}
                {photo(it.photo)?.isDemo ? (
                  <p>Gunakan foto pribadi untuk seleksi warna.</p>
                ) : (
                  <>
                    <button onClick={() => patchArt({ edges: !a.edges, wand: undefined })}>
                      {a.edges || a.wand ? 'Pulihkan warna' : 'Hapus latar dari tepi'}
                    </button>
                    {number('tolerance', 'Toleransi', 0, 442, 52)}
                    <p>
                      Seleksi warna lokal. Model subjek otomatis belum tersedia. Gunakan lasso untuk
                      seleksi manual.
                    </p>
                  </>
                )}
              </>
            )}
          </details>
        </>
      )}
      {text && (
        <details>
          <summary>Tipografi editorial</summary>
          {a.auto && <button onClick={detach}>Lepas tautan data</button>}
          {list('mode', 'Tata letak', {
            flow: 'Isi kontur',
            path: 'Sepanjang jalur',
            vertical: 'Vertikal',
          })}
          {a.mode === 'flow' && (
            <>
              <label>
                Tinggi (%)
                <input
                  type="number"
                  key={it.h}
                  min="2"
                  max="100"
                  defaultValue={it.h ?? 40}
                  onBlur={(e) => {
                    const h = +e.target.value;
                    if (h >= 2 && h <= 100 && h !== it.h)
                      change(() => {
                        const o = spread().items.find((o) => o.id === it.id);
                        if (o) o.h = h;
                      });
                  }}
                />
              </label>
              {number('pad', 'Padding', 0, 25, 2)}
              {number('startY', 'Awal paragraf (%)')}
              {color('paperFill', 'Warna bidang')}
              {number('paragraph', 'Jarak paragraf', 0, 10, 0, 0.1)}
              {number('indent', 'Indentasi', 0, 50)}
              {list('columns', 'Kolom', { '1': '1', '2': '2', '3': '3' })}
              {list(
                'next',
                'Sambung ke',
                refs(peers.filter((x) => x.type === 'text' && x.art?.mode === 'flow')),
              )}
            </>
          )}
          {a.mode === 'path' && (
            <>
              <div className="duet">
                {[
                  [
                    'Lurus',
                    [
                      [0, 60],
                      [100, 60],
                    ],
                  ],
                  [
                    'Kurva',
                    [
                      [0, 80],
                      [40, 30],
                      [100, 60],
                    ],
                  ],
                  ['Lingkaran', oval],
                ].map(([name, points]) => (
                  <button
                    key={String(name)}
                    onClick={() =>
                      patchArt({
                        points: points as Art['points'],
                        smooth: name === 'Kurva',
                        open: true,
                      })
                    }
                  >
                    {String(name)}
                  </button>
                ))}
                {flag('reverse', 'Balik arah')}
              </div>
              {number('offset', 'Titik mulai')}
              {number('baseline', 'Baseline', -50, 50)}
            </>
          )}
          {flag('drop', 'Inisial besar')}
          {color('gradient', 'Gradasi')}
          {number('outline', 'Garis luar', 0, 10)}
          {color('edge', 'Warna garis')}
        </details>
      )}
      {image && (
        <details>
          <summary>Warna & preset</summary>
          <Crop it={it} look={look} />
          <label>
            Cakupan
            <select value={level} onChange={(e) => area(e.target.value)}>
              <option value="selection">Pilihan</option>
              <option value="page">Halaman</option>
              <option value="journal">Jurnal</option>
            </select>
          </label>
          <select aria-label="Preset warna" value={look} onChange={(e) => style(e.target.value)}>
            {Object.keys(looks).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <div className="duet">
            <button onClick={() => applyLook(look, level)}>Terapkan · {photos} foto</button>
            <button onClick={() => applyLook('', level)}>Reset efek</button>
          </div>
          {Object.entries(effects).map(([k, [name, min, max]]) =>
            number(k as keyof Art, name, min, max, 0, k === 'exposure' ? 0.1 : 1),
          )}
          {color('duo', 'Duotone')}
        </details>
      )}
      <details>
        <summary>Material, bayangan & aliran</summary>
        {list(
          'material',
          'Permukaan',
          Object.fromEntries(Object.entries(materials).map(([k, [n]]) => [k, n])),
        )}
        {number('strength', 'Intensitas', 0, 100, 48)}
        {number('scale', 'Skala', 1, 100, 24)}
        {list('relief', 'Finishing', {
          emboss: 'Emboss',
          deboss: 'Deboss',
          curl: 'Lengkung',
          burnt: 'Tepi terbakar',
        })}
        {number('fold', 'Lipatan sudut')}
        {number('shadow', 'Bayangan', -30, 30)}
        {list(
          'blend',
          'Pencampuran',
          Object.fromEntries(
            ['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'luminosity', 'color'].map(
              (v) => [v, v],
            ),
          ),
        )}
        {list('wrap', 'Aliran teks', {
          box: 'Kotak',
          tight: 'Rapat',
          through: 'Tembus',
          top: 'Atas–bawah',
          front: 'Di depan',
          behind: 'Di belakang',
        })}
        {number('gap', 'Jarak teks', 0, 100, 2)}
        {a.wrap && (
          <details>
            <summary>Jarak tiap sisi</summary>
            {number('gapLeft', 'Kiri', 0, 100, a.gap ?? 2)}
            {number('gapRight', 'Kanan', 0, 100, a.gap ?? 2)}
            {number('gapTop', 'Atas', 0, 100, a.gap ?? 2)}
            {number('gapBottom', 'Bawah', 0, 100, a.gap ?? 2)}
          </details>
        )}
        {form && a.open && list('target', 'Kaitkan ke', refs(peers.filter((x) => !x.art?.target)))}
      </details>
    </>
  );
}
