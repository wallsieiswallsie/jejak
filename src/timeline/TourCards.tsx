import { memo } from 'react';
import { createPortal } from 'react-dom';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import { cardTargets, type CardTarget } from './views.ts';

const TourCard = memo(function TourCard({ data: s }: { data: CardTarget }) {
  const p = s.photo;
  return (
    <>
      {p && (
        <div className="tour-shot">
          <button type="button" data-preview-photo={p.id} aria-label={'Buka foto ' + p.name}>
            <PhotoArt photo={p} thumb />
          </button>
          <span className="tour-kind">{s.kind}</span>
          {s.total > 1 && (
            <button
              type="button"
              className="tour-more"
              data-earth="nextPhoto"
              data-id={s.visit}
              aria-label={'Foto ' + (s.index + 1) + ' dari ' + s.total + '. Lihat berikutnya'}
            >
              {s.index + 1}/{s.total} ›
            </button>
          )}
        </div>
      )}
      <h2>{s.place}</h2>
      <div className="tour-text">
        <p>{s.time.date}</p>
        <p>
          {s.time.time}
          {s.duration ? ' · ' + s.duration : ''}
        </p>
        {s.uncertain && <p>Urutan pada hari ini belum pasti.</p>}
        {p && (
          <p className="tour-file">
            {s.taken ? 'Diambil ' + s.taken + ' · ' : ''}
            {p.name} · {s.album}
          </p>
        )}
      </div>
    </>
  );
});
export function TourCards() {
  return cardTargets
    .useValue()
    .map((data) => createPortal(<TourCard data={data} />, data.el, String(data.key)));
}
