import { closeDialog, dialog, isOpen, showDialog } from '../app/dialogs.ts';
import { signal } from '../app/signal.ts';
import type { Album, Photo } from '../model/archive.ts';
import { change, undo } from '../model/history.ts';
import { fileData } from '../shared/files.js';
import { coverBackground, coverQuality, coverSize } from '../shared/image-settings.js';
import { notify } from '../ui/toast.ts';
import { albumCover, type Cover } from './cards.ts';
import { albumById, albumPhotos } from './queries.ts';

type Draft = Pick<Album, 'coverPhoto' | 'coverImage' | 'coverX' | 'coverY' | 'coverZoom'>;
interface CoverDraft {
  id: string;
  name: string;
  choices: Photo[];
  draft: Draft;
  image: Cover;
  hint: string;
  busy: boolean;
}
export const draftCover = signal<CoverDraft | null>(null);
let reading = 0;

const describe = (draft: Draft) =>
  draft.coverPhoto
    ? 'Foto album dipilih.'
    : draft.coverImage
      ? 'Khusus sampul. Jumlah foto tetap.'
      : 'Otomatis mengikuti foto pertama di album.';

function show(id: string, draft: Draft) {
  const album = albumById(id);
  if (!album) return;
  const list: Photo[] = albumPhotos(id);
  draftCover.publish({
    id,
    name: album.name,
    choices: list.map((p) => ({ ...p })),
    draft,
    image: albumCover({ ...album, ...draft }, list),
    hint: describe(draft),
    busy: false,
  });
}

export function pickCover(id: string | null | undefined, initial?: string) {
  const album = albumById(id);
  if (!album) return;
  reading++;
  const { coverPhoto, coverImage, coverX, coverY, coverZoom } = album;
  show(album.id, { coverPhoto, coverImage, coverX, coverY, coverZoom });
  if (initial) chooseCover(initial);
  showDialog('albumCoverDialog');
  dialog('albumCoverDialog').scrollTop = 0;
}

export function chooseCover(photo: string | null, image: string | null = null) {
  const state = draftCover.read();
  if (!state) return;
  reading++;
  show(state.id, { coverPhoto: photo, coverImage: image, coverX: 50, coverY: 50, coverZoom: 1 });
  dialog('albumCoverDialog').scrollTop = 0;
}

export function adjustCover(fields: Draft) {
  const state = draftCover.read();
  if (!state) return;
  const draft = { ...state.draft, ...fields };
  const { coverX: x = 50, coverY: y = 50, coverZoom: zoom = 1 } = draft;
  draftCover.publish({ ...state, draft, image: { ...state.image, x, y, zoom } });
}

export async function readCover(file: File) {
  const ticket = ++reading;
  draftCover.patch({ hint: 'Menyiapkan gambar…', busy: true });
  const current = () => ticket === reading && isOpen('albumCoverDialog');
  try {
    if (!/^image\/(jpeg|png|webp|avif|gif)$/i.test(file.type)) throw Error();
    const img = new Image();
    img.src = await fileData(file);
    await img.decode();
    if (!current()) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, coverSize / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error();
    ctx.fillStyle = coverBackground;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', coverQuality / 100);
    if (!data.startsWith('data:image/jpeg;base64,')) throw Error();
    chooseCover(null, data);
  } catch {
    if (current())
      draftCover.patch({
        hint: 'Gambar gagal dibaca. Coba JPG, PNG, WebP, GIF atau AVIF.',
        busy: false,
      });
  }
}

export function saveCover() {
  const state = draftCover.read();
  const album = albumById(state?.id);
  if (!state || !album) return;
  const {
    coverPhoto = null,
    coverImage = null,
    coverX = 50,
    coverY = 50,
    coverZoom = 1,
  } = state.draft;
  closeDialog('albumCoverDialog');
  change(() => Object.assign(album, { coverPhoto, coverImage, coverX, coverY, coverZoom }));
  notify('Sampul diperbarui.', undo);
}

export function forgetCover() {
  reading++;
  draftCover.publish(null);
}
