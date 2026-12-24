export const defaultTheme = 'garden';

export const resolveTheme = (themes, id) => (Object.hasOwn(themes, id) ? id : defaultTheme);

const preference = 'jejak-reader-theme';

export function readTheme(themes, storage) {
  try {
    return resolveTheme(themes, storage().getItem(preference));
  } catch {
    return defaultTheme;
  }
}

export function saveTheme(id, storage) {
  try {
    storage().setItem(preference, id);
  } catch {
    // The selection still works for this session when storage is disabled.
  }
}

// Refresh recency only on mount, so a stale decode cannot evict the active picture.
export function rememberImages(cache, id, assets, images) {
  if (!Object.keys(assets).every((key) => images[key])) return;
  cache.delete(id);
  cache.set(id, images);
  if (cache.size > 2) cache.delete(cache.keys().next().value);
}

// Only the latest request may appear. A slow or failed picture never replaces a newer choice.
export function createThemeSwitcher({ load, mount, clear }) {
  let generation = 0,
    requested = null;
  return {
    async request(id) {
      if (id === requested) return;
      const own = ++generation;
      requested = id;
      const content = await load(id).catch(() => null);
      if (own !== generation) return;
      if (content) mount(id, content);
      else clear();
    },
    release() {
      generation++;
      requested = null;
      clear();
    },
  };
}
