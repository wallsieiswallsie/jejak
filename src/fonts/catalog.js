import { escapeHtml } from '../shared/helpers.js';

export const fontFamilies = Object.assign(Object.create(null), {
  hand: 'Caveat,cursive',
  serif: 'Georgia,serif',
  italic: 'Playfair,Georgia,serif',
  modern: 'system-ui,sans-serif',
  typewriter: 'Courier New,monospace',
  caveat: "'JEJAK Caveat',cursive",
  'playfair-display': "'JEJAK Playfair Display',serif",
  'cormorant-garamond': "'JEJAK Cormorant Garamond',serif",
  lora: "'JEJAK Lora',serif",
  merriweather: "'JEJAK Merriweather',serif",
  'bodoni-moda': "'JEJAK Bodoni Moda',serif",
  fraunces: "'JEJAK Fraunces',serif",
  eczar: "'JEJAK Eczar',serif",
  'noto-serif': "'JEJAK Noto Serif',serif",
  roboto: "'JEJAK Roboto',sans-serif",
  'open-sans': "'JEJAK Open Sans',sans-serif",
  inter: "'JEJAK Inter',sans-serif",
  poppins: "'JEJAK Poppins',sans-serif",
  montserrat: "'JEJAK Montserrat',sans-serif",
  lato: "'JEJAK Lato',sans-serif",
  nunito: "'JEJAK Nunito',sans-serif",
  'dm-sans': "'JEJAK DM Sans',sans-serif",
  raleway: "'JEJAK Raleway',sans-serif",
  manrope: "'JEJAK Manrope',sans-serif",
  'work-sans': "'JEJAK Work Sans',sans-serif",
  'ibm-plex-sans': "'JEJAK IBM Plex Sans',sans-serif",
  jost: "'JEJAK Jost',sans-serif",
  'space-grotesk': "'JEJAK Space Grotesk',sans-serif",
  carlito: "'JEJAK Carlito',sans-serif",
  'noto-sans': "'JEJAK Noto Sans',sans-serif",
  'barlow-condensed': "'JEJAK Barlow Condensed',sans-serif",
  'bebas-neue': "'JEJAK Bebas Neue',sans-serif",
  oswald: "'JEJAK Oswald',sans-serif",
  'dm-mono': "'JEJAK DM Mono',monospace",
  'noto-sans-mono': "'JEJAK Noto Sans Mono',monospace",
});

export const fontGroups = [
  [
    'Font awal',
    [
      ['hand', 'Tulisan tangan — Caveat'],
      ['serif', 'Klasik — Georgia'],
      ['italic', 'Editorial — Playfair Italic'],
      ['modern', 'Modern — Sistem'],
      ['typewriter', 'Mesin tik — Courier New'],
    ],
  ],
  ['Tulisan tangan', [['caveat', 'Caveat']]],
  [
    'Serif & editorial',
    [
      ['playfair-display', 'Playfair Display'],
      ['cormorant-garamond', 'Cormorant Garamond'],
      ['lora', 'Lora'],
      ['merriweather', 'Merriweather'],
      ['bodoni-moda', 'Bodoni Moda'],
      ['fraunces', 'Fraunces'],
      ['eczar', 'Eczar'],
      ['noto-serif', 'Noto Serif'],
    ],
  ],
  [
    'Sans serif populer',
    [
      ['roboto', 'Roboto'],
      ['open-sans', 'Open Sans'],
      ['inter', 'Inter'],
      ['poppins', 'Poppins'],
      ['montserrat', 'Montserrat'],
      ['lato', 'Lato'],
      ['nunito', 'Nunito'],
      ['dm-sans', 'DM Sans'],
      ['raleway', 'Raleway'],
      ['manrope', 'Manrope'],
      ['work-sans', 'Work Sans'],
      ['ibm-plex-sans', 'IBM Plex Sans'],
      ['jost', 'Jost'],
      ['space-grotesk', 'Space Grotesk'],
      ['carlito', 'Carlito'],
      ['noto-sans', 'Noto Sans'],
    ],
  ],
  [
    'Display & judul',
    [
      ['barlow-condensed', 'Barlow Condensed'],
      ['bebas-neue', 'Bebas Neue'],
      ['oswald', 'Oswald'],
    ],
  ],
  [
    'Monospace',
    [
      ['dm-mono', 'DM Mono'],
      ['noto-sans-mono', 'Noto Sans Mono'],
    ],
  ],
];

export const fontOptions = (selected = 'hand') =>
  fontGroups
    .map(
      ([group, fonts]) =>
        '<optgroup label="' +
        escapeHtml(group) +
        '">' +
        fonts
          .map(
            ([value, label]) =>
              '<option value="' +
              value +
              '"' +
              (selected === value ? ' selected' : '') +
              '>' +
              escapeHtml(label) +
              '</option>',
          )
          .join('') +
        '</optgroup>',
    )
    .join('');
