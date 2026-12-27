import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { FolderSelect } from '../albums/FolderCards.tsx';
import { closeDialog } from '../app/dialogs.ts';
import { ModalHead } from '../shared/Modal.tsx';
import {
  chooseFiles,
  chooseFromDrive,
  retryImport,
  uploadProblems,
  uploadTarget,
} from './import.ts';
import { moveNameError, movePhotos, moveView, newAlbum, type MoveFields } from './move.ts';
import { PhotoArt } from './PhotoArt.tsx';
import { placeAction, placeView } from './place.ts';
import { adjustPlacement, confirmPlacement, newJournal, placementView } from './placement.ts';
import { DestinationPages, Journals, Layout, PlacementPhotos } from './PlacementView.tsx';
import {
  closePreview,
  dateTaken,
  downloadPhoto,
  leavePreview,
  previewView,
  renamePhoto,
} from './preview.ts';
import { releasePhoto, releaseView, type ReleaseChoice } from './release.ts';
import { mediaService } from './source.ts';

const openStorage = () => mediaService()?.openStorage();

type Moving = NonNullable<ReturnType<typeof moveView.read>>;
function MoveForm({ view }: { view: Moving }) {
  const { register, handleSubmit, watch } = useForm<MoveFields>({
    defaultValues: view.initial,
    shouldUseNativeValidation: true,
    reValidateMode: 'onSubmit',
  });
  const creating = watch('target') === newAlbum;
  return (
    <form noValidate onSubmit={handleSubmit((fields) => movePhotos(view.ids, fields))}>
      <p id="moveAlbumCount">{view.ids.length} foto dipilih</p>
      <label className="field">
        Album tujuan
        <FolderSelect
          id="moveAlbumSelect"
          root="Ruang Tunggu"
          options={view.albums}
          creatable
          {...register('target')}
        />
      </label>
      <label id="moveParentLabel" className="field" hidden={!creating}>
        Simpan di
        <FolderSelect
          id="moveParent"
          root="Semua album"
          options={view.parents}
          {...register('parent')}
        />
      </label>
      <label id="moveAlbumNewLabel" className="field" hidden={!creating}>
        Nama album
        <input
          id="moveAlbumNewName"
          maxLength={90}
          {...register('name', {
            validate: (_, all) => moveNameError(all) ?? true,
            onChange: (e) => e.target.setCustomValidity(''),
          })}
        />
      </label>
      <div className="dialog-actions">
        <button
          type="button"
          className="btn outlined"
          onClick={() => closeDialog('moveAlbumDialog')}
        >
          Batal
        </button>
        <button className="btn green" id="moveAlbumConfirm">
          Pindahkan
        </button>
      </div>
    </form>
  );
}
function MoveDialog() {
  const view = moveView.useValue();
  return (
    <dialog
      id="moveAlbumDialog"
      aria-labelledby="moveAlbumHeading"
      onClose={() => moveView.publish(null)}
    >
      <h2 id="moveAlbumHeading">Pindahkan foto</h2>
      {view && <MoveForm key={view.key} view={view} />}
    </dialog>
  );
}

