import { useEffect, useState, useSyncExternalStore } from 'react';
import { showDialog } from '../app/dialogs.ts';
import { go, Navigation } from '../app/navigation.tsx';
import { accountMenu, currentView } from '../app/signal.ts';
import { cancelImport, importView, retryImport } from '../photos/import.ts';
import { hasChanges, observeStatus, readStatus, retrySave } from '../storage/archive.js';
import { startBackup } from '../storage/backup.ts';
import { openReader } from '../reader/controls.ts';
function ImportProgress() {
  const { running, text, cancellable, stopping, failed } = importView.useValue();
  return (
    <>
      <div id="importProgress" className="import-progress" hidden={!running}>
        <span id="importStatus" role="status">
          {text}
        </span>
        <button
          id="importCancel"
          className="btn outlined"
          hidden={!cancellable}
          disabled={stopping}
          onClick={cancelImport}
        >
          Batalkan
        </button>
      </div>
      <button
        id="retryImport"
        className="btn outlined retry-import"
        hidden={!failed}
        onClick={retryImport}
      >
        Coba lagi {failed} foto gagal
      </button>
    </>
  );
}

export function Header() {
  const account = accountMenu.useValue();
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!hasChanges() && !importView.read().running) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const saved = useSyncExternalStore(observeStatus, readStatus);
  const [retrying, setRetrying] = useState(false);
  const view = currentView.useValue();
  return (
    <>
      <header className="topbar">
        <svg width="0" height="0" aria-hidden="true" className="journal-icons">
          <symbol
            id="iconRead"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          >
            <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Z" />
            <path d="M12 6v14" />
          </symbol>
          <symbol id="iconMore" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </symbol>
        </svg>
        <button
          className="header-menu icon-btn"
          id="navMenu"
          onClick={() => showDialog('navigationDialog')}
          aria-label="Buka menu navigasi"
        >
          ☰
        </button>
        <a
          className="brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            go('journal');
          }}
          data-view="journal"
        >
          jejak<span>.</span>
          <small>life archive</small>
        </a>
        <nav className="topnav" aria-label="Navigasi">
          <Navigation />
        </nav>
        <div className="top-actions">
          <span
            id="saveStatus"
            data-state={saved.state}
            className="save-status"
            role="status"
            aria-live="polite"
          >
            {saved.label}
          </span>
          <button className="btn ghost" id="backup" onClick={() => showDialog('backupDialog')}>
            Cadangan
          </button>
          <button
            className="btn ghost"
            id="profileButton"
            hidden={!account}
            onClick={() => account?.profile()}
          >
            Akun
          </button>
          <button
            className="btn cream header-read journal-action"
            id="headerRead"
            hidden={view !== 'journal'}
            onClick={openReader}
            aria-label="Baca"
          >
            <svg aria-hidden="true">
              <use href="#iconRead" />
            </svg>
          </button>
          <button
            className="header-menu icon-btn journal-action"
            id="siteOptions"
            onClick={() => showDialog('optionsDialog')}
            aria-label="Lainnya"
            aria-haspopup="dialog"
          >
            <svg aria-hidden="true">
              <use href="#iconMore" />
            </svg>
          </button>
        </div>
      </header>
      <section id="saveWarning" className="save-warning" role="alert" hidden={!saved.warning}>
        <strong id="saveMessage">{saved.warning}</strong>
        <div>
          <button
            id="retrySave"
            hidden={saved.conflict}
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              try {
                await retrySave();
              } finally {
                setRetrying(false);
              }
            }}
            className="btn outlined"
          >
            Coba lagi
          </button>
          <button id="warningDownload" className="btn green" onClick={startBackup}>
            Unduh cadangan
          </button>
        </div>
      </section>
      <ImportProgress />
    </>
  );
}
