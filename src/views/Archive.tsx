import { retryPaging } from '../account/paging.ts';
import { editFolder, folderMenu } from '../albums/editor.ts';
import { FolderCards, FolderPath, MiniCover } from '../albums/FolderCards.tsx';
import { currentView } from '../app/signal.ts';
import { undo } from '../model/history.ts';
import { gallery, session } from '../model/session.ts';
import {
  archiveView,
  cancelSelection,
  filterArchive,
  selectAll,
  toggleMulti,
} from '../photos/archive.ts';
import { Gallery } from '../photos/Gallery.tsx';
import {
  cancelPicker,
  importPhotos,
  openUploadDestination,
  setFilePicker,
} from '../photos/import.ts';
import { openMove } from '../photos/move.ts';
import { openPlacement } from '../photos/placement.ts';
import { mediaService } from '../photos/source.ts';
import { accountMode, openRestore } from '../storage/backup.ts';
import { leaveMonths } from '../timeline/events.ts';
import { timelineView } from '../timeline/views.ts';

const chosen = () => [...gallery.archiveSelected];

function Loading() {
  const { complete, failed, loaded, total } = archiveView.useValue();
  return (
    <div id="archiveLoading" className="archive-loading" hidden={complete}>
      <span id="archiveLoadingText" role="status">
        {failed
          ? 'Sebagian daftar foto belum termuat. Foto yang tampil tetap dapat dipakai.'
          : 'Memuat daftar foto ' + loaded + ' dari ' + total + '…'}
      </span>
      <button
        id="archiveLoadRetry"
        className="btn outlined"
        hidden={!failed}
        onClick={() => retryPaging()}
      >
        Muat lagi
      </button>
    </div>
  );
}

function SelectionActions() {
  const { multi, selected, canUndo, canMove, complete } = archiveView.useValue();
  const none = !selected;
  return (
    <>
      <div id="archiveActions" className="archive-actions" hidden={!multi}>
        <div>
          <strong id="archiveSelectedCount">{selected} dipilih</strong>
          {/* Pilihan semua hasil baru benar sesudah daftar lengkap. */}
          <button id="archiveAll" className="btn outlined" disabled={!complete} onClick={selectAll}>
            Pilih semua hasil
          </button>
          <button id="archiveCancel" className="btn outlined" onClick={cancelSelection}>
            Batal
          </button>
        </div>
        <div>
          <button
            id="archiveMove"
            className="btn outlined"
            disabled={none}
            onClick={() => openMove(chosen())}
          >
            Pindahkan ke album
          </button>
          <button
            id="archiveNewAlbum"
            className="btn outlined"
            disabled={none}
            onClick={() => openMove(chosen(), true)}
          >
            Buat album
          </button>
          <button
            id="archivePaste"
            className="btn green"
            disabled={none}
            onClick={() => openPlacement(chosen())}
          >
            Tempel ke jurnal
          </button>
          <button
            id="archiveCloud"
            className="btn outlined"
            hidden={!canMove}
            disabled={none}
            onClick={() =>
              mediaService()?.openStorage({ view: 'move', photos: chosen().slice(0, 500) })
            }
          >
            Pindahkan ke JEJAK Cloud
          </button>
          <button id="archiveUndo" className="btn outlined" disabled={!canUndo} onClick={undo}>
            Urungkan
          </button>
        </div>
      </div>
      <button
        id="archiveUndoSingle"
        className="btn outlined archive-undo"
        hidden={multi || !canUndo}
        onClick={undo}
      >
        Urungkan
      </button>
    </>
  );
}

