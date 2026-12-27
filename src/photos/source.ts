import type { Photo } from '../model/archive.ts';
import { localDate } from '../model/core.js';
import { fileData } from '../shared/files.js';
import { uid } from '../shared/helpers.js';
import { thumbnailQuality, thumbnailSize } from '../shared/image-settings.js';

export interface ReadOptions {
  signal: AbortSignal;
  destination?: string;
}
export interface UploadChoices {
  choices: { id: string; name: string }[];
  hint: string;
  blocked: boolean;
  drive: boolean;
}
// Kontrak layanan media akun. Mode lokal tidak memasangnya.
export interface MediaService {
  parallel: number;
  photo(file: File, options?: ReadOptions): Promise<Partial<Photo>>;
  link(source: { driveId: string }, album: string, options?: ReadOptions): Promise<Photo>;
  stopsBatch(error: unknown): boolean;
  describe(error: unknown): string;
  pickDrive(): Promise<{ id: string }[]>;
  refresh(ids: string[]): Promise<void>;
  openStorage(options?: { view?: string; photos?: string[]; act?: string }): void;
  canMove(): boolean;
  place(id: string): { storage?: string; status?: string; linked?: boolean } | null;
  check(photo: Photo): Promise<{ state: string }>;
  replace(photo: Photo, fileId?: string): Promise<void>;
  trash(photo: Photo): Promise<unknown>;
  uploadChoices(): UploadChoices;
}

// Mode akun memasang pengunggah. Tanpa pengunggah, foto dibaca langsung ke arsip di perangkat.
let service: MediaService | null = null;
export const setMediaService = (value: MediaService) => (service = value);
export const mediaService = () => service;

export async function readPhoto(f: File, album: string, options?: ReadOptions): Promise<Photo> {
  if (!service && !f.type.startsWith('image/')) throw new Error('Bukan gambar');
  const date = localDate(f.lastModified || Date.now());
  const image = service ? await service.photo(f, options) : await localPhoto(f);
  return {
    id: uid(),
    name: f.name,
    date,
    fileDate: date,
    dateSource: 'file',
    ...image,
    album,
    isDemo: false,
  };
}

async function localPhoto(f: File) {
  const data: string = await fileData(f);
  const img = new Image();
  img.src = data;
  await img.decode();
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, thumbnailSize / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { data, thumb: canvas.toDataURL('image/jpeg', thumbnailQuality / 100) };
}
