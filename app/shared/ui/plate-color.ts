// The colour of the plain plate a window stands behind while its space slides in (ui/next-space.ts): what's seen there next,
// as near as it's known without a look at the window. In the theme's white, a split of two dark apps came in white and
// went dark at the end of the slide (2026-12-27).
import { appOfItem } from '../../../extension/shared/apps.ts';
import { warningColor } from './own-warnings.ts';
import type { createToolbarTints } from './toolbar-tint.ts';

type Row = { id?: unknown, url?: unknown, target?: unknown } | null | undefined;

/**
 * @param tab the item's open row; none: it isn't open, its theme's loader comes first
 * @param dark the system's light or dark (not the space's)
 * @param engine the engine of the browser the page is in
 * @returns `#rrggbb`; null: not known, the theme's loader's colour
 */
export function plateColor(tab: Row, { tints, dark, engine }: { tints?: ReturnType<typeof createToolbarTints> | null, dark: boolean, engine?: string }): string | null {
  if (!tab) return null;
  if (appOfItem(tab)) return dark ? '#1e1e1e' : '#ffffff';
  const { id, url } = tab;
  if (typeof id !== 'number' || typeof url !== 'string' || !/^https?:/i.test(url)) return null;
  // (Safari's page is empty and as dark as its warnings until it says its colour, as in the toolbar: behaviors/toolbar.ts.)
  return tints?.get(id, url) || (dark && engine === 'webkit' && !tints?.said(id, url) ? warningColor(true) : null);
}
