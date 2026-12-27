import {
  useDrawers,
  closeLibrary,
  openLibrary,
  openInspector,
  closeInspector,
  toggleHeight,
  hideDrawers,
} from '../ui/drawers.ts';
import { Inspector } from '../editor/InspectorView.tsx';
import { JournalList, SpreadList } from '../journal/SidebarView.tsx';
import { useEffect } from 'react';
import { showDialog } from '../app/dialogs.ts';
import { copyDemo } from '../editor/actions.ts';
import { editorClick } from '../editor/commands.ts';
import { editorKey } from '../editor/keyboard.ts';
import { Book } from '../editor/Pages.tsx';
import { bookLayout } from '../editor/views.ts';
import { openStickerStudio } from '../stickers/studio.ts';
import { Reading } from '../reader/Reading.tsx';
import { Toolbar, CanvasStatus } from '../editor/ContextBar.tsx';
import { currentView, journalInfo, pagerInfo } from '../app/signal.ts';
import { makeJournal, addSpread, renameJournal, setZoom } from '../journal/commands.ts';
import { undo, redo } from '../model/history.ts';
import { navigatePage } from '../journal/navigation.ts';
import { openReader } from '../reader/controls.ts';

function Pager() {
  const { first, last, label } = pagerInfo.useValue();
  return (
    <div className="spread-pager">
      <button
        className="icon-btn"
        id="prevSpread"
        disabled={first}
        onClick={() => navigatePage(-1)}
        aria-label="Halaman sebelumnya"
      >
        ‹
      </button>
      <span id="pageIndicator">{label}</span>
      <button
        className="icon-btn"
        id="nextSpread"
        disabled={last}
        onClick={() => navigatePage(1)}
        aria-label="Halaman berikutnya"
      >
        ›
      </button>
    </div>
  );
}
export function Journal() {
  const { compact, library, inspector, expanded, backdrop } = useDrawers();
  const info = journalInfo.useValue();
  const zoom = bookLayout.useValue((layout) => layout.zoom);
  useEffect(() => {
    document.addEventListener('keydown', editorKey);
    return () => document.removeEventListener('keydown', editorKey);
  }, []);
  return (
    <>
      <div id="drawerBackdrop" hidden={!backdrop} onClick={hideDrawers} />
      <div
        id="journalView"
        className={currentView.useValue() === 'journal' ? 'studio' : 'studio hidden'}
      >
        <div id="readerScenery" className="reader-scenery" aria-hidden="true"></div>
        <aside className="library">
          <div className="drawer-head">
            <strong>Jurnal & halaman</strong>
            <button
              className="icon-btn"
              id="closeLibrary"
              onClick={closeLibrary}
              aria-label="Tutup daftar jurnal"
            >
              ×
            </button>
          </div>
          <div className="sidebar-heading">
            <span>JURNAL SAYA</span>
            <button
              className="icon-btn"
              id="newJournal"
              onClick={makeJournal}
              title="Buat jurnal"
              aria-label="Buat jurnal baru"
            >
              +
            </button>
          </div>
          <JournalList />
          <div className="side-divider"></div>
          <div className="sidebar-heading">
            <span>HALAMAN</span>
            <button
              className="icon-btn"
              id="newSpread"
              onClick={addSpread}
              aria-label="Tambah 2 halaman"
            >
              +
            </button>
          </div>
          <SpreadList />
          <button id="addSpread" onClick={addSpread} className="outlined full">
            + Tambah 2 halaman
          </button>
          <div className="sidebar-bottom">
            <button id="newBlank" onClick={makeJournal} className="text-button">
              Buat jurnal kosong
            </button>
          </div>
        </aside>
        <main className="workspace">
          <div className="workspace-title">
            <div className="journal-heading">
              <button
                className="icon-btn panel-toggle"
                id="toggleLibrary"
                onClick={openLibrary}
                aria-label="Daftar jurnal dan halaman"
                aria-expanded={library}
              >
                ▤
              </button>
              <div className="journal-title-text">
                <div className="breadcrumb">
                  JURNAL PRIBADI <span> / </span>{' '}
                  <span id="journalSubtitle">{info.demo ? 'JURNAL CONTOH' : 'KOLEKSI SAYA'}</span>
                </div>
                <h1 id="journalTitle" title={info.name}>
                  {info.name}
                </h1>
                <button
                  type="button"
                  className="icon-btn"
                  id="renameJournal"
                  onClick={renameJournal}
                  aria-label="Ubah nama jurnal"
                  aria-haspopup="dialog"
                  title="Ubah nama jurnal"
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 16 16.5 3.5a2.83 2.83 0 0 1 4 4L8 20l-5 1 1-5Z" />
                    <path d="m14 6 4 4" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="view-actions">
              <button
                id="journalOptions"
                onClick={() => showDialog('optionsDialog')}
                className="btn outlined journal-action"
                aria-label="Lainnya"
                aria-haspopup="dialog"
              >
                <svg aria-hidden="true">
                  <use href="#iconMore" />
                </svg>
              </button>
              <button
                id="copyDemo"
                hidden={!info.demo}
                className="btn outlined"
                data-action="copyDemo"
                onClick={copyDemo}
              >
                Salin sebagai jurnal saya
              </button>
              <button
                id="reader"
                onClick={openReader}
                className="btn green journal-action"
                aria-label="Baca"
              >
                <svg aria-hidden="true">
                  <use href="#iconRead" />
                </svg>
              </button>
              <button
                id="toggleInspector"
                onClick={openInspector}
                className="icon-btn panel-toggle"
                aria-label="Buka panel edit"
                aria-expanded={inspector}
              >
                ▥
              </button>
            </div>
            {compact && <Pager />}
          </div>
          <div className="canvas-toolbar">
            <div className="canvas-tools" onClick={editorClick}>
              <button data-add="text" className="tool">
                Aa <span>Teks</span>
              </button>
              <button data-add="photo" className="tool">
                ▧ <span>Foto</span>
              </button>
              <button data-add="shape" className="tool">
                ▱ <span>Bentuk</span>
              </button>
              <button id="openSticker" className="tool" onClick={openStickerStudio}>
                ✂ <span>Buat stiker</span>
              </button>
              <button data-add="tape" className="tool">
                ▰ <span>Tape</span>
              </button>
            </div>
          </div>
          <Toolbar />
          <div className="book-area" id="bookArea">
            <Book />
          </div>
          <Reading active={info.reading} />
          <div className="book-footer">
            <CanvasStatus />
            <div className="small-actions">
              <button
                className="mini-btn"
                id="undo"
                onClick={undo}
                disabled={!info.undo}
                aria-label="Urungkan"
                title="Urungkan (Ctrl+Z)"
              >
                ↶
              </button>
              <button
                className="mini-btn"
                id="redo"
                onClick={redo}
                disabled={!info.redo}
                aria-label="Ulangi perubahan"
                title="Ulangi (Ctrl+Shift+Z)"
              >
                ↷
              </button>
              <label className="zoom-field">
                Zoom
                <select
                  id="zoom"
                  aria-label="Zoom kanvas"
                  value={zoom}
                  onChange={(e) => setZoom(e.currentTarget.value)}
                >
                  <option value="fit">Pas di layar</option>
                  <option value="75">75%</option>
                  <option value="100">100%</option>
                  <option value="125">125%</option>
                  <option value="150">150%</option>
                </select>
              </label>
            </div>
            {!compact && <Pager />}
          </div>
          <div className="keyboard-hint">
            Shift + klik untuk memilih beberapa objek · Ctrl/⌘ + Z untuk urungkan · Tombol panah
            untuk geser
          </div>
        </main>
        <aside className="inspector">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">STUDIO</div>
              <h2>Desain jurnal</h2>
            </div>
            <div className="panel-window-actions">
              <button
                id="expandInspector"
                className="icon-btn"
                onClick={toggleHeight}
                aria-label={expanded ? 'Perkecil panel' : 'Perluas panel'}
                aria-expanded={expanded}
              >
                {expanded ? '\u2304' : '\u2303'}
              </button>
              <button
                id="closeInspector"
                onClick={closeInspector}
                className="icon-btn"
                aria-label="Tutup panel editor"
              >
                ×
              </button>
            </div>
          </div>
          <Inspector />
        </aside>
      </div>
    </>
  );
}
