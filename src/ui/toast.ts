import { notice } from '../app/signal.ts';

export function notify(text: string, undo: (() => void) | null = null) {
  notice.publish({ text, undo });
}
