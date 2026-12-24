import { clearPhotoIntent } from '../photos/destination.js';
import { scheduleGeometry } from '../reader/reader.js';
import { byId } from '../shared/helpers.js';

let libraryOpen = false,
  inspectorOpen = false,
  inspectorExpanded = false,
  leftCollapsed = false,
  rightCollapsed = false;

export const isDrawer = () => innerWidth < 1200;

function syncDrawers() {
  const d = isDrawer();
  document.body.classList.toggle('library-open', d && libraryOpen);
  document.body.classList.toggle('inspector-open', d && inspectorOpen);
  document.body.classList.toggle('inspector-expanded', d && inspectorExpanded);
  document.body.classList.toggle('library-collapsed', !d && leftCollapsed);
  document.body.classList.toggle('inspector-collapsed', !d && rightCollapsed);
  byId('drawerBackdrop').hidden = !(d && (libraryOpen || (inspectorOpen && innerWidth > 680)));
  byId('toggleLibrary').setAttribute('aria-expanded', String(d ? libraryOpen : !leftCollapsed));
  byId('toggleInspector').setAttribute(
    'aria-expanded',
    String(d ? inspectorOpen : !rightCollapsed),
  );
  byId('expandInspector').textContent = inspectorExpanded ? '⌄' : '⌃';
  scheduleGeometry();
}

export function showInspector() {
  if (isDrawer()) {
    inspectorOpen = true;
    libraryOpen = false;
  } else rightCollapsed = false;
  syncDrawers();
}

export function hideDrawers() {
  libraryOpen = false;
  inspectorOpen = false;
  inspectorExpanded = false;
  syncDrawers();
}

export function toggleLibrary() {
  if (isDrawer()) {
    libraryOpen = !libraryOpen;
    inspectorOpen = false;
  } else leftCollapsed = !leftCollapsed;
  syncDrawers();
}

function syncPager() {
  const pager = document.querySelector('.spread-pager'),
    dest =
      innerWidth <= 680
        ? document.querySelector('.workspace-title')
        : document.querySelector('.book-footer');
  if (pager.parentElement !== dest) dest.append(pager);
  syncDrawers();
}

export function bindUiDrawers() {
  byId('toggleLibrary').onclick = () => {
    toggleLibrary();
    byId('closeLibrary').focus({ preventScroll: true });
  };
  byId('closeLibrary').onclick = () => {
    if (isDrawer()) libraryOpen = false;
    else leftCollapsed = true;
    syncDrawers();
    byId('toggleLibrary').focus({ preventScroll: true });
  };
  byId('toggleInspector').onclick = () => {
    showInspector();
    byId('closeInspector').focus({ preventScroll: true });
  };
  byId('closeInspector').onclick = () => {
    clearPhotoIntent();
    if (isDrawer()) inspectorOpen = false;
    else rightCollapsed = true;
    syncDrawers();
    byId('toggleInspector').focus({ preventScroll: true });
  };
  byId('expandInspector').onclick = () => {
    inspectorExpanded = !inspectorExpanded;
    syncDrawers();
  };
  byId('drawerBackdrop').onclick = hideDrawers;
  window.addEventListener('resize', syncPager);
  syncPager();
}
