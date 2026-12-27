import type { ReactNode } from 'react';

// Kepala dialog yang sama di seluruh aplikasi. Tombol tutup memakai form method=dialog,
// jadi Escape dan tombol ini memicu peristiwa close yang sama.
export function ModalHead({
  id,
  label,
  children,
}: {
  id?: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="modalhead">
      <h2 id={id}>{children}</h2>
      <form method="dialog">
        <button className="icon-btn" aria-label={label}>
          ×
        </button>
      </form>
    </div>
  );
}
