import { journal, photo, spread, stickerAssets } from '../model/queries.ts';
import { gallery, session } from '../model/session.ts';
import { pageDesign } from './markup.ts';
import { getSelected, itemLabel } from './selection.ts';
import { panelView, rangeText } from './views.ts';

let revision = 0;
export function renderPanel() {
  const { panel, paperScope, pageTarget } = session;
  const j = journal();
  const sp = spread();
  const list = getSelected();
  const ids = new Set(list.map((x) => x.id));
  rangeText.publish(null);
  panelView.publish({
    revision: ++revision,
    panel,
    paperScope,
    pageTarget,
    design:
      paperScope === 'journal' ? { paper: j.paper, color: j.pageColor } : pageDesign(pageTarget),
    cover: j.cover,
    title: sp.title,
    page: session.state.spread * 2 + pageTarget + 1,
    replacing: !!gallery.replacingPhoto,
    selected: list.map((item) => ({
      item: { ...item },
      label: itemLabel(item),
      demo: item.type === 'photo' && !!photo(item.photo)?.isDemo,
    })),
    photos: panel === 'photos' ? session.state.photos.map((p) => ({ ...p })) : [],
    stickers:
      panel === 'stickers'
        ? stickerAssets()
            .filter((x) => !x.archived)
            .map((x) => ({ ...x }))
        : [],
    layers:
      panel === 'layers'
        ? sp.items
            .map((it) => ({ item: { ...it }, label: itemLabel(it), selected: ids.has(it.id) }))
            .reverse()
        : [],
  });
}
