import { useLayoutEffect } from 'react';
import { signal } from '../app/signal.ts';
import { clearPhotoIntent } from '../photos/destination.ts';
import { scheduleGeometry } from '../reader/reader.js';

export const isDrawer = () => innerWidth < 1200;
const viewport = () => ({ drawer: isDrawer(), compact: innerWidth <= 680 });
const panels = signal({
  ...viewport(),
  open: null as 'library' | 'inspector' | null,
  expanded: false,
  leftCollapsed: false,
  rightCollapsed: false,
});

function update(patch: Partial<ReturnType<typeof panels.read>>) {
  const current = panels.read();
  const next = { ...current, ...viewport(), ...patch };
  if ((Object.keys(next) as (keyof typeof next)[]).some((key) => next[key] !== current[key]))
    panels.publish(next);
}

export function useDrawers() {
  const { drawer, compact, open, expanded, leftCollapsed, rightCollapsed } = panels.useValue();
  const library = drawer ? open === 'library' : !leftCollapsed;
  const inspector = drawer ? open === 'inspector' : !rightCollapsed;
  useLayoutEffect(() => {
    const resize = () => update({});
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useLayoutEffect(() => {
    const classes = document.body.classList;
    classes.toggle('library-open', drawer && library);
    classes.toggle('inspector-open', drawer && inspector);
    classes.toggle('inspector-expanded', drawer && inspector && expanded);
    classes.toggle('library-collapsed', !drawer && !library);
    classes.toggle('inspector-collapsed', !drawer && !inspector);
    scheduleGeometry();
    return () =>
      classes.remove(
        'library-open',
        'inspector-open',
        'inspector-expanded',
        'library-collapsed',
        'inspector-collapsed',
      );
  }, [drawer, compact, library, inspector, expanded]);
  return {
    compact,
    library,
    inspector,
    expanded,
    backdrop: drawer && (library || (inspector && !compact)),
  };
}

function focus(id: string) {
  document.getElementById(id)?.focus({ preventScroll: true });
}
export function showInspector() {
  update(isDrawer() ? { open: 'inspector' } : { rightCollapsed: false });
}
export function hideDrawers() {
  update({ open: null, expanded: false });
}
export function toggleLibrary() {
  const { open, leftCollapsed } = panels.read();
  update(
    isDrawer()
      ? { open: open === 'library' ? null : 'library', expanded: false }
      : { leftCollapsed: !leftCollapsed },
  );
}
export function openLibrary() {
  toggleLibrary();
  focus('closeLibrary');
}
export function closeLibrary() {
  update(isDrawer() ? { open: null } : { leftCollapsed: true });
  focus('toggleLibrary');
}
export function openInspector() {
  showInspector();
  focus('closeInspector');
}
export function closeInspector() {
  clearPhotoIntent();
  update(isDrawer() ? { open: null, expanded: false } : { rightCollapsed: true });
  focus('toggleInspector');
}
export function toggleHeight() {
  update({ expanded: !panels.read().expanded });
}
