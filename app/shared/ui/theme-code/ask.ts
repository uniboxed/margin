// The app asks the window wearing the theme. Only measurements and the current template go back.
// A just-made theme may still be mounting. Don't answer for a preview, a fallback or a different theme.
import type { Host } from '../host.ts';
import type { ThemeChanges } from '../theme-edit/messages.ts';
import type { LoadedTheme } from '../theme-loader.ts';
import { wornId } from '../theme-names.ts';
import type { Piece } from './piece.ts';

type Window = Pick<Host, 'ask'>;
type WornTheme = Pick<LoadedTheme, 'id' | 'worn' | 'draw' | 'refusedDrawings'>;
type Question = { id: string, theme: string, piece: Piece, wish: string, tries?: number };
export async function checkDrawing(host: Window, current: () => WornTheme | null, request: Question) {
  const { id, piece, theme, wish, tries } = request;
  const deadline = performance.now() + 3000;
  let loaded = current();
  while ((!loaded || wornId(loaded) !== theme) && performance.now() < deadline) {
    await new Promise(requestAnimationFrame);
    loaded = current();
  }
  const verdict = loaded?.draw && wornId(loaded) === theme ? loaded.draw({ ...piece, wish, tries })
    : { fault: 'This window is no longer wearing that theme.' };
  await host.ask?.('ask.drawing', { id, ...('value' in verdict ? { fits: true, ...(verdict.seen && { seen: verdict.seen }) } : verdict) });
}

/** Keep the change, including its name and the drawing itself, but turn off exactly the pieces that failed.
 *  There may also be an older drawing folded into the starting settings with no switch. It remains skipped. */
export async function turnOffFailed(host: Window, loaded: WornTheme) {
  const failed = loaded.refusedDrawings;
  if (!failed?.length) return;
  const answer = await host.ask?.('theme.changes', { theme: wornId(loaded) });
  if (!answer?.ok) return;
  const { changes } = answer.result as ThemeChanges;
  const rows = changes.flatMap((r) => r.parts.filter((p) => p.on && failed.includes(p.what)).map((p) => r.id + '/' + p.what));
  if (rows.length) await host.ask?.('theme.turn', { rows, on: false });
}
