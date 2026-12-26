import Boom from '@hapi/boom';
import sharp from 'sharp';
import {
  coverBackground,
  coverQuality,
  coverSize,
  previewQuality,
  previewSize,
  thumbnailQuality,
  thumbnailSize,
} from '../../../shared/image-settings.js';
import { validateUpload } from './validation.js';

const maxSide = 8192;
const maxPixels = 25_000_000;

async function derivative(image, size, transparent, quality) {
  const scaled = image.clone().autoOrient().resize(size, size, {
    fit: 'inside',
    withoutEnlargement: true,
  });
  const output = transparent
    ? scaled.png()
    : scaled.flatten({ background: coverBackground }).jpeg({ quality });
  const { data, info } = await output.toBuffer({ resolveWithObject: true });
  return { bytes: data, mime: 'image/' + info.format, width: info.width, height: info.height };
}

// Foto transparan memakai WebP agar warna halaman jurnal tetap terlihat di belakangnya.
async function preview(image, transparent) {
  const scaled = image.clone().autoOrient().resize(previewSize, previewSize, {
    fit: 'inside',
    withoutEnlargement: true,
  });
  const output = transparent
    ? scaled.webp({ quality: previewQuality })
    : scaled.jpeg({ quality: previewQuality });
  const { data, info } = await output.toBuffer({ resolveWithObject: true });
  return { bytes: data, mime: 'image/' + info.format, width: info.width, height: info.height };
}

export async function prepareImages(kind, bytes, mime, { originalOnly = false } = {}) {
  validateUpload(kind, bytes, mime);
  try {
    const image = sharp(bytes, { failOn: 'warning', limitInputPixels: maxPixels });
    const { width, height, format, pages, hasAlpha } = await image.metadata();
    if (
      !width ||
      !height ||
      width > maxSide ||
      height > maxSide ||
      width * height > maxPixels ||
      mime !== 'image/' + format ||
      pages > 1 ||
      (kind === 'sticker' && !hasAlpha)
    ) {
      throw Boom.badRequest();
    }
    // Force a full decode, even when the thumbnail decoder could skip source pixels.
    const stats = await image.stats();
    const result = { original: { bytes, mime, width, height } };
    if (originalOnly) return result;
    if (kind === 'photo') result.preview = await preview(image, !stats.isOpaque);
    result.thumbnail = await derivative(image, thumbnailSize, kind === 'sticker', thumbnailQuality);
    if (kind === 'cover') {
      result.cover = await derivative(image, coverSize, false, coverQuality);
    }
    return result;
  } catch (error) {
    if (Boom.isBoom(error)) throw error;
    throw Boom.badRequest();
  }
}