function FileInputs() {
  return (
    <>
      <input
        type="file"
        id="upload"
        accept={accountMode() ? 'image/jpeg,image/png,image/webp' : 'image/*'}
        multiple
        hidden
        ref={(el) => {
          setFilePicker(el);
          // React belum menyediakan onCancel untuk input berkas.
          el?.addEventListener('cancel', cancelPicker);
          return () => {
            el?.removeEventListener('cancel', cancelPicker);
            setFilePicker(null);
          };
        }}
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          void importPhotos(files);
        }}
      />
      <input
        type="file"
        id="restore"
        accept=".json,application/json"
        hidden
        disabled={accountMode()}
        onChange={(e) => {
          const [file] = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          if (file) void openRestore(file);
        }}
      />
    </>
  );
}

export function Archive() {
  const view = currentView.useValue();
  const { months } = timelineView.useValue();
  const hidden = view === 'journal' || (view === 'timeline' && !months);
  const v = archiveView.useValue();
  return (
    <>
      <main
        id="archiveView"
        className={'archive' + (hidden ? ' hidden' : '') + (v.albums ? ' is-albums' : '')}
      >
        <button
          id="timelineBack"
          className="btn outlined"
          type="button"
          hidden={!months}
          onClick={leaveMonths}
        >
          ← Kembali ke bumi
        </button>
        <FolderPath />
        <div className="archive-top">
          <div className="folder-intro">
            <MiniCover />
            <div>
              <div className="eyebrow">LIFE ARCHIVE</div>
              <h1 id="archiveTitle" tabIndex={-1}>
                {v.title}
              </h1>
              <p id="archiveSub">{v.subtitle}</p>
            </div>
          </div>
          <div className="folder-actions">
            <button
              id="folderManage"
              className="btn outlined"
              aria-label="Kelola album"
              hidden={!v.manage}
              onClick={() => folderMenu(session.albumView)}
            >
              ⋯
            </button>
            <button
              id="createAlbum"
              className={
                'btn ' +
                (v.nested || !v.albums ? 'outlined' : 'green') +
                (v.albums ? '' : ' hidden')
              }
              onClick={() => editFolder(null, session.albumView || '')}
            >
              {v.create}
            </button>
            <button
              id="uploadAlbum"
              className="btn green"
              hidden={!v.canUpload}
              onClick={() => openUploadDestination(session.albumView)}
            >
              {v.upload}
            </button>
          </div>
        </div>
        <div id="folderTools" hidden={!v.tools}>
          <input
            id="folderSearch"
            type="search"
            aria-label="Cari album dan subalbum"
            placeholder="Cari album"
            value={v.folderSearch}
            onChange={(e) => filterArchive({ folderSearch: e.currentTarget.value })}
          />
          <select
            aria-label="Urutkan album"
            id="folderSort"
            value={v.folderSort}
            onChange={(e) => filterArchive({ folderSort: e.currentTarget.value })}
          >
            <option value="default">Urutan awal</option>
            <option value="name">Nama A–Z</option>
          </select>
        </div>
        <FolderCards />
        <h2 id="herePhotos" hidden={!v.here}>
          Foto di album ini
        </h2>
        <div id="archiveControls" className="archive-controls" hidden={!v.controls}>
          <input
            id="archiveSearch"
            type="search"
            aria-label="Cari nama foto"
            placeholder="Cari nama foto"
            value={v.search}
            onChange={(e) => filterArchive({ archiveSearch: e.currentTarget.value })}
          />
          <select
            id="archiveSort"
            aria-label="Urutkan foto"
            value={v.sort}
            onChange={(e) => filterArchive({ archiveSort: e.currentTarget.value })}
          >
            <option value="new">Terbaru</option>
            <option value="old">Terlama</option>
            <option value="name">Nama A–Z</option>
          </select>
          <button
            id="archiveMulti"
            className={'btn outlined' + (v.multi ? ' active' : '')}
            aria-pressed={v.multi}
            onClick={toggleMulti}
          >
            {v.multi ? 'Mode pilih aktif' : 'Pilih banyak'}
          </button>
        </div>
        <Loading />
        <Gallery />
        <SelectionActions />
      </main>
      <FileInputs />
    </>
  );
}
