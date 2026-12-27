import { useEffect, useRef, useState, type RefObject } from 'react';
import { closeDialog } from '../app/dialogs.ts';
import { commitOn } from '../shared/commit.ts';
import { choicePrefix, readPhotoFiles, readTimelineFile } from './import-dialog.ts';
import { zones } from './panel.js';
import {
  finishRecording,
  pauseRecording,
  resumeRecording,
  watchRecording,
} from './record-dialog.ts';
import { reviewClosed } from './review.ts';
import { dateText } from './time.js';
import {
  recording,
  reviewView,
  stats,
  type Nearby,
  type Review,
  type ReviewAction,
  type ReviewContent,
} from './views.ts';
function NearbyOptions({ rows, prefix = '' }: { rows: Nearby[]; prefix?: string }) {
  return rows.map(({ place, meters }) => (
    <option value={place.id} key={place.id}>
      {prefix}
      {place.name} ({Math.round(meters)} m)
    </option>
  ));
}
function ImportCounts() {
  const state = stats.useValue();
  if (!state) return null;
  const { counts, unknown, ambiguous, choices } = state;
  return (
    <>
      <div id="importCounts" className="review-figures" role="status">
        {counts.map(([n, text]) => (
          <div key={text}>
            <strong>{n}</strong>
            {text}
          </div>
        ))}
      </div>
      <div id="importNotes">
        {!!unknown && (
          <p>
            {unknown} kunjungan tidak menyebut zona waktu asal. Jamnya akan ditandai dan dapat
            dikoreksi.
          </p>
        )}
        {!!ambiguous.length && (
          <>
            <h3>Mungkin tempat yang sama</h3>
            <ul className="review-list">
              {ambiguous.slice(0, 60).map((a) => (
                <li key={a.key}>
                  <label>
                    {a.label || 'Titik ' + a.lat.toFixed(4) + ', ' + a.lon.toFixed(4)}
                    <select name={choicePrefix + a.key} defaultValue={choices[a.key] ?? ''}>
                      <option value="">Buat tempat baru</option>
                      <NearbyOptions rows={a.near.slice(0, 5)} prefix="Gunakan " />
                    </select>
                  </label>
                </li>
              ))}
            </ul>
            {ambiguous.length > 60 && (
              <p>Sisanya dibuat sebagai tempat baru. Kamu dapat menggabungkannya nanti.</p>
            )}
          </>
        )}
        <p className="earth-hint">
          Berkas Google tidak menyimpan nama tempat. Beri nama lewat Ubah tempat setelah impor.
          Impor ulang tidak menimpa koreksimu.
        </p>
      </div>
    </>
  );
}
function NewPlace({ index }: { index: number }) {
  return (
    <label>
      Nama{' '}
      <input type="text" name={'name' + index} maxLength={120} placeholder="Nama tempat baru" />
    </label>
  );
}
function ContentView({ s, progress }: { s: ReviewContent; progress: number }) {
  switch (s.kind) {
    case 'intro':
      return (
        <>
          <p>
            Pilih berkas JSON yang kamu ekspor dari Timeline di aplikasi Google Maps pada ponsel.
            Ini impor satu kali, bukan sinkronisasi.
          </p>
          <p>
            Berkas dibaca di perangkat ini. Kamu melihat ringkasannya dulu, dan tidak ada yang
            tersimpan sebelum disetujui. Format Google dapat berubah, jadi berkas yang tidak
            dikenali akan ditolak dengan penjelasan.
          </p>
        </>
      );
    case 'metadata':
      return (
        <>
          <p>
            JEJAK hanya membaca koordinat GPS, waktu pengambilan dan offset zona dari berkas asli,
            di perangkat ini. Hasilnya kamu tinjau sebelum ditautkan.
          </p>
          <p>
            Berkas asli yang disimpan di arsip dapat tetap memuat metadata itu. Banyak aplikasi
            pesan menghapus lokasi foto sebelum kamu menerimanya.
          </p>
        </>
      );
    case 'record':
      return (
        <>
          <p>
            JEJAK membaca lokasi perangkat hanya sesudah kamu menekan Mulai, dan berhenti saat kamu
            menekan Selesai, keluar akun, atau menutup halaman.
          </p>
          <ul>
            <li>
              Biarkan halaman ini terbuka. Browser biasanya menahan lokasi saat layar terkunci atau
              tab tersembunyi, dan bagian itu akan kosong.
            </li>
            <li>
              Titik disimpan sementara di tab ini. Menutup tab menghapus rekaman yang belum
              disimpan.
            </li>
            <li>Tidak ada titik yang dikirim ke layanan peta.</li>
          </ul>
        </>
      );
    case 'progress':
      return (
        <>
          <p>{s.text}</p>
          <progress max="1" value={progress} aria-label="Kemajuan" />
        </>
      );
    case 'message':
      return <p>{s.text}</p>;
    case 'timeline':
      return (
        <>
          <p>
            Format {s.format}. Data {dateText(s.from)} sampai {dateText(s.to)}.
          </p>
          <div className="earth-pair">
            <label className="field">
              Dari
              <input type="date" name="from" defaultValue={s.from} min={s.from} max={s.to} />
            </label>
            <label className="field">
              Sampai
              <input type="date" name="to" defaultValue={s.to} min={s.from} max={s.to} />
            </label>
          </div>
          <label className="checkbox-field">
            <input type="checkbox" name="paths" defaultChecked /> Sertakan jalur bersampel (
            {s.points} titik)
          </label>
          <ImportCounts />
        </>
      );
    case 'photos':
      return (
        <>
          <p>
            {s.total} foto punya lokasi{s.empty ? ', ' + s.empty + ' tidak' : ''}. Satu foto hanya
            membuktikan satu saat, jadi lama kunjungan tidak diperkirakan.
          </p>
          {s.zone && (
            <label className="field">
              Zona waktu untuk foto tanpa zona
              <select name="zone" defaultValue={s.zone}>
                {zones(s.zone).map(([z, label]) => (
                  <option key={z} value={z}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="review-list">
            {s.rows.map((row, i) => (
              <li key={i}>
                <label>
                  <input
                    type="checkbox"
                    name={'keep' + i}
                    defaultChecked={row.date}
                    disabled={!row.date}
                  />{' '}
                  <span>
                    <strong>{row.name}</strong>
                    <br />
                    {row.time}
                    <br />
                    {row.lat}, {row.lon}
                  </span>
                </label>
                <label>
                  Tujuan{' '}
                  <select name={'target' + i}>
                    {row.options.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                    <option value="">Momen di tempat baru</option>
                  </select>
                </label>
                <NewPlace index={i} />
              </li>
            ))}
          </ul>
          {s.total > 200 && <p>Menampilkan 200 foto pertama. Ulangi untuk sisanya.</p>}
          {!s.archived && (
            <p className="earth-hint">
              Foto yang dicentang juga ditambahkan ke Ruang Tunggu bila belum ada di arsip.
            </p>
          )}
        </>
      );
    case 'stays':
      return (
        <>
          <p>
            Singgah di bawah ini adalah dugaan dari titik lokasi. Centang yang benar. Tempat yang
            bersebelahan dapat tertukar, jadi periksa namanya.
          </p>
          {s.rows.length ? (
            <ul className="review-list">
              {s.rows.map((row, i) => (
                <li key={i}>
                  <label>
                    <input type="checkbox" name={'keep' + i} />{' '}
                    <span>
                      {row.date}, {row.time} · ±{row.accuracy} m
                    </span>
                  </label>
                  <label>
                    Tempat{' '}
                    <select name={'place' + i}>
                      <option value="">Tempat baru</option>
                      <NearbyOptions rows={row.near} />
                    </select>
                  </label>
                  <NewPlace index={i} />
                </li>
              ))}
            </ul>
          ) : (
            <p>Tidak ada singgah lebih dari lima menit. Lintasannya tetap dapat disimpan.</p>
          )}
          <ul className="review-list">
            <li>
              <label>
                <input type="checkbox" name="track" defaultChecked /> Simpan lintasan terekam.
                Bagian tanpa data tetap kosong.
              </label>
            </li>
          </ul>
        </>
      );
  }
}
interface Files {
  timeline: RefObject<HTMLInputElement | null>;
  photos: RefObject<HTMLInputElement | null>;
}
const picked = (input: HTMLInputElement) => {
  const list = Array.from(input.files ?? []);
  input.value = '';
  return list;
};

function ReviewForm({ review, files }: { review: Review; files: Files }) {
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { title, content, actions, progress, changed } = review;
  const [committed] = useState(() =>
    commitOn((control) => {
      setError('');
      changed?.(new FormData(control.form!), control.name);
    }),
  );
  // Isian tetap milik form browser dan dibaca sekali saat aksi dijalankan.
  async function run(action: ReviewAction) {
    if (action.pick) return files[action.pick].current?.click();
    setError('');
    setBusy(true);
    const refusal = await action.run?.(new FormData(form.current!));
    setBusy(false);
    if (!refusal) return;
    setError(refusal.error);
    const field = refusal.field && form.current?.elements.namedItem(refusal.field);
    if (field instanceof HTMLElement) field.focus();
  }
  return (
    <>
      <div className="modalhead">
        <h2 id="reviewHeading">{title}</h2>
        <button
          type="button"
          className="icon-btn"
          id="reviewClose"
          aria-label="Tutup"
          onClick={() => closeDialog('reviewDialog')}
        >
          ×
        </button>
      </div>
      <form id="reviewBody" ref={form} onSubmit={(e) => e.preventDefault()}>
        <div ref={committed}>
          <ContentView s={content} progress={progress} />
        </div>
      </form>
      <p id="reviewError" className="earth-error" role="alert">
        {error || review.error}
      </p>
      <div className="dialog-actions" id="reviewActions">
        {actions.map((action, i) => (
          <button
            type="button"
            key={i}
            className={'btn ' + (action.primary ? 'green' : 'outlined')}
            data-index={i}
            disabled={busy && action.primary}
            onClick={() => void run(action)}
          >
            {action.label}
          </button>
        ))}
      </div>
    </>
  );
}
export function ReviewDialog() {
  const review = reviewView.useValue();
  const timeline = useRef<HTMLInputElement>(null);
  const photos = useRef<HTMLInputElement>(null);
  return (
    <>
      <dialog
        id="reviewDialog"
        className="earth-dialog wide"
        aria-labelledby="reviewHeading"
        onClose={reviewClosed}
      >
        {review && <ReviewForm key={review.version} review={review} files={{ timeline, photos }} />}
      </dialog>
      <input
        type="file"
        id="timelineFile"
        accept=".json,application/json"
        hidden
        ref={timeline}
        onChange={(e) => {
          const [file] = picked(e.currentTarget);
          if (file) void readTimelineFile(file);
        }}
      />
      <input
        type="file"
        id="metadataFile"
        accept="image/*"
        multiple
        hidden
        ref={photos}
        onChange={(e) => {
          const list = picked(e.currentTarget);
          if (list.length) void readPhotoFiles(list);
        }}
      />
    </>
  );
}
export function RecordBadge() {
  const s = recording.useValue();
  useEffect(watchRecording, []);
  return (
    <div id="recordBadge" className="record-badge" role="status" hidden={!s}>
      {s && (
        <>
          {s.on && <i aria-hidden="true" />}
          <span>{s.message}</span>
          <button
            type="button"
            className="btn outlined"
            data-record={s.on ? 'pause' : 'resume'}
            onClick={s.on ? pauseRecording : resumeRecording}
          >
            {s.on ? 'Jeda' : 'Lanjutkan'}
          </button>
          <button type="button" className="btn green" data-record="stop" onClick={finishRecording}>
            Selesai
          </button>
        </>
      )}
    </div>
  );
}
