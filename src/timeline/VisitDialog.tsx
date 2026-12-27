import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { closeDialog, focus } from '../app/dialogs.ts';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import { commitOn } from '../shared/commit.ts';
import { parsePair } from './places.js';
import { locate } from './record.js';
import type { Nearby } from './views.ts';
import {
  nearbyPlaces,
  pickPoint,
  saveVisit,
  visitForm,
  type VisitFields,
  type VisitForm,
} from './visit-editor.ts';

const close = () => closeDialog('visitDialog');
const Options = ({ rows }: { rows: [string, string][] }) =>
  rows.map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
const toggled = (set: ReadonlySet<string>, id: string) => {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
};
const countOf = (set: ReadonlySet<string>) => (set.size ? `(${set.size})` : '');

function PhotoChoices({
  rows,
  chosen,
  toggle,
}: {
  rows: VisitForm['photoRows'];
  chosen: ReadonlySet<string>;
  toggle: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  // Urutan ditetapkan saat pencarian berubah, jadi foto tidak meloncat ketika dicentang.
  const [first, setFirst] = useState(chosen);
  const query = search.trim().toLocaleLowerCase('id');
  const found = useMemo(
    () =>
      rows
        .filter((p) => !query || p.name.toLocaleLowerCase('id').includes(query))
        .sort(
          (a, b) =>
            Number(first.has(b.id)) - Number(first.has(a.id)) || b.date.localeCompare(a.date),
        )
        .slice(0, 60),
    [rows, query, first],
  );
  return (
    <>
      <input
        type="search"
        id="visitPhotoSearch"
        placeholder="Cari nama foto"
        aria-label="Cari nama foto"
        value={search}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
          setFirst(chosen);
        }}
      />
      <div id="visitPhotos" className="earth-photos">
        {found.length ? (
          found.map((p) => (
            <label key={p.id}>
              <PhotoArt photo={p} thumb />
              <input
                type="checkbox"
                value={p.id}
                aria-label={p.name}
                checked={chosen.has(p.id)}
                onChange={() => toggle(p.id)}
              />
            </label>
          ))
        ) : (
          <p className="earth-empty">
            {query ? 'Tidak ada foto dengan nama itu.' : 'Belum ada foto di arsip.'}
          </p>
        )}
      </div>
    </>
  );
}

