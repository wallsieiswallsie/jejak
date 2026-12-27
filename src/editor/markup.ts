import type { Journal, Leaf, Side } from '../model/archive.ts';
import { journal, photo, spread, stickerAsset } from '../model/queries.ts';
import { itemLabel } from './selection.ts';

export function leafSnapshot(j: Journal, n: number): Leaf {
  const sp = j.spreads[Math.floor(n / 2)];
  const side = (n % 2) as Side;
  const override = sp.pageOverrides?.[side];
  return {
    n,
    side,
    paper: override?.paper ?? j.paper ?? 'plain',
    color: override?.color ?? j.pageColor ?? '#fff9e9',
    items: sp.items.flatMap((it, index) => {
      if (it.page !== side || it.hidden) return [];
      const img = it.type === 'photo' ? photo(it.photo) : undefined;
      const sticker = it.type === 'customSticker' ? stickerAsset(it.stickerId) : undefined;
      return [
        {
          item: { ...it },
          index,
          label: itemLabel(it),
          photo: img && { ...img },
          sticker: sticker && { ...sticker },
        },
      ];
    }),
  };
}
export function pageDesign(side: Side) {
  const j = journal();
  const override = spread().pageOverrides?.[side];
  return { paper: override?.paper ?? j.paper, color: override?.color ?? j.pageColor };
}
