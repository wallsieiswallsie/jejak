import type { ID, Journal, Photo, Spread, Sticker } from './archive.ts';
import { session } from './session.ts';

export const journal = (): Journal =>
  session.state.journals.find((j) => j.id === session.state.active) || session.state.journals[0];

export const spread = (): Spread => journal().spreads[session.state.spread] || journal().spreads[0];

export const item = () => spread().items.find((x) => x.id === session.selected);

export const photo = (id: ID | null | undefined): Photo | undefined =>
  session.state.photos.find((p) => p.id === id);

export const stickerAssets = (): Sticker[] =>
  session.state.stickers || (session.state.stickers = []);

export const stickerAsset = (id: ID) => stickerAssets().find((s) => s.id === id);
