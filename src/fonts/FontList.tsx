import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { closeDialog } from '../app/dialogs.ts';
import { ModalHead } from '../shared/Modal.tsx';
import { fontFamilies } from './catalog.js';
import {
  closeFontPicker,
  fontPicker,
  nativeFonts,
  pickFont,
  searchFonts,
  type FontRequest,
} from './picker.ts';

function FontChoices({ request }: { request: FontRequest }) {
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [moved, move] = useState<number | null>(null);
  // Contoh huruf dimuat hanya untuk baris yang terlihat.
  const [seen, see] = useState<ReadonlySet<string>>(new Set());
  const groups = searchFonts(query);
  const ids = groups.flatMap(({ rows }) => rows.map(([id]) => id));
  const active = moved ?? Math.max(0, ids.indexOf(request.selected));

  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => (entry.target as HTMLElement).dataset.fontId!);
        if (shown.length) see((old) => new Set([...old, ...shown]));
      },
      { root, rootMargin: '44px' },
    );
    for (const row of root.querySelectorAll('[data-font-id]')) observer.observe(row);
    return () => observer.disconnect();
  }, [query]);
  useEffect(() => {
    if (moved !== null)
      document.getElementById('font-option-' + moved)?.scrollIntoView({ block: 'nearest' });
  }, [moved]);

  function onKeyDown(event: KeyboardEvent) {
    const steps: Record<string, number> = {
      ArrowDown: active + 1,
      ArrowUp: active - 1,
      Home: 0,
      End: ids.length - 1,
    };
    if (event.key in steps) move(Math.max(0, Math.min(ids.length - 1, steps[event.key])));
    else if (event.key === 'Enter' && ids.length) pickFont(ids[active]);
    else if (event.key === 'Escape') closeDialog('fontDialog');
    else return;
    event.preventDefault();
  }

  let index = 0;
  return (
    <>
      <input
        type="search"
        id="fontSearch"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="fontList"
        aria-expanded="true"
        aria-label="Cari font"
        aria-activedescendant={ids.length ? 'font-option-' + active : undefined}
        placeholder="Cari font atau gaya"
        value={query}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
          move(null);
        }}
        onKeyDown={onKeyDown}
      />
      <div id="fontList" role="listbox" aria-label="Daftar font" ref={list}>
        {groups.map(({ group, rows }) => (
          <div key={group} className="font-group" role="group" aria-label={group}>
            <div className="font-group-label">{group}</div>
            {rows.map(([id, label]) => {
              const i = index++;
              return (
                <div
                  key={id}
                  role="option"
                  id={'font-option-' + i}
                  className={'font-row' + (i === active ? ' highlight' : '')}
                  data-font-id={id}
                  aria-selected={id === request.selected}
                  onClick={() => pickFont(id)}
                >
                  <span>{label}</span>
                  <span
                    className="font-sample"
                    style={seen.has(id) ? { fontFamily: fontFamilies[id] } : undefined}
                  >
                    {request.sample}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
        {!groups.length && <p className="empty-note">Font tidak ditemukan.</p>}
      </div>
    </>
  );
}
export function FontDialog() {
  const request = fontPicker.useValue();
  return (
    <dialog
      id="fontDialog"
      className="font-dialog"
      aria-labelledby="fontHeading"
      onClose={closeFontPicker}
    >
      <ModalHead id="fontHeading" label="Tutup pemilih font">
        Pilih jenis huruf
      </ModalHead>
      {request && <FontChoices key={request.key} request={request} />}
      <button id="fontNative" className="text-button" onClick={nativeFonts}>
        Gunakan pemilih standar
      </button>
    </dialog>
  );
}
