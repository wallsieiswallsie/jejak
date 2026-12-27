import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fetchProfile, forgetProfile, useProfileName } from '../src/account/profile.ts';
import { App } from '../src/app/App.tsx';
import { queries } from '../src/app/query.ts';
import { fontPicker, openFontPicker } from '../src/fonts/picker.ts';
import { change } from '../src/model/history.ts';
import { defaultState } from '../src/model/defaults.js';
import { journal } from '../src/model/queries.ts';
import { session, storage } from '../src/model/session.ts';
import { openMove } from '../src/photos/move.ts';
import { openVisit } from '../src/timeline/visit-editor.ts';
import { render as publish } from '../src/ui/render.ts';
import { QueryClientProvider } from '@tanstack/react-query';

// Penyimpanan punya tes sendiri. Di sini hanya dihitung berapa kali diminta.
const store = vi.hoisted(() => ({ dirty: false, saves: 0 }));
vi.mock('../src/storage/archive.js', () => ({
  hasChanges: () => store.dirty,
  isSaving: () => false,
  observeStatus: () => () => {},
  readStatus: () => status,
  retrySave: vi.fn(),
  save: () => {
    store.saves++;
    return Promise.resolve(true);
  },
}));
const status = { state: 'saved', text: 'Tersimpan' };

const field = <T extends HTMLElement = HTMLInputElement>(id: string) =>
  document.getElementById(id) as T;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });

beforeEach(() => {
  store.dirty = false;
  storage.loadingArchive = false;
  Object.assign(session, {
    state: defaultState(),
    view: 'journal',
    selected: null,
    undoStack: [],
    redoStack: [],
  });
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  act(() => publish());
  store.saves = 0;
});
afterEach(cleanup);

test('satu perintah menjadi satu riwayat, dan pintasan StrictMode hanya berjalan sekali', () => {
  const names = ['Satu', 'Dua'];
  for (const name of names) act(() => change(() => (journal().name = name)));
  expect(session.undoStack).toHaveLength(2);
  expect(store.saves).toBe(2);
  expect(field('journalTitle').textContent).toBe('Dua');
  fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
  expect(field('journalTitle').textContent).toBe('Satu');
  expect(session.undoStack).toHaveLength(1);
  fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
  expect(field('journalTitle').textContent).toBe('Dua');
});

test('peringatan menutup halaman mengikuti perubahan yang belum tersimpan', () => {
  const leave = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  expect(leave()).toBe(true);
  store.dirty = true;
  expect(leave()).toBe(false);
});

test('formulir kunjungan menolak isian salah tanpa mengubah arsip, lalu menyimpan sekali', async () => {
  act(() => openVisit());
  type('placeName', 'Kedai Uji');
  type('placeLat', '95');
  type('placeLon', '107.6');
  fireEvent.click(field('visitSave'));
  await waitFor(() => expect(field('visitError').textContent).toMatch(/Lintang/));
  expect(document.activeElement).toBe(field('placeLat'));
  expect(session.state.visits).toHaveLength(0);

  // Pasangan koordinat yang ditempel dibagi ke dua isian sesudah isian selesai.
  field('placeLat').value = '-6.9147, 107.6025';
  act(() => void field('placeLat').dispatchEvent(new Event('change', { bubbles: true })));
  expect(field('placeLat').value).toBe('-6.914700');
  expect(field('placeLon').value).toBe('107.602500');

  type('visitDate', '2026-05-12');
  type('visitStart', '10:00');
  type('visitEnd', '09:00');
  fireEvent.click(field('visitSave'));
  await waitFor(() => expect(field('visitError').textContent).toMatch(/Jam pulang/));
  type('visitEnd', '11:30');
  fireEvent.click(field('visitSave'));
  await waitFor(() => expect(session.state.visits).toHaveLength(1));
  expect(session.state.visits[0]).toMatchObject({ precision: 'time', source: 'manual' });
  expect(session.state.places[0]).toMatchObject({ name: 'Kedai Uji', lat: -6.9147 });
  expect(session.undoStack).toHaveLength(1);
  expect(store.saves).toBe(1);
});

test('pemilih font mencari, memilih lewat papan tik dan mengembalikan fokus', () => {
  const pick = vi.fn();
  act(() =>
    openFontPicker({ mode: 'toolbar', selected: 'hand', sample: 'Uji', pick, native() {} }),
  );
  fireEvent.change(field('fontSearch'), { target: { value: 'tidak ada font ini' } });
  expect(screen.getByText('Font tidak ditemukan.')).toBeTruthy();
  fireEvent.change(field('fontSearch'), { target: { value: '' } });
  fireEvent.keyDown(field('fontSearch'), { key: 'End' });
  const last = [...document.querySelectorAll<HTMLElement>('[data-font-id]')].at(-1)!;
  expect(field('fontSearch').getAttribute('aria-activedescendant')).toBe(last.id);
  fireEvent.keyDown(field('fontSearch'), { key: 'Enter' });
  expect(pick).toHaveBeenCalledExactlyOnceWith(last.dataset.fontId);
  expect(fontPicker.read()).toBeNull();
});

test('memindahkan foto ke album baru menolak nama kosong dan menjadi satu perubahan', async () => {
  session.state.photos.push({ id: 'milik', name: 'a.png', date: '2026-01-01', album: '' });
  act(() => openMove(['milik'], true));
  fireEvent.click(field('moveAlbumConfirm'));
  await waitFor(() =>
    expect(field('moveAlbumNewName').validationMessage).toBe('Masukkan nama album.'),
  );
  expect(session.undoStack).toHaveLength(0);
  type('moveAlbumNewName', '  Bandung  ');
  fireEvent.click(field('moveAlbumConfirm'));
  await waitFor(() => expect(session.undoStack).toHaveLength(1));
  const album = session.state.albums.at(-1)!;
  expect(album.name).toBe('Bandung');
  expect(session.state.photos.at(-1)!.album).toBe(album.id);
});

test('nama akun hilang saat keluar dan jawaban sesi lama dibatalkan', async () => {
  const Name = () => <output>{useProfileName()}</output>;
  const view = render(
    <QueryClientProvider client={queries}>
      <Name />
    </QueryClientProvider>,
  );
  const name = () => view.container.querySelector('output')!.textContent;
  await act(() => fetchProfile('s1', async () => ({ public_id: 'a', display_name: 'Akun A' })));
  await waitFor(() => expect(name()).toBe('Akun A'));
  act(() => forgetProfile());
  expect(name()).toBe('');

  let answer!: (me: { public_id: string; display_name: string }) => void;
  let aborted = false;
  const late = fetchProfile('s1', (signal) => {
    signal.addEventListener('abort', () => (aborted = true));
    return new Promise((resolve) => (answer = resolve));
  }).catch(() => null);
  act(() => forgetProfile());
  answer({ public_id: 'a', display_name: 'Akun A' });
  await act(() => late);
  expect(aborted).toBe(true);
  expect(name()).toBe('');
  expect(queries.getQueryCache().findAll({ queryKey: ['account', 's1'] })).toHaveLength(0);
});
