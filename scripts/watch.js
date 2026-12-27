import { watch } from 'node:fs';
import { resolve } from 'node:path';
import { root, writePreview } from './compile.js';

export function watchPreview(onBuild) {
  let debounce;
  const watcher = watch(resolve(root, 'src'), { recursive: true }, () => {
    clearTimeout(debounce);
    debounce = setTimeout(async () => {
      try {
        await onBuild(writePreview());
      } catch (error) {
        console.error(error.message);
      }
    }, 150);
  });
  watcher.on('close', () => clearTimeout(debounce));
  return watcher;
}
