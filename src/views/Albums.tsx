import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { closeDialog } from '../app/dialogs.ts';
import {
  adjustCover,
  chooseCover,
  draftCover,
  forgetCover,
  pickCover,
  readCover,
  saveCover,
} from '../albums/cover.ts';
import {
  editFolder,
  folderEditor,
  folderMenuView,
  folderNameError,
  removeFolder,
  saveFolder,
  type FolderFields,
} from '../albums/editor.ts';
import { Colors, CoverChoices, CoverPreview, FolderSelect } from '../albums/FolderCards.tsx';
import { albumPath } from '../albums/queries.ts';
import { openUploadDestination } from '../photos/import.ts';
import { ModalHead } from '../shared/Modal.tsx';

function RemoveFolder({ id }: { id: string }) {
  const [confirming, confirm] = useState(false);
  return (
    <button id="folderMenuRemove" onClick={() => (confirming ? removeFolder(id) : confirm(true))}>
      {confirming ? 'Konfirmasi hapus album kosong' : 'Hapus album kosong'}
    </button>
  );
}

function FolderMenu() {
  const menu = folderMenuView.useValue();
  const go = (action: (id: string) => void) => () => {
    if (!menu) return;
    closeDialog('folderMenu');
    action(menu.id);
  };
  return (
    <dialog
      id="folderMenu"
      className="folder-dialog"
      aria-labelledby="folderMenuName"
      onClose={() => folderMenuView.publish(null)}
    >
      <ModalHead id="folderMenuName" label="Tutup menu album">
        {menu?.name}
      </ModalHead>
      <p id="folderMenuPath">{menu?.path}</p>
      <div className="folder-links">
        <button id="folderMenuCover" onClick={go((id) => pickCover(id))}>
          Ubah sampul
        </button>
        <button id="folderMenuNew" onClick={go((id) => editFolder(null, id))}>
          Buat subalbum
        </button>
        {menu?.canUpload && (
          <button id="folderMenuUpload" onClick={go(openUploadDestination)}>
            Tambah foto
          </button>
        )}
        <button id="folderMenuEdit" onClick={go((id) => editFolder(id))}>
          Atur nama, warna &amp; lokasi
        </button>
        {menu?.canRemove && <RemoveFolder key={menu.id} id={menu.id} />}
      </div>
    </dialog>
  );
}

type Draft = NonNullable<ReturnType<typeof folderEditor.read>>;
function FolderForm({ draft }: { draft: Draft }) {
  const { id, name, parent, tone, options } = draft;
  const { register, handleSubmit, watch } = useForm<FolderFields>({
    defaultValues: { name, parent, tone: String(tone) },
    shouldUseNativeValidation: true,
    reValidateMode: 'onSubmit',
  });
  const location = watch('parent');
  return (
    <form id="folderForm" noValidate onSubmit={handleSubmit((fields) => saveFolder(id, fields))}>
      <div className="modalhead">
        <h2 id="folderTitle">{id ? 'Atur album' : parent ? 'Buat subalbum' : 'Buat album'}</h2>
        <button
          type="button"
          className="icon-btn"
          onClick={() => closeDialog('folderEditor')}
          aria-label="Tutup pengaturan"
        >
          ×
        </button>
      </div>
      <label className="field">
        Nama album
        <input
          id="folderName"
          maxLength={90}
          placeholder="Misalnya, Bandung"
          autoComplete="off"
          {...register('name', {
            validate: (value, all) => folderNameError(id, value, all.parent) ?? true,
            onChange: (e) => e.target.setCustomValidity(''),
          })}
        />
      </label>
      <label className="field">
        Simpan di
        <FolderSelect
          id="folderParent"
          root="Semua album"
          options={options}
          {...register('parent')}
        />
      </label>
      <p id="folderLocation">{albumPath(location)}</p>
      <fieldset>
        <legend>Warna album</legend>
        <div id="folderColors">
          <Colors {...register('tone')} />
        </div>
      </fieldset>
      <div className="dialog-actions">
        <button type="button" className="btn outlined" onClick={() => closeDialog('folderEditor')}>
          Batal
        </button>
        <button className="btn green" id="folderSubmit">
          {id ? 'Simpan' : 'Buat'}
        </button>
      </div>
    </form>
  );
}

function FolderEditor() {
  const draft = folderEditor.useValue();
  return (
    <dialog
      id="folderEditor"
      className="folder-dialog"
      aria-labelledby="folderTitle"
      onClose={() => folderEditor.publish(null)}
    >
      {draft && <FolderForm key={draft.key} draft={draft} />}
    </dialog>
  );
}

function CoverSliders() {
  const state = draftCover.useValue();
  const [ratio, setRatio] = useState(0);
  if (!state) return null;
  const { x, y, zoom, photo } = state.image;
  const locked = (fits: boolean) => !ratio || (zoom === 1 && fits);
  return (
    <>
      <CoverPreview onReady={setRatio} />
      <div id="coverSliders" hidden={!photo || typeof photo.sample === 'number'}>
        <label>
          Perbesar
          <input
            id="coverZoom"
            type="range"
            min="1"
            max="2.5"
            step="0.05"
            value={zoom}
            onChange={(e) => adjustCover({ coverZoom: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Kiri–kanan
          <input
            id="coverX"
            type="range"
            min="0"
            max="100"
            value={x}
            disabled={locked(ratio <= 1.5)}
            onChange={(e) => adjustCover({ coverX: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Atas–bawah
          <input
            id="coverY"
            type="range"
            min="0"
            max="100"
            value={y}
            disabled={locked(ratio >= 1.5)}
            onChange={(e) => adjustCover({ coverY: Number(e.currentTarget.value) })}
          />
        </label>
      </div>
    </>
  );
}

function CoverDialog() {
  const state = draftCover.useValue();
  const file = useRef<HTMLInputElement>(null);
  return (
    <dialog
      id="albumCoverDialog"
      className="folder-dialog"
      aria-labelledby="coverTitle"
      onClose={forgetCover}
    >
      <ModalHead id="coverTitle" label="Tutup pemilih sampul">
        Ubah sampul
      </ModalHead>
      <p id="coverTarget">{state?.name}</p>
      <CoverSliders />
      <p role="status" id="coverHint">
        {state?.hint}
      </p>
      <div className="cover-tools">
        <button className="btn outlined" id="coverDevice" onClick={() => file.current?.click()}>
          Dari perangkat
        </button>
        <button
          className="btn outlined"
          id="coverAuto"
          aria-pressed={!state?.draft.coverPhoto && !state?.draft.coverImage}
          onClick={() => chooseCover(null)}
        >
          Otomatis
        </button>
      </div>
      <input
        hidden
        ref={file}
        id="coverFile"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        onChange={(e) => {
          const [chosen] = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          if (chosen) void readCover(chosen);
        }}
      />
      <h3>Foto dalam album</h3>
      <p id="coverEmpty" hidden={!!state?.choices.length}>
        Belum ada foto. Kamu tetap bisa memilih sampul dari perangkat.
      </p>
      <CoverChoices />
      <div className="dialog-actions">
        <button className="btn outlined" onClick={() => closeDialog('albumCoverDialog')}>
          Batal
        </button>
        <button
          className="btn green"
          id="coverApply"
          disabled={!state || state.busy}
          onClick={saveCover}
        >
          Simpan sampul
        </button>
      </div>
    </dialog>
  );
}

export function Albums() {
  return (
    <>
      <FolderMenu />
      <FolderEditor />
      <CoverDialog />
    </>
  );
}
