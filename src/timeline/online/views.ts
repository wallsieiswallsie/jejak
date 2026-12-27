import { signal } from '../../app/signal.ts';

export type Layer = 'lokal' | 'peta' | 'satelit';
export const names: Record<Layer, string> = { lokal: 'Lokal', peta: 'Peta', satelit: 'Satelit' };

export const layerView = signal<{
  active: Layer;
  state: string;
  reason: string;
  choose(next: Layer | 'ulang'): void;
} | null>(null);

// Persetujuan peta menunggu di sini sampai pengguna memilih.
export const mapConsent = signal<{ accept(): void } | null>(null);

export const routeView = signal<{
  version: number;
  count: number;
  max: number;
  status: string;
  busy: boolean;
  send(mode: string): void;
  cancel(): void;
} | null>(null);
