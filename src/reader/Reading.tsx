import { useEffect, useRef, type CSSProperties } from 'react';
import { Sheets } from './Sheets.tsx';
import { ThemePicker } from './ThemePicker.tsx';
import { closeReader, readerKey } from './controls.ts';
import { bindReader, requestReaderTurn } from './reader.js';
import { bindThemes } from './themes.js';
import { readerNav, readerStageView, readingPages } from './views.ts';
export function Reading({ active }: { active: boolean }) {
  const nav = readerNav.useValue();
  const { single, cover, width } = readerStageView.useValue();
  const turning = readingPages.useValue((view) => !!view.turn);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const releases = [bindReader(stage.current!), bindThemes()];
    document.addEventListener('keydown', readerKey);
    return () => {
      document.removeEventListener('keydown', readerKey);
      for (const release of releases) release();
    };
  }, []);
  return (
    <section
      id="readerExperience"
      className="reader-experience"
      hidden={!active}
      aria-label="Mode membaca jurnal"
    >
      <div className="reader-header">
        <div>
          <div className="breadcrumb">RUANG BACA</div>
          <h1 id="readerTitle">{nav.title}</h1>
          <p id="readerSpreadName">{nav.spread}</p>
        </div>
        <div className="reader-actions">
          <ThemePicker />
          <button id="leaveReader" onClick={closeReader} className="btn outlined">
            ← Kembali ke editor
          </button>
        </div>
      </div>
      <div className="reader-shelf">
        <div
          className={
            'reader-stage' + (single ? ' single' : '') + (active && turning ? ' turning' : '')
          }
          style={{ '--cover': cover, width } as CSSProperties}
          ref={stage}
          id="readerStage"
          tabIndex={0}
          role="region"
          aria-label="Halaman jurnal, geser untuk membalik halaman"
        >
          {active && <Sheets />}
        </div>
      </div>
      <div className="reader-navigation">
        <button
          id="readerPrev"
          disabled={!nav.prev}
          onClick={() => requestReaderTurn(-1)}
          className="reader-arrow"
          aria-label="Halaman sebelumnya"
          title="Halaman sebelumnya"
        >
          ‹
        </button>
        <div className="reader-position">
          <div id="readerPosition" aria-live="polite">
            {nav.position}
          </div>
          <div
            className="reader-progress"
            role="progressbar"
            id="readerProgress"
            aria-label="Posisi membaca"
            aria-valuemin={0}
            aria-valuemax={nav.total}
            aria-valuenow={nav.last}
          >
            <span style={{ width: (nav.last / nav.total) * 100 + '%' }} />
          </div>
        </div>
        <button
          id="readerNext"
          disabled={!nav.next}
          onClick={() => requestReaderTurn(1)}
          className="reader-arrow"
          aria-label="Halaman berikutnya"
          title="Halaman berikutnya"
        >
          ›
        </button>
      </div>
      <p className="reader-instruction">
        Geser halaman atau gunakan tombol panah untuk membalik kertas.
      </p>
    </section>
  );
}
