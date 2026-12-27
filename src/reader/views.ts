import { signal } from '../app/signal.ts';
import type { Leaf } from '../model/archive.ts';

export const readerNav = signal({
  title: '',
  spread: '',
  position: '',
  last: 0,
  total: 1,
  prev: false,
  next: false,
});
interface Turn {
  side: string;
  dir: number;
  front: Leaf;
  back?: Leaf;
}
export const readingPages = signal<{ base: Leaf[]; turn?: Turn }>({ base: [] });
export const readerStageView = signal({ single: false, cover: '#465d48', width: '' });
