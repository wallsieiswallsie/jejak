import { lstat, mkdir, opendir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkKey, isMediaId, mediaKey, prefix } from './keys.js';

export function localStorage(directory) {
  // A flat directory, private to this service. No client-supplied path components.
  const marker = 'jejak-media-v1-';
  const path = (key) => join(directory, marker + checkKey(key).slice(prefix.length));

  async function folder() {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const info = await lstat(directory);
    if (!info.isDirectory() || (process.platform !== 'win32' && info.mode & 0o077)) {
      throw new Error('Direktori media harus privat.');
    }
  }

  async function stat(key) {
    const info = await lstat(path(key));
    if (!info.isFile() || info.nlink !== 1) throw new Error('Objek lokal tidak valid.');
    return info;
  }

  return {
    provider: 'local',
    async put(key, bytes) {
      const file = path(key);
      await folder();
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
      return { key, version: null };
    },
    async stat(key) {
      await folder();
      return { size: (await stat(key)).size, version: null };
    },
    async get(key, size) {
      await folder();
      if ((await stat(key)).size !== size) throw new Error('Ukuran objek berubah.');
      return readFile(path(key));
    },
    async remove(key) {
      await folder();
      try {
        await stat(key);
        await unlink(path(key));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    },
    async *list() {
      await folder();
      for await (const entry of await opendir(directory)) {
        if (!entry.isFile() || !entry.name.startsWith(marker)) continue;
        const id = entry.name.slice(marker.length);
        if (!isMediaId(id)) continue;
        const key = mediaKey(id);
        try {
          const { mtime } = await stat(key);
          yield { key, modified: mtime };
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
    },
  };
}
