import { type ReactNode } from 'react';
import { FontSelect } from '../fonts/FontSelect.tsx';
import { commitOn } from '../shared/commit.ts';
import { commitField, editorClick, setFont } from './commands.ts';
import { toolbar } from './views.ts';
const commit = commitOn(commitField);
function Action({
  action,
  title,
  children,
  active = false,
}: {
  action: string;
  title: string;
  children: ReactNode;
  active?: boolean;
}) {
  return (
    <button
      className={'mini-btn ' + (active ? 'active' : '')}
      data-action={action}
      title={title}
      aria-label={title}
    >
      {children}
    </button>
  );
}
export function Toolbar() {
  const { items, label, multi, canPaste, undo, redo } = toolbar.useValue();
  const it = items.length === 1 ? items[0] : null;
  return (
    <div
      className="context-toolbar"
      id="contextToolbar"
      aria-label="Toolbar pengeditan"
      ref={commit}
      onClick={editorClick}
    >
      {!items.length ? (
        <div className="context-additions">
          <button className="tool" data-add="text">
            Aa <span>Teks</span>
          </button>
          <button className="tool" data-add="photo">
            &#9639; <span>Foto</span>
          </button>
          <button className="tool" data-action="openShapes">
            &#9649; <span>Bentuk</span>
          </button>
          <button className="tool" data-action="stickerStudio">
            &#9986; <span>Stiker</span>
          </button>
          <button className="tool" data-add="tape">
            &#9648; <span>Selotip</span>
          </button>
          <Action action="toggleMulti" title="Pilih beberapa objek" active={multi}>
            Pilih banyak
          </Action>
          {canPaste && (
            <Action action="paste" title="Tempel objek yang disalin">
              Tempel
            </Action>
          )}
          <Action action="openStudio" title="Buka panel studio">
            Studio
          </Action>
        </div>
      ) : (
        <>
          <span className="context-label">
            {items.length > 1 ? items.length + ' objek' : label.slice(0, 24)}
          </span>
          {it?.type === 'text' && !it.locked && (
            <>
              <FontSelect mode="toolbar" value={it.font} sample={it.text} onPick={setFont} />
              <input
                type="number"
                className="text-size-mini"
                data-number="size"
                min="2"
                max="30"
                step=".5"
                key={it.id + ':size:' + it.size}
                defaultValue={it.size || 7}
                aria-label="Ukuran huruf"
              />
              <Action action="bold" title="Tebal" active={it.bold}>
                B
              </Action>
              <Action action="italic" title="Miring" active={it.italic}>
                <i>I</i>
              </Action>
              <Action action="underline" title="Garis bawah" active={it.underline}>
                <u>U</u>
              </Action>
              <input
                className="context-color"
                type="color"
                data-field="color"
                key={it.id + ':color:' + it.color}
                defaultValue={it.color || '#514b40'}
                aria-label="Warna teks"
              />
            </>
          )}
          {it?.type === 'photo' && !it.locked && (
            <>
              <Action action="replacePhoto" title="Ganti">
                Ganti
              </Action>
              <Action action="cropPhoto" title="Potong">
                Potong
              </Action>
              <Action action="framePhoto" title="Bingkai">
                Bingkai
              </Action>
            </>
          )}
          {items.length > 1 && items.some((x) => !x.locked) && (
            <>
              <Action action="group" title="Grup">
                Grup
              </Action>
              <Action action="openAlignment" title="Perataan">
                Perataan
              </Action>
            </>
          )}
          {items.some((x) => x.group) && (
            <Action action="ungroup" title="Lepas grup">
              Pisah
            </Action>
          )}
          <Action action="openEdit" title="Buka pengaturan objek">
            Edit
          </Action>
          <Action action="openObjectOptions" title="Pengaturan lanjutan">
            Lainnya
          </Action>
        </>
      )}
      <div className="toolbar-history">
        <button
          className="mini-btn"
          data-action="toolbarUndo"
          aria-label="Urungkan"
          disabled={!undo}
        >
          &#8630;
        </button>
        <button
          className="mini-btn"
          data-action="toolbarRedo"
          aria-label="Ulangi perubahan"
          disabled={!redo}
        >
          &#8631;
        </button>
      </div>
    </div>
  );
}
export function CanvasStatus() {
  const { page, items } = toolbar.useValue();
  return (
    <div className="canvas-status" id="canvasStatus">
      {items.length ? items.length + ' objek · Halaman ' + page : 'Halaman ' + page + ' aktif'}
    </div>
  );
}
