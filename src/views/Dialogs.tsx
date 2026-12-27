import { closeDialog, showDialog } from '../app/dialogs.ts';
import { go, Navigation } from '../app/navigation.tsx';
import { accountMenu, backupLocation, currentView, journalInfo } from '../app/signal.ts';
import { openSimulation } from '../cloud/simulation.js';
import { copyDemo } from '../editor/actions.ts';
import { FontDialog } from '../fonts/FontList.tsx';
import { duplicateSpread, printJournal, toggleCover } from '../journal/commands.ts';
import { PhotoDialogs } from '../photos/PhotoDialogs.tsx';
import { ModalHead } from '../shared/Modal.tsx';
import {
  accountMode,
  backupView,
  cancelBackup,
  confirmRestore,
  downloadPartial,
  restoreView,
  startBackup,
} from '../storage/backup.ts';
import { toggleLibrary } from '../ui/drawers.ts';

function NavigationDialog() {
  const isJournal = currentView.useValue() === 'journal';
  const account = accountMenu.useValue();
  return (
    <dialog id="navigationDialog" aria-label="Menu navigasi">
      <ModalHead label="Tutup menu">JEJAK</ModalHead>
      <div className="nav-dialog-list">
        <Navigation mobile />
        <button
          className="btn outlined"
          id="menuLibrary"
          onClick={() => {
            closeDialog('navigationDialog');
            if (!isJournal) go('journal');
            toggleLibrary();
          }}
        >
          Daftar jurnal & halaman
        </button>
        <button
          className="btn outlined"
          id="menuBackup"
          onClick={() => {
            closeDialog('navigationDialog');
            showDialog('backupDialog');
          }}
        >
          Cadangan
        </button>
        <button
          className="btn outlined"
          id="menuProfile"
          hidden={!account}
          onClick={() => account?.profile()}
        >
          Akun saya
        </button>
        <button
          className="btn outlined"
          id="menuStorage"
          onClick={() => (account ? account.storage() : openSimulation())}
        >
          {accountMode() ? 'Penyimpanan' : 'Penyimpanan (simulasi)'}
        </button>
      </div>
    </dialog>
  );
}

function OptionsDialog() {
  const isJournal = currentView.useValue() === 'journal';
  const { cover, demo } = journalInfo.useValue();
  const item = (id: string, label: string, run: () => void, hidden = !isJournal) => (
    <button
      id={id}
      hidden={hidden}
      className="btn outlined"
      onClick={() => {
        closeDialog('optionsDialog');
        run();
      }}
    >
      {label}
    </button>
  );
  return (
    <dialog id="optionsDialog" aria-label="Opsi">
      <ModalHead label="Tutup opsi">Opsi</ModalHead>
      <div className="nav-dialog-list">
        {item('coverView', cover ? 'Buka buku' : 'Lihat sampul', toggleCover)}
        {item('print', 'Cetak halaman', () => void printJournal())}
        {item('duplicateSpread', 'Duplikat 2 halaman', duplicateSpread)}
        {item('menuCopyDemo', 'Salin sebagai jurnal saya', copyDemo, !isJournal || !demo)}
        {item('optionsBackup', 'Cadangan', () => showDialog('backupDialog'), false)}
      </div>
    </dialog>
  );
}

function BackupDialog() {
  const { progress, problems, running, incomplete } = backupView.useValue();
  return (
    <dialog id="backupDialog" aria-labelledby="backupHeading" onClose={cancelBackup}>
      <ModalHead id="backupHeading" label="Tutup cadangan">
        Cadangan
      </ModalHead>
      <p id="backupLocation">{backupLocation.useValue()}</p>
      <p>
        Cadangan juga memuat riwayat lokasi bila kamu mencatat kunjungan di Linimasa. Simpan
        berkasnya di tempat pribadi.
      </p>
      {!accountMode() && (
        <button id="storageButton" className="text-button" onClick={openSimulation}>
          Penyimpanan (simulasi)
        </button>
      )}
      <p id="backupProgress" role="status">
        {progress}
      </p>
      <ul id="backupProblems" className="problem-list" hidden={!problems.length}>
        {problems.map((name, i) => (
          <li key={i}>{name}</li>
        ))}
      </ul>
      <div id="backupIncomplete" className="dialog-actions" hidden={!incomplete}>
        <button id="backupRetry" className="btn green" onClick={startBackup}>
          Baca ulang gambar
        </button>
        <button id="backupPartial" className="btn outlined" onClick={downloadPartial}>
          Unduh yang tidak lengkap
        </button>
      </div>
      <div className="dialog-actions">
        <button id="backupCancel" className="btn outlined" hidden={!running} onClick={cancelBackup}>
          Hentikan
        </button>
        {!accountMode() && (
          <button
            id="backupRestore"
            className="btn outlined"
            onClick={() => {
              closeDialog('backupDialog');
              document.getElementById('restore')?.click();
            }}
          >
            Pulihkan cadangan
          </button>
        )}
        <button id="backupDownload" className="btn green" disabled={running} onClick={startBackup}>
          Unduh cadangan
        </button>
      </div>
    </dialog>
  );
}

function RestoreDialog() {
  const view = restoreView.useValue();
  return (
    <dialog
      id="restoreDialog"
      aria-labelledby="restoreHeading"
      onClose={() => restoreView.publish(null)}
    >
      <h2 id="restoreHeading">Pulihkan cadangan?</h2>
      <p id="restoreSummary">{view?.summary}</p>
      <p id="restoreMissing" className="dialog-warning" hidden={!view?.missing}>
        {view &&
          'Cadangan ini tidak lengkap. ' +
            view.missing +
            ' gambar tidak terbaca saat diunduh dan memakai versi kecil atau kosong.'}
      </p>
      <p>
        Arsip saat ini akan diganti. Unduh arsip saat ini terlebih dahulu jika ingin menyimpannya.
      </p>
      <button id="restoreCurrentDownload" className="btn outlined full" onClick={startBackup}>
        Unduh arsip saat ini
      </button>
      <div className="dialog-actions">
        <button className="btn outlined" onClick={() => closeDialog('restoreDialog')}>
          Batal
        </button>
        <button id="restoreConfirm" className="btn green" onClick={confirmRestore}>
          Ganti dengan cadangan
        </button>
      </div>
    </dialog>
  );
}

export function Dialogs() {
  return (
    <>
      <NavigationDialog />
      <OptionsDialog />
      <PhotoDialogs />
      <FontDialog />
      <BackupDialog />
      <RestoreDialog />
    </>
  );
}
