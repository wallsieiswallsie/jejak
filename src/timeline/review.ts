import { closeDialog, isOpen, showDialog } from '../app/dialogs.ts';
import { reviewView, stats, type Review } from './views.ts';

let version = 0;
let closed: (() => void) | null = null;

// Satu dialog tinjau untuk rekaman, metadata foto dan impor. Tidak ada yang tersimpan sebelum aksi.
export function openReview({
  onClose = null,
  ...view
}: Omit<Review, 'version' | 'progress'> & { onClose?: (() => void) | null }) {
  reviewView.publish({ ...view, version: ++version, progress: 0 });
  closed = onClose;
  showDialog('reviewDialog');
}
export function closeReview() {
  closed = null;
  closeDialog('reviewDialog');
  reviewView.publish(null);
  stats.publish(null);
}
export const cancelReview = () => closeDialog('reviewDialog');
export function reviewClosed() {
  if (isOpen('reviewDialog')) return; // sudah dibuka lagi untuk langkah berikutnya
  const run = closed;
  closed = null;
  reviewView.publish(null);
  stats.publish(null);
  run?.();
}
export function updateReview(fields: Partial<Pick<Review, 'progress' | 'error'>>) {
  const view = reviewView.read();
  if (view) reviewView.publish({ ...view, ...fields });
}
