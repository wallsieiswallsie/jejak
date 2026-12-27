import type { ComponentType } from 'react';
import { signal } from '../app/signal.ts';
import type { Journal, Photo, Place, Visit } from '../model/archive.ts';

// Snapshot tampilan Linimasa. stage.js dan perintah menerbitkannya, komponen hanya membaca.

export const timelineView = signal({ active: false, months: false, canReturn: false });

/* ---------- Panggung ---------- */
// Kunci kanvas berganti setiap kali masuk, karena konteks WebGL lama sudah dilepas saat keluar.
export const globeView = signal({ key: 0, ready: false });
export const stageView = signal({
  mode: 'idle' as 'idle' | 'explore' | 'tour',
  view: 'bumi' as 'bumi' | 'sekitar',
  google: false,
  credit: false,
  awake: false,
  status: '',
});
export const localMap = signal({ visible: false, scale: '', width: 0, note: '' });
export const pickView = signal<{ at: { lat: number; lon: number } | null } | null>(null);

/* ---------- Bilah bawah dan tur ---------- */
export type Bar =
  | { mode: 'idle' }
  | {
      mode: 'explore';
      total: number;
      none: boolean;
      range: string;
      summary: string;
      sample: boolean;
      narrow: boolean;
    }
  | { mode: 'tour'; duration: number; marks: string[]; regions: string[]; speed: number };
export const earthBar = signal<Bar | null>(null);
export const legend = signal<string[][]>([]);
export const tourView = signal({
  playing: false,
  ended: false,
  region: -1,
  moment: '',
  clock: '',
  gap: '',
  spoken: '',
});

export interface CardTarget {
  el: HTMLElement;
  key: number;
  visit: string;
  place: string;
  time: { date: string; time: string };
  duration: string;
  uncertain: boolean;
  photo?: Photo;
  index: number;
  total: number;
  album: string;
  kind: string;
  taken: string;
}
export const cardTargets = signal<CardTarget[]>([]);

/* ---------- Panel ---------- */
export interface Group {
  place: Place;
  visits: Visit[];
}
export interface PlacesPanel {
  kind: 'places';
  selection: { places: Group[]; rows: unknown[]; uncertain: { place: Place; visit: Visit }[] };
  zone: string;
}
export interface PlacePanel {
  kind: 'place';
  group: Group;
  zone: string;
  selected?: string;
  photos: Map<string, Photo>;
  journals: Map<string, Journal>;
  sample: boolean;
}
export interface PeriodPanel {
  kind: 'period';
  range: { kind: string; from: string; to: string; fromTime?: string; toTime?: string };
  zone: string;
  month: string;
  days: Set<string>;
  years: string[];
}
export interface MenuPanel {
  kind: 'menu';
  sample: boolean;
  links: boolean;
  tracks: boolean;
  hasTracks: boolean;
  hasLinks: boolean;
  canEstimate: boolean;
  estimated: boolean;
}
export type EarthPanelView =
  PlacesPanel | PlacePanel | PeriodPanel | MenuPanel | { kind: 'choose'; groups: Group[] };
// Kunci yang sama berarti panel yang sama diperbarui, jadi gulir dan fokus tidak dipindahkan.
export const earthPanel = signal<{ key: string; view: EarthPanelView } | null>(null);
export const panelSmall = signal(false);
export const placeSearch = signal('');

/* ---------- Dialog tinjau ---------- */
export interface Nearby {
  place: { id: string; name: string };
  meters: number;
}
export interface PhotoRow {
  name: string;
  date: boolean;
  time: string;
  lat: string;
  lon: string;
  options: string[][];
}
export type ReviewContent =
  | { kind: 'intro' | 'metadata' | 'record' }
  | { kind: 'progress' | 'message'; text: string }
  | { kind: 'timeline'; format: string; from: string; to: string; points: number }
  | {
      kind: 'photos';
      rows: PhotoRow[];
      total: number;
      empty: number;
      archived: boolean;
      zone?: string;
    }
  | { kind: 'stays'; rows: { date: string; time: string; accuracy: number; near: Nearby[] }[] };
// Isian yang ditolak: pesannya tampil di dialog dan `field` menerima fokus.
export interface Refusal {
  error: string;
  field?: string;
}
export interface ReviewAction {
  label: string;
  primary?: boolean;
  pick?: 'timeline' | 'photos';
  run?: (data: FormData) => void | Refusal | Promise<void | Refusal>;
}
export interface Review {
  title: string;
  content: ReviewContent;
  actions: ReviewAction[];
  version: number;
  progress: number;
  error?: string;
  changed?: (data: FormData, field: string) => void;
}
export const reviewView = signal<Review | null>(null);
export const stats = signal<{
  counts: [number, string][];
  unknown: number;
  ambiguous: { key: string; label: string; lat: number; lon: number; near: Nearby[] }[];
  choices: Record<string, string>;
} | null>(null);

export const recording = signal<{ on: boolean; message: string } | null>(null);

/* ---------- Peta daring ---------- */
// Hanya entry yang dilayani server yang mengisi ini.
export const mapViews = signal<{ Controls: ComponentType; Dialogs: ComponentType } | null>(null);
