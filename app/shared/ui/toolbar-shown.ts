// Show Toolbar and Hide Toolbar: where the address, Back, Forward and Reload are, the same two words in every theme.
// Shown, they're over the page: in the theme's own bar where it has one (`OWN_TOOLBAR`: while the sidebar is docked, the
// bar being the sidebar's own parts laid over the page), else in Margin's (behaviors/toolbar.ts). There's never both.
// Hidden, they're in the sidebar and the page has the room.
//
// The choice is kept per theme, with the theme's own settings (`settings.themes[id].marginToolbar`), so a theme starts as it
// was drawn: one with a bar of its own shown, the others hidden. (`settings.pageToolbar`, one switch for every theme until
// 2026-12-30, still counts where a theme has no choice of its own.)
import { wornId, type Worn } from './theme-names.ts';
import { madeShapes, madeValues } from './theme-made.ts';
import { BLANK, OWN_TOOLBAR } from './themes/packages.ts';

/** The name it's kept under, beside the theme's options (theme-options.ts `optionKey`), which never have one of it. */
export const TOOLBAR_KEY = 'marginToolbar';
/** Where they are: `page`, Margin's bar over the page; `theme`, the theme's own bar; `sidebar`, hidden. */
export type ToolbarPlace = 'page' | 'theme' | 'sidebar';
/** Where it is, from whether it's shown, whether the theme has a bar of its own and whether the sidebar is docked, which that
 *  bar is part of: with the sidebar hidden or out over the page, Margin's stands in for it, where the app has one (`page`). */
export const toolbarPlace = ({ shown, own, page }: { shown: boolean, own: boolean, page: boolean }, docked: boolean): ToolbarPlace =>
  (!shown ? 'sidebar' : own && docked ? 'theme' : page ? 'page' : 'sidebar');

const savedFor = (settings: unknown, theme: Worn) => {
  const all = (settings as { themes?: Record<string, unknown> } | null | undefined)?.themes;
  const own = all && Object.hasOwn(all, wornId(theme)) ? all[wornId(theme)] : null;
  return own && typeof own === 'object' ? own as Record<string, unknown> : null;
};

/** Whether the theme has a bar of its own for them over the page. A made theme's is by its window. */
export function ownToolbar(theme: Worn, settings: unknown): boolean {
  if (BLANK.includes(theme.id)) return madeShapes(madeValues(savedFor(settings, theme))).includes('look-lid');
  return OWN_TOOLBAR.includes(theme.id);
}

/** Whether the toolbar is shown in `theme`: what was chosen there, else as the theme starts. */
export function toolbarShown(settings: unknown, theme: Worn): boolean {
  const chosen = savedFor(settings, theme)?.[TOOLBAR_KEY];
  if (chosen === 'shown' || chosen === 'hidden') return chosen === 'shown';
  return (settings as { pageToolbar?: unknown } | null | undefined)?.pageToolbar === true || ownToolbar(theme, settings);
}

/** What shows or hides it, for the app: only this theme's. */
export const toolbarPatch = (shown: boolean) => ({ [TOOLBAR_KEY]: shown ? 'shown' : 'hidden' });
export const toolbarTitle = (shown: boolean) => (shown ? 'Hide Toolbar' : 'Show Toolbar');
