// A space's theme (2026-11-20, Tirth: a theme per space; chosen as it's made, the theme of the space it was made from
// by default; changed in the theme store, ui/theme-store/). A space keeps a theme's
// id (state/model.ts `theme`); none (spaces from before) is the profile's settings.theme. One that isn't there is drawn
// with the profile's, else Arcadia: never an error, the space's choice kept. (An added theme removed in Margin: its
// spaces go to none in the same step, `forgetTheme` in margin-core. Its background goes by theme too: `wear` there.)
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from './themes/packages.ts';
import { userThemeList } from './settings-form.ts';
import { schemeOf } from './theme-options.ts';
import { madeThemes, wearing } from './theme-names.ts';
import { isPrivateWindow } from './private-window.ts';

export type ThemeChoice = { id: string, name: string };

/** Whether this host draws each space's theme (`features.spaceThemes`: Margin.app's own window). */
export const spaceThemesOn = (features: any) => features?.spaceThemes === true;

/** The themes a space can have: the built-in ones, those made here, then Margin.app's imported ones (`features.userThemes`). */
export function themeChoices(features: any): ThemeChoice[] {
  return [
    ...PACKAGE_THEMES.map((id) => ({ id, name: (PACKAGE_THEME_NAMES as Record<string, string>)[id] ?? id })),
    ...madeThemes(features).map((t) => ({ id: t.id, name: t.name || t.id })),
    ...userThemeList(features?.userThemes).map((t) => ({ id: t.id, name: t.name || t.id })),
  ];
}

/** The theme a space is drawn with: its own if it's there, else the profile's if that is, else Arcadia. */
export function spaceThemeId(space: { theme?: string } | null | undefined, settings: any, features: any, choices: ThemeChoice[] = themeChoices(features)): string {
  const there = (id: unknown): id is string => typeof id === 'string' && choices.some((c) => c.id === id);
  if (there(space?.theme)) return space.theme;
  if (there(settings?.theme)) return settings.theme;
  return PACKAGE_THEMES[0];
}

/** The color a space's theme is drawn in: the space's, but '' (the theme's own) where that one was picked for a background
 *  the space isn't shown with any more (`painted`). The space is still known by it: the switcher, the Library, a list. */
export const themeColor = (space: { color?: unknown, painted?: unknown } | null | undefined): string =>
  (space && space.painted !== true && typeof space.color === 'string' ? space.color : '');

/** Whether a space's color is one picked for a background: the one it has, or one it had (margin-core `Space::paint`). */
export function colorIsPaint(space: { color?: unknown, painted?: unknown, background?: { colors?: string[] } | null } | null | undefined): boolean {
  const first = space?.background?.colors?.[0];
  return space?.painted === true || (!!first && typeof space?.color === 'string' && first.toLowerCase() === space.color.toLowerCase());
}

/** The light or dark space `id`'s theme was given (ui/theme-options.ts; Margin.app's web view is drawn in it too); null: none. */
export function spaceScheme(state: { spaces?: any[], settings?: any } | null | undefined, id: string | null | undefined, features: any): 'light' | 'dark' | null {
  if (isPrivateWindow(state)) return 'dark'; // (private-window.ts: whatever the system or the theme's own choice says)
  const space = id && features?.themeScheme === true && state?.settings?.themes ? state.spaces?.find((s) => s?.id === id) : null;
  return space ? schemeOf(state!.settings, wearing(spaceThemeId(space, state!.settings, features), features)) : null;
}
/** Whether space `id` is drawn dark where its background says neither: as its theme's, else as the system is. */
export function spaceDark(state: { spaces?: any[], settings?: any } | null | undefined, id: string | null | undefined, features: any, system: boolean): boolean {
  const scheme = spaceScheme(state, id, features);
  return scheme ? scheme === 'dark' : system;
}

/** The setting naming the theme a new space is made with (the theme store's "Use it for new spaces"): a theme's id; none,
 *  or one that isn't there any more: the theme of the space it's made from. */
export const NEW_SPACE_THEME = 'newSpaceTheme';
export function newSpaceTheme(settings: any, features: any): string | null {
  const id = settings?.[NEW_SPACE_THEME];
  return typeof id === 'string' && id && spaceThemesOn(features) && themeChoices(features).some((c) => c.id === id) ? id : null;
}
