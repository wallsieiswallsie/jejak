import { memo } from 'react';
import { copyDemo } from '../editor/actions.ts';
import { Page } from '../editor/Pages.tsx';
import type { Leaf } from '../model/archive.ts';
import { openJournal, openSpread } from './navigation.ts';
import { sidebar } from './sidebar.ts';

export function JournalList() {
  const view = sidebar.useValue();
  return (
    <div id="journalList">
      {view?.journals.map((j) => (
        <button
          key={j.id}
          className={'journal-item ' + (view.active === j.id ? 'active' : '')}
          data-journal={j.id}
          onClick={() => openJournal(j.id)}
          aria-pressed={view.active === j.id}
        >
          <span className="cover-small" style={{ background: j.cover }}>
            ✳
          </span>
          <span className="journal-meta">
            <b>{j.name}</b>
            <small>
              {j.total} halaman{j.isDemo ? ' · Contoh' : ''}
            </small>
          </span>
        </button>
      ))}
      {view?.journals.find((j) => j.id === view.active)?.isDemo && (
        <button className="btn outlined full" data-action="copyDemo" onClick={copyDemo}>
          Salin sebagai jurnal saya
        </button>
      )}
    </div>
  );
}
const Thumbnail = memo(function Thumbnail({ pages }: { pages: Leaf[] }) {
  return (
    <span className="spread-thumb" aria-hidden="true">
      {pages.map((leaf) => (
        <Page key={leaf.n} leaf={leaf} mini />
      ))}
    </span>
  );
});
export function SpreadList() {
  const view = sidebar.useValue();
  return (
    <div id="spreadList">
      {view?.rows.map(({ id, title, pages }, i) => (
        <button
          key={id}
          className={'spread-item ' + (view.index === i ? 'active' : '')}
          data-spread-id={id}
          data-spread={i}
          onClick={() => openSpread(i)}
          aria-pressed={view.index === i}
        >
          <Thumbnail pages={pages} />
          <span className="spread-meta">
            <strong>{title}</strong>
            <small>
              Hal. {i * 2 + 1}–{i * 2 + 2}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}
