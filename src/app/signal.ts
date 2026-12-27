import { flushSync } from 'react-dom';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Setiap nilai tampilan punya satu store Zustand. Perintah menerbitkan snapshot baru dan
// komponen membacanya lewat selector, jadi panel lain tidak ikut dirender.
// flushSync dipakai karena pengukuran buku, fokus dan dialog membaca DOM sesudah perintah.
export function signal<T>(initial: T) {
  const store = createStore<{ value: T }>(() => ({ value: initial }));
  const read = () => store.getState().value;
  function publish(next: T) {
    if (Object.is(read(), next)) return;
    flushSync(() => store.setState({ value: next }));
  }
  function patch(fields: Partial<T>) {
    publish({ ...read(), ...fields });
  }
  function useValue(): T;
  function useValue<S>(select: (value: T) => S): S;
  function useValue<S>(select?: (value: T) => S) {
    return useStore(store, (state) => (select ? select(state.value) : state.value));
  }
  return { read, publish, patch, useValue };
}
export const views = ['journal', 'inbox', 'albums', 'timeline'] as const;
export type View = (typeof views)[number];
export const currentView = signal<View>('journal');
export const inbox = signal('0');
type Entry = { title: string; label: string; initial: string; commit: (value: string) => void };
export const entry = signal<Entry | null>(null);
export const notice = signal<{ text: string; undo: (() => void) | null } | null>(null);
export const journalInfo = signal({
  name: '',
  reading: false,
  demo: false,
  cover: false,
  undo: false,
  redo: false,
});

export const ready = signal(false);

export const pagerInfo = signal({ label: '', first: true, last: true });

const browserCopy =
  'Foto, jurnal, album dan stiker disimpan di browser ini. Unduh cadangan berkala agar arsip tetap aman.';
export const backupLocation = signal(browserCopy);

// Hanya mode akun yang mengisi ini. Tombol akun di kepala halaman muncul bersamanya.
export const accountMenu = signal<{ profile(): void; storage(): void } | null>(null);
