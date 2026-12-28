import type { Art, Item, Side, Spread, Point } from '../model/archive.ts';
import { photoItem, textItem } from '../model/items.js';
import { uid } from '../shared/helpers.js';
import { outlines, oval } from './geometry.ts';
export const names = [
  'Atlas perjalanan',
  'Catatan alam',
  'Sungai cerita',
  'Petualangan dari kamera',
  'NATURE',
  'Editorial Magazine',
  'Polaroid Scrapbook',
  'Adventure Collage',
  'Film Strip',
  'Geometric Collage',
  'Botanical Journal',
  'Travel Documentary',
  'Typography Collage',
  'Torn Paper Collage',
  'Minimalist Gallery',
];
export const shape = (
  page: Side,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  art: Art = {},
): Item => ({
  id: uid(),
  type: 'shape',
  page,
  x,
  y,
  w,
  shape: 'rect',
  ratio: Math.max(0.35, Math.min(8, (w * 0.76) / h)),
  color,
  art,
});
export function slot(it: Item): Item {
  if (it.type !== 'photo') return it;
  const { photo, frame, photoZoom, photoRatio, cropX, cropY, caption, flipX, flipY, fit, ...base } =
    it;
  return {
    ...base,
    type: 'shape',
    shape: 'rect',
    color: '#b6bcac',
    ratio: Math.min(8, Math.max(0.35, photoRatio || 1.35)),
    art: { ...base.art, slot: true },
  };
}
export function fill(it: Item, id: string): Item {
  if (it.type === 'photo') {
    it.photo = id;
    return it;
  }
  if (it.type !== 'shape') return it;
  const { shape, ratio, stroke, strokeColor, ...base } = it;
  return {
    ...base,
    type: 'photo',
    photo: id,
    frame: 'bare',
    photoRatio: ratio,
    art: { ...it.art, slot: false },
  };
}
export function design(
  n: number,
  ids: string[],
  page: Side = 0,
  gutter = 2,
  word = 'NATURE',
  both = false,
  ratios: number[] = [],
): Spread {
  const items: Item[] = [],
    paper = ['#faf8ef', '#f6f1de', '#f9f4e4', '#e8dcc8', '#c69e72'][n] || '#f7f4e9';
  const spread: Spread = {
    id: uid(),
    title: names[n],
    items,
    pageOverrides: { [page]: { color: paper, paper: 'plain' } },
  };
  if (n < 2 || both)
    spread.pageOverrides = {
      0: { color: paper, paper: 'plain' },
      1: { color: paper, paper: 'plain' },
    };
  const ink = n === 0 ? '#324f5d' : n === 1 ? '#365640' : '#29251e';
  function push(t: Item) {
    items.push(t);
    return t;
  }
  function text(
    x: number,
    y: number,
    w: number,
    str: string,
    size: number,
    side = page,
    font = 'serif',
    color = ink,
    art?: Art,
  ) {
    const it = textItem(side, x, y, w, str, size, font, color);
    it.lineHeight = 1.08;
    if (art) it.art = art;
    return push(it);
  }
  function block(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    art: Art = {},
    side = page,
  ) {
    return push(shape(side, x, y, w, h, color, art));
  }
  function pic(
    i: number,
    x: number,
    y: number,
    w: number,
    h: number,
    art: Art = {},
    side = page,
    wide = false,
  ) {
    const id = ids[i % ids.length];
    const it: Item = {
      ...photoItem(side, x, y, w, id || 'empty', '', 0, 'bare'),
      type: 'photo',
      photo: id || 'empty',
      rot: 0,
      photoRatio: (w * 0.76 * (wide ? 2 : 1)) / h,
      art,
      ...(wide ? { scope: 'spread' as const } : {}),
    };
    return push(id ? it : slot(it));
  }
  const note =
    'Tak ada yang tergesa di sini. Kami berhenti untuk mencatat bunyi daun dan warna langit sebelum kabut turun.';
  const panorama: Point[] = [
    [0, 17],
    [14, 5],
    [38, 14],
    [62, 2],
    [82, 12],
    [100, 6],
    [105, 60],
    [100, 100],
    [0, 100],
    [-4, 54],
  ];
  if (n === 0) {
    text(7, 4, 27, '01', 19, 0, 'bodoni-moda');
    text(37, 8, 57, 'CATATAN LAPANGAN    /    JAWA', 2.45, 0, 'modern');
    text(37, 12, 60, 'Di lereng\nyang sunyi', 9.6, 0, 'playfair-display');
    text(
      12,
      9,
      77,
      '“Pagi yang pelan memberi kita waktu untuk melihat lebih dekat.”',
      6,
      1,
      'cormorant-garamond',
    ).italic = true;
    text(12, 27, 80, 'B A N D U N G     /     0 6 . 1 5', 2.6, 1, 'modern');
    const hero = pic(
      0,
      0,
      33,
      100,
      43,
      { points: panorama, smooth: true, saturation: -35, temperature: -16 },
      0,
      true,
    );
    pic(3, 69, 54, 27, 25, { points: outlines.Blob, smooth: true, shadow: 6 }, 0);
    block(59, 65, 33, 25, '#496876', { route: 'visits' }, 1);
    for (const [i, x] of [7, 52, 7].entries())
      text(
        x,
        80,
        39,
        [
          note,
          'Di sisi jalan, embun menempel pada pucuk-pucuk teh. Jejak kaki kami hilang tertutup rumput.',
          'Turun sedikit, jalan kecil membawa kami pulang ke kota.',
        ][i],
        2.9,
        i === 2 ? 1 : 0,
        'lora',
      ).lineHeight = 1.35;
    for (const y of [38, 62])
      block(
        0,
        0,
        35,
        15,
        '#fffae8',
        {
          open: true,
          points: [
            [50, 50],
            [90, 0],
            [100, 0],
          ],
          target: hero.id,
          anchor: [y, y],
          dashed: true,
        },
        0,
      ).scope = 'spread';
  } else if (n === 1) {
    text(8, 6, 88, 'H E R B A R I U M     /     0 2', 2.7, 0, 'modern');
    text(7, 11, 88, 'Catatan alam', 12, 0, 'cormorant-garamond');
    text(
      8,
      25,
      80,
      note +
        '\n\nAnak sungai di bawah kebun masih jernih. Sebuah daun jatuh, berputar sebentar lalu menghilang di antara bebatuan.',
      3.9,
      0,
      'lora',
      ink,
      { mode: 'flow', pad: 1, paragraph: 0.5 },
    ).h = 39;
    const leaf = pic(0, 63, 36, 27, 24, { points: outlines.Siluet, wrap: 'tight', shadow: 5 }, 0);
    leaf.rot = 13;
    const p = pic(2, 10, 10, 53, 30, { temperature: 14 }, 1);
    if (p.type === 'photo') {
      p.frame = 'polaroid';
      p.caption = 'Jalan menuju kebun';
      p.rot = -7;
    }
    for (let i = 0; i < 5; i++) {
      const l = block(
        69 + (i % 2) * 9,
        12 + i * 8,
        15,
        17,
        i % 2 ? '#819168' : '#566841',
        {
          points: [
            [0, 0],
            [60, 12],
            [90, 42],
            [100, 100],
            [36, 74],
            [5, 42],
          ],
          smooth: true,
          material: 'ink',
          strength: 16,
        },
        1,
      );
      l.rot = i % 2 ? 72 : -16;
    }
    text(9, 51, 55, 'Ficus sp.    /    sketsa daun', 4.3, 1, 'hand');
    pic(0, 0, 64, 100, 36, { points: panorama, smooth: true }, 0, true);
  } else if (n === 2) {
    pic(0, 0, 0, 100, 100, { saturation: -12 });
    const ribbon: Point[] = [
      [41, -5],
      [96, -5],
      [98, 21],
      [68, 53],
      [71, 73],
      [48, 106],
      [0, 106],
      [6, 72],
      [9, 48],
      [42, 20],
    ];

    text(
      0,
      0,
      100,
      'Kami berjalan mengikuti aliran air. Di balik pagar, bunga-bunga kecil tumbuh di sela batu.\n\n' +
        note +
        '\n\nMenjelang sore, cahaya memanjang di tanah. Kami menyimpan satu daun di antara halaman buku.',
      3.45,
      page,
      'serif',
      ink,
      {
        points: ribbon,
        smooth: true,
        mode: 'flow',
        pad: 4,
        paragraph: 0.65,
        paperFill: '#fff8e4',
        startY: 24,
        shadow: 6,
      },
    ).h = 100;
    text(48, 5, 47, 'Sungai\ncerita', 8.5, page, 'playfair-display');
  } else if (n === 3) {
    block(0, 0, 100, 100, paper, { material: 'recycled', strength: 60 });

    for (let i = 0; i < 5; i++) {
      const l = 2 + i * 19.4,
        r = l + 18.2,
        b = 39 + i * 4.6,
        c = b + 3.7,
        start = Math.min(l, b),
        width = Math.max(r, c) - start;
      pic(i, start, 3, width, 56, {
        points: [
          [l, 0],
          [r, 0],
          [c, 100],
          [b, 100],
        ].map(([x, y]): Point => [((x - start) / width) * 100, y]),
      });
    }
    for (const [x, str, rot] of [
      [4, 'EN ROUTE   /   01', 49],
      [69, 'SUR LA ROUTE', -49],
    ] as const) {
      const t = text(x, 43, 30, str, 2.6, page, 'modern', '#a03125', {
        mode: 'path',
        points: [
          [0, 60],
          [100, 60],
        ],
      });
      t.rot = rot;
      t.h = 6;
    }
    block(22, 52, 56, 24, '#292a27', { points: outlines.Kamera, shadow: 9, material: 'ink' });
    block(28, 60, 9, 3, '#dfd8c6');
    for (const [i, w] of [29, 26, 21, 17, 12, 5].entries())
      block(
        50 - w / 2,
        64 - w * 0.38,
        w,
        w * 0.76,
        ['#ddd5c4', '#25251f', '#848479', '#171714', '#343735', '#161716'][i],
        { points: oval },
      );
    text(6, 77, 88, 'Petualangan', 12, page, 'bodoni-moda').align = 'center';
    text(9, 89, 82, 'D A R I    K A M E R A', 3.7, page, 'modern', '#a03125').align = 'center';
  } else if (n === 4) {
    block(0, 0, 100, 100, paper, { material: 'kraft', strength: 32 });
    block(4, 4, 2, 92, '#332e23').ratio = 0.35;
    items.at(-1)!.h = 92;
    const letters = Array.from(
      new Intl.Segmenter('id', { granularity: 'grapheme' }).segment(word),
      (x) => x.segment,
    ).slice(0, 12);
    const h = 90 / letters.length;
    letters.forEach((glyph, i) =>
      pic(i, 9, 5 + i * h, 86, h - 1, { glyph, band: true, outline: 1, edge: '#433424' }),
    );
  } else {
    const count = Math.max(1, ids.length),
      cols = n === 8 ? 1 : n === 11 ? 2 : Math.ceil(Math.sqrt(count * (both ? 1.7 : 0.76))),
      rows = Math.ceil(count / cols),
      cw = 92 / cols,
      ch = 88 / rows;
    if (n === 14 || n === 11) {
      const sizes = Array.from({ length: count }, (_, i) =>
        Math.max(0.45, Math.min(2.6, ratios[i] || 1.35)),
      );
      const best = Math.max(
        1,
        Math.round(
          Math.sqrt((count * (both ? 1.52 : 0.76)) / (sizes.reduce((s, v) => s + v, 0) / count)),
        ),
      );
      const per = n === 11 ? Math.min(best + 1, count) : best;
      const partitions = Array.from({ length: Math.ceil(count / per) }, (_, r) =>
        sizes.slice(r * per, (r + 1) * per),
      );
      const sums = partitions.map((row) => row.reduce((s, v) => s + v, 0));
      const total = sums.reduce((s, v) => s + 1 / v, 0);
      let y = 6;
      partitions.forEach((row, r) => {
        const height = 88 / sums[r] / total;
        let x = 4;
        row.forEach((ratio, c) => {
          const width = (92 * ratio) / sums[r],
            g = Math.min(gutter, width * 0.45, height * 0.45);
          pic(
            r * per + c,
            x + g / 2,
            y + g / 2,
            width - g,
            height - g,
            n === 11 ? { contrast: 16 } : {},
            page,
            both,
          );
          x += width;
        });
        y += height;
      });
      return spread;
    }
    if (n === 8) {
      const bg = block(2, 1, 96, 98, '#252721');
      if (both) {
        bg.scope = 'spread';
        bg.ratio = (96 * 1.52) / 98;
      }
    }
    for (let i = 0; i < count; i++) {
      const x = 4 + (i % cols) * cw,
        y = 6 + Math.floor(i / cols) * ch;
      const art: Art =
        n === 9
          ? { points: outlines.Poligon }
          : n === 10
            ? { points: outlines.Blob, smooth: true }
            : n === 12
              ? { glyph: word[i % word.length] || 'A', band: true }
              : n === 13
                ? { points: outlines.Sobekan }
                : n === 7
                  ? { points: outlines.Trapesium }
                  : n === 11
                    ? { contrast: 16 }
                    : n === 5
                      ? { saturation: -35 }
                      : {};
      const p = pic(
        i,
        x + gutter / 2,
        y + gutter / 2,
        Math.max(2, cw - gutter),
        Math.max(2, ch - gutter),
        art,
        page,
        both,
      );
      if (n === 6 && p.type === 'photo' && ch > 24 && cw > 22) {
        p.frame = 'polaroid';
        p.rot = i % 2 ? 5 : -4;
        p.photoRatio = (Math.max(2, cw * (both ? 2 : 1) - 10) * 0.76) / Math.max(4, ch - 17);
      }
      if (n === 5 && i === 0) text(8, 8, 80, 'Perjalanan', 8, page, 'playfair-display', '#fffdf4');
    }
  }
  return spread;
}
