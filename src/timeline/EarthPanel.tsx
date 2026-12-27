import { useLayoutEffect, useRef, useState } from 'react';
import { focus } from '../app/dialogs.ts';
import type { Place, Visit } from '../model/archive.ts';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import { customRange, setZone } from './events.ts';
import { zones } from './panel.js';
import { searchPlaces } from './stage.js';
import { addDays, dateText, durationText, monthName, visitTime, zoneLabel } from './time.js';
import {
  earthPanel,
  panelSmall,
  placeSearch,
  type EarthPanelView,
  type Group,
  type MenuPanel,
  type PeriodPanel,
  type PlacePanel,
  type PlacesPanel,
} from './views.ts';
function Head({ title, subtitle, back }: { title: string; subtitle?: string; back?: boolean }) {
  return (
    <header className="earth-panel-head">
      {back && (
        <button
          type="button"
          className="icon-btn"
          data-earth="places"
          aria-label="Kembali ke daftar tempat"
        >
          ←
        </button>
      )}
      <div>
        <h2 id="earthPanelTitle" tabIndex={-1}>
          {title}
        </h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <button
        type="button"
        className="icon-btn earth-sheet"
        data-earth="sheet"
        aria-label="Perkecil atau perbesar panel"
      >
        ⌄
      </button>
      <button type="button" className="icon-btn" data-earth="closePanel" aria-label="Tutup panel">
        ×
      </button>
    </header>
  );
}
function Rows({ groups, zone }: { groups: Group[]; zone?: string }) {
  const q = placeSearch.useValue().trim().toLocaleLowerCase('id');
  const found = zone
    ? groups.filter(
        ({ place: p }) => !q || (p.name + ' ' + p.region).toLocaleLowerCase('id').includes(q),
      )
    : groups;
  if (!found.length) return <p className="earth-empty">Tidak ada tempat yang cocok.</p>;
  return (
    <>
      <ul className="earth-list">
        {found.slice(0, zone ? 400 : found.length).map(({ place: p, visits }) => (
          <li key={p.id}>
            <button type="button" className="earth-row" data-earth="place" data-id={p.id}>
              <strong>{p.name}</strong>
              <small>
                {[
                  zone && p.region,
                  visits.length + ' kunjungan',
                  zone && visitTime(visits.at(-1), zone).date,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </button>
          </li>
        ))}
      </ul>
      {zone && found.length > 400 && (
        <p className="earth-empty">Ketik nama untuk mempersempit daftar.</p>
      )}
    </>
  );
}
function PlacesList({ selection: s, zone }: PlacesPanel) {
  return (
    <>
      <Head
        title="Daftar tempat"
        subtitle={s.places.length + ' tempat · ' + s.rows.length + ' kunjungan'}
      />
      <input
        type="search"
        id="earthSearch"
        value={placeSearch.useValue()}
        onChange={(e) => searchPlaces(e.currentTarget.value)}
        placeholder="Cari tempat dalam arsip"
        aria-label="Cari tempat dalam arsip"
      />
      <div id="earthPlaces">
        <Rows groups={s.places} zone={zone} />
      </div>
      {!!s.uncertain.length && (
        <section className="earth-uncertain">
          <h3>Jam tidak diketahui</h3>
          <p>
            Tanggalnya cocok, tetapi belum tentu berada di rentang jam ini. Tidak ikut dihitung atau
            diputar.
          </p>
          <ul>
            {s.uncertain.map(({ place, visit }) => (
              <li key={visit.id}>
                <button type="button" className="text-button" data-earth="edit" data-id={visit.id}>
                  {place.name} · {visitTime(visit, zone).date}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
function pointSource(place: Place, visits: Visit[], sample: boolean) {
  if (sample) return 'Titik contoh dari OpenStreetMap.';
  if (place.provider) return 'Dari impor yang kamu tinjau.';
  const sources = new Set(visits.map((visit) => visit.source));
  if (sources.has('photo')) return 'Berasal dari GPS foto sumber.';
  if (sources.has('device')) return 'Berasal dari rekaman perangkat.';
  return 'Diisi manual.';
}

function PlaceDetail({
  group: { place, visits },
  zone,
  selected,
  photos,
  journals,
  sample,
}: PlacePanel) {
  return (
    <>
      <Head
        title={place.name}
        subtitle={[place.region, visits.length + ' kunjungan dalam periode ini']
          .filter(Boolean)
          .join(' · ')}
        back
      />
      <p className="earth-hint earth-spot">
        Lokasi kunjungan: {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
        <br />
        {pointSource(place, visits, sample)}
      </p>
      <ol className="earth-visits">
        {visits.map((v) => {
          const time = visitTime(v, zone),
            open = v.id === selected,
            length = durationText(v);
          const pictures = v.photos.map((id) => photos.get(id)).filter((p) => p !== undefined);
          return (
            <li key={v.id} className={'earth-visit' + (open ? ' open' : '')}>
              <button
                type="button"
                className="earth-row"
                data-earth="visit"
                data-id={v.id}
                aria-expanded={open}
              >
                <strong>{time.date}</strong>
                <small>
                  {time.time}
                  {length ? ' · ' + length : ''}
                </small>
              </button>
              {open && (
                <>
                  {v.note && <p className="earth-note">{v.note}</p>}
                  {!!pictures.length && (
                    <div className="earth-photos">
                      {pictures.slice(0, 12).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          data-preview-photo={p.id}
                          aria-label={'Pratinjau ' + p.name}
                        >
                          <PhotoArt photo={p} thumb />
                        </button>
                      ))}
                    </div>
                  )}
                  {pictures.length > 12 && (
                    <small>{pictures.length - 12} foto lagi di menu Ubah</small>
                  )}
                  {v.journals.map(
                    (id) =>
                      journals.has(id) && (
                        <button
                          key={id}
                          type="button"
                          className="text-button"
                          data-earth="journal"
                          data-id={id}
                        >
                          Buka jurnal {journals.get(id)?.name}
                        </button>
                      ),
                  )}
                  <div className="earth-actions">
                    <button
                      type="button"
                      className="btn outlined"
                      data-earth="playFrom"
                      data-id={v.id}
                    >
                      Putar dari sini
                    </button>
                    {!sample &&
                      [
                        ['edit', 'Ubah'],
                        ['split', 'Pisahkan'],
                        ['remove', 'Hapus'],
                      ].map(
                        ([act, title]) =>
                          (act !== 'split' || visits.length > 1) && (
                            <button
                              type="button"
                              key={act}
                              className="btn outlined"
                              data-earth={act}
                              data-id={v.id}
                            >
                              {title}
                            </button>
                          ),
                      )}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {!sample && (
        <div className="earth-actions">
          <button type="button" className="btn outlined" data-earth="visitHere" data-id={place.id}>
            Tambah kunjungan
          </button>
          <button type="button" className="btn outlined" data-earth="editPlace" data-id={place.id}>
            Ubah tempat
          </button>
        </div>
      )}
    </>
  );
}
function RangeForm({ range, zone }: Pick<PeriodPanel, 'range' | 'zone'>) {
  const [error, setError] = useState('');
  const all = range.kind === 'all';
  return (
    <form
      id="earthRange"
      className="earth-range"
      onSubmit={(e) => {
        e.preventDefault();
        setError(customRange(e.currentTarget));
      }}
    >
      <h3>Rentang khusus</h3>
      {(['from', 'to'] as const).map((key) => (
        <div key={key}>
          <label>
            {key === 'from' ? 'Dari' : 'Sampai'}
            <input
              type="date"
              name={key}
              defaultValue={all ? '' : range[key]}
              required
              max="9999-12-31"
            />
          </label>
          <label>
            Jam
            <input
              type="time"
              name={key + 'Time'}
              defaultValue={all ? '' : ((key === 'from' ? range.fromTime : range.toTime) ?? '')}
            />
          </label>
        </div>
      ))}
      <label>
        Zona waktu filter
        <select id="earthZone" value={zone} onChange={(e) => setZone(e.currentTarget.value)}>
          {zones(zone).map(([z, label]) => (
            <option value={z} key={z}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p id="earthRangeError" role="alert">
        {error}
      </p>
      <button className="btn green full">Terapkan rentang</button>
    </form>
  );
}
function Calendar({ range, zone, month, days, years }: PeriodPanel) {
  const [y, m] = month.split('-').map(Number);
  const first = month + '-01',
    lead = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const cells = Array.from({ length: lead }, (_, i) => <span key={i} />);
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) {
    const busy = days.has(d),
      chosen = range.kind !== 'all' && d >= range.from && d <= range.to;
    cells.push(
      <button
        key={d}
        type="button"
        className={'earth-day' + (busy ? ' busy' : '') + (chosen ? ' chosen' : '')}
        data-earth="day"
        data-id={d}
        aria-label={dateText(d) + (busy ? ', ada kegiatan' : '')}
        aria-pressed={chosen}
      >
        {Number(d.slice(8))}
      </button>,
    );
  }
  const all = range.kind === 'all';
  return (
    <>
      <Head title="Pilih periode" subtitle="Hari bertitik punya kegiatan." />
      <div className="earth-chips">
        <button
          type="button"
          data-earth="allTime"
          className={'choice' + (all ? ' active' : '')}
          aria-pressed={all}
        >
          Semua waktu
        </button>
        {years.map((year) => (
          <button
            type="button"
            key={year}
            data-earth="year"
            data-id={year}
            className={
              'choice' + (range.kind === 'year' && range.from.startsWith(year) ? ' active' : '')
            }
          >
            {year}
          </button>
        ))}
      </div>
      <div className="earth-calendar">
        <div className="earth-calendar-head">
          <button
            type="button"
            data-earth="month"
            className="icon-btn"
            data-id="-1"
            aria-label="Bulan sebelumnya"
          >
            ‹
          </button>
          <button
            type="button"
            data-earth="wholeMonth"
            className="text-button"
            data-id={month}
            aria-label={'Pilih seluruh ' + monthName(m) + ' ' + y}
          >
            {monthName(m)} {y}
          </button>
          <button
            type="button"
            data-earth="month"
            className="icon-btn"
            data-id="1"
            aria-label="Bulan berikutnya"
          >
            ›
          </button>
        </div>
        <div className="earth-week" aria-hidden="true">
          {Array.from('SSRKJSM').map((day, i) => (
            <span key={i}>{day}</span>
          ))}
        </div>
        <div className="earth-days">{cells}</div>
      </div>
      <RangeForm key={JSON.stringify([range, zone])} range={range} zone={zone} />
      <p className="earth-hint">
        Batas tanggal dihitung dalam {zoneLabel(zone)}. Jam di kartu tetap memakai waktu setempat
        kunjungan.
      </p>
    </>
  );
}
function Activities({
  links,
  tracks,
  hasTracks,
  hasLinks,
  sample,
  canEstimate,
  estimated,
}: MenuPanel) {
  const item = (action: string, title: string, text: string, on?: boolean) => (
    <li>
      <button type="button" className="earth-row" data-earth={action} aria-pressed={on}>
        <strong>
          {on ? '✓ ' : ''}
          {title}
        </strong>
        <small>{text}</small>
      </button>
    </li>
  );
  return (
    <>
      <Head title="Kegiatan" />
      <ul className="earth-list">
        {sample ? (
          item('leaveSample', 'Tutup perjalanan contoh', 'Kembali ke arsipmu.')
        ) : (
          <>
            {item('add', 'Tambah kunjungan', 'Pilih tempat, tanggal, catatan dan foto.')}
            {item(
              'record',
              'Rekam perjalanan',
              'Memakai lokasi perangkat selama halaman ini terbuka.',
            )}
            {item(
              'photosMeta',
              'Baca lokasi dari foto',
              'Foto diperiksa di perangkat, lalu kamu tinjau.',
            )}
            {item(
              'import',
              'Impor Google Maps Timeline',
              'Berkas JSON hasil ekspor, dibaca di perangkat.',
            )}
          </>
        )}
        {hasTracks &&
          item('tracks', 'Lintasan terekam', 'Hanya bagian yang benar-benar terekam.', tracks)}
        {hasLinks &&
          item(
            'links',
            'Penghubung antartempat',
            'Garis putus-putus sesuai urutan. Bukan rute yang dilalui.',
            links,
          )}
        {canEstimate &&
          item(
            'estimate',
            'Perkirakan rute lewat jalan',
            'Bentuk jalan yang mungkin dari Google, untuk periode ini saja.',
          )}
        {estimated && item('forgetRoutes', 'Hapus perkiraan rute', 'Kembali ke garis urutan.')}
        {item('months', 'Foto per bulan', 'Semua foto menurut tanggal.')}
        {item('hide', 'Sembunyikan kegiatan', 'Kembali ke bumi tanpa penanda.')}
      </ul>
    </>
  );
}
function Content({ view: p }: { view: EarthPanelView }) {
  switch (p.kind) {
    case 'places':
      return <PlacesList {...p} />;
    case 'place':
      return <PlaceDetail {...p} />;
    case 'period':
      return <Calendar {...p} />;
    case 'menu':
      return <Activities {...p} />;
    case 'choose':
      return (
        <>
          <Head
            title={p.groups.length + ' tempat di titik ini'}
            subtitle="Titiknya terlalu dekat untuk dipisahkan di layar."
          />
          <Rows groups={p.groups} />
        </>
      );
  }
}
export function EarthPanel() {
  const panel = earthPanel.useValue();
  const small = panelSmall.useValue();
  const box = useRef<HTMLElement>(null);
  const key = panel?.key;
  // Panel lain dimulai dari atas dengan judulnya terfokus. Panel yang sama hanya diperbarui.
  useLayoutEffect(() => {
    if (!key) return;
    box.current!.scrollTop = 0;
    focus('earthPanelTitle');
  }, [key]);
  return (
    <aside
      id="earthPanel"
      className={'earth-panel' + (small ? ' small' : '')}
      aria-labelledby="earthPanelTitle"
      hidden={!panel}
      ref={box}
    >
      {panel && <Content key={key} view={panel.view} />}
    </aside>
  );
}
