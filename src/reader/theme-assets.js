import archiveThumb from '../assets/reader-theme-thumbs/analog-archive.webp';
import campThumb from '../assets/reader-theme-thumbs/firefly-camp.webp';
import trainThumb from '../assets/reader-theme-thumbs/sunset-train.webp';
import coastThumb from '../assets/reader-theme-thumbs/morning-coast.webp';
import cafeThumb from '../assets/reader-theme-thumbs/rain-cafe.webp';
import gardenThumb from '../assets/reader-theme-thumbs/garden.webp';
import { gardenAssets } from './garden-assets.js';
import cafe from '../assets/reader-themes/rain-cafe/base.webp';
import droplet from '../assets/reader-themes/rain-cafe/droplet.webp';
import steam from '../assets/reader-themes/rain-cafe/steam.webp';
import coast from '../assets/reader-themes/morning-coast/base.webp';
import sea from '../assets/reader-themes/morning-coast/sea.webp';
import foam from '../assets/reader-themes/morning-coast/foam.webp';
import wetSand from '../assets/reader-themes/morning-coast/wet-sand.webp';
import palmShadow from '../assets/reader-themes/morning-coast/palm-shadow.webp';
import train from '../assets/reader-themes/sunset-train/base.webp';
import farLandscape from '../assets/reader-themes/sunset-train/far-landscape.webp';
import nearFields from '../assets/reader-themes/sunset-train/near-fields.webp';
import foregroundGrass from '../assets/reader-themes/sunset-train/foreground-grass.webp';
import camp from '../assets/reader-themes/firefly-camp/base.webp';
import fern from '../assets/reader-themes/firefly-camp/fern.webp';
import archive from '../assets/reader-themes/analog-archive/base.webp';
import blindShadow from '../assets/reader-themes/analog-archive/blind-shadow.webp';
import dust from '../assets/reader-themes/analog-archive/dust.webp';

// Static imports embed WebP data URLs. Decode only the selected scene in the reader.
// Anchors and polygons are fractions of the base photograph, pivots of the cutout.
export const readerThemes = {
  garden: { thumb: gardenThumb, label: 'Taman', assets: gardenAssets },
  'rain-cafe': {
    thumb: cafeThumb,
    label: 'Kafe Saat Hujan',
    assets: {
      base: {
        src: cafe,
        ratio: 2560 / 1440,
        lights: [
          [0.098, 0.365, 0.035, '#ffaf58'],
          [0.115, 0.385, 0.032, '#ff5240'],
          [0.06, 0.455, 0.045, '#fff1b0'],
          [0.007, 0.465, 0.022, '#ffac50'],
          [0.03, 0.27, 0.018, '#ffab51'],
        ],
      },
      droplet: {
        src: droplet,
        ratio: 80 / 120,
        polygon: [
          [0, 0],
          [0.248, 0],
          [0.09, 0.62],
          [0, 0.62],
        ],
      },
      steam: { src: steam, ratio: 248 / 372, anchor: [0.073, 0.775], pivot: [0.5, 0.91] },
    },
  },
  'morning-coast': {
    thumb: coastThumb,
    label: 'Pesisir Pagi',
    assets: {
      base: { src: coast, ratio: 2560 / 1440 },
      sea: { src: sea },
      foam: { src: foam },
      wetSand: { src: wetSand },
      palmShadow: { src: palmShadow, ratio: 768 / 512, pivot: [1, 0] },
    },
  },
  'sunset-train': {
    thumb: trainThumb,
    label: 'Kereta Senja',
    assets: {
      base: { src: train, ratio: 2560 / 1440, windowWidth: 0.093 },
      farLandscape: { src: farLandscape, ratio: 2400 / 1029 },
      nearFields: { src: nearFields, ratio: 2400 / 1029 },
      foregroundGrass: { src: foregroundGrass, ratio: 6 },
    },
  },
  'firefly-camp': {
    thumb: campThumb,
    label: 'Kemah Kunang-Kunang',
    assets: {
      base: { src: camp, ratio: 2560 / 1440, lantern: [0.075, 0.32] },
      fern: { src: fern, ratio: 480 / 720, pivot: [0.9, 0.99] },
    },
  },
  'analog-archive': {
    thumb: archiveThumb,
    label: 'Arsip Analog',
    assets: {
      base: { src: archive, ratio: 2560 / 1440 },
      blindShadow: { src: blindShadow },
      dust: { src: dust, ratio: 1 },
    },
  },
};
