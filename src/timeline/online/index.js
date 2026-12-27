import { provideMap } from '../map-provider.js';
import { attachLayer } from './layer.js';

// Hanya diimpor oleh entry yang dilayani server.
import { installMapViews } from './OnlineViews.tsx';
export function enableOnlineMap() {
  installMapViews();
  provideMap({ attach: attachLayer });
}
