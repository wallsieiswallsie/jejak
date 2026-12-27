import { RecordBadge, ReviewDialog } from '../src/timeline/ReviewContent.tsx';
import { TourCards } from '../src/timeline/TourCards.tsx';
import { cardTargets, recording, reviewView } from '../src/timeline/views.ts';
import { StrictMode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { entry, signal } from '../src/app/signal.ts';
import { Entry } from '../src/views/Entry.tsx';
import { galleryView } from '../src/photos/archive.ts';
import { Gallery } from '../src/photos/Gallery.tsx';
afterEach(() => {
  cleanup();
  entry.publish(null);
});
test('satu submit, trim, fokus dan penolakan nama kosong meski StrictMode', () => {
  const commit = vi.fn();
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
  render(
    <StrictMode>
      <Entry />
    </StrictMode>,
  );
  act(() => entry.publish({ title: 'Jurnal baru', label: 'Nama jurnal', initial: '', commit }));
  const field = screen.getByLabelText('Nama jurnal');
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: '   ' } });
  fireEvent.click(screen.getByText('Simpan'));
  expect(commit).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: '  Bandung  ' } });
  fireEvent.click(screen.getByText('Simpan'));
  expect(commit).toHaveBeenCalledExactlyOnceWith('Bandung');
  expect(entry.read()).toBeNull();
});
test('snapshot stabil dan pembaruan bertingkat', () => {
  const state = signal({ row: { title: 'A' } });
  function Title() {
    return <h1>{state.useValue().row.title}</h1>;
  }
  const wrapper = render(
    <StrictMode>
      <Title />
    </StrictMode>,
  );
  expect(state.read()).toBe(state.read());
  act(() => state.publish({ row: { title: 'B' } }));
  expect(screen.getByRole('heading').textContent).toBe('B');
  wrapper.unmount();
  act(() => state.publish({ row: { title: 'C' } }));
  render(<Title />);
  expect(screen.getByRole('heading').textContent).toBe('C');
});
test('galeri menampilkan teks apa adanya dan mempertahankan referensi privat', () => {
  const id = '12345678-1234-1234-1234-123456789012';
  const photo = { id, name: '<b>Kota</b>', date: '2026-01-01', thumb: 'jejak-media:' + id };
  galleryView.publish({ multi: false, chosen: new Set(), groups: [{ photos: [photo] }] });
  render(
    <StrictMode>
      <Gallery />
    </StrictMode>,
  );
  expect(screen.getByText(photo.name).tagName).toBe('STRONG');
  const image = screen.getByRole('img');
  expect(image.getAttribute('data-media')).toBe(id);
  expect(image.getAttribute('src')).toBeNull();
  act(() =>
    galleryView.publish({
      multi: true,
      chosen: new Set([id]),
      groups: [{ photos: [{ ...photo, name: 'Baru' }] }],
    }),
  );
  expect(screen.getByRole('button', { name: 'Pilih Baru' }).dataset.selectPhoto).toBe(id);
  expect(screen.getByRole('article').classList.contains('chosen')).toBe(true);
});

test('izin rekaman hanya berjalan sekali sesudah klik pengguna', () => {
  const run = vi.fn();
  reviewView.publish({
    version: 1,
    title: 'Rekam perjalanan',
    progress: 0,
    content: { kind: 'record' },
    actions: [{ label: 'Mulai', run }],
  });
  render(
    <StrictMode>
      <ReviewDialog />
      <RecordBadge />
    </StrictMode>,
  );
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Mulai', hidden: true }));
  expect(run).toHaveBeenCalledTimes(1);
  act(() => recording.publish({ on: true, message: 'Merekam lokasi' }));
  const pause = screen.getByRole('button', { name: 'Jeda' });
  pause.focus();
  act(() => recording.publish({ on: true, message: '2 titik' }));
  expect(document.activeElement).toBe(pause);
  act(() => {
    recording.publish(null);
    reviewView.publish(null);
  });
  expect(screen.queryByRole('button', { name: 'Jeda' })).toBeNull();
});
test('isi kartu tur memakai portal yang dilepas bersama targetnya', () => {
  const el = document.createElement('article');
  const data = {
    el,
    key: 1,
    visit: 'v',
    place: '<b>Bandung</b>',
    time: { date: 'Hari ini', time: '08.00' },
    duration: '',
    uncertain: false,
    index: 0,
    total: 0,
    album: '',
    kind: '',
    taken: '',
  };
  render(
    <StrictMode>
      <TourCards />
    </StrictMode>,
  );
  act(() => cardTargets.publish([data]));
  expect(el.querySelector('h2')?.textContent).toBe(data.place);
  expect(el.querySelector('b')).toBeNull();
  act(() => cardTargets.publish([]));
  expect(el.childElementCount).toBe(0);
});
