import { trip } from './trip.ts';
import { session } from '../model/session.ts';
import { project, onLeaf } from '../model/editorial.js';
import type { Journal, Leaf, Side, Item } from '../model/archive.ts';
import { journal, photo, spread, stickerAsset } from '../model/queries.ts';
import { itemLabel } from './selection.ts';

export function leafSnapshot(j: Journal, n: number, editing = false, draft?: Item): Leaf {
  const sp = j.spreads[Math.floor(n / 2)];
  const side = (n % 2) as Side;
  const override = sp.pageOverrides?.[side];
  const peers = sp.items
    .map((it) => (draft && draft.id === it.id ? draft : it))
    .map((it) => ({ ...it, art: it.art && { ...it.art } }));
  return {
    n,
    side,
    paper: override?.paper ?? j.paper ?? 'plain',
    color: override?.color ?? j.pageColor ?? '#fff9e9',
    items: peers.flatMap((it, index) => {
      if (((!editing || it.scope !== 'spread') && !onLeaf(it, side)) || it.hidden) return [];
      const img = it.type === 'photo' ? photo(it.photo) : undefined;
      const data =
        it.art?.auto || it.art?.route
          ? trip(session.state, it.art, 1 + Math.floor(n / 2))
          : undefined;
      const sticker = it.type === 'customSticker' ? stickerAsset(it.stickerId) : undefined;
      return [
        {
          item: { ...project(it, side) },
          original: it,
          peers,
          trip: data
            ? {
                ...data,
                pins: it.art?.pins ? data.pins.slice(0, 32).map((id) => photo(id)) : undefined,
              }
            : undefined,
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
