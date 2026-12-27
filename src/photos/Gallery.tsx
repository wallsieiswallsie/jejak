import { Fragment, memo, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Photo } from '../model/archive.ts';
import { dateLabel } from '../shared/dates.js';
import { galleryView, togglePhotoSelection } from './archive.ts';
import { PhotoArt } from './PhotoArt.tsx';
import { openPhotoPreview } from './preview.ts';

type Group = { title?: string; photos: Photo[] };
type Options = { multi: boolean; chosen: ReadonlySet<string> };
const Card = memo(
  function Card({ photo: p, multi, chosen }: { photo: Photo; multi: boolean; chosen: boolean }) {
    return (
      <article className={'archive-card ' + (chosen ? 'chosen' : '')}>
        <button
          className="photo-card-preview"
          data-select-photo={multi ? p.id : undefined}
          data-preview-photo={multi ? undefined : p.id}
          onClick={() => (multi ? togglePhotoSelection(p.id) : openPhotoPreview(p.id))}
          aria-label={(multi ? 'Pilih ' : 'Pratinjau ') + p.name}
        >
          <PhotoArt photo={p} thumb />
          {multi && (
            <span className="photo-check" aria-hidden="true">
              {chosen ? '✓' : ''}
            </span>
          )}
        </button>
        <div className="archive-card-meta">
          <div>
            <strong title={p.name}>{p.name}</strong>
            <small>
              {dateLabel(p.date)}
              {p.dateSource === 'capture' ? ' · Diambil' : p.isDemo ? ' · Contoh' : ' · Berkas'}
            </small>
          </div>
          <button
            className="icon-btn photo-menu"
            data-preview-photo={p.id}
            onClick={() => openPhotoPreview(p.id)}
            aria-label={'Tindakan ' + p.name}
          >
            ⋯
          </button>
        </div>
      </article>
    );
  },
  (a, b) =>
    a.multi === b.multi &&
    a.chosen === b.chosen &&
    a.photo.id === b.photo.id &&
    a.photo.name === b.photo.name &&
    a.photo.date === b.photo.date &&
    a.photo.dateSource === b.photo.dateSource &&
    a.photo.isDemo === b.photo.isDemo &&
    a.photo.sample === b.photo.sample &&
    a.photo.data === b.photo.data &&
    a.photo.thumb === b.photo.thumb &&
    a.photo.preview === b.photo.preview,
);

function Cards({ photos, multi, chosen }: Options & Group) {
  return (
    <>
      {photos.map((photo) => (
        <Card key={photo.id} photo={photo} multi={multi} chosen={chosen.has(photo.id)} />
      ))}
    </>
  );
}
function Chunk({
  photos,
  options,
  sample,
  first,
}: {
  photos: Photo[];
  options: Options;
  sample: RefObject<HTMLDivElement | null>;
  first: boolean;
}) {
  const local = useRef<HTMLDivElement>(null);
  const own = first ? sample : local;
  const [shown, show] = useState(first);
  const height = useRef(0);
  useLayoutEffect(() => {
    const host = own.current;
    if (!host) return;
    function measure() {
      if (!host || !sample.current || host.childElementCount || !sample.current.childElementCount)
        return;
      const css = getComputedStyle(sample.current);
      const columns = css.gridTemplateColumns.split(' ').length;
      const rows = Math.ceil(photos.length / columns);
      height.current =
        rows * (sample.current.firstElementChild?.getBoundingClientRect().height || 200) +
        (rows - 1) * (parseFloat(css.rowGap) || 0);
      host.style.height = height.current + 'px';
    }
    measure();
    const observer = new IntersectionObserver(
      ([event]) => {
        if (event.isIntersecting) {
          host.style.height = '';
          show(true);
          return;
        }
        if (host.contains(document.activeElement)) return;
        if (host.childElementCount) height.current = host.offsetHeight;
        show(false);
      },
      { rootMargin: '900px' },
    );
    observer.observe(host);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [own, sample, photos.length]);
  return (
    <div
      className="archive-cards archive-chunk"
      ref={own}
      style={{ height: shown ? undefined : height.current || undefined }}
    >
      {shown && <Cards photos={photos} {...options} />}
    </div>
  );
}
export function Gallery() {
  const state = galleryView.useValue();
  const sample = useRef<HTMLDivElement>(null);
  const virtual = state.groups.reduce((n, g) => n + g.photos.length, 0) > 120;
  return (
    <div id="archiveContent">
      {state.empty && (
        <div className="archive-empty">
          <strong>{state.empty.title}</strong>
          <p>{state.empty.hint}</p>
        </div>
      )}
      {state.groups.map(({ title, photos }, index) => (
        <Fragment key={title ?? index}>
          {title && <h2 className="archive-group">{title}</h2>}
          {virtual ? (
            Array.from({ length: Math.ceil(photos.length / 60) }, (_, i) => (
              <Chunk
                key={i}
                photos={photos.slice(i * 60, i * 60 + 60)}
                options={state}
                sample={sample}
                first={!index && !i}
              />
            ))
          ) : (
            <div className="archive-cards">
              <Cards photos={photos} multi={state.multi} chosen={state.chosen} />
            </div>
          )}
        </Fragment>
      ))}
    </div>
  );
}
