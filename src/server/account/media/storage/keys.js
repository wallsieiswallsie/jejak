import isUUID from 'validator/lib/isUUID.js';

export const prefix = 'jejak-media/v1/';

export function isMediaId(id) {
  return typeof id === 'string' && isUUID(id, '4') && id === id.toLowerCase();
}

export function mediaKey(id) {
  if (!isMediaId(id)) throw new Error('ID media tidak valid.');
  return prefix + id;
}

export function managedKey(key) {
  return typeof key === 'string' && key.startsWith(prefix) && isMediaId(key.slice(prefix.length));
}

export function checkKey(key) {
  if (!managedKey(key)) throw new Error('Kunci objek tidak valid.');
  return key;
}
