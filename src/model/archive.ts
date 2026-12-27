export type ID = string;
export type Side = 0 | 1;
export type Media = string;
export interface Transform {
  x: number;
  y: number;
  w: number;
  rot?: number;
  page: Side;
}
interface Design extends Transform {
  id: ID;
  group?: ID;
  locked?: boolean;
  hidden?: boolean;
  opacity?: number;
  ratio?: number;
  stroke?: number;
  strokeColor?: string;
  color?: string;
  flipX?: boolean;
  flipY?: boolean;
  font?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'right' | 'center' | 'justify';
  spacing?: number;
  lineHeight?: number;
}
export type Item = Design &
  (
    | { type: 'text' | 'label' | 'sticker'; text: string }
    | { type: 'shape'; shape: string }
    | {
        type: 'photo';
        photo: ID;
        caption?: string;
        frame?: string;
        photoRatio?: number;
        fit?: string;
        cropX?: number;
        cropY?: number;
        photoZoom?: number;
      }
    | { type: 'tape' }
    | { type: 'customSticker'; stickerId: ID }
  );
export interface Spread {
  id: ID;
  title: string;
  items: Item[];
  pageOverrides?: Partial<Record<Side, { paper?: string; color?: string }>>;
}
export interface Journal {
  id: ID;
  name: string;
  cover: string;
  paper: string;
  pageColor: string;
  spreads: Spread[];
  isDemo?: boolean;
}
export interface Photo {
  id: ID;
  name: string;
  date: string;
  fileDate?: string;
  dateSource?: string;
  sample?: number;
  album?: ID | null;
  isDemo?: boolean;
  thumb?: Media;
  preview?: Media;
  data?: Media;
}
export interface Album {
  id: ID;
  name: string;
  parentId?: ID | null;
  tone?: number;
  coverPhoto?: ID | null;
  coverImage?: Media | null;
  coverX?: number;
  coverY?: number;
  coverZoom?: number;
}
export interface Sticker {
  id: ID;
  name: string;
  data: Media;
  archived?: boolean;
}
export interface Place {
  id: ID;
  name: string;
  region: string;
  lat: number;
  lon: number;
  provider: 'google' | null;
  providerId: string | null;
}
export interface Visit {
  id: ID;
  place: ID;
  start: string;
  end: string | null;
  precision: 'date' | 'time';
  zone: string | null;
  source: 'google' | 'manual' | 'photo' | 'gps' | 'device';
  sourceId: string | null;
  note: string;
  photos: ID[];
  journals: ID[];
}
export interface Track {
  id: ID;
  source: 'google' | 'gps';
  sourceId: string | null;
  points: [number, number, number, number | null][];
}
export interface Archive {
  journals: Journal[];
  active: ID;
  spread: number;
  leafSide?: Side;
  albums: Album[];
  photos: Photo[];
  stickers?: Sticker[];
  places: Place[];
  visits: Visit[];
  tracks: Track[];
}
// Potret satu halaman untuk komponen. Mutasi model sesudahnya tidak mengubah isinya.
export interface Layer {
  item: Item;
  photo?: Photo;
  sticker?: Sticker;
  label: string;
  index: number;
}
export interface Leaf {
  n: number;
  side: Side;
  color: string;
  paper: string;
  items: Layer[];
}
