import { useLayoutEffect, useRef } from 'react';
import { z } from 'zod/mini';
import { X } from 'lucide-react';
import { entry } from '../app/signal.ts';
const nameSchema = z.string().check(z.minLength(1), z.maxLength(90));
export function Entry() {
  const draft = entry.useValue();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!draft || !node || !input.current) return;
    input.current.value = draft.initial;
    node.showModal();
    input.current.focus();
    return () => node.close();
  }, [draft]);
  function close() {
    entry.publish(null);
  }
  return (
    <dialog
      id="entryDialog"
      aria-labelledby="entryTitle"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <form
        id="entryForm"
        onSubmit={(e) => {
          e.preventDefault();
          const name = nameSchema.safeParse(input.current?.value.trim());
          if (!name.success || !draft) {
            input.current?.focus();
            return;
          }
          close();
          draft.commit(name.data);
        }}
      >
        <div className="modalhead">
          <h2 id="entryTitle">{draft?.title}</h2>
          <button
            className="icon-btn"
            type="button"
            id="closeDialog"
            aria-label="Tutup"
            onClick={close}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        <label htmlFor="entryName" id="entryLabel">
          {draft?.label}
        </label>
        <input required id="entryName" maxLength={90} ref={input} />
        <div className="dialog-actions">
          <button type="button" className="btn outlined" id="cancelDialog" onClick={close}>
            Batal
          </button>
          <button className="btn green" type="submit">
            Simpan
          </button>
        </div>
      </form>
    </dialog>
  );
}
