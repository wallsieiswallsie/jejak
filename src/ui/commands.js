import { openFolder } from '../albums/navigation.js';
import { action, addCustomSticker, addElement, setPaper } from '../editor/actions.js';
import { renderPanel } from '../editor/inspector.js';
import { selectItem, syncSelection } from '../editor/interaction.js';
import { editableSelection, setSelection } from '../editor/selection.js';
import { renderContext } from '../editor/toolbar.js';
import { navigateSpread, switchView } from '../journal/navigation.js';
import { change } from '../model/history.js';
import { journal, photo, spread, stickerAsset } from '../model/queries.js';
import { gallery, session } from '../model/session.js';
import { renderArchive, resetArchiveSelection, togglePhotoSelection } from '../photos/archive.js';
import { activeDestination, clearPhotoIntent } from '../photos/destination.js';
import { beginUpload, openUploadDestination } from '../photos/import.js';
import { addPhoto, openPlacement } from '../photos/placement.js';
import { openPhotoPreview } from '../photos/preview.js';
import { byId } from '../shared/helpers.js';
import { downloadImage } from '../shared/media.js';
import { save } from '../storage/archive.js';
import { hideDrawers, isDrawer, showInspector } from './drawers.js';
import { render } from './render.js';
import { notify } from './toast.js';

export function bindUiCommands() {
  document.addEventListener('click', (ev) => {
    const target = ev.target.closest('button,a');
    if (!target) return;
    const d = target.dataset;
    if (d.view) {
      ev.preventDefault();
      if (byId('navigationDialog').open) byId('navigationDialog').close();
      switchView(d.view);
      setSelection([]);
    }
    if (d.journal) {
      hideDrawers();
      clearPhotoIntent();
      session.state.active = d.journal;
      session.state.spread = 0;
      session.pageTarget = 0;
      setSelection([]);
      session.panel = 'style';
      session.coverMode = false;
      save();
      render();
    }
    if (d.spread !== undefined) {
      hideDrawers();
      navigateSpread(Number(d.spread));
    }
    if (d.panel) {
      if (d.panel !== 'photos') clearPhotoIntent();
      session.panel = d.panel;
      renderPanel();
      showInspector();
    }
    if (d.add) {
      if (d.add === 'shape') addElement('shape', 'rounded');
      else addElement(d.add);
    }
    if (d.shape) addElement('shape', d.shape);
    if (d.cover) change(() => (journal().cover = d.cover));
    if (d.paperColor) setPaper('pageColor', d.paperColor);
    if (d.paper) setPaper('paper', d.paper);
    if (d.theme) {
      const themes = {
        vintage: ['#745d4c', '#e5cba6', 'lined'],
        botanic: ['#465d48', '#fff9e9', 'dot'],
        minimal: ['#354f5b', '#fcfbf5', 'plain'],
        blush: ['#b8918b', '#f5e4e1', 'plain'],
      };
      change(() => {
        const j = journal();
        [j.cover, j.pageColor, j.paper] = themes[d.theme];
        for (const sp of j.spreads) delete sp.pageOverrides;
      });
    }
    if (d.choice) {
      if (d.choice === 'pageTarget') {
        clearPhotoIntent();
        session.pageTarget = Number(d.value);
        setSelection([]);
        save();
        syncSelection();
        renderContext();
        renderPanel();
      } else if (d.choice === 'paperScope') {
        session.paperScope = d.value;
        renderPanel();
      } else if (editableSelection().length)
        change(() => {
          const group = editableSelection();
          if (d.choice === 'itemPage') {
            group.forEach((it) => (it.page = Number(d.value)));
            session.pageTarget = Number(d.value);
          } else
            group.forEach(
              (it) => (it[d.choice] = d.choice === 'photoRatio' ? Number(d.value) : d.value),
            );
        });
    }
    if (d.pickPhoto) {
      addPhoto(d.pickPhoto);
      if (isDrawer()) hideDrawers();
    }
    if (d.pickSticker) addCustomSticker(d.pickSticker);
    if (d.downloadSticker) {
      const st = stickerAsset(d.downloadSticker);
      if (st)
        downloadImage(st.data, st.name + '.png').catch(() =>
          notify('Berkas belum dapat dimuat. Coba lagi.'),
        );
    }
    if (d.archiveSticker) {
      change(() => {
        const st = stickerAsset(d.archiveSticker);
        if (st) st.archived = true;
      });
      notify('Stiker disembunyikan dari koleksi; desain lama tetap utuh.');
    }
    if (d.layer) {
      selectItem(d.layer, {
        toggle: ev.shiftKey || session.multiMode,
      });
      session.panel = 'layers';
      renderPanel();
    }
    if (d.layerVisible) {
      change(() => {
        const it = spread().items.find((x) => x.id === d.layerVisible);
        if (it) it.hidden = !it.hidden;
      });
    }
    if (d.layerLock) {
      change(() => {
        const it = spread().items.find((x) => x.id === d.layerLock);
        if (it) it.locked = !it.locked;
      });
    }
    if (target.id === 'uploadJournal') {
      beginUpload(
        gallery.replacingPhoto
          ? {
              kind: 'replace',
              ...gallery.replacingPhoto,
            }
          : {
              kind: 'add',
              ...activeDestination(),
            },
      );
    }
    if (target.id === 'restoreBackup') byId('restore').click();
    if (d.upload) openUploadDestination(session.albumView);
    if (d.openAlbum) openFolder(d.openAlbum);
    if (d.toJournal) openPlacement([d.toJournal]);
    if (d.selectPhoto) togglePhotoSelection(d.selectPhoto);
    if (d.previewPhoto) openPhotoPreview(d.previewPhoto);
    if (d.uploadAlbum) openUploadDestination(d.uploadAlbum);
    if (d.downloadPhoto) {
      const p = photo(d.downloadPhoto);
      if (p?.data)
        downloadImage(p.data, p.name).catch(() => notify('Berkas belum dapat dimuat. Coba lagi.'));
      else notify('Ini adalah foto contoh jurnal.');
    }
    if (d.action === 'backAlbums') {
      session.albumView = null;
      resetArchiveSelection();
      renderArchive();
    } else if (d.action) {
      if (byId('optionsDialog').open) byId('optionsDialog').close();
      action(d.action);
    }
  });
}
