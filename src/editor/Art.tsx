import { useId, useRef, useLayoutEffect, useState, useEffect, type CSSProperties } from 'react';
import type { Art, Item, Photo, Layer } from '../model/archive.ts';
import { PhotoArt } from '../photos/PhotoArt.tsx';
import { contour, mask, path, perspective, bounds } from './geometry.ts';
import { texture } from './effects.ts';
import { story, resetFonts } from './flow.ts';
import { flood } from '../stickers/flood.ts';

function Tone({ a, id }: { a: Art; id: string }) {
  const t = (a.temperature || 0) / 400,
    g = (a.tint || 0) / 400,
    k = (a.sharp || 0) / 45;
  const table = [(a.shadows || 0) / 200, 0.5, 1 + (a.highlights || 0) / 200].join(' ');
  const rgb = a.duo?.match(/../g);
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id={id} colorInterpolationFilters="sRGB">
        <feColorMatrix
          values={`1 0 0 0 ${t + g / 2} 0 1 0 0 ${-g} 0 0 1 0 ${-t + g / 2} 0 0 0 1 0`}
        />
        <feComponentTransfer>
          <feFuncR type="table" tableValues={table} />
          <feFuncG type="table" tableValues={table} />
          <feFuncB type="table" tableValues={table} />
        </feComponentTransfer>
        {!!k && (
          <feConvolveMatrix
            order="3"
            kernelMatrix={`0 ${-k} 0 ${-k} ${1 + k * 4} ${-k} 0 ${-k} 0`}
            preserveAlpha="true"
          />
        )}
        {rgb && (
          <>
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              {['R', 'G', 'B'].map((c, i) => {
                const v = parseInt(a.duo!.slice(1 + 2 * i, 3 + 2 * i), 16) / 255,
                  values = v * 0.35 + ' ' + v + ' 1';
                return c === 'R' ? (
                  <feFuncR key={c} type="table" tableValues={values} />
                ) : c === 'G' ? (
                  <feFuncG key={c} type="table" tableValues={values} />
                ) : (
                  <feFuncB key={c} type="table" tableValues={values} />
                );
              })}
            </feComponentTransfer>
          </>
        )}
      </filter>
    </svg>
  );
}
export function Bitmap({ it, photo, thumb }: { it: Item; photo?: Photo; thumb: boolean }) {
  const node = useRef<HTMLDivElement>(null),
    a = it.art || {},
    id = useId();
  const [error, fail] = useState(false);
  useLayoutEffect(() => {
    const el = node.current!;
    if (!a.quad) {
      el.style.transform = '';
      return;
    }
    const apply = () => {
      el.style.transform = perspective(a.quad!, el.clientWidth, el.clientHeight);
    };
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    apply();
    return () => ro.disconnect();
  }, [a.quad]);
  useEffect(() => {
    const el = node.current!,
      img = el.querySelector('img');
    if (!img || (!a.edges && !a.wand)) return;
    function draw() {
      if (!img?.naturalWidth) return;
      const canvas = document.createElement('canvas'),
        scale = Math.min(1, (thumb ? 200 : 1600) / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, img.naturalWidth * scale);
      canvas.height = Math.max(1, img.naturalHeight * scale);
      try {
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        flood(frame, a.tolerance ?? 52, a.wand);
        ctx.putImageData(frame, 0, 0);
        const dest = el.querySelector('canvas')!;
        dest.width = canvas.width;
        dest.height = canvas.height;
        dest.getContext('2d')!.drawImage(canvas, 0, 0);
        el.classList.add('cut-ready');
      } catch {
        fail(true);
      }
    }
    img.addEventListener('load', draw);
    if (img.complete) draw();
    return () => {
      img.removeEventListener('load', draw);
      el.classList.remove('cut-ready');
    };
  }, [a.wand, a.edges, a.tolerance, thumb, photo?.id]);
  if (it.type !== 'photo') return null;
  const tone = !!(a.sharp || a.temperature || a.tint || a.duo || a.highlights || a.shadows);
  const filter =
    'brightness(' +
    (1 + (a.brightness || 0) / 100) * 2 ** (a.exposure || 0) +
    ') contrast(' +
    (1 + (a.contrast || 0) / 100) +
    ') saturate(' +
    (1 + (a.saturation || 0) / 100) +
    ') ' +
    (tone ? 'url(#' + id + ') ' : '') +
    'blur(' +
    (a.blur || 0) / 10 +
    'cqw)';
  const sample = photo?.sample != null;
  const ratio = it.frame === 'circle' ? 1 : it.photoRatio || 1.35;
  const contain = it.fit === 'contain',
    fit = contain ? Math.min : Math.max;
  const sw = fit(1, 1.5 / ratio) * (it.photoZoom || 100),
    sh = fit(1, ratio / 1.5) * (it.photoZoom || 100);
  const frame: CSSProperties = sample
    ? {
        position: 'absolute',
        width: sw + '%',
        height: sh + '%',
        left: ((100 - sw) * (it.cropX ?? 50)) / 100 + '%',
        top: ((100 - sh) * (it.cropY ?? 50)) / 100 + '%',
      }
    : { position: 'absolute', inset: 0 };
  return (
    <div
      className="photo-well"
      style={{ aspectRatio: it.frame === 'circle' ? 1 : it.photoRatio || 1.35 }}
    >
      {tone && <Tone a={a} id={id} />}
      <div ref={node} style={{ position: 'absolute', inset: 0, transformOrigin: '0 0' }}>
        <div style={{ ...frame, filter, transform: 'rotate(' + (a.angle || 0) + 'deg)' }}>
          <PhotoArt photo={photo} thumb={thumb} />
          {(a.edges || a.wand) && <canvas />}
        </div>
      </div>
      {error && <small>Mask tidak dapat dimuat</small>}
      {!!a.vignette && (
        <div
          className="overlay-art"
          style={{
            background: 'radial-gradient(ellipse,transparent 30%,#000)',
            opacity: a.vignette / 100,
          }}
        />
      )}
    </div>
  );
}
function Flow({ it, items, edit }: { it: Item; items: Item[]; edit: boolean }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    let alive = true;
    const ready = () => {
      if (alive) {
        resetFonts();
        refresh((v) => v + 1);
      }
    };
    document.fonts.ready.then(ready);
    document.fonts.addEventListener('loadingdone', ready);
    return () => {
      alive = false;
      document.fonts.removeEventListener('loadingdone', ready);
    };
  }, []);
  const result = story(it, items);
  return (
    <>
      {it.art?.paperFill && (
        <div
          className="overlay-art"
          style={{ background: it.art.paperFill, maskImage: mask(it.art), maskSize: '100% 100%' }}
        />
      )}
      {result.runs.map((r, i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            top: r.y + '%',
            left: r.x + '%',
            width: r.w + '%',
            whiteSpace: 'pre',
            textAlignLast: it.align === 'justify' && r.justify ? 'justify' : undefined,
          }}
        >
          {r.text}
        </span>
      ))}
      {edit && result.rest && !it.art?.next && (
        <small className="overset" title="Teks berlebih">
          +{result.rest.length}
        </small>
      )}
    </>
  );
}
function Vector({ layer, edit }: { layer: Layer; edit: boolean }) {
  const it = layer.original!,
    a = it.art!,
    id = useId(),
    p = contour(a),
    { w, h } = bounds(it);
  if (it.type === 'text') {
    if (a.mode === 'flow') return <Flow it={it} items={layer.peers!} edit={edit} />;
    if (a.mode === 'path')
      return (
        <svg
          viewBox={'0 0 ' + w * 10 + ' ' + (h * 10) / 0.76}
          className="art-vector"
          preserveAspectRatio="none"
        >
          <path
            id={id}
            d={path(
              (a.reverse ? [...p].reverse() : p).map(([x, y]) => [(x * w) / 10, (y * h) / 7.6]),
              true,
            )}
            fill="none"
          />
          <text fill="currentColor" fontSize={(it.size || 5) * 10} dy={a.baseline || 0}>
            <textPath href={'#' + id} startOffset={(a.offset || 0) + '%'}>
              {it.text}
            </textPath>
          </text>
        </svg>
      );
    return (
      <div
        className={a.drop ? 'initial-cap' : ''}
        style={{
          writingMode: a.mode === 'vertical' ? 'vertical-rl' : undefined,
          backgroundImage: a.gradient
            ? 'linear-gradient(120deg,' + it.color + ',' + a.gradient + ')'
            : undefined,
          backgroundClip: a.gradient ? 'text' : undefined,
          color: a.gradient ? 'transparent' : undefined,
        }}
      >
        {layer.trip?.value || it.text}
      </div>
    );
  }
  if (a.route && layer.trip) {
    const { route, labels } = layer.trip;
    return (
      <svg className="art-vector" viewBox="0 0 100 100">
        <rect width="100" height="100" fill="#f8f4ea" />
        {!route.flat().length && (
          <g transform="translate(50 44)" stroke={it.color} fill="none">
            <circle r="29" strokeWidth=".4" />
            <circle r="24" strokeDasharray="1 2" />
            <path d="M0 -28L6 0 0 28 -6 0Z M-27 0H27" />
            <path fill={it.color} d="M0 -28L6 0H-6Z" />
            <text textAnchor="middle" stroke="none" fill={it.color} y="-32" fontSize="7">
              U
            </text>
          </g>
        )}
        {route.map((line, i) => (
          <g key={i}>
            {line.length > 1 && (
              <path
                d={path(line, true)}
                fill="none"
                stroke={it.color}
                strokeWidth="1.7"
                strokeDasharray={a.route === 'gps' ? undefined : '4 2'}
              />
            )}
            {line
              .filter((_, j) => !j || j === line.length - 1 || a.route !== 'gps')
              .map(([x, y], j) => (
                <g key={j}>
                  <circle cx={x} cy={y} r="3" fill={it.color} />
                  {a.route !== 'gps' && layer.trip?.pins?.[j] && (
                    <foreignObject x={x - 6} y={y - 9} width="12" height="12">
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: '50%',
                          overflow: 'hidden',
                        }}
                      >
                        <PhotoArt photo={layer.trip.pins[j]} thumb />
                      </div>
                    </foreignObject>
                  )}
                  {a.route !== 'gps' && (
                    <text x={x} y={y + 8} textAnchor="middle" fontSize="5">
                      {labels[j]?.slice(0, 14)}
                    </text>
                  )}
                </g>
              ))}
          </g>
        ))}
        <text x="50" y="96" fill={it.color} fontSize="6" textAnchor="middle">
          {!route.flat().length
            ? 'Tanpa data lokasi'
            : a.route === 'gps'
              ? 'Lintasan GPS'
              : 'Diagram kunjungan'}
        </text>
      </svg>
    );
  }
  if (a.open)
    return (
      <svg className="art-vector" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <marker id={id} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0 0L6 3L0 6Z" fill={it.color} />
          </marker>
        </defs>
        <path
          d={path(p, true)}
          fill="none"
          stroke={it.color}
          vectorEffect="non-scaling-stroke"
          strokeWidth={it.stroke || 1.6}
          strokeDasharray={a.dashed ? '4 3' : undefined}
          markerEnd={a.arrow ? 'url(#' + id + ')' : undefined}
        />
        {a.target && <circle cx="50" cy="50" r="3" fill={it.color} />}
      </svg>
    );
  return null;
}
export function surface(it: Item): CSSProperties {
  const a = it.art!;
  const masked = (a.points || a.glyph || a.strokes || a.invert) && !a.open && it.type !== 'text';
  return {
    maskImage: masked ? mask(a) : undefined,
    maskSize: '100% 100%',
    background: a.open || a.route ? 'transparent' : undefined,
    border: a.open ? 'none' : undefined,
    aspectRatio:
      it.type === 'text' && ['flow', 'path'].includes(a.mode || '')
        ? String((bounds(it).w * 0.76) / bounds(it).h)
        : undefined,
    WebkitTextStroke:
      it.type === 'text' && a.outline ? a.outline / 10 + 'cqw ' + (a.edge || '#ffffff') : undefined,
  };
}
export function ArtContent({
  layer,
  thumb,
  edit,
}: {
  layer: Layer;
  thumb: boolean;
  edit: boolean;
}) {
  const it = layer.original!,
    a = it.art!,
    id = useId();
  return (
    <>
      {it.type === 'photo' ? (
        <>
          <Bitmap it={it} photo={layer.photo} thumb={thumb} />
          <div className="photo-caption">{it.caption}</div>
        </>
      ) : it.type === 'text' || it.type === 'shape' ? (
        <Vector layer={layer} edit={edit} />
      ) : 'text' in it ? (
        it.text
      ) : null}
      {a.material && <div className="overlay-art" style={texture(a)} />}
      {!!(a.grain || ['recycled', 'kraft', 'ink', 'watercolor'].includes(a.material || '')) && (
        <svg
          className="overlay-art"
          width="100%"
          height="100%"
          style={{ mixBlendMode: 'multiply', opacity: (a.grain ?? 32) / 100 }}
        >
          <filter id={id}>
            <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="32" />
          </filter>
          <rect width="100%" height="100%" filter={'url(#' + id + ')'} />
        </svg>
      )}
      {a.relief === 'burnt' && (
        <div
          className="overlay-art"
          style={{
            boxShadow: 'inset 0 0 1cqw .35cqw #321506e0,inset 0 0 4cqw 1cqw #975425b3',
            mixBlendMode: 'multiply',
          }}
        />
      )}
      {a.relief === 'curl' && (
        <div
          className="overlay-art"
          style={{
            background:
              'linear-gradient(106deg,#30190036,transparent 7%,transparent 80%,#ffffff96 91%,#27150977)',
            borderRadius: '0 0 9% 4%',
          }}
        />
      )}
      {!!a.fold && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            width: a.fold + '%',
            aspectRatio: 1,
            background: 'linear-gradient(45deg, transparent 43%,#6249294d 49%,#faf3db 51%,#d4cbb1)',
          }}
        />
      )}
    </>
  );
}
