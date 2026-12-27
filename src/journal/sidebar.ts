import { signal } from '../app/signal.ts';
import { updatePageIndicator } from '../editor/book.ts';
import { leafSnapshot } from '../editor/markup.ts';
import type { ID, Leaf } from '../model/archive.ts';
import { journal } from '../model/queries.ts';
import { session } from '../model/session.ts';

interface Row {
  id: ID;
  title: string;
  signature: string;
  pages: Leaf[];
}
interface Summary {
  id: ID;
  name: string;
  cover: string;
  total: number;
  isDemo?: boolean;
}
export const sidebar = signal<{
  active: ID;
  index: number;
  rows: Row[];
  journals: Summary[];
} | null>(null);

export function renderSidebar() {
  const j = journal();
  const old = sidebar.read();
  const previous = new Map(old?.active === j.id ? old.rows.map((row) => [row.id, row]) : []);
  const rows = j.spreads.map((sp, i) => {
    const signature = JSON.stringify([j.paper, j.pageColor, sp.pageOverrides, sp.items, i]);
    const saved = previous.get(sp.id);
    const pages =
      saved?.signature === signature
        ? saved.pages
        : [leafSnapshot(j, i * 2), leafSnapshot(j, i * 2 + 1)];
    return { id: sp.id, title: sp.title, pages, signature };
  });
  sidebar.publish({
    active: j.id,
    index: session.state.spread,
    rows,
    journals: session.state.journals.map(({ id, cover, name, isDemo, spreads }) => ({
      id,
      cover,
      name,
      isDemo,
      total: spreads.length * 2,
    })),
  });
  updatePageIndicator();
}
