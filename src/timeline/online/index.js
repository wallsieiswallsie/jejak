import { provideMap } from '../map-provider.js';
import { attachLayer } from './layer.js';

// Hanya diimpor oleh entry yang dilayani server.
export const enableOnlineMap = () => provideMap({ attach: attachLayer });
