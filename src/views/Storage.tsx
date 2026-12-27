import { useEffect } from 'react';
import { chooseScenario } from '../cloud/simulation.js';
import { closeStorage, resumeStorage, runStorage, storageUi } from '../cloud/panel.ts';
import { StorageContent } from '../cloud/StorageContent.tsx';
import { accountMode } from '../storage/backup.ts';

const scenarios = [
  ['baru', 'Akun baru'],
  ['drive', 'Google Drive terhubung'],
  ['campuran', 'Plus aktif, foto di dua tempat'],
  ['terputus', 'Google Drive terputus'],
  ['penuh', 'Kuota Cloud hampir penuh'],
  ['berakhir', 'Paket berakhir'],
];
const tabs = [
  ['overview', 'Tempat'],
  ['plan', 'Paket'],
  ['move', 'Pindahkan'],
  ['files', 'Berkas'],
];
export function Storage() {
  const { view, message, link, banner, busy } = storageUi.useValue();
  useEffect(() => {
    window.addEventListener('focus', resumeStorage);
    return () => window.removeEventListener('focus', resumeStorage);
  }, []);
  return (
    <dialog
      id="storageDialog"
      className="folder-dialog storage-dialog"
      aria-labelledby="storageTitle"
      aria-busy={busy || undefined}
      onClose={closeStorage}
    >
      <div className="modalhead">
        <h2 id="storageTitle">Penyimpanan</h2>
        <form method="dialog">
          <button className="icon-btn" aria-label="Tutup penyimpanan">
            ×
          </button>
        </form>
      </div>
      <p id="storageBanner" className="storage-banner" hidden={!banner}>
        {banner}
      </p>
      {!accountMode() && (
        <label id="storageScenarioField" className="field">
          Contoh keadaan
          <select id="storageScenario" onChange={(e) => chooseScenario(e.currentTarget.value)}>
            {scenarios.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <nav id="storageTabs" className="storage-tabs" aria-label="Bagian penyimpanan">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-act="view"
            data-value={id}
            aria-current={id === view ? 'page' : 'false'}
            onClick={() => runStorage('view', id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <p className="storage-message">
        <span id="storageMessage" role="status">
          {message}
        </span>
        <a
          id="storageLink"
          href={link || undefined}
          target="_blank"
          rel="noopener noreferrer"
          hidden={!link}
        >
          Buka jendelanya
        </a>
      </p>
      <StorageContent />
    </dialog>
  );
}
