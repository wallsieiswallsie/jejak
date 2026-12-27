import { startUI } from './app/App.tsx';
import { ready } from './app/signal.ts';
import { startSimulation } from './cloud/simulation.js';
import { start } from './storage/archive.js';
import { render } from './ui/render.ts';

// Arsip dibuka sesudah React memasang seluruh layar. `account` hanya diisi oleh entry akun.
export function mount(account) {
  return start(render, account).then((result) => {
    ready.publish(true);
    return result;
  });
}

if (document.body.dataset.storage !== 'account') {
  startUI();
  startSimulation();
  mount();
}
