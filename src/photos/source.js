import { localDate } from '../model/core.js';
import { fileData } from '../shared/files.js';
import { uid } from '../shared/helpers.js';
import { thumbnailQuality, thumbnailSize } from '../shared/image-settings.js';

// Mode akun memasang pengunggah. Tanpa pengunggah, foto dibaca langsung ke arsip di perangkat.
let service = null;
export const setMediaService = (value) => (service = value);
export const mediaService = () => service;

export async function readPhoto(f, album, options) {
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

async function localPhoto(f) {
  const data = await fileData(f),
    img = new Image();
  img.src = data;
  await img.decode();
  const c = document.createElement('canvas'),
    scale = Math.min(1, thumbnailSize / Math.max(img.naturalWidth, img.naturalHeight));
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { data, thumb: c.toDataURL('image/jpeg', thumbnailQuality / 100) };
}
