import { mediaId, mediaRef } from '../../shared/media.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Foto diunggah saat dipilih dan langsung berbentuk rujukan. Stiker dan sampul yang dibuat di
// editor masih berupa data URL sampai penyimpanan berikutnya.
export function accountMedia(request) {
  const uploads = new Map();
  const ids = new Map();
  return {
    photoFields: (p) => ({
      data: mediaRef(p.media_asset_id),
      thumb: mediaRef(p.thumbnail_asset_id),
      preview: mediaRef(p.preview_asset_id),
    }),
    // ID yang sama dikirim lagi saat jawaban hilang, jadi foto dan berkas tidak pernah ganda.
    createId(id) {
      if (uuid.test(id)) return id;
      if (!ids.has(id)) ids.set(id, crypto.randomUUID());
      return ids.get(id);
    },
    async upload(kind, data) {
      const known = mediaId(data);
      if (known) return { id: known };
      const cacheKey = kind + ':' + data;
      if (!uploads.has(cacheKey)) uploads.set(cacheKey, { key: crypto.randomUUID() });
      const entry = uploads.get(cacheKey);
      if (!entry.id) {
        const [prefix, encoded] = data.split(',');
        const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: prefix.slice(5, -7) });
        const { key } = entry;
        const result = await request('media/' + kind, 'POST', blob, { key });
        entry.id = kind === 'cover' ? result.cover.id : result.original.id;
        entry.thumb = result.thumbnail.id;
      }
      return entry;
    },
  };
}
