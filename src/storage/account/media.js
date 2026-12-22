import { fileData } from '../../shared/files.js';

export function accountMedia(request) {
  // Keep asset IDs outside editor history and portable backups. Undo and redo
  // can reuse a confirmed upload even if the related record was removed.
  const assets = { cover: new Map(), photo: new Map(), sticker: new Map() };
  const downloads = new Map();
  function read(id) {
    if (!downloads.has(id))
      downloads.set(id, request('media/' + encodeURIComponent(id)).then(fileData));
    return downloads.get(id);
  }
  return {
    read,
    async load(kind, id, thumb) {
      const data = await read(id);
      assets[kind].set(data, { id, thumb });
      return data;
    },
    async upload(kind, data) {
      const cache = assets[kind];
      if (!cache.has(data)) {
        const [prefix, encoded] = data.split(',');
        const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: prefix.slice(5, -7) });
        const result = await request('media/' + kind, 'POST', blob);
        cache.set(data, {
          id: kind === 'cover' ? result.cover.id : result.original.id,
          thumb: result.thumbnail.id,
        });
      }
      return cache.get(data);
    },
  };
}
