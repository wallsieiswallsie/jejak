import asters from '../assets/garden/asters-left.webp';
import astersFront from '../assets/garden/asters-front.webp';
import base from '../assets/garden/garden-base.webp';
import butterfly from '../assets/garden/butterfly.webp';
import dragonfly from '../assets/garden/dragonfly.webp';
import whiteFlowers from '../assets/garden/white-flowers-right.webp';

// Artwork for the desktop reading garden, embedded once by the build.
//
// ratio   width / height of the cutout.
// pivot   stem base as fractions of the cutout, used as the swaying origin.
// perches blossoms a butterfly can land on, as fractions of the cutout.
// hinge   left and right edges of the body, as fractions of the insect image. The insect is
//         photographed from above with its head up, and its wings fold along these two lines.
export const gardenAssets = {
  base: { src: base },
  asters: {
    src: asters,
    ratio: 1000 / 1341,
    pivot: [0.03, 1],
    perches: [
      [0.4, 0.1],
      [0.24, 0.355],
      [0.49, 0.455],
    ],
  },
  astersFront: { src: astersFront, ratio: 760 / 648, pivot: [0.15, 1] },
  whiteFlowers: { src: whiteFlowers, ratio: 820 / 1073, pivot: [0.83, 1] },
  butterfly: { src: butterfly, ratio: 192 / 140, hinge: [0.46, 0.525] },
  dragonfly: { src: dragonfly, ratio: 216 / 177, hinge: [0.46, 0.54] },
};
