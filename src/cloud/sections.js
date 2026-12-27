export const providerNames = {
  google_drive: 'Google Drive',
  gcs: 'JEJAK Cloud',
  server: 'Server JEJAK',
};
const zone = { timeZone: 'Asia/Jakarta' };
export const day = (value) =>
  new Date(value).toLocaleDateString('id-ID', { ...zone, dateStyle: 'long' });
