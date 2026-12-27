import { mapViews } from './views.ts';

// Hanya entry yang dilayani server yang memasang kontrol peta daring.
export function MapControls() {
  const views = mapViews.useValue();
  return <div id="earthLayers">{views && <views.Controls />}</div>;
}
export function MapDialogs() {
  const views = mapViews.useValue();
  return views && <views.Dialogs />;
}
