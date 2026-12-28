import { useState, useRef, useEffect, type PointerEvent } from 'react';
import type { Item, Point } from '../model/archive.ts';
import { photo } from '../model/queries.ts';
import { clamp } from '../shared/helpers.js';
import { crop } from './studio.ts';
import { makeSticker } from './cutout.ts';
import { Bitmap, surface } from './Art.tsx';
import { looks, resetLook } from './effects.ts';
export function Crop({ it, look }: { it: Item; look?: string }) {
  const [base, compare] = useState(false),
    [draft, show] = useState<Point>(),
    start = useRef<Point | null>(null),
    frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  if (it.type !== 'photo') return null;
  const p = photo(it.photo),
    a = { ...it.art };
  if (look) {
    resetLook(a);
    Object.assign(a, looks[look]);
  }
  const pos = (e: PointerEvent<HTMLDivElement>): Point => [
    Math.round(
      clamp(
        (it.cropX ?? 50) - (100 * (e.clientX - start.current![0])) / e.currentTarget.clientWidth,
        0,
        100,
      ),
    ),
    Math.round(
      clamp(
        (it.cropY ?? 50) - (100 * (e.clientY - start.current![1])) / e.currentTarget.clientHeight,
        0,
        100,
      ),
    ),
  ];
  const preview = {
    ...it,
    art: base ? {} : a,
    cropX: draft?.[0] ?? it.cropX,
    cropY: draft?.[1] ?? it.cropY,
  };
  function cancel() {
    start.current = null;
    cancelAnimationFrame(frame.current);
    show(undefined);
  }
  return (
    <>
      <div
        className="crop-preview item-photo bare"
        role="group"
        aria-label="Geser isi foto"
        tabIndex={0}
        onPointerDown={(e) => {
          if (base || start.current) return;
          e.currentTarget.focus();
          start.current = [e.clientX, e.clientY];
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          const pt = pos(e);
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(() => show(pt));
        }}
        onPointerUp={(e) => {
          if (!start.current) return;
          const [x, y] = pos(e);
          cancel();
          if (x !== (it.cropX ?? 50) || y !== (it.cropY ?? 50)) crop(it, x, y);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            cancel();
          }
        }}
        style={
          {
            ...surface(preview),
            '--photo-zoom': (it.photoZoom ?? 100) / 100,
            '--pos-x': (preview.cropX ?? 50) + '%',
            '--pos-y': (preview.cropY ?? 50) + '%',
            '--flip-x': it.flipX ? -1 : 1,
            '--flip-y': it.flipY ? -1 : 1,
            '--fit': it.fit || 'cover',
          } as React.CSSProperties
        }
      >
        <Bitmap it={preview} photo={p} thumb={false} />
      </div>
      <div className="duet">
        <button aria-pressed={base} onClick={() => compare(!base)}>
          {base ? 'Sesudah' : 'Sebelum'}
        </button>
        {!p?.isDemo && !look && (
          <button onClick={() => void makeSticker(it)}>Simpan potongan</button>
        )}
      </div>
    </>
  );
}
