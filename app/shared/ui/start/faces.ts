import type { Just, Mark, View } from './messages.ts';

export function face({ mark, view, just, missing }: { mark: Mark, view: View, just?: Just, missing: number }) {
  if (view === 'import' && !just || mark.is === 'open' && !mark.picked) return 'where';
  if (just && !just.goneOn) return 'here';
  if (mark.is === 'skipped' && view !== 'setup') return 'ready';
  return missing ? 'steps' : 'ready';
}
