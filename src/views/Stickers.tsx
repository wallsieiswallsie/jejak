import { useEffect, useRef } from 'react';
import { closeDialog } from '../app/dialogs.ts';
import { FontSelect } from '../fonts/FontSelect.tsx';
import { commitOn } from '../shared/commit.ts';
import type { Mode } from '../stickers/canvas.ts';
import {
  attachStickerCanvas,
  clearDrawing,
  downloadSticker,
  endStroke,
  loadStickerFile,
  loadStickerPhoto,
  moveStroke,
  saveSticker,
  setBackground,
  setOutline,
  setStickerMode,
  setText,
  startStroke,
  studio,
  undoStroke,
} from '../stickers/studio.ts';

const modes: [Mode, string][] = [
  ['image', 'Dari gambar'],
  ['draw', 'Gambar sendiri'],
  ['text', 'Stiker teks'],
];
const commitTolerance = commitOn((input) => setBackground({ tolerance: Number(input.value) }));

function ImageSettings({ choose }: { choose: () => void }) {
  const s = studio.useValue();
  return (
    <div id="imageSettings" hidden={s.mode !== 'image'}>
      <button
        id="replaceSticker"
        className="btn outlined full"
        hidden={!s.picture}
        onClick={choose}
      >
        Ganti gambar
      </button>
      <label className="field">
        Atau pilih foto arsip
        <select
          id="stickerArchivePhoto"
          value={s.photo}
          onChange={(e) => void loadStickerPhoto(e.currentTarget.value)}
        >
          <option value="">Pilih foto pribadi</option>
          {s.sources.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <input
          type="checkbox"
          id="removeBackground"
          checked={s.removeBackground}
          onChange={(e) => setBackground({ removeBackground: e.currentTarget.checked })}
        />{' '}
        Hapus warna latar di tepi
      </label>
      {s.removeBackground && (
        <label className="field" id="bgToleranceLabel">
          Toleransi warna{' '}
          <input
            type="range"
            id="bgTolerance"
            min="10"
            max="220"
            defaultValue={s.tolerance}
            ref={commitTolerance}
          />
        </label>
      )}
      <p className="subtle">Untuk latar warna solid. Transparansi PNG asli tetap dipertahankan.</p>
      <button
        id="eraseMode"
        className={'btn outlined full' + (s.erasing ? ' active' : '')}
        onClick={() => studio.patch({ erasing: !s.erasing })}
      >
        {s.erasing ? 'Mode hapus aktif' : 'Hapus manual'}
      </button>
      <label className="field">
        Ukuran penghapus
        <input
          id="imageEraseSize"
          type="range"
          min="5"
          max="100"
          value={s.eraseSize}
          onChange={(e) => studio.patch({ eraseSize: Number(e.currentTarget.value) })}
        />
      </label>
    </div>
  );
}

function DrawSettings() {
  const s = studio.useValue();
  return (
    <div id="drawSettings" hidden={s.mode !== 'draw'}>
      <label className="field">
        Warna kuas
        <input
          id="brushColor"
          type="color"
          value={s.brushColor}
          onChange={(e) => studio.patch({ brushColor: e.currentTarget.value })}
        />
      </label>
      <label className="field">
        Ukuran kuas
        <input
          id="brushSize"
          type="range"
          min="3"
          max="60"
          value={s.brushSize}
          onChange={(e) => studio.patch({ brushSize: Number(e.currentTarget.value) })}
        />
      </label>
      <div className="choice-row">
        <button
          id="brushMode"
          className={'choice' + (s.erasing ? '' : ' active')}
          onClick={() => studio.patch({ erasing: false })}
        >
          Kuas
        </button>
        <button
          id="drawingErase"
          className={'choice' + (s.erasing ? ' active' : '')}
          onClick={() => studio.patch({ erasing: true })}
        >
          Penghapus
        </button>
      </div>
      <button id="clearDrawing" className="btn outlined full" onClick={clearDrawing}>
        Bersihkan kanvas
      </button>
    </div>
  );
}

function TextSettings() {
  const s = studio.useValue();
  return (
    <div id="textSettings" hidden={s.mode !== 'text'}>
      <label className="field">
        Teks
        <textarea
          id="stickerText"
          rows={3}
          placeholder="Tulis kata atau simbol sendiri"
          value={s.text}
          onChange={(e) => setText({ text: e.currentTarget.value })}
        />
      </label>
      <label className="field">
        Jenis huruf
        <FontSelect
          mode="sticker"
          value={s.font}
          sample={s.text}
          onPick={(font) => setText({ font })}
        />
      </label>
      <label className="field">
        Gaya huruf
        <select
          id="stickerFontStyle"
          value={s.style}
          onChange={(e) => setText({ style: e.currentTarget.value })}
        >
          <option value="regular">Regular</option>
          <option value="bold">Bold</option>
          <option value="italic">Italic</option>
          <option value="bold-italic">Bold italic</option>
        </select>
      </label>
      <label className="field">
        Warna teks
        <input
          type="color"
          id="stickerColor"
          value={s.color}
          onChange={(e) => setText({ color: e.currentTarget.value })}
        />
      </label>
      <label className="field">
        Ukuran huruf
        <input
          type="range"
          id="stickerTextSize"
          min="24"
          max="120"
          value={s.textSize}
          onChange={(e) => setText({ textSize: Number(e.currentTarget.value) })}
        />
      </label>
    </div>
  );
}

export function Stickers() {
  const s = studio.useValue();
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const choose = () => file.current?.click();
  useEffect(() => attachStickerCanvas(canvas.current!), []);
  return (
    <dialog id="stickerDialog" className="sticker-dialog">
      <div className="modalhead">
        <div>
          <div className="eyebrow">KREASI PRIBADI</div>
          <h2>Studio stiker</h2>
        </div>
        <button
          id="closeSticker"
          className="icon-btn"
          aria-label="Tutup studio stiker"
          onClick={() => closeDialog('stickerDialog')}
        >
          ×
        </button>
      </div>
      <div className="studio-tabs" id="stickerModes">
        {modes.map(([id, label]) => (
          <button
            key={id}
            data-sticker-mode={id}
            className={id === s.mode ? 'active' : ''}
            aria-pressed={id === s.mode}
            onClick={() => setStickerMode(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="sticker-work">
        <div className="sticker-preview">
          <canvas
            id="stickerCanvas"
            width="512"
            height="512"
            aria-label="Area desain stiker"
            ref={canvas}
            style={{ cursor: s.mode === 'draw' || s.erasing ? 'crosshair' : 'default' }}
            onPointerDown={startStroke}
            onPointerMove={moveStroke}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
          ></canvas>
          <div id="stickerEmpty" className={s.mode !== 'image' || s.picture ? 'hidden' : ''}>
            <b>Tambahkan gambar</b>
            <span>PNG transparan, foto, atau ilustrasi buatanmu.</span>
            <button id="pickSticker" className="btn green" onClick={choose}>
              Pilih gambar
            </button>
          </div>
        </div>
        <div className="sticker-settings">
          <ImageSettings choose={choose} />
          <DrawSettings />
          <TextSettings />
          <label className="field">
            Outline putih
            <input
              type="range"
              id="stickerOutline"
              min="0"
              max="22"
              value={s.outline}
              onChange={(e) => setOutline(Number(e.currentTarget.value))}
            />
          </label>
          <button
            id="undoSticker"
            className="btn outlined full"
            disabled={!s.canUndo}
            onClick={undoStroke}
          >
            Urungkan goresan
          </button>
          <label className="field">
            Nama stiker
            <input
              id="stickerName"
              placeholder="Mis. Kopi favorit"
              maxLength={80}
              value={s.name}
              onChange={(e) => studio.patch({ name: e.currentTarget.value })}
            />
          </label>
          <label className="field checkbox-field">
            <input
              type="checkbox"
              id="stickerPlace"
              checked={s.place}
              onChange={(e) => studio.patch({ place: e.currentTarget.checked })}
            />{' '}
            Tempel di halaman aktif
          </label>
        </div>
      </div>
      <div className="sticker-save-bar">
        <button
          id="downloadDraftSticker"
          className="btn outlined"
          disabled={!s.ready}
          onClick={downloadSticker}
        >
          Unduh PNG
        </button>
        <button id="saveSticker" className="btn green" disabled={!s.ready} onClick={saveSticker}>
          {s.place ? 'Simpan dan tempel' : 'Simpan stiker'}
        </button>
      </div>
      <input
        type="file"
        id="stickerFile"
        accept="image/*"
        hidden
        ref={file}
        onChange={(e) => {
          const [picked] = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          void loadStickerFile(picked);
        }}
      />
    </dialog>
  );
}
