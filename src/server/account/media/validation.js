import Boom from '@hapi/boom';
import { maxImageBytes } from '../../../shared/image-settings.js';
import { isMediaId } from './storage/keys.js';

export const maxBytes = maxImageBytes;
export const mimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const destinations = ['google_drive', 'gcs', 'server'];
export const kinds = ['photo', 'cover', 'sticker'];

export function uploadParams(params) {
  if (!kinds.includes(params.kind)) throw Boom.badRequest();
  return params;
}

export function mediaParams(params) {
  if (!isMediaId(params.id)) throw Boom.badRequest();
  return params;
}

// Tujuan per kelompok unggahan. Tanpa header, server memakai pilihan akun.
export function uploadDestination(request) {
  const value = request.headers['x-jejak-destination'];
  if (value !== undefined && !destinations.includes(value)) throw Boom.badRequest();
  return value;
}

export function uploadKey(request) {
  const value = request.headers['x-jejak-upload-key'];
  if (value !== undefined && !isMediaId(value)) throw Boom.badRequest();
  return value;
}

function matchesContainer(bytes, mime) {
  if (mime === 'image/jpeg') {
    return (
      bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) &&
      bytes.subarray(-2).equals(Buffer.from([255, 217]))
    );
  }
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes.toString('latin1', 0, 4) === 'RIFF' &&
      bytes.toString('latin1', 8, 12) === 'WEBP' &&
      bytes.readUInt32LE(4) === bytes.length - 8
    );
  }
  // Some PNG decoders only read the first frame of an APNG.
  if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    const length = bytes.readUInt32BE(offset);
    offset += 12 + length;
    if (type === 'acTL') return false;
    if (type === 'IEND') return length === 0 && offset === bytes.length;
  }
  return false;
}

export function validateUpload(kind, bytes, mime) {
  uploadParams({ kind });
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw Boom.badRequest();
  if (bytes.length > maxBytes) throw Boom.entityTooLarge();
  if (!mimeTypes.includes(mime) || (kind === 'sticker' && mime === 'image/jpeg')) {
    throw Boom.unsupportedMediaType();
  }
  if (!matchesContainer(bytes, mime)) throw Boom.badRequest();
}