function VisitFormView({ form }: { form: VisitForm }) {
  const { register, handleSubmit, getValues, setValue, setError, setFocus, watch, formState } =
    useForm<VisitFields>({ defaultValues: form.fields });
  const [photos, setPhotos] = useState(form.photos);
  const [journals, setJournals] = useState(form.journals);
  const [nearby, setNearby] = useState<Nearby[]>([]);
  const [message, setMessage] = useState('');
  const [locating, setLocating] = useState(false);
  const accuracy = useRef(0);
  const isVisit = form.mode === 'visit';
  const nextDay = watch('nextDay');

  function suggest() {
    const reach = Math.round(accuracy.current);
    setMessage(reach ? `Akurasi lokasi ±${reach} m. ` : '');
    setNearby(isVisit ? nearbyPlaces(getValues(), accuracy.current) : []);
  }
  function setPoint(at: { lat: number; lon: number }) {
    setValue('lat', at.lat.toFixed(6));
    setValue('lon', at.lon.toFixed(6));
    suggest();
  }
  const [placeEdited] = useState(() =>
    commitOn(({ name, value }) => {
      if (name !== 'name') accuracy.current = 0;
      const pair = name === 'lat' && parsePair(value);
      if (pair) setPoint(pair);
      else suggest();
    }),
  );
  async function here() {
    setLocating(true);
    setNearby([]);
    setMessage('Mencari lokasi perangkat…');
    try {
      const at = (await locate()) as { lat: number; lon: number; accuracy: number };
      accuracy.current = at.accuracy;
      setPoint(at);
    } catch (reason) {
      setMessage((reason as Error).message);
    } finally {
      setLocating(false);
    }
  }
  const submit = handleSubmit((fields) => {
    const problem = saveVisit(form, fields, photos, journals);
    if (!problem) return;
    setError('root', { message: problem.error });
    if (problem.field) setFocus(problem.field);
  });

  return (
    <form id="visitForm" onSubmit={submit}>
      <div className="modalhead">
        <h2 id="visitHeading">
          {isVisit ? (form.visit ? 'Ubah kunjungan' : 'Tambah kunjungan') : 'Ubah tempat'}
        </h2>
        <button
          type="button"
          className="icon-btn"
          id="visitClose"
          aria-label="Tutup"
          onClick={close}
        >
          ×
        </button>
      </div>
      <label className="field" hidden={!isVisit}>
        Tempat
        <select id="visitPlace" {...register('place')}>
          <Options rows={form.places} />
        </select>
      </label>
      <fieldset id="visitPlaceFields" hidden={isVisit && !!watch('place')} ref={placeEdited}>
        <legend>Rincian tempat</legend>
        <p id="visitPlaceNote" className="earth-hint">
          {form.hint}
        </p>
        <label className="field">
          Nama tempat
          <input id="placeName" maxLength={120} {...register('name')} />
        </label>
        <label className="field">
          Wilayah (opsional)
          <input id="placeRegion" maxLength={120} {...register('region')} />
        </label>
        <div className="earth-pair">
          <label className="field">
            Lintang
            <input id="placeLat" inputMode="decimal" placeholder="-6.9147" {...register('lat')} />
          </label>
          <label className="field">
            Bujur
            <input id="placeLon" inputMode="decimal" placeholder="107.6025" {...register('lon')} />
          </label>
        </div>
        <div className="earth-actions">
          <button
            type="button"
            className="btn outlined"
            id="placePick"
            onClick={() =>
              pickPoint(getValues(), (at) => {
                accuracy.current = 0;
                if (at) setPoint(at);
              })
            }
          >
            Pilih titik di peta
          </button>
          <button
            type="button"
            className="btn outlined"
            id="placeHere"
            disabled={locating}
            onClick={() => void here()}
          >
            Gunakan lokasi saat ini
          </button>
        </div>
        <p id="placeSuggest" className="earth-hint" role="status">
          {message}
          {!!nearby.length && 'Sudah ada di dekat titik ini: '}
          {nearby.map(({ place, meters }) => (
            <button
              key={place.id}
              type="button"
              className="text-button"
              onClick={() => {
                setValue('place', place.id);
                focus('visitPlace');
              }}
            >
              Gunakan {place.name} ({Math.round(meters)} m)
            </button>
          ))}
        </p>
      </fieldset>
      <div id="visitFields" hidden={!isVisit}>
        <label className="field">
          Tanggal
          <input
            type="date"
            id="visitDate"
            min="1900-01-01"
            max="9999-12-31"
            {...register('date')}
          />
        </label>
        <div className="earth-pair">
          <label className="field">
            Jam datang (opsional)
            <input type="time" id="visitStart" {...register('start')} />
          </label>
          <label className="field">
            Jam pulang (opsional)
            <input type="time" id="visitEnd" {...register('end')} />
          </label>
        </div>
        <label className="field checkbox-field">
          <input
            type="checkbox"
            id="visitNextDay"
            {...register('nextDay', {
              onChange() {
                if (getValues('nextDay') && !getValues('endDate'))
                  setValue('endDate', getValues('date'));
              },
            })}
          />{' '}
          Pulang pada tanggal lain
          <input
            type="date"
            id="visitEndDate"
            aria-label="Tanggal pulang"
            max="9999-12-31"
            hidden={!nextDay}
            {...register('endDate')}
          />
        </label>
        <label className="field">
          Zona waktu tempat
          <select id="visitZone" {...register('zone')}>
            <Options rows={form.zones} />
          </select>
        </label>
        <label className="field">
          Catatan
          <textarea id="visitNote" rows={3} maxLength={2000} {...register('note')} />
        </label>
        <details id="visitPhotosBox" open={form.photos.size > 0}>
          <summary>
            Foto dari arsip <span id="visitPhotoCount">{countOf(photos)}</span>
          </summary>
          <PhotoChoices
            rows={form.photoRows}
            chosen={photos}
            toggle={(id) => setPhotos(toggled(photos, id))}
          />
        </details>
        <details>
          <summary>
            Jurnal terkait <span id="visitJournalCount">{countOf(journals)}</span>
          </summary>
          <div id="visitJournals">
            {form.journalRows.length ? (
              form.journalRows.map((j) => (
                <label className="checkbox-field" key={j.id}>
                  <input
                    type="checkbox"
                    value={j.id}
                    checked={journals.has(j.id)}
                    onChange={() => setJournals(toggled(journals, j.id))}
                  />{' '}
                  {j.name}
                </label>
              ))
            ) : (
              <p className="earth-empty">Belum ada jurnal pribadi.</p>
            )}
          </div>
        </details>
      </div>
      <label className="field" id="placeMergeBox" hidden={isVisit || !form.others.length}>
        Gabungkan ke tempat lain
        <select id="placeMerge" {...register('merge')}>
          <option value="">Jangan gabungkan</option>
          <Options rows={form.others} />
        </select>
      </label>
      <p id="visitError" className="earth-error" role="alert">
        {formState.errors.root?.message}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn outlined" id="visitCancel" onClick={close}>
          Batal
        </button>
        <button type="submit" className="btn green" id="visitSave">
          {isVisit ? (form.visit ? 'Simpan perubahan' : 'Simpan kunjungan') : 'Simpan tempat'}
        </button>
      </div>
    </form>
  );
}

export function VisitDialog() {
  const form = visitForm.useValue();
  return (
    <dialog id="visitDialog" className="earth-dialog" aria-labelledby="visitHeading">
      {form && <VisitFormView key={form.version} form={form} />}
    </dialog>
  );
}
