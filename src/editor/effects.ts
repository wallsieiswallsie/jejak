import type { Art } from '../model/archive.ts';
export const effects: Record<string, [string, number, number]> = {
  brightness: ['Kecerahan', -100, 100],
  contrast: ['Kontras', -100, 100],
  exposure: ['Exposure', -3, 3],
  saturation: ['Saturasi', -100, 100],
  temperature: ['Suhu', -100, 100],
  tint: ['Tint', -100, 100],
  highlights: ['Sorotan', -100, 100],
  shadows: ['Area gelap', -100, 100],
  sharp: ['Ketajaman', 0, 100],
  grain: ['Grain', 0, 100],
  blur: ['Blur', 0, 15],
  vignette: ['Vignette', 0, 100],
};
export const looks: Record<string, Art> = {
  'Old Memories': { temperature: 38, saturation: -50, contrast: -12, vignette: 30 },
  'Vintage Film': { temperature: 28, contrast: 20, grain: 34, shadows: 16 },
  'Botanical Journal': { tint: -18, saturation: 19, highlights: -10 },
  'Travel Documentary': { contrast: 19, sharp: 25, saturation: 10 },
  'Monochrome Archive': { saturation: -100, contrast: 20 },
  'Faded Summer': { brightness: 12, contrast: -24, temperature: 22 },
  'Printed Paper': { saturation: -34, grain: 58, material: 'recycled' },
};
export const materials: Record<string, [string, string]> = {
  kraft: ['Kraft', '#b9814e'],
  linen: ['Linen', '#ddd8bf'],
  recycled: ['Daur ulang', '#d8ceb6'],
  newspaper: ['Koran', '#aaa59a'],
  glass: ['Transparan', '#ffffff30'],
  glossy: ['Foto glossy', '#ffffff10'],
  antique: ['Buku lama', '#dab176'],
  crumpled: ['Kusut', '#e7ddc9'],
  watercolor: ['Cat air', '#91aca9'],
  ink: ['Tinta', '#404234'],
};
export function resetLook(a: Art) {
  for (const k of [...Object.keys(effects), 'duo', 'material', 'blend']) delete a[k as keyof Art];
}
export function texture(a: Art) {
  const m = a.material || '',
    size = (a.scale || 24) / 10 + 'cqw',
    paper = materials[m]?.[1] || 'transparent';
  const stripes = (angle: number) =>
    'repeating-linear-gradient(' + angle + 'deg,#49341d35 0 4%,transparent 4% 24%)';
  const patterns: Record<string, string> = {
    linen: stripes(0) + ',' + stripes(90),
    newspaper: stripes(0),
    glossy: 'linear-gradient(125deg,transparent 20%,#fff9 45%,transparent 70%)',
    antique: 'radial-gradient(ellipse,transparent 42%,#69431a88)',
    crumpled: 'repeating-conic-gradient(at 32% 46%,#fff7,transparent 11%,#63492845 22%)',
    watercolor: 'radial-gradient(ellipse,#bbcdb7aa,transparent 65%)',
  };
  return {
    backgroundColor: paper,
    backgroundImage: patterns[m],
    backgroundSize: ['linen', 'newspaper', 'crumpled'].includes(m) ? size + ' ' + size : 'cover',
    opacity: (a.strength ?? 48) / 100,
  };
}