function Place() {
  const place = placeView.useValue();
  if (!place) return null;
  return (
    <div
      id="photoPlace"
      className="photo-place"
      data-state={place.problem ? 'problem' : ''}
      inert={place.busy}
    >
      <p id="photoPlaceText">{place.text}</p>
      <div id="photoPlaceActions">
        {place.actions.map(({ id, name }) => (
          <button
            key={id}
            className="btn outlined"
            data-place-action={id}
            onClick={() => void placeAction(id)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
type Preview = NonNullable<ReturnType<typeof previewView.read>>;
function PreviewFields({ view }: { view: Preview }) {
  const { photo } = view;
  const { id, isDemo } = photo;
  const [name, setName] = useState(photo.name);
  const [date, setDate] = useState(photo.date);
  const rename = () => {
    if (!renamePhoto(id, name)) document.getElementById('photoName')?.focus();
  };
  return (
    <>
      <div id="photoPreviewImage">
        <PhotoArt photo={photo} />
      </div>
      <Place />
      <label className="field">
        Nama foto
        <span className="field-row">
          <input
            id="photoName"
            maxLength={255}
            value={name}
            disabled={isDemo}
            onChange={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) rename();
            }}
          />
          {!isDemo && (
            <button id="photoNameSave" className="btn outlined" onClick={rename}>
              Simpan nama
            </button>
          )}
        </span>
      </label>
      <p id="photoDateInfo">{view.dates}</p>
      <label className="field">
        Tanggal pengambilan (koreksi manual)
        <input
          type="date"
          id="photoDate"
          value={date}
          disabled={isDemo}
          onChange={(e) => setDate(e.currentTarget.value)}
        />
      </label>
      <div className="dialog-actions">
        {view.inAlbum && (
          <button
            className="btn outlined"
            id="previewCover"
            onClick={() => leavePreview(id, 'cover')}
          >
            Jadikan sampul
          </button>
        )}
        {!isDemo && (
          <>
            <button id="photoDateSave" className="btn outlined" onClick={() => dateTaken(id, date)}>
              Simpan tanggal
            </button>
            <button
              id="photoPreviewMove"
              className="btn outlined"
              onClick={() => leavePreview(id, 'move')}
            >
              Pindahkan
            </button>
          </>
        )}
        <button
          id="photoPreviewPaste"
          className="btn green"
          onClick={() => leavePreview(id, 'paste')}
        >
          Tempel ke jurnal
        </button>
        {photo.data && (
          <button
            id="photoPreviewDownload"
            className="btn outlined"
            onClick={() => downloadPhoto(id)}
          >
            Unduh foto asli
          </button>
        )}
        {!isDemo && (
          <button
            id="photoPreviewRelease"
            className="btn outlined"
            onClick={() => leavePreview(id, 'release')}
          >
            Lepaskan…
          </button>
        )}
      </div>
    </>
  );
}
function PreviewDialog() {
  const view = previewView.useValue();
  return (
    <dialog
      id="photoPreviewDialog"
      className="photo-preview-dialog"
      aria-label="Pratinjau foto"
      onClose={closePreview}
    >
      <ModalHead id="photoPreviewName" label="Tutup foto">
        {view?.photo.name}
      </ModalHead>
      {view && <PreviewFields key={view.key} view={view} />}
    </dialog>
  );
}

function UploadTarget() {
  const target = uploadTarget.useValue();
  return (
    <dialog id="uploadTargetDialog" aria-labelledby="uploadTargetHeading">
      <h2 id="uploadTargetHeading">Tambahkan foto ke</h2>
      <label className="field">
        Tujuan
        <FolderSelect
          id="uploadDestination"
          root="Ruang Tunggu"
          options={target?.albums ?? []}
          value={target?.album ?? ''}
          onChange={(e) => target && uploadTarget.publish({ ...target, album: e.target.value })}
        />
      </label>
      {!!target?.choices.length && (
        <label className="field" id="uploadStorageField">
          Simpan berkas di
          <select
            id="uploadStorage"
            value={target.storage}
            onChange={(e) => uploadTarget.publish({ ...target, storage: e.target.value })}
          >
            {target.choices.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p id="uploadStorageHint" className="dialog-hint" hidden={!target?.hint}>
        {target?.hint}
      </p>
      <button
        id="uploadFromDrive"
        className="btn outlined full"
        hidden={!target?.drive}
        onClick={() => void chooseFromDrive()}
      >
        Pilih dari Google Drive
      </button>
      <div className="dialog-actions">
        <button
          id="uploadTargetCancel"
          className="btn outlined"
          onClick={() => closeDialog('uploadTargetDialog')}
        >
          Batal
        </button>
        {target?.blocked ? (
          <button id="uploadTargetStorage" className="btn green" onClick={openStorage}>
            Buka Penyimpanan
          </button>
        ) : (
          <button id="uploadTargetConfirm" className="btn green" onClick={chooseFiles}>
            Pilih foto
          </button>
        )}
      </div>
    </dialog>
  );
}

function UploadProblems() {
  const problems = uploadProblems.useValue();
  return (
    <dialog id="uploadProblemDialog" aria-labelledby="uploadProblemHeading">
      <ModalHead id="uploadProblemHeading" label="Tutup">
        Sebagian foto belum tersimpan
      </ModalHead>
      <p id="uploadProblemMessage">{problems?.message}</p>
      <ul id="uploadProblemList" className="problem-list">
        {problems?.items.map(({ name, message }, i) => (
          <li key={i}>
            <strong>{name}</strong>
            <small>{message}</small>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button
          id="uploadProblemStorage"
          className="btn outlined"
          hidden={!problems?.storage}
          onClick={openStorage}
        >
          Buka Penyimpanan
        </button>
        <button id="uploadProblemRetry" className="btn green" onClick={retryImport}>
          Coba lagi yang gagal
        </button>
      </div>
    </dialog>
  );
}

type Releasing = NonNullable<ReturnType<typeof releaseView.read>>;
function ReleaseForm({ view }: { view: Releasing }) {
  const [choice, choose] = useState<ReleaseChoice | null>(null);
  const [agreed, agree] = useState(false);
  const risky = choice === 'trash' || (choice === 'archive' && view.used);
  const options: [ReleaseChoice, string, string, boolean][] = [
    [
      'album',
      'Keluarkan dari album',
      'Foto kembali ke Ruang Tunggu. Jurnal dan berkasnya tidak berubah.',
      view.inAlbum,
    ],
    ['archive', 'Lepaskan dari arsip', view.archiveNote, true],
    ['trash', 'Lepaskan dan pindahkan berkas ke sampah', view.trashNote, view.canTrash],
  ];
  return (
    <div inert={view.busy}>
      <p id="releaseSummary">{view.name}</p>
      <div id="releaseUsage">
        {view.usage.length ? (
          <>
            <p>Foto ini dipakai di:</p>
            <ul>
              {view.usage.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </>
        ) : (
          <p>Foto ini tidak dipakai di jurnal, sampul, atau Linimasa.</p>
        )}
      </div>
      <fieldset id="releaseChoices" className="choice-list">
        <legend>Yang ingin dilakukan</legend>
        {options
          .filter(([, , , available]) => available)
          .map(([id, title, note]) => (
            <label key={id}>
              <input
                type="radio"
                name="release"
                value={id}
                checked={choice === id}
                onChange={() => {
                  choose(id);
                  agree(false);
                }}
              />
              <span>
                <strong>{title}</strong>
                <small>{note}</small>
              </span>
            </label>
          ))}
      </fieldset>
      {risky && (
        <label id="releaseConfirmLabel" className="field checkbox-field">
          <input
            id="releaseConfirm"
            type="checkbox"
            checked={agreed}
            onChange={(e) => agree(e.currentTarget.checked)}
          />
          <span id="releaseConfirmText">
            {choice === 'trash'
              ? 'Saya mengerti berkas dipindahkan ke sampah dan riwayat Urungkan dikosongkan.'
              : 'Saya mengerti foto ini juga hilang dari halaman jurnal di atas.'}
          </span>
        </label>
      )}
      <p id="releaseMessage" role="status">
        {view.message}
      </p>
      <div className="dialog-actions">
        <button className="btn outlined" onClick={() => closeDialog('releaseDialog')}>
          Batal
        </button>
        <button
          id="releaseApply"
          className="btn green"
          disabled={!choice || (risky && !agreed) || view.done}
          onClick={() => choice && void releasePhoto(choice)}
        >
          Lanjutkan
        </button>
      </div>
    </div>
  );
}
function ReleaseDialog() {
  const view = releaseView.useValue();
  return (
    <dialog
      id="releaseDialog"
      aria-labelledby="releaseHeading"
      onCancel={(e) => {
        if (view?.busy) e.preventDefault();
      }}
    >
      <ModalHead id="releaseHeading" label="Tutup">
        Lepaskan foto
      </ModalHead>
      {view && <ReleaseForm key={view.key} view={view} />}
    </dialog>
  );
}

function PlacementDialog() {
  const view = placementView.useValue();
  const creating = view?.journalId === newJournal;
  return (
    <dialog
      id="placementDialog"
      className="placement-dialog"
      aria-labelledby="placementHeading"
      onClose={() => placementView.publish(null)}
    >
      <div className="modalhead">
        <h2 id="placementHeading">Tempel ke jurnal</h2>
        <span id="placementCount">{view && view.photos.length + ' foto'}</span>
      </div>
      <PlacementPhotos />
      <label className="field">
        Jurnal tujuan
        <Journals />
      </label>
      <label id="placementNewLabel" className="field" hidden={!creating}>
        Nama jurnal
        <input
          id="placementNewName"
          maxLength={90}
          value={view?.name ?? ''}
          onChange={(e) => adjustPlacement({ name: e.currentTarget.value })}
        />
      </label>
      <h3>Halaman tujuan</h3>
      <DestinationPages />
      <label className="field checkbox-field">
        <input
          id="placementFresh"
          type="checkbox"
          checked={!!view?.fresh}
          onChange={(e) => adjustPlacement({ fresh: e.currentTarget.checked })}
        />{' '}
        Susun di halaman baru
      </label>
      <div id="placementPlan" className="placement-plan" role="status">
        {view?.plan}
      </div>
      <Layout />
      <div className="dialog-actions">
        <button
          id="placementCancel"
          className="btn outlined"
          onClick={() => closeDialog('placementDialog')}
        >
          Batal
        </button>
        <button
          id="confirmPlacement"
          className="btn green"
          onClick={() => {
            if (creating && !view.name.trim()) document.getElementById('placementNewName')?.focus();
            else confirmPlacement();
          }}
        >
          {view?.label ?? 'Tempel'}
        </button>
      </div>
    </dialog>
  );
}

export function PhotoDialogs() {
  return (
    <>
      <MoveDialog />
      <PreviewDialog />
      <UploadTarget />
      <UploadProblems />
      <ReleaseDialog />
      <PlacementDialog />
    </>
  );
}
