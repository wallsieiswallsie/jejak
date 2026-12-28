import { useState, useRef, useEffect, type PointerEvent } from 'react';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import type { Art, Point, Photo } from '../model/archive.ts';
import { box, path, contour } from './geometry.ts';
import { convex } from '../model/editorial.js';
import { patchArt } from './studio.ts';
import { notify } from '../ui/toast.ts';
import { clamp } from '../shared/helpers.js';
export function Nodes({ art, photo, source }: { art: Art; photo: boolean; source?: Photo }) {
  const [mode, set] = useState('points'),
    [i, select] = useState(0),
    [draft, preview] = useState<Point[] | null>(null),
    [tangents, showTangents] = useState<Art['handles']>(),
    grip = useRef<{ side: number; values: NonNullable<Art['handles']> } | null>(null);
  const [size, width] = useState(9),
    start = useRef<Point[] | null>(null),
    frame = useRef(0);
  function handle(k: number, axis: number, value: number) {
    const handles: NonNullable<Art['handles']> = structuredClone(art.handles || p.map(() => null));
    const pair = (handles[index] ??= [
      [0, 0],
      [0, 0],
    ]);
    pair[k][axis] = value;
    patchArt({ points: p, handles });
  }
  const p = mode === 'quad' ? art.quad || box : art.points || box;
  const free = ['free', 'erase', 'restore', 'lasso'].includes(mode);
  const here = (e: PointerEvent<SVGSVGElement>): Point => {
    const transform = e.currentTarget.getScreenCTM();
    if (!transform) return p[index];
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(transform.inverse());
    const pos = (v: number) =>
      Math.round(clamp(v, grip.current ? -100 : 0, grip.current ? 200 : 100));
    return [pos(x), pos(y)];
  };
  function commit(points: Point[]) {
    if (mode === 'quad' && !convex(points))
      return notify('Sudut terbalik. Perspektif lama dipertahankan.');
    if (points.length < 2) return;
    if (['erase', 'restore', 'lasso'].includes(mode))
      return patchArt({
        strokes: [
          ...(art.strokes || []),
          [mode === 'restore', mode === 'lasso' ? 0 : size, points],
        ],
      });
    patchArt(
      mode === 'quad'
        ? { quad: points }
        : {
            points,
            glyph: undefined,
            handles: points.length === p.length && mode !== 'free' ? art.handles : undefined,
          },
    );
  }
  function update(e: PointerEvent<SVGSVGElement>) {
    const a = start.current;
    if (!a) return;
    const pt = here(e);
    if (grip.current) {
      const { values, side } = grip.current;
      values[index]![side] = [
        clamp(pt[0] - p[index][0], -100, 100),
        clamp(pt[1] - p[index][1], -100, 100),
      ];
    } else if (free) {
      const end = a.at(-1)!;
      if (a.length < 256 && Math.hypot(pt[0] - end[0], pt[1] - end[1]) >= 2) a.push(pt);
    } else a[Math.min(i, a.length - 1)] = pt;
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        if (grip.current) showTangents(structuredClone(grip.current.values));
        else if (start.current) preview([...start.current]);
      });
  }
  function cancel() {
    start.current = null;
    grip.current = null;
    showTangents(undefined);
    preview(null);
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const index = Math.min(i, p.length - 1);
  return (
    <>
      <label>
        Alat
        <select
          value={mode}
          onChange={(e) => {
            set(e.target.value);
            select(0);
          }}
        >
          <option value="points">Pena titik</option>
          <option value="free">Gambar bebas</option>
          {photo && (
            <>
              <option value="quad">Perspektif</option>
              <option value="lasso">Lasso hapus</option>
              <option value="erase">Kuas hapus</option>
              <option value="restore">Kuas pulihkan</option>
              {!source?.isDemo && <option value="wand">Tongkat warna</option>}
            </>
          )}
        </select>
      </label>
      <svg
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            cancel();
            e.stopPropagation();
          }
        }}
        viewBox="-5 -5 110 110"
        aria-label="Bidang simpul"
        className="node-pad"
        onPointerDown={(e) => {
          if (start.current || !e.isPrimary) return;
          const pt = here(e);
          if (mode === 'wand') {
            patchArt({ wand: pt, edges: undefined });
            return;
          }
          const k = Number((e.target as Element).getAttribute('data-k') ?? -1);
          const side = (e.target as Element).getAttribute('data-grip');
          if (side !== null && art.handles?.[index]) {
            grip.current = { side: Number(side), values: structuredClone(art.handles) };
          } else if (!free && k < 0) {
            if (mode === 'points' && p.length < 256) commit([...p, pt]);
            return;
          }
          if (k >= 0) select(k);
          e.currentTarget.focus();
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = free ? [pt] : [...p];
          preview(start.current);
        }}
        onPointerMove={update}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onPointerUp={() => {
          if (start.current) {
            const points = start.current;
            const moved = grip.current;
            cancel();
            if (moved) {
              if (JSON.stringify(moved.values) !== JSON.stringify(art.handles))
                patchArt({ points: p, handles: moved.values });
              return;
            }
            if (free && points.length === 1) points.push(points[0]);
            if (JSON.stringify(points) !== JSON.stringify(p)) commit(points);
          }
        }}
      >
        {source && (
          <foreignObject width="100" height="100" pointerEvents="none">
            <PhotoArt photo={source} />
          </foreignObject>
        )}
        <path
          d={path(
            contour({
              ...art,
              points: draft || p,
              smooth: mode === 'points' && art.smooth,
              handles: mode === 'points' ? tangents || art.handles : undefined,
            }),
            art.open,
          )}
          stroke="#496656"
          fill={art.open || mode === 'wand' ? 'none' : '#93aa8350'}
          strokeWidth="1"
        />
        {mode === 'points' &&
          (tangents || art.handles)?.[index]?.map(([dx, dy], k) => (
            <g key={k} pointerEvents="none">
              <line
                x1={p[index][0]}
                y1={p[index][1]}
                x2={p[index][0] + dx}
                y2={p[index][1] + dy}
                stroke="#b45c3b"
                strokeWidth=".7"
              />
              <circle
                cx={p[index][0] + dx}
                cy={p[index][1] + dy}
                r="2.4"
                fill="#b45c3b"
                data-grip={k}
                pointerEvents="all"
                style={{ cursor: 'grab' }}
              />
            </g>
          ))}
        {!free &&
          (draft || p).map(([x, y], k) => (
            <circle
              key={k}
              cx={x}
              cy={y}
              r={k === index ? 3 : 2}
              fill={k === index ? '#b75b39' : '#374739'}
              data-k={k}
            />
          ))}
      </svg>
      {free ? (
        <label>
          Diameter
          <input
            type="range"
            min="1"
            max="40"
            value={size}
            onChange={(e) => width(+e.target.value)}
          />
        </label>
      ) : (
        mode !== 'wand' && (
          <>
            <label>
              Simpul
              <select value={index} onChange={(e) => select(+e.target.value)}>
                {p.map((_, k) => (
                  <option key={k} value={k}>
                    {k + 1}
                  </option>
                ))}
              </select>
            </label>
            <div className="duet">
              {['X', 'Y'].map((s, k) => (
                <label key={s}>
                  {s}
                  <input
                    key={p[index][k]}
                    type="number"
                    defaultValue={p[index][k]}
                    onBlur={(e) => {
                      const a = structuredClone(p);
                      a[index][k] = +e.target.value;
                      if (p[index][k] !== a[index][k]) commit(a);
                    }}
                  />
                </label>
              ))}
            </div>
          </>
        )
      )}
      {mode === 'points' && (
        <details>
          <summary>Pegangan Bézier · simpul {index + 1}</summary>
          <button
            onClick={() => {
              const handles = art.handles?.slice() || p.map(() => null);
              const axis = (x: number) => (x < 50 ? 12 : -12);
              const [x, y] = p[index];
              handles[index] = [
                [axis(x), 0],
                [0, axis(y)],
              ];
              patchArt({ points: p, handles });
            }}
          >
            Tampilkan pegangan
          </button>
          {['Masuk', 'Keluar'].map((title, k) => (
            <div key={title} className="duet">
              {['X', 'Y'].map((axis, j) => (
                <label key={axis}>
                  {title} {axis}
                  <input
                    type="number"
                    min="-100"
                    max="100"
                    key={index + '-' + art.handles?.[index]?.[k][j]}
                    defaultValue={art.handles?.[index]?.[k][j] ?? 0}
                    onBlur={(e) => {
                      if (
                        e.target.validity.valid &&
                        +e.target.value !== (art.handles?.[index]?.[k][j] ?? 0)
                      )
                        handle(k, j, +e.target.value);
                    }}
                  />
                </label>
              ))}
            </div>
          ))}
          <div className="duet">
            <button
              onClick={() => {
                const handles = art.handles?.slice() || p.map(() => null);
                handles[index] = [
                  [0, 0],
                  [0, 0],
                ];
                patchArt({ points: p, handles });
              }}
            >
              Sudut tajam
            </button>
            <button
              onClick={() => {
                const handles = art.handles?.slice() || p.map(() => null);
                handles[index] = null;
                patchArt({ points: p, handles, smooth: true });
              }}
            >
              Otomatis
            </button>
          </div>
        </details>
      )}
      {mode === 'quad' ? (
        <button onClick={() => patchArt({ quad: undefined })}>Reset perspektif</button>
      ) : (
        mode === 'points' && (
          <div className="duet">
            <button
              disabled={p.length <= 3}
              onClick={() => commit(p.filter((_, j) => index !== j))}
            >
              Hapus titik
            </button>
            <button aria-pressed={!!art.smooth} onClick={() => patchArt({ smooth: !art.smooth })}>
              Bézier halus
            </button>
          </div>
        )
      )}
    </>
  );
}
