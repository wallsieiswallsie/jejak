import { Page } from '../editor/Pages.tsx';
import { PhotoArt } from './PhotoArt.tsx';
import { adjustPlacement, newJournal, placementView } from './placement.ts';
export function Journals() {
  const state = placementView.useValue();
  return (
    <select
      id="placementJournal"
      value={state?.journalId ?? ''}
      onChange={(e) => adjustPlacement({ journalId: e.currentTarget.value })}
    >
      {state?.journals.map((j) => (
        <option key={j.id} value={j.id}>
          {j.name}
        </option>
      ))}
      <option value={newJournal}>+ Jurnal baru</option>
    </select>
  );
}
export function DestinationPages() {
  const state = placementView.useValue();
  return (
    <div id="placementPages" className="destination-pages">
      {state &&
        [...state.pages, null].map((leaf, i) => (
          <button
            key={i}
            type="button"
            className={'destination-page ' + (state.leaf === i ? 'active' : '')}
            data-destination-leaf={i}
            onClick={() => adjustPlacement({ leaf: i })}
            aria-pressed={state.leaf === i}
          >
            {leaf ? (
              <>
                <Page leaf={leaf} mini />
                <span>Hal. {i + 1}</span>
              </>
            ) : (
              <>
                <span className="blank-mini">+</span>
                <span>2 halaman baru</span>
              </>
            )}
          </button>
        ))}
    </div>
  );
}
export function PlacementPhotos() {
  const state = placementView.useValue();
  return (
    <div id="placementPhotos" className="placement-photos">
      {state?.photos.slice(0, 6).map((p) => (
        <PhotoArt key={p.id} photo={p} thumb />
      ))}
      {state && state.photos.length > 6 && <span>+{state.photos.length - 6}</span>}
    </div>
  );
}
export function Layout() {
  const state = placementView.useValue();
  return (
    <div id="placementLayout" className="placement-layout" aria-label="Pratinjau susunan foto">
      {state?.sheets.map(({ n, slots }) => (
        <div key={n} className="placement-sheet" aria-label={'Halaman ' + n}>
          {slots.map(({ x, y, w }, i) => (
            <span key={i} style={{ left: x + '%', top: y + '%', width: w + '%' }} />
          ))}
          <small>{n}</small>
        </div>
      ))}
    </div>
  );
}
