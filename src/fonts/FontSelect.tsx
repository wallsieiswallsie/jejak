import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { fontGroups } from './catalog.js';
import { fontLabel, openFontPicker } from './picker.ts';

const attributes = {
  toolbar: { 'data-text-font': '' },
  field: { 'data-field': 'font' },
  sticker: { id: 'stickerFont' },
};
export function FontSelect({
  mode,
  value = 'hand',
  sample,
  onPick,
}: {
  mode: keyof typeof attributes;
  value?: string;
  sample: string;
  onPick: (id: string) => void;
}) {
  const select = useRef<HTMLSelectElement>(null);
  const [native, setNative] = useState(false);
  return (
    <>
      <select
        ref={select}
        {...attributes[mode]}
        className={
          (mode === 'toolbar' ? 'compact-select ' : '') + (native ? '' : 'native-font-fallback')
        }
        value={value}
        aria-label="Jenis huruf"
        onChange={(e) => onPick(e.currentTarget.value)}
      >
        {(fontGroups as [string, [string, string][]][]).map(([group, fonts]) => (
          <optgroup key={group} label={group}>
            {fonts.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {!native && (
        <button
          type="button"
          id={'font-trigger-' + mode}
          className="font-picker-trigger"
          aria-label={'Jenis huruf: ' + fontLabel(value)}
          aria-haspopup="listbox"
          onClick={() =>
            openFontPicker({
              mode,
              selected: value,
              sample,
              pick: onPick,
              native() {
                flushSync(() => setNative(true));
                select.current?.focus();
              },
            })
          }
        >
          {fontLabel(value)}
        </button>
      )}
    </>
  );
}
