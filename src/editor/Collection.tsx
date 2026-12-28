import { useState } from 'react';
import type { Art, Side, Spread } from '../model/archive.ts';
import { session } from '../model/session.ts';
import { journal, spread } from '../model/queries.ts';
import { textItem } from '../model/items.js';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import { applyDesign, manage, put, saveAsset, shelfName } from './studio.ts';
import { fields, trip } from './trip.ts';
import { names, design, shape } from './templates.ts';
import { Page } from './Pages.tsx';
import { leafSnapshot } from './markup.ts';

import { outlines } from './geometry.ts';
function Preview({ s, page, both }: { s: Spread; page: Side; both: boolean }) {
  const j = { ...journal(), spreads: [s] };
  return (
    <div className="poster">
      {(both ? [0, 1] : [page]).map((i) => (
        <Page key={i} leaf={leafSnapshot(j, i)} mini />
      ))}
    </div>
  );
}
export function Collage() {
  const [n, choose] = useState(0),
    [fresh, newPage] = useState(!!spread().items.length),
    [g, gap] = useState(2),
    [word, rename] = useState('NATURE'),
    [side, target] = useState(String(session.pageTarget));
  const [ids, pick] = useState<string[]>([]),
    [album, filter] = useState('*');
  const [ratios, measure] = useState<Record<string, number>>({});
  const photos = session.state.photos,
    available = photos.filter((p) => album === '*' || (p.album || '') === album);
  const selected = ids.length ? ids : photos.filter((p) => p.isDemo).map((p) => p.id);
  const both = n < 2 || (n >= 5 && side === 'both'),
    page: Side = both ? 0 : side === '1' ? 1 : 0;
  const build = (i: number) =>
    design(
      i,
      selected,
      page,
      g,
      word.trim() || 'NATURE',
      both,
      selected.map((id) => ratios[id] || 1.5),
    );
  return (
    <>
      <label>
        Desain
        <select id="art-design" value={n} onChange={(e) => choose(+e.target.value)}>
          {names.map((s, i) => (
            <option key={s} value={i}>
              {s}
            </option>
          ))}
        </select>
      </label>
      {(n === 4 || n === 12) && (
        <label>
          Kata
          <input
            value={word}
            maxLength={12}
            onChange={(e) => rename(e.target.value.replace(/[<>&]/g, ''))}
          />
        </label>
      )}
      <Preview s={build(n)} page={page} both={both} />
      {n >= 5 && (
        <div className="duet">
          {[5 + ((n - 4) % 10), 5 + ((n - 3) % 10)].map((i) => (
            <button key={i} onClick={() => choose(i)}>
              <Preview s={build(i)} page={page} both={both} />
              {names[i]}
            </button>
          ))}
        </div>
      )}
      <p>
        {ids.length
          ? ids.length + ' foto dipilih sesuai urutan ketuk.'
          : selected.length
            ? 'Contoh Bandung. Pilih foto sendiri di bawah.'
            : 'Slot kosong. Isi dari tab Foto setelah diterapkan.'}
      </p>
      <label>
        Sumber
        <select value={album} onChange={(e) => filter(e.target.value)}>
          <option value="*">Semua foto termuat</option>
          <option value="">Ruang Tunggu</option>
          {session.state.albums.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <p>Urutan ketuk · maksimal 24 foto</p>
      <div className="grid-photos">
        {available.map((p) => (
          <button
            title={p.name}
            disabled={ids.length >= 24 && !ids.includes(p.id)}
            onLoadCapture={(e) => {
              const img = e.target;
              if (img instanceof HTMLImageElement && img.naturalHeight) {
                const ratio = img.naturalWidth / img.naturalHeight;
                measure((prev) => (prev[p.id] === ratio ? prev : { ...prev, [p.id]: ratio }));
              }
            }}
            aria-label={p.name}
            key={p.id}
            aria-pressed={ids.includes(p.id)}
            onClick={() =>
              pick(ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id].slice(0, 24))
            }
          >
            <PhotoArt photo={p} thumb />
            {ids.includes(p.id) && <b>{ids.indexOf(p.id) + 1}</b>}
          </button>
        ))}
      </div>
      <div className="duet">
        <button
          disabled={selected.length < 2}
          onClick={() => {
            const a = [...selected];
            for (let i = a.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [a[i], a[j]] = [a[j], a[i]];
            }
            pick(a);
          }}
        >
          Acak
        </button>
        <button disabled={selected.length < 2} onClick={() => pick([...selected].reverse())}>
          Balik urutan
        </button>
      </div>
      {ids.length > 1 && (
        <label>
          Tukar posisi pertama
          <select
            value=""
            onChange={(e) => {
              const i = +e.target.value;
              const a = [...ids];
              [a[0], a[i]] = [a[i], a[0]];
              pick(a);
            }}
          >
            <option value="" disabled>
              Pilih nomor
            </option>
            {ids.slice(1).map((id, i) => (
              <option key={id} value={i + 1}>
                {i + 2}
              </option>
            ))}
          </select>
        </label>
      )}
      {n >= 5 && (
        <label>
          Jarak {g}%
          <input
            type="range"
            min="0"
            max="6"
            step=".5"
            value={g}
            onChange={(e) => gap(+e.target.value)}
          />
        </label>
      )}
      {n >= 2 && (
        <label>
          Tujuan
          <select
            value={side === 'both' && n < 5 ? '0' : side}
            onChange={(e) => target(e.target.value)}
          >
            <option value="0">Kiri</option>
            <option value="1">Kanan</option>
            {n >= 5 && <option value="both">Dua halaman</option>}
          </select>
        </label>
      )}
      <label>
        <input type="checkbox" checked={fresh} onChange={(e) => newPage(e.target.checked)} />
        Bentangan baru
      </label>
      <button className="primary" id="apply-art" onClick={() => applyDesign(build(n), page, fresh)}>
        Terapkan · {fresh ? 'baru' : both ? 'dua halaman' : page ? 'kanan' : 'kiri'}
      </button>
    </>
  );
}
export function Journey() {
  const [data, set] = useState<Art>({ route: 'visits', auto: 'place' }),
    [color, ink] = useState('#365e60');
  const t = trip(session.state, data, session.state.spread + 1);
  return (
    <>
      <p>
        Diagram dari Linimasa tanpa peta dasar. Garis putus-putus menghubungkan kunjungan. Garis
        penuh mengikuti rekaman GPS.
      </p>
      <label>
        Rute
        <select
          value={data.route}
          onChange={(e) => set({ ...data, route: e.target.value, place: undefined })}
        >
          <option value="visits">Kunjungan</option>
          <option value="gps">GPS</option>
        </select>
      </label>
      {data.route === 'visits' && (
        <label>
          Tempat
          <select
            value={data.place || ''}
            onChange={(e) => set({ ...data, place: e.target.value })}
          >
            <option value="">Semua</option>
            {session.state.places.map((p) => (
              <option key={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      {(['from', 'to'] as const).map((k) => (
        <label key={k}>
          {k === 'from' ? 'Mulai' : 'Akhir'}
          <input
            type="date"
            value={data[k] || ''}
            onChange={(e) => set({ ...data, [k]: e.target.value })}
          />
        </label>
      ))}
      <label>
        Zoom
        <input
          type="range"
          min="1"
          max="10"
          value={data.zoom || 1}
          onChange={(e) => set({ ...data, zoom: +e.target.value })}
        />
      </label>
      <label>
        Warna
        <input type="color" value={color} onChange={(e) => ink(e.target.value)} />
      </label>
      <div className="duet">
        {['Minimalis', 'Vintage', 'Monokrom'].map((s, i) => (
          <button key={s} onClick={() => ink(['#365e60', '#956244', '#222222'][i])}>
            {s}
          </button>
        ))}
      </div>
      {data.route === 'visits' && (
        <label>
          <input
            type="checkbox"
            checked={!!data.pins}
            onChange={(e) => set({ ...data, pins: e.target.checked })}
          />
          Pin foto kunjungan
        </label>
      )}
      <button
        disabled={!t.route.flat().length}
        onClick={() =>
          put(shape(session.pageTarget, 20, 25, 60, 45.6, color, { ...data, auto: undefined }))
        }
      >
        {t.route.flat().length ? 'Tempel diagram' : 'Belum ada data rute'}
      </button>
      <label>
        Elemen otomatis
        <select value={data.auto} onChange={(e) => set({ ...data, auto: e.target.value })}>
          {Object.entries(fields).map(([k, s]) => (
            <option key={k} value={k}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <button
        disabled={!t.value}
        onClick={() => {
          if (data.auto === 'coordinates' && !confirm('Tampilkan koordinat presisi dalam jurnal?'))
            return;
          const it = textItem(session.pageTarget, 12, 18, 76, 'Data tidak tersedia', 4, 'modern');
          it.art = { ...data };
          put(it);
        }}
      >
        {t.value ? 'Tempel · ' + t.value : 'Data belum tersedia'}
      </button>
    </>
  );
}
export function Library() {
  const [q, search] = useState(''),
    [name, set] = useState(''),
    [kind, choose] = useState('selected'),
    [media, keep] = useState(false);
  const shelf = session.state.journals.find((j) => j.name === shelfName);
  return (
    <>
      <p>
        Disimpan sebagai jurnal Aset Saya. Secara bawaan, media menjadi slot kosong dan teks pribadi
        diganti.
      </p>
      <input
        placeholder="Nama aset"
        aria-label="Nama aset"
        value={name}
        onChange={(e) => set(e.target.value)}
      />
      <select aria-label="Isi aset" value={kind} onChange={(e) => choose(e.target.value)}>
        <option value="selected">Pilihan atau grup</option>
        <option value="page">Halaman aktif</option>
        <option value="spread">Bentangan</option>
      </select>
      <label>
        <input type="checkbox" checked={media} onChange={(e) => keep(e.target.checked)} />
        Sertakan media, teks dan lokasi
      </label>
      <button onClick={() => saveAsset(name, kind, media)}>Simpan aset</button>
      <input
        placeholder="Cari aset"
        aria-label="Cari aset"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {shelf?.spreads
        .filter((s) => s.title.toLowerCase().includes(q.toLowerCase()))
        .map((s) => (
          <section key={s.id}>
            <b>{s.title}</b>
            <Preview s={s} page={0} both />
            <button onClick={() => applyDesign(s, s.items[0]?.page || 0, false)}>
              Tambahkan di sini
            </button>
            <div className="duet">
              <button onClick={() => manage(shelf, s, false)}>Duplikat</button>
              <button disabled={shelf === journal()} onClick={() => manage(shelf, s, true)}>
                Hapus
              </button>
            </div>
          </section>
        ))}
    </>
  );
}
export function Elements() {
  const p = session.pageTarget;
  return (
    <div className="duet">
      {[
        'Garis',
        'Kurva',
        'Putus-putus',
        'Panah',
        'Titik',
        'Nomor',
        'Callout',
        'Kurung',
        'Sorotan',
        'Keterangan',
        'Legenda',
        'Skala',
        'Linimasa mini',
      ].map((s, i) => (
        <button
          key={s}
          onClick={() => {
            if ([5, 6, 9, 10, 11, 12].includes(i)) {
              const it = textItem(
                p,
                14,
                24,
                72,
                [
                  '',
                  '',
                  '',
                  '',
                  '',
                  '01',
                  '↳ Catatan',
                  '',
                  '',
                  'Gambar 01  /  Keterangan',
                  '● Lokasi    ○ Singgah',
                  '├───┤  Skala',
                  '01  ──  02  ──  03',
                ][i],
                4,
                'modern',
              );
              put(it);
              return;
            }
            const t = shape(
              p,
              20,
              30,
              i === 4 ? 6 : 49,
              i === 4 ? 4.56 : i === 8 ? 6 : 20,
              i === 8 ? '#efbd52' : '#3c5147',
              i === 4
                ? { points: outlines.Oval }
                : i === 8
                  ? {}
                  : {
                      open: true,
                      dashed: i === 2,
                      arrow: i === 3,
                      smooth: i === 1,
                      points:
                        i === 7
                          ? [
                              [95, 0],
                              [5, 0],
                              [5, 100],
                              [95, 100],
                            ]
                          : i === 1
                            ? [
                                [2, 50],
                                [45, 10],
                                [95, 60],
                              ]
                            : [
                                [4, 50],
                                [93, 50],
                              ],
                    },
            );
            if (i === 8) t.opacity = 55;
            put(t);
          }}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
