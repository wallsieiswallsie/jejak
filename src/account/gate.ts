import { signal } from '../app/signal.ts';

export type Step = 'wait' | 'form' | 'first' | 'storage' | 'migration' | 'error';
export interface Gate {
  step: Step;
  title: string;
  message: string;
  // Formulir masuk dibuat ulang saat sesi terkunci, jadi isiannya tidak tertinggal.
  form: number;
  registering: boolean;
  locked: boolean;
  canLogout: boolean;
  busy: boolean;
  canMigrate: boolean;
  drive: boolean;
  cloud: boolean;
}
export const gate = signal<Gate>({
  step: 'wait',
  title: 'Memeriksa sesi…',
  message: '',
  form: 0,
  registering: false,
  locked: false,
  canLogout: false,
  busy: false,
  canMigrate: false,
  drive: false,
  cloud: false,
});
export const say = (message: string) => gate.patch({ message });

// Tahap berganti sekaligus. Pilihan dari tahap sebelumnya tidak ikut terbawa.
export function show(step: Step, title: string, message = '', fields: Partial<Gate> = {}) {
  gate.patch({ step, title, message, canLogout: false, busy: false, ...fields });
}

export const profile = signal({ opened: 0, message: '', busy: false });

export interface AccountActions {
  authenticate(data: { email: string; password: string }, registering: boolean): Promise<void>;
  loginForm(): void;
  createFirst(name: string): void;
  updateProfile(name: string): Promise<void>;
  startDemo(): Promise<void>;
  chooseDrive(): void;
  chooseCloud(): void;
  chooseLater(): void;
  startMigration(): void;
  logout(): Promise<void>;
  openStorage(): void;
  check(): Promise<void>;
  discard(): void;
}
