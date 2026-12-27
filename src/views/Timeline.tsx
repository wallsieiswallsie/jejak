import { useEffect, type MouseEvent, type SyntheticEvent } from 'react';
import { openPhotoPreview } from '../photos/preview.ts';
import { EarthBar } from '../timeline/EarthBar.tsx';
import { EarthPanel } from '../timeline/EarthPanel.tsx';
import { act, pauseTour, returnToTimeline, timelineKey } from '../timeline/events.ts';
import { MapControls, MapDialogs } from '../timeline/MapSlots.tsx';
import { RecordBadge, ReviewDialog } from '../timeline/ReviewContent.tsx';
import { brokenPhoto } from '../timeline/stage.js';
import { TourCards } from '../timeline/TourCards.tsx';
import { VisitDialog } from '../timeline/VisitDialog.tsx';
import {
  earthPanel,
  globeView,
  localMap,
  pickView,
  stageView,
  timelineView,
  tourView,
} from '../timeline/views.ts';

const photoOf = (target: EventTarget) =>
  target instanceof Element
    ? target.closest<HTMLElement>('[data-preview-photo]')?.dataset.previewPhoto
    : undefined;

// Pin dan kartu dibuat mesin gambar di dalam panggung, jadi semua perintah dibaca di satu tempat.
function onClick(event: MouseEvent) {
  const el = (event.target as Element).closest<HTMLButtonElement>('[data-earth]');
  if (el && !el.disabled) return act(el.dataset.earth!, { id: el.dataset.id ?? '' }, el);
  const photo = photoOf(event.target);
  if (!photo) return;
  pauseTour();
  openPhotoPreview(photo);
}
function onPhotoError(event: SyntheticEvent) {
  const id = photoOf(event.target);
  if (id) brokenPhoto(id);
}

function Globe() {
  const { key, ready } = globeView.useValue();
  return (
    <canvas
      key={key}
      id="earthGlobe"
      className={ready ? 'ready' : undefined}
      aria-hidden="true"
    ></canvas>
  );
}
function Status() {
  const status = stageView.useValue((view) => view.status);
  return (
    <p id="earthStatus" className="earth-status" role="status" hidden={!status}>
      {status}
    </p>
  );
}
function LocalMap() {
  const { visible, scale, width, note } = localMap.useValue();
  return (
    <div id="earthLocal" className="earth-local" hidden={!visible}>
      <span id="earthScale" style={{ width }}>
        {scale}
      </span>
      <MapControls />
      <span id="earthLocalText" role="status">
        {note}
      </span>
    </div>
  );
}
function Gap() {
  const gap = tourView.useValue((view) => view.gap);
  return (
    <div id="earthGap" className="earth-gap" hidden={!gap}>
      {gap}
    </div>
  );
}
function Pick() {
  const pick = pickView.useValue();
  const at = pick?.at;
  return (
    <div id="earthPick" className="earth-pick" hidden={!pick}>
      <p id="earthPickText" role="status">
        {at
          ? at.lat.toFixed(5) + ', ' + at.lon.toFixed(5) + '. Perbesar untuk lebih teliti.'
          : 'Sentuh titik kunjungan di bumi atau peta.'}
      </p>
      <button type="button" className="btn outlined" data-earth="pickCancel">
        Batal
      </button>
      <button type="button" className="btn green" data-earth="pickDone" disabled={!at}>
        Gunakan titik
      </button>
    </div>
  );
}
const Spoken = () => (
  <p id="earthLive" className="earth-hidden" aria-live="polite">
    {tourView.useValue((view) => view.spoken)}
  </p>
);
// Atribut kosong menandai keadaan aktif untuk CSS.
const flag = (on: boolean) => (on ? '' : undefined);

export function Timeline() {
  const { active, canReturn } = timelineView.useValue();
  const { mode, view, google, credit, awake } = stageView.useValue();
  const panel = earthPanel.useValue((value) => !!value);
  const picking = pickView.useValue((value) => !!value);
  useEffect(() => {
    document.addEventListener('keydown', timelineKey);
    return () => document.removeEventListener('keydown', timelineKey);
  }, []);
  return (
    <>
      <main id="timelineView" className={'timeline' + (active ? '' : ' hidden')} onClick={onClick}>
        <h1 className="earth-hidden">Linimasa</h1>
        <div
          id="earthStage"
          className="earth-stage"
          data-mode={mode}
          data-view={view}
          data-map={google ? 'google' : undefined}
          data-panel={flag(panel)}
          data-pick={flag(picking)}
        >
          <div id="earthShadow" aria-hidden="true"></div>
          <Globe />
          <canvas id="earthBase" aria-hidden="true"></canvas>
          <div id="earthMap" className="earth-map" aria-label="Peta Google" hidden></div>
          <canvas id="earthPlan" aria-hidden="true"></canvas>
          <div
            id="earthSurface"
            tabIndex={0}
            role="application"
            aria-label="Bumi interaktif"
            aria-describedby="earthHelp"
          ></div>
          <p id="earthHelp" className="earth-hidden">
            Geser atau tekan tombol panah untuk memutar. Tekan plus atau minus untuk memperbesar.
            Semua tempat juga tersedia di Daftar tempat.
          </p>
          <div id="earthPins"></div>
          <div id="earthCards" onErrorCapture={onPhotoError}>
            <TourCards />
          </div>
          <span id="earthPickMark" className="earth-pick-mark" aria-hidden="true" hidden></span>
          <Status />
          <LocalMap />
          <p id="earthCredit" className="earth-credit" hidden={!credit}>
            ©
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
              OpenStreetMap contributors
            </a>
          </p>
          <div
            className={'earth-tools' + (awake ? ' awake' : '')}
            role="group"
            aria-label="Kontrol bumi"
          >
            <button type="button" data-earth="zoomIn" aria-label="Perbesar" title="Perbesar">
              +
            </button>
            <button type="button" data-earth="zoomOut" aria-label="Perkecil" title="Perkecil">
              −
            </button>
            <button
              type="button"
              data-earth="north"
              aria-label="Utara di atas"
              title="Utara di atas"
            >
              <span aria-hidden="true">▲</span>U
            </button>
            <button type="button" data-earth="all" className="earth-all" title="Lihat semua tempat">
              Lihat semua
            </button>
          </div>
          <Gap />
          <EarthPanel />
          <Pick />
          <div id="earthBar" className="earth-bar">
            <EarthBar />
          </div>
          <Spoken />
        </div>
      </main>
      <button
        id="timelineReturn"
        className="btn green timeline-return"
        type="button"
        hidden={!canReturn}
        onClick={returnToTimeline}
      >
        ← Kembali ke Linimasa
      </button>
      <VisitDialog />
      <ReviewDialog />
      <RecordBadge />
      <MapDialogs />
    </>
  );
}
