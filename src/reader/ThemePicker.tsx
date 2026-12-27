import { useEffect, useRef } from 'react';
import { readerThemes } from './theme-assets.js';
import { chooseTheme, themeMenu, themeSelection } from './themes.js';
export function ThemePicker() {
  const picker = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = themeMenu.useValue();
  const current = themeSelection.useValue();
  useEffect(() => {
    if (!open) return;
    function outside(event: MouseEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target))
        themeMenu.publish(false);
    }
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, [open]);
  return (
    <div
      id="readerThemePicker"
      className="reader-theme"
      ref={picker}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) themeMenu.publish(false);
      }}
      onKeyDown={(event) => {
        if (event.key.startsWith('Arrow')) event.stopPropagation();
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          themeMenu.publish(false);
          button.current?.focus();
        }
      }}
    >
      <button
        id="readerThemeButton"
        className="outlined"
        type="button"
        aria-expanded={open}
        aria-controls="readerThemePanel"
        ref={button}
        onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true });
          themeMenu.publish(!open);
        }}
      >
        Tema{' '}
        <span id="readerThemeName">
          {readerThemes[current as keyof typeof readerThemes]?.label}
        </span>
      </button>
      <fieldset id="readerThemePanel" hidden={!open}>
        <legend>Pilih tema</legend>
        {Object.entries(readerThemes).map(([id, theme]) => (
          <label key={id}>
            <input
              type="radio"
              name="readerTheme"
              value={id}
              checked={id === current}
              onClick={(e) => e.currentTarget.focus({ preventScroll: true })}
              onChange={() => chooseTheme(id)}
            />
            <img alt="" width="160" height="90" src={theme.thumb} />
            <span>{theme.label}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
