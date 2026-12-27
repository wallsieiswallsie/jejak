import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { switchView } from '../journal/navigation.ts';
import { closeDialog } from './dialogs.ts';
import { currentView, inbox, journalInfo, views, type View, ready } from './signal.ts';
const labels = { journal: 'Jurnal', inbox: 'Ruang Tunggu', albums: 'Album', timeline: 'Linimasa' };
function path(view: View) {
  return view === 'journal' ? '/' : '/' + view;
}
export function NavigationHistory() {
  const location = useLocation();
  const navigate = useNavigate();
  const active = currentView.useValue();
  const loaded = ready.useValue();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    if (previous.current !== location.key) {
      previous.current = location.key;
      const destination = views.find((v) => path(v) === location.pathname);
      if (destination && destination !== currentView.read()) {
        const frame = requestAnimationFrame(() => switchView(destination));
        return () => cancelAnimationFrame(frame);
      }
    } else if (active === currentView.read() && path(active) !== location.pathname) {
      void navigate(path(active));
    }
  }, [location, loaded, active, navigate]);
  return null;
}
// Lembar gaya memakai kelas pada body untuk mode layar penuh.
export function BodyState() {
  const journal = currentView.useValue((view) => view === 'journal');
  const reading = journalInfo.useValue((info) => info.reading) && journal;
  useLayoutEffect(() => {
    document.body.classList.toggle('archive-mode', !journal);
    document.body.classList.toggle('read-mode', reading);
  }, [journal, reading]);
  return null;
}
export function go(view: View) {
  closeDialog('navigationDialog');
  switchView(view);
}
export function Navigation({ mobile = false }: { mobile?: boolean }) {
  const active = currentView.useValue();
  return (
    <>
      {views.map((view) => (
        <button
          key={view}
          data-view={view}
          className={mobile ? 'btn outlined' : view === active ? 'active' : ''}
          aria-current={view === active ? 'page' : 'false'}
          onClick={() => go(view)}
        >
          {labels[view]}
          {!mobile && view === 'inbox' && (
            <>
              {' '}
              <Count />
            </>
          )}
        </button>
      ))}
    </>
  );
}
function Count() {
  return (
    <span id="inboxCount" className="count">
      {inbox.useValue()}
    </span>
  );
}
