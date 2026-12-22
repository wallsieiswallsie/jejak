import { session } from './session.js';

export const journal = () =>
  session.state.journals.find((j) => j.id === session.state.active) || session.state.journals[0];

export const spread = () => journal().spreads[session.state.spread] || journal().spreads[0];

export const item = () => spread().items.find((x) => x.id === session.selected);

export const photo = (id) => session.state.photos.find((p) => p.id === id);

export const stickerAssets = () => session.state.stickers || (session.state.stickers = []);

export const stickerAsset = (id) => stickerAssets().find((s) => s.id === id);
