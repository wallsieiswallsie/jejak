import type { ReactNode } from 'react';
import type { Item } from '../model/archive.ts';
import { round } from '../shared/helpers.js';
import { FontSelect } from '../fonts/FontSelect.tsx';
import { setFont } from './commands.ts';
import { rangeText } from './views.ts';
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="control-section">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Choices({
  values,
  field,
  current,
}: {
  values: string[][];
  field: string;
  current: string;
}) {
  return (
    <div className="choice-row">
      {values.map(([v, n]) => (
        <button
          key={v}
          className={'choice ' + (v === current ? 'active' : '')}
          data-choice={field}
          data-value={v}
          aria-pressed={v === current}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
export function Sides({ page, items = false }: { page: number; items?: boolean }) {
  return (
    <Choices
      field={items ? 'itemPage' : 'pageTarget'}
      values={[
        ['0', 'Kiri'],
        ['1', 'Kanan'],
      ]}
      current={String(page)}
    />
  );
}
export function Actions({ values }: { values: string[][] }) {
  return (
    <div className="layer-actions">
      {values.map(([key, label]) => (
        <button
          key={key}
          className={'mini-btn ' + (['remove', 'deleteSpread'].includes(key) ? 'danger' : '')}
          data-action={key}
          title={label}
          aria-label={label}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
function Range({
  label,
  field,
  value,
  min,
  max,
  step,
  suffix,
}: {
  label: string;
  field: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
}) {
  const live = rangeText.useValue((now) => (now?.field === field ? now.text : null));
  return (
    <label className="field">
      {label} <span className="range-value">{live ?? round(value) + suffix}</span>
      <input type="range" data-range={field} min={min} max={max} step={step} defaultValue={value} />
    </label>
  );
}
const range = (
  label: string,
  field: string,
  value: number,
  min: number,
  max: number,
  step = 1,
  suffix = '',
) => <Range {...{ label, field, value, min, max, step, suffix }} />;
function number(label: string, field: string, value: number, min: number, max: number, step = 0.5) {
  return (
    <label className="field">
      {label}
      <input
        type="number"
        data-number={field}
        min={min}
        max={max}
        step={step}
        defaultValue={round(value)}
      />
    </label>
  );
}
export const alignments = [
  ['alignLeft', 'Kiri'],
  ['alignCenter', 'Tengah'],
  ['alignRight', 'Kanan'],
  ['alignTop', 'Atas'],
  ['alignMiddle', 'Tengah V'],
  ['alignBottom', 'Bawah'],
];
export const ordering = [
  ['forward', 'Naik'],
  ['backward', 'Turun'],
  ['front', 'Teratas'],
  ['back', 'Terbawah'],
];
export function Fields({ it, demo }: { it: Item; demo: boolean }) {
  if (it.locked)
    return (
      <Section title="Objek terkunci">
        <p>Posisi dan isi dilindungi dari perubahan.</p>
        <button className="btn green full" data-action="lock">
          Buka kunci
        </button>
      </Section>
    );
  return (
    <>
      {'text' in it && (
        <Section title="Isi teks">
          <label className="field">
            <textarea data-field="text" aria-label="Isi teks" defaultValue={it.text} />
          </label>
        </Section>
      )}
      {it.type === 'text' && (
        <Section title="Tipografi">
          <label className="field">
            Jenis huruf
            <FontSelect mode="field" value={it.font} sample={it.text} onPick={setFont} />
          </label>
          <div className="layer-actions">
            {(
              [
                ['bold', 'Tebal', 'B'],
                ['italic', 'Miring', <i>I</i>],
                ['underline', 'Garis bawah', <u>U</u>],
              ] as const
            ).map(([key, title, content]) => (
              <button
                key={key}
                className={'mini-btn ' + (it[key] ? 'active' : '')}
                data-action={key}
                title={title}
                aria-label={title}
              >
                {content}
              </button>
            ))}
          </div>
          <Choices
            values={[
              ['left', 'Kiri'],
              ['center', 'Tengah'],
              ['right', 'Kanan'],
              ['justify', 'Rata'],
            ]}
            field="align"
            current={it.align || 'left'}
          />
          {range('Ukuran huruf', 'size', it.size || 7, 2, 30, 0.5)}
          {range('Jarak huruf', 'spacing', it.spacing || 0, -5, 25)}
          {range('Jarak baris', 'lineHeight', it.lineHeight || 1.18, 0.8, 2.4, 0.05)}
        </Section>
      )}
      {it.type === 'photo' && (
        <Section title="Foto & bingkai">
          <label className="field">
            Keterangan
            <input data-field="caption" defaultValue={it.caption || ''} />
          </label>
          <Choices
            values={[
              ['polaroid', 'Polaroid'],
              ['bare', 'Tanpa frame'],
              ['film', 'Film'],
              ['circle', 'Lingkaran'],
            ]}
            field="frame"
            current={it.frame || 'polaroid'}
          />
          <label className="style-label" style={{ marginTop: 12 }}>
            Rasio gambar
          </label>
          <Choices
            values={[
              ['1.35', 'Landscape'],
              ['1', 'Persegi'],
              ['0.75', 'Portrait'],
            ]}
            field="photoRatio"
            current={String(it.photoRatio || 1.35)}
          />
          <>
            {range('Zoom foto', 'photoZoom', it.photoZoom ?? 100, 100, 250, 5, '%')}
            {range('Crop horizontal', 'cropX', it.cropX ?? 50, 0, 100, 1, '%')}
            {range('Crop vertikal', 'cropY', it.cropY ?? 50, 0, 100, 1, '%')}
            <Choices
              values={[
                ['cover', 'Isi frame'],
                ['contain', 'Muat utuh'],
              ]}
              field="fit"
              current={it.fit || 'cover'}
            />
          </>
          <Actions
            values={[
              ['flipX', 'Balik H'],
              ['flipY', 'Balik V'],
            ]}
          />
          <button className="outlined full" data-action="replacePhoto">
            Ganti foto
          </button>
        </Section>
      )}
      {it.type === 'shape' && (
        <Section title="Bentuk">
          <label className="field">
            Warna isi
            <input type="color" data-field="color" defaultValue={it.color} />
          </label>
          {range('Rasio bentuk', 'ratio', it.ratio || 1.6, 0.35, 8, 0.05)}
          {range('Garis tepi', 'stroke', it.stroke || 0, 0, 10, 1, 'px')}
          <label className="field">
            Warna garis
            <input
              type="color"
              data-field="strokeColor"
              defaultValue={it.strokeColor || '#495e4c'}
            />
          </label>
        </Section>
      )}
      {['text', 'sticker', 'label', 'tape'].includes(it.type) && (
        <Section title="Warna">
          <label className="field">
            Warna elemen
            <input type="color" data-field="color" defaultValue={it.color || '#5e7457'} />
          </label>
          {it.type === 'sticker' && range('Ukuran', 'size', it.size || 14, 3, 30, 0.5)}
        </Section>
      )}
      <Section title="Posisi & transformasi">
        <div className="field-grid">
          {number('X (%)', 'x', it.x, 0, 100)}
          {number('Y (%)', 'y', it.y, 0, 100)}
          {number('Lebar (%)', 'w', it.w, 5, 100)}
          {number('Rotasi (°)', 'rot', it.rot || 0, -360, 360, 1)}
        </div>
        <label className="style-label">Rata ke halaman</label>
        <Actions values={alignments} />
        <Choices
          values={[
            ['0', 'Halaman kiri'],
            ['1', 'Halaman kanan'],
            ['spread', 'Dua halaman'],
          ]}
          field="itemPage"
          current={it.scope === 'spread' ? 'spread' : String(it.page)}
        />
        {range('Transparansi', 'opacity', it.opacity ?? 100, 0, 100, 1, '%')}
      </Section>
      <Section title="Pengaturan objek">
        <Actions
          values={[['duplicate', 'Duplikat'], ...ordering, ['lock', 'Kunci'], ['remove', 'Hapus']]}
        />
      </Section>
    </>
  );
}
