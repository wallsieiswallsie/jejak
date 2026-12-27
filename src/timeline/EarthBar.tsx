import { endScrub, scrub, setSpeed } from './events.ts';
import { commitOn } from '../shared/commit.ts';
import { earthBar, legend, tourView } from './views.ts';

const released = commitOn(endScrub);
function Legend() {
  return (
    <span id="tourLegend" className="tour-legend">
      {legend.useValue().map(([kind, text]) => (
        <span key={kind}>
          <i className={kind} aria-hidden="true" />
          {text}
        </span>
      ))}
    </span>
  );
}
function PlayButton() {
  const playing = tourView.useValue((view) => view.playing);
  const ended = tourView.useValue((view) => view.ended);
  const label = playing ? 'Jeda' : ended ? 'Putar ulang' : 'Putar';
  return (
    <button
      type="button"
      className="tour-play"
      data-earth="toggle"
      aria-label={label}
      title={label}
    >
      {playing ? '⏸' : ended ? '↻' : '▶'}
    </button>
  );
}
const Moment = () => <span id="tourMoment">{tourView.useValue((view) => view.moment)}</span>;
const Clock = () => <span id="tourClock">{tourView.useValue((view) => view.clock)}</span>;
function TourEnd({ regions }: { regions: string[] }) {
  const ended = tourView.useValue((view) => view.ended);
  const region = tourView.useValue((view) => view.region);
  return (
    <div id="tourEnd" className="tour-end" hidden={!ended}>
      <button type="button" className="btn outlined" data-earth="summary">
        Lihat rangkuman
      </button>
      <button type="button" className="btn green" data-earth="restart">
        Putar ulang
      </button>{' '}
      {regions.length > 1 && (
        <span className="tour-regions" role="group" aria-label="Wilayah perjalanan">
          {regions.map((name, i) => (
            <button
              key={i}
              type="button"
              className="choice"
              data-earth="region"
              data-id={i}
              aria-pressed={i === region}
            >
              {name}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}
export function EarthBar() {
  const s = earthBar.useValue();
  if (!s) return null;
  if (s.mode === 'idle')
    return (
      <>
        <button type="button" className="btn green" data-earth="show">
          Tampilkan kegiatan
        </button>
        <button type="button" className="text-button" data-earth="months">
          Foto per bulan
        </button>
      </>
    );
  if (s.mode === 'tour')
    return (
      <>
        <div className="tour-buttons">
          <button
            type="button"
            data-earth="restart"
            aria-label="Ulang dari awal"
            title="Ulang dari awal"
          >
            ↺
          </button>
          <button
            type="button"
            data-earth="previous"
            aria-label="Kunjungan sebelumnya"
            title="Kunjungan sebelumnya"
          >
            ⏮
          </button>
          <PlayButton />
          <button
            type="button"
            data-earth="next"
            aria-label="Kunjungan berikutnya"
            title="Kunjungan berikutnya"
          >
            ⏭
          </button>
        </div>
        <div className="tour-track">
          <input
            id="tourSeek"
            type="range"
            min="0"
            max={s.duration}
            step="0.01"
            aria-label="Posisi dalam tur"
            defaultValue="0"
            onInput={(e) => scrub(Number(e.currentTarget.value))}
            ref={released}
          />
          <div className="tour-marks" aria-hidden="true">
            {s.marks.map((left, i) => (
              <i key={i} style={{ left }} />
            ))}
          </div>
        </div>
        <div className="tour-side">
          <label>
            <span className="earth-hidden">Kecepatan</span>
            <select
              id="tourSpeed"
              defaultValue={s.speed}
              onChange={(e) => setSpeed(Number(e.currentTarget.value))}
            >
              {[0.5, 1, 2, 4].map((v) => (
                <option key={v} value={v}>
                  {String(v).replace('.', ',')}x
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            data-earth="exitTour"
            aria-label="Keluar dari tur"
            title="Keluar dari tur"
          >
            ×
          </button>
        </div>
        <div className="tour-info">
          <Moment />
          <Legend />
          <Clock />
        </div>
        <TourEnd regions={s.regions} />
      </>
    );
  return (
    <>
      {!s.total ? (
        <>
          <p className="earth-message">
            <strong>Belum ada kunjungan di arsip.</strong> Catat satu tempat, impor riwayat, atau
            lihat contohnya dulu.
          </p>
          <button type="button" className="btn green" data-earth="add">
            Tambah kunjungan
          </button>
          <button type="button" className="btn outlined" data-earth="sample">
            Coba perjalanan contoh
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="btn outlined earth-period"
            data-earth="period"
            aria-label={'Pilih periode. ' + s.range + ', ' + s.summary}
          >
            <strong>{s.range}</strong>
            <small>
              {s.sample ? 'Contoh · ' : ''}
              {s.summary}
            </small>
          </button>
          <button type="button" className="btn outlined" data-earth={s.none ? 'allTime' : 'places'}>
            {s.none ? 'Tampilkan semua waktu' : 'Daftar tempat'}
          </button>
          <button
            type="button"
            className="btn green"
            data-earth="play"
            disabled={s.none}
            title={s.none ? 'Tidak ada kunjungan pada periode ini' : undefined}
          >
            Putar perjalanan
          </button>
          {!s.sample && !s.narrow && (
            <button type="button" className="btn outlined" data-earth="add">
              Tambah kunjungan
            </button>
          )}
        </>
      )}
      <button type="button" className="btn outlined" data-earth="menu" aria-label="Menu kegiatan">
        ⋯
      </button>
    </>
  );
}
