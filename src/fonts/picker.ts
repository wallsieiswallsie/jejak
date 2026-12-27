import { closeDialog, focus, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import { fontFamilies, fontGroups } from './catalog.js';

const groups = fontGroups as [string, [string, string][]][];
const known = (id: unknown): id is string =>
  typeof id === 'string' && Object.hasOwn(fontFamilies, id);
export const fontLabel = (id: string) =>
  groups.flatMap(([, fonts]) => fonts).find(([key]) => key === id)?.[1] || id;

export interface FontRequest {
  mode: string;
  selected: string;
  sample: string;
  pick(id: string): void;
  native(): void;
}
export const fontPicker = signal<(FontRequest & { key: number }) | null>(null);
let version = 0;

const storageKey = 'jejak-recent-fonts';
function readRecent() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(value) ? value.filter(known).slice(0, 6) : [];
  } catch {
    return [];
  }
}
let recent: string[] | null = null;

export function openFontPicker(request: FontRequest) {
  const sample = String(request.sample || 'Cerita kecil hari ini')
    .replace(/\s+/g, ' ')
    .slice(0, 42);
  fontPicker.publish({ ...request, sample, key: ++version });
  showDialog('fontDialog', 'fontSearch');
}

export function searchFonts(query: string) {
  const q = query.trim().toLowerCase();
  recent ??= readRecent();
  const all: typeof groups = recent.length
    ? [['Terakhir dipakai', recent.map((id) => [id, fontLabel(id)])], ...groups]
    : groups;
  return all.flatMap(([group, fonts]) => {
    const rows = fonts.filter(
      ([, label]) => !q || label.toLowerCase().includes(q) || group.toLowerCase().includes(q),
    );
    return rows.length ? [{ group, rows }] : [];
  });
}

export function pickFont(id: string) {
  const request = fontPicker.read();
  if (!request || !known(id)) return;
  recent = [id, ...(recent ?? readRecent()).filter((x) => x !== id)].slice(0, 6);
  try {
    localStorage.setItem(storageKey, JSON.stringify(recent));
  } catch {
    // Tanpa penyimpanan, daftar terakhir hanya bertahan selama halaman terbuka.
  }
  closeDialog('fontDialog');
  if (request.selected !== id) request.pick(id);
}

export function closeFontPicker() {
  const request = fontPicker.read();
  fontPicker.publish(null);
  // Panel dapat dibuat ulang sesudah font berganti, jadi tombol asal dicari lagi.
  if (request) focus('font-trigger-' + request.mode);
}
export function nativeFonts() {
  const request = fontPicker.read();
  if (!request) return;
  fontPicker.publish(null);
  closeDialog('fontDialog');
  request.native();
}
