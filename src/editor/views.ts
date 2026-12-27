import { signal } from '../app/signal.ts';
import type { ID, Item, Leaf, Photo, Side, Sticker } from '../model/archive.ts';

// Potret yang dibaca panel editor. Model tetap satu-satunya sumber desain jurnal.
export const toolbar = signal<{
  items: Item[];
  label: string;
  undo: boolean;
  redo: boolean;
  multi: boolean;
  canPaste: boolean;
  page: number;
}>({ items: [], label: '', undo: false, redo: false, multi: false, canPaste: false, page: 1 });

export interface Panel {
  panel: string;
  // Isian dibuat ulang per revisi supaya nilai baru dari model tampil.
  revision: number;
  paperScope: string;
  pageTarget: Side;
  design: { color: string; paper: string };
  cover: string;
  title: string;
  page: number;
  replacing: boolean;
  selected: { item: Item; label: string; demo: boolean }[];
  photos: Photo[];
  stickers: Sticker[];
  layers: { item: Item; label: string; selected: boolean }[];
}
export const panelView = signal<Panel | null>(null);

export interface Editing {
  pages: Leaf[];
  active: Side;
  selected: Set<ID>;
  reading: boolean;
  version: number;
}
export const bookView = signal<Editing | { cover: string } | null>(null);
export const bookLayout = signal({ single: false, width: '', zoom: 'fit', cover: '' });
// Angka di samping penggeser selama digeser, dan baris lapisan yang sedang dilewati seretan.
export const rangeText = signal<{ field: string; text: string } | null>(null);
export const layerTarget = signal<ID | null>(null);
