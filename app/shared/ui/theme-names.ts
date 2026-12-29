// A theme's two names. `id`: the theme it's drawn with, one of Margin's own or an imported one. `worn`: the one a space
// has, which everything kept for a theme is kept under (its options, its sidebar's side, what's read ahead for a space).
// For all of these the two are the same. A theme made here (`features.madeThemes`) is drawn with one of Margin's own and
// worn under a name of its own: two spaces, one in Arcadia and one in a theme made of it, are in two themes. So what asks
// which of Margin's themes this is asks `id`; what looks up something kept for it, or whether two spaces are in the same
// one, asks `wornId`.
import { PACKAGE_THEMES } from './themes/packages.ts';

export type Worn = { readonly id: string, readonly worn?: string };
export const wornId = (theme: Worn): string => theme.worn ?? theme.id;

export type MadeTheme = { id: string, name: string, base: string };
/** The themes made here, as the app says them: `made-…`, each drawn with one of Margin's own (`base`). */
export function madeThemes(features: any): MadeTheme[] {
  const list: any[] = Array.isArray(features?.madeThemes) ? features.madeThemes : [];
  return list.filter((t) => typeof t?.id === 'string' && /^made-[a-z0-9]{1,36}$/.test(t.id) && typeof t.name === 'string' && PACKAGE_THEMES.includes(t.base));
}
/** Both names of the theme a space has (its `id`: ui/space-theme.ts). */
export function wearing(id: string, features: any): Worn {
  return { id: madeThemes(features).find((t) => t.id === id)?.base ?? id, worn: id };
}
