import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { HashRouter } from 'react-router';
import { MotionConfig } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BodyState, NavigationHistory } from './navigation.tsx';
import { queries } from './query.ts';
import { Header } from '../views/Header.tsx';
import { Journal } from '../views/Journal.tsx';
import { Archive } from '../views/Archive.tsx';
import { Timeline } from '../views/Timeline.tsx';
import { Dialogs } from '../views/Dialogs.tsx';
import { Entry } from '../views/Entry.tsx';
import { Albums } from '../views/Albums.tsx';
import { Stickers } from '../views/Stickers.tsx';
import { Storage } from '../views/Storage.tsx';
import { Toast } from '../views/Toast.tsx';
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <main role="alert">
          Tampilan tidak dapat dibuka. Perubahan yang belum tersimpan bisa hilang jika tab ini
          ditutup. <button onClick={() => location.reload()}>Muat ulang</button>
        </main>
      );
    return this.props.children;
  }
}
export function App({ account }: { account?: ReactNode }) {
  return (
    <Boundary>
      <QueryClientProvider client={queries}>
        <MotionConfig reducedMotion="user">
          <HashRouter>
            <NavigationHistory />
            <BodyState />
            {account}
            <Header />
            <Journal />
            <Archive />
            <Timeline />
            <Entry />
            <Stickers />
            <Dialogs />
            <Albums />
            <Storage />
            <Toast />
          </HashRouter>
        </MotionConfig>
      </QueryClientProvider>
    </Boundary>
  );
}
export function startUI(account?: ReactNode) {
  const root = createRoot(document.getElementById('app')!);
  flushSync(() =>
    root.render(
      <StrictMode>
        <App account={account} />
      </StrictMode>,
    ),
  );
  return root;
}
