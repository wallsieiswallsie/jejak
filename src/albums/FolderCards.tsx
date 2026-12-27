import type { UseFormRegisterReturn } from 'react-hook-form';
import { Fragment, useLayoutEffect, useRef, type ComponentProps, type CSSProperties } from 'react';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import { albumColors } from '../model/gallery.js';
import { folders } from '../photos/archive.ts';
import type { Cover } from './cards.ts';
import { chooseCover, draftCover, pickCover } from './cover.ts';
import { newAlbum } from '../photos/move.ts';
import { folderMenu, type Options } from './editor.ts';
import { openFolder } from './navigation.ts';

const designs = [
  <>
    <circle cx="202" cy="57" r="20" />
    <path d="M-5 137Q50 67 109 114T249 90T320 93M-5 149Q77 113 120 136T225 110T311 121M0 164Q78 128 167 152T315 125M94 72l9 5 9-8m2-8 7 4 7-7" />
  </>,
  <>
    <path d="M126 135h60m-65-6q-4 10 32 10t40-10zM129 89q0 39 14 40h24q12 0 13-40zM180 93q29-7 14 12l-15 5M150 80q-12-11 0-20t-1-20M161 79q-9-9 1-16t0-16M47 138q17-24 39-26m-21 6q-24-4-21-26q16 3 21 26m15-5q14-23 23-13-2 13-23 13M224 124l8-16 8 16m-8-16v34" />
  </>,
  <>
    <path d="M66 139h166M85 137V88l65-32 65 32v49M80 89h140L150 49zM105 100v28m9-28v28m23-28v28m9-28v28m23-28v28m9-28v28m18-28v28M150 48V28l23 6-23 5M72 132h155M45 136v-26q-15-18 1-33 15 15 0 33m204 25v-25q-15-18 1-33 15 15 0 33" />
  </>,
  <>
    <circle cx="150" cy="94" r="38" />
    <path d="M78 94h144M95 106h110m-97 12h84m-74 12h64M150 26v17m-53 0 15 15m90-15-15 15" />
  </>,
  <>
    <path d="M132 161q42-48 20-104m5 55q25-39 52-29-17 31-52 29m-4-18q-36 3-46-25 25-7 46 25m0-27q-30-19-5-40 23 15 5 40m-5 70q-26-26-64-16 19 21 64 16" />
  </>,
  <>
    <path d="M169 40a51 51 0 1 0 33 75 55 55 0 0 1-33-75zM211 47v20m-10-10h20m-42 23v14m-7-7h14M85 112v16m-8-8h16" />
  </>,
];
export function Colors(input: UseFormRegisterReturn) {
  return (
    <>
      {albumColors.map(([name, color], i) => (
        <label key={name} title={name}>
          <input type="radio" aria-label={name} value={i} {...input} />
          <span style={{ background: color }} />
        </label>
      ))}
    </>
  );
}
function colors(tone: number) {
  const [, tab, tint, pen] = albumColors[tone] ?? albumColors[0];
  return { '--tab': tab, '--tint': tint, '--pen': pen };
}
function Image({ image }: { image: Cover }) {
  const { tone, photo, x, y, zoom } = image;
  return (
    <div
      className="folder-image"
      style={{ ...colors(tone), '--cx': x + '%', '--cy': y + '%', '--cz': zoom } as CSSProperties}
    >
      {photo ? (
        <PhotoArt photo={photo} thumb />
      ) : (
        <svg
          viewBox="0 0 300 200"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          aria-hidden="true"
        >
          {designs[tone] ?? designs[0]}
        </svg>
      )}
    </div>
  );
}
export function FolderPath() {
  const state = folders.useValue();
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = nav.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [state]);
  return (
    <nav ref={nav} id="folderNav" aria-label="Lokasi album" hidden={!state?.active}>
      {state?.active && (
        <>
          <button data-jump="" onClick={() => openFolder(null)}>
            Semua album
          </button>
          {state.trail.map(({ id, name }, i) => (
            <Fragment key={id}>
              <span>/</span>
              {i === state.trail.length - 1 ? (
                <strong aria-current="page">{name}</strong>
              ) : (
                <button data-jump={id} onClick={() => openFolder(id)}>
                  {name}
                </button>
              )}
            </Fragment>
          ))}
        </>
      )}
    </nav>
  );
}
export function MiniCover() {
  const state = folders.useValue();
  const cover = state?.active;
  return (
    <button
      id="folderMini"
      aria-label="Ubah sampul"
      hidden={!cover}
      onClick={() => pickCover(state?.trail.at(-1)?.id)}
    >
      {cover && (
        <>
          <Image image={cover} />
          <span>Ubah sampul</span>
        </>
      )}
    </button>
  );
}
export function FolderCards() {
  const state = folders.useValue();
  return (
    <section id="folderSection" hidden={!state || (!!state.active && !state.results.length)}>
      {state && (
        <>
          {state.active ? (
            <h2>Subalbum</h2>
          ) : state.searching ? (
            <h2>{state.results.length} hasil pencarian</h2>
          ) : null}
          {state.results.length ? (
            <div className="folder-grid">
              {state.results.map(({ id, name, image, count, path }) => (
                <article
                  key={id}
                  className="folder-card"
                  style={colors(image.tone) as CSSProperties}
                >
                  <button
                    className="folder-open"
                    data-open-album={id}
                    onClick={() => openFolder(id)}
                    aria-label={'Buka ' + name + ', ' + count}
                  >
                    <Image image={image} />
                    <span className="folder-name">{name}</span>
                    <span className="folder-count">{count}</span>
                    {path && <span className="folder-path">{path}</span>}
                  </button>
                  <button
                    className="folder-more icon-btn"
                    data-folder-menu={id}
                    onClick={() => folderMenu(id)}
                    aria-label={'Kelola ' + name}
                  >
                    ⋯
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div className="archive-empty">
              {state.searching
                ? 'Album tidak ditemukan. Coba nama lain.'
                : 'Buat album pertamamu untuk mulai mengelompokkan foto.'}
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function CoverPreview({ onReady }: { onReady: (ratio: number) => void }) {
  const state = draftCover.useValue();
  return (
    <div
      id="coverStage"
      onLoadCapture={(e) => {
        if (e.target instanceof HTMLImageElement)
          onReady(e.target.naturalWidth / e.target.naturalHeight);
      }}
    >
      {state && <Image image={state.image} />}
    </div>
  );
}
export function CoverChoices() {
  const state = draftCover.useValue();
  return (
    <div id="coverChoices" hidden={!state?.choices.length}>
      {state?.choices.map((p) => (
        <button
          key={p.id}
          aria-label={p.name}
          data-pick={p.id}
          aria-pressed={state.draft.coverPhoto === p.id}
          onClick={() => chooseCover(p.id)}
        >
          <PhotoArt photo={p} thumb />
        </button>
      ))}
    </div>
  );
}
export function FolderSelect({
  root,
  options,
  creatable = false,
  ...props
}: { root: string; options: Options; creatable?: boolean } & ComponentProps<'select'>) {
  return (
    <select {...props}>
      <option value="">{root}</option>
      {options.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
      {creatable && <option value={newAlbum}>+ Buat album baru</option>}
    </select>
  );
}
