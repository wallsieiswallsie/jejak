// Elemen <dialog> tetap dikelola browser. Isinya milik React, dan hanya buka-tutupnya
// yang dipanggil di sini supaya fokus kembali ke tombol asal.
export function dialog(id: string) {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLDialogElement)) throw new Error('Dialog tidak tersedia');
  return el;
}
export const isOpen = (id: string) => dialog(id).open;
// `field` menerima fokus sesudah dialog terbuka, dengan isinya terpilih.
export function showDialog(id: string, field?: string) {
  const el = dialog(id);
  if (!el.open) el.showModal();
  const input = field && document.getElementById(field);
  if (input instanceof HTMLInputElement) {
    input.focus();
    input.select();
  }
}
export function closeDialog(id: string) {
  const el = dialog(id);
  if (el.open) el.close();
}
export const focus = (id: string) => document.getElementById(id)?.focus({ preventScroll: true });
