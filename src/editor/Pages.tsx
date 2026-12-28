import { contour } from './geometry.ts';
import { dropPhoto } from './studio.ts';
import { ArtContent, surface } from './Art.tsx';
import { useEffect, useRef, type CSSProperties } from 'react';
import type { Item, Layer, Leaf } from '../model/archive.ts';
import { fontFamilies } from '../fonts/catalog.js';
import { journalInfo } from '../app/signal.ts';
import { session } from '../model/session.ts';
import { bindEditorDrag } from './drag.js';
import { selectItem } from './interaction.ts';
import { inlineText } from './keyboard.ts';
import { round } from '../shared/helpers.js';
import { PhotoArt, MediaImage } from '../photos/PhotoArt.tsx';
import { bookLayout, bookView, type Editing } from './views.ts';

function elementStyle(it: Item, index: number): CSSProperties {
  const photo = it.type === 'photo' ? it : undefined;
  return {
    '--x': it.x + '%',
    '--y': round(it.y) + '%',
    '--w': it.w + '%',
    height: it.h ? it.h + '%' : undefined,
    '--rot': (it.rot || 0) + 'deg',
    '--color': it.color || '#514b40',
    '--font': it.size || 7,
    '--family': fontFamilies[it.font ?? 'hand'] || fontFamilies.hand,
    '--ratio': it.ratio || 1.6,
    '--stroke-width': (it.stroke || 0) + 'px',
    '--stroke-color': it.strokeColor || '#495e4c',
    '--photo-ratio': photo?.photoRatio || 1.35,
    '--fit': photo?.fit === 'contain' ? 'contain' : 'cover',
    '--pos-x': (photo?.cropX ?? 50) + '%',
    '--pos-y': (photo?.cropY ?? 50) + '%',
    '--photo-zoom': (photo?.photoZoom ?? 100) / 100,
    '--flip-x': it.flipX ? -1 : 1,
    '--flip-y': it.flipY ? -1 : 1,
    opacity: (it.opacity ?? (it.type === 'tape' ? 78 : 100)) / 100,
    textAlign: it.align ?? (['sticker', 'label'].includes(it.type) ? 'center' : 'left'),
    fontWeight: it.bold || it.type === 'label' ? 700 : 'normal',
    fontStyle: it.italic ? 'italic' : 'normal',
    textDecoration: it.underline ? 'underline' : 'none',
    letterSpacing: (it.spacing ?? 0) * 0.01 + 'em',
    lineHeight: it.lineHeight || 1.18,
    zIndex: it.art?.wrap === 'behind' ? 6 : it.art?.wrap === 'front' ? 19000 : index + 10,
    mixBlendMode: it.art?.blend,
    clipPath:
      it.type === 'photo' &&
      it.art?.points &&
      !it.art.invert &&
      !it.art.second &&
      !it.art.glyph &&
      !it.art.feather &&
      !it.art.expand &&
      !it.art.strokes &&
      !it.art.shadow &&
      !it.art.outline &&
      it.frame === 'bare'
        ? 'polygon(evenodd,' +
          contour(it.art)
            .map(([x, y]) => x + '% ' + y + '%')
            .join(',') +
          ')'
        : undefined,
    filter:
      [
        it.art?.relief === 'emboss'
          ? 'drop-shadow(-.17cqw -.17cqw .1cqw #fff) drop-shadow(.25cqw .25cqw .14cqw #39261799)'
          : it.art?.relief === 'deboss'
            ? 'drop-shadow(-.24cqw -.24cqw .1cqw #39261799) drop-shadow(.17cqw .17cqw .14cqw #fff)'
            : '',
        it.art?.shadow
          ? 'drop-shadow(' +
            it.art.shadow / 10 +
            'cqw ' +
            Math.abs(it.art.shadow / 10) +
            'cqw 1cqw #231b1859)'
          : '',
        it.type === 'photo' && it.art?.outline
          ? [
              [-1, 0],
              [1, 0],
              [0, -1],
              [0, 1],
            ]
              .map(
                ([x, y]) =>
                  'drop-shadow(' +
                  (x * it.art!.outline!) / 10 +
                  'cqw ' +
                  (y * it.art!.outline!) / 10 +
                  'cqw 0 ' +
                  (it.art?.edge || '#fff') +
                  ')',
              )
              .join(' ')
          : '',
      ]
        .join(' ')
        .trim() || undefined,
  } as CSSProperties;
}
function PageItem({
  layer,
  edit,
  thumb,
  side,
}: {
  side: number;
  layer: Layer;
  edit?: Editing;
  thumb: boolean;
}) {
  const { item: it, photo, sticker, index, label } = layer;
  const variant =
    it.type === 'photo' && ['bare', 'circle', 'film'].includes(it.frame ?? '')
      ? it.frame
      : it.type === 'shape' && ['ellipse', 'line', 'rounded'].includes(it.shape)
        ? it.shape
        : '';
  const selected = edit?.selected.has(it.id);
  const art =
    it.art ||
    (it.type === 'photo' && (it.photoZoom || it.cropX != null || it.cropY != null || it.fit)
      ? {}
      : undefined);
  const chrome =
    it.scope !== 'spread' ||
    (it.x < 100 &&
      it.x + it.w > 0 &&
      ((it.x >= 0 && it.x + it.w <= 100) ||
        edit?.active === side ||
        (it.x > 0 && it.x + it.w > 100 && edit?.active === undefined)));
  const classes = [
    'item',
    'item-' + it.type,
    variant,
    selected && 'selected',
    edit && it.locked && 'locked',
    it.font === 'hand' && 'hand',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={classes}
      onDragOver={
        edit
          ? (e) => {
              if (
                e.dataTransfer.types.includes('application/jejak-photo') &&
                ['photo', 'shape'].includes(it.type) &&
                !it.locked
              ) {
                e.preventDefault();
                e.currentTarget.classList.add('drop-here');
              }
            }
          : undefined
      }
      onDragLeave={(e) => e.currentTarget.classList.remove('drop-here')}
      onDrop={
        edit
          ? (e) => {
              e.preventDefault();
              e.currentTarget.classList.remove('drop-here');
              dropPhoto(e.dataTransfer.getData('application/jejak-photo'), it.id);
            }
          : undefined
      }
      style={{ ...elementStyle(it, index), ...(selected ? { clipPath: undefined } : {}) }}
      {...(edit
        ? {
            'data-item': it.id,
            role: 'button',
            tabIndex: edit.reading || !chrome ? -1 : 0,
            'aria-label': label,
          }
        : {})}
    >
      <div className="element-content" style={it.art ? surface(it) : undefined}>
        {art ? (
          <ArtContent
            layer={it.art ? layer : { ...layer, original: { ...layer.original!, art } }}
            thumb={thumb}
            edit={!!edit}
          />
        ) : (
          'text' in it && it.text
        )}
        {!art && it.type === 'photo' && (
          <>
            <PhotoArt photo={photo} thumb={thumb} />
            <div className="photo-caption">{it.caption}</div>
          </>
        )}
        {sticker && <MediaImage source={sticker.data} name={sticker.name} />}
      </div>
      {edit && (
        <div
          className="selection-chrome"
          aria-hidden="true"
          style={{ display: chrome && selected && !it.locked && !edit.reading ? 'block' : 'none' }}
        >
          {['nw', 'ne', 'sw', 'se', 'rotate'].map((h) => (
            <span key={h} className={'handle ' + h} data-handle={h}>
              {h === 'rotate' ? '↻' : null}
            </span>
          ))}
        </div>
      )}
      {edit && it.locked && <span className="item-lock">Terkunci</span>}
    </div>
  );
}
export function Page({
  leaf,
  edit,
  mini = false,
  face = false,
  side,
}: {
  leaf: Leaf;
  edit?: Editing;
  mini?: boolean;
  face?: boolean;
  side?: string;
}) {
  const Tag = mini ? 'span' : 'div';
  const kind = mini ? 'mini-leaf page' : edit ? 'page' : 'page reader-page';
  const pos = side ?? (leaf.side ? 'right' : 'left');
  const classes = [
    kind,
    pos,
    edit?.active === leaf.side && 'active-page active-leaf',
    face && 'reader-face-page',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag
      className={classes}
      data-page={edit ? leaf.side : undefined}
      data-paper={leaf.paper}
      style={{ '--page-bg': leaf.color } as CSSProperties}
      aria-label={!mini && !edit ? 'Halaman ' + (leaf.n + 1) : undefined}
      aria-hidden={mini || undefined}
    >
      {leaf.items.map((layer) => (
        <PageItem key={layer.item.id} side={leaf.side} layer={layer} edit={edit} thumb={mini} />
      ))}
      {edit && (
        <>
          {session.guides && !edit.reading && <div className="print-guides" aria-hidden="true" />}
          <div className="guide vertical" />
          <div className="guide horizontal" />
        </>
      )}
      <Tag className="page-num">{leaf.n + 1}</Tag>
    </Tag>
  );
}
// #book milik mesin seret selama terpasang: listener pointer dan gaya sementara elemen.
// Kelas, ukuran dan isi halaman tetap ditulis React.
export function Book() {
  const book = useRef<HTMLDivElement>(null);
  const { single, width, cover } = bookLayout.useValue();
  const reading = journalInfo.useValue((info) => info.reading);
  const covered = bookView.useValue((view) => !!view && 'cover' in view);
  useEffect(() => bindEditorDrag(book.current!), []);
  return (
    <div
      id="book"
      ref={book}
      className={
        'book' +
        (single ? ' single' : '') +
        (covered ? ' cover-view' : '') +
        (reading ? ' reading' : '')
      }
      style={{ '--cover': cover, width, maxWidth: covered ? '360px' : 'none' } as CSSProperties}
      onDoubleClick={(event) => {
        const id = !session.readMode && itemAt(event.target);
        if (id) inlineText(id);
      }}
      onKeyDown={(event) => {
        if (session.inlineEdit || session.readMode) return;
        const id = itemAt(event.target);
        if (!id || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        selectItem(id, { toggle: event.shiftKey || session.multiMode });
      }}
    >
      <BookPages />
    </div>
  );
}
const itemAt = (target: EventTarget) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-item]')?.dataset.item : undefined;
function BookPages() {
  const state = bookView.useValue();
  if (!state) return null;
  if ('cover' in state)
    return (
      <div className="front-cover">
        <div className="cover-emblem">❦</div>
        <h2>{state.cover}</h2>
        <div className="cover-sub">JURNAL PRIBADI</div>
        <div className="cover-small-bottom">jejak.</div>
      </div>
    );
  // A committed edit replaces temporary pointer styles and contentEditable text.
  return state.pages.map((leaf) => (
    <Page key={state.version + '-' + leaf.side} leaf={leaf} edit={state} />
  ));
}
