import type { Just, Mark, View } from './messages.ts';

export type Face = 'hello' | 'where' | 'here' | 'looks' | 'steps' | 'ready';
/** `begun`: the welcome was left for the browsers. `seen`: what came over was looked at. */
export function face({ mark, view, just, missing, begun, seen }: { mark: Mark, view: View, just?: Just, missing: number, begun?: boolean, seen?: boolean }): Face {
  const empty = mark.is === 'open' && !mark.picked;
  if (view === 'import' && !just || empty) return view === 'first' && empty && !begun ? 'hello' : 'where';
  if (just && !just.goneOn) return just.here && (view === 'import' || !seen) ? 'here' : 'looks';
  if (mark.is === 'skipped' && view !== 'setup') return 'ready';
  return missing ? 'steps' : 'ready';
}
/** The pages counted at the top of Set Up. */
export const PAGES = ['where', 'looks', 'steps', 'ready'] as const;
export const pageOf = (face: Face) => PAGES.indexOf(face === 'hello' ? 'where' : face === 'here' ? 'where' : face);
