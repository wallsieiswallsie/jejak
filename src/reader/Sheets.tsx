import { Page } from '../editor/Pages.tsx';
import { readingPages } from './views.ts';
export function Sheets() {
  const { base, turn } = readingPages.useValue();
  return (
    <>
      <div className="reader-base">
        {base.map((leaf) => (
          <Page key={leaf.n} leaf={leaf} />
        ))}
      </div>
      {turn && (
        <>
          <div className="reader-turn-under" />
          <div
            className={'reader-sheet ' + (turn.dir > 0 ? 'forward' : 'backward')}
            aria-hidden="true"
          >
            <div className="turn-face turn-front">
              <Page leaf={turn.front} side={turn.side} face />
            </div>
            <div className="turn-face turn-back">
              {turn.back ? (
                <Page leaf={turn.back} side={turn.dir > 0 ? 'left' : 'right'} face />
              ) : (
                <div className="reader-blank" />
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
