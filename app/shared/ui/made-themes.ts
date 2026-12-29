// The themes made here, as the theme store shows them: Margin.app's list (`features.madeThemes`), each checked. One is a
// name, what it's drawn on (`base`: the blank window, or one of Margin's own), when it was made and what was asked for;
// what it looks like is kept under its id with every other theme's options (`settings.themes[id]`: ui/theme-made.ts).
import { isPackaged, MADE_ID } from './themes/packages.ts';

export interface YourTheme { id: string, name: string, base: string, at: number, wish: string }
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export function yourThemes(features: Record<string, any> | null | undefined): YourTheme[] {
  const list: unknown[] = Array.isArray(features?.madeThemes) ? features.madeThemes : [];
  return list.flatMap((t: any) => (typeof t?.id === 'string' && MADE_ID.test(t.id) && isPackaged(t.base) && text(t.name, 60)
    ? [{ id: t.id, name: text(t.name, 60), base: t.base, at: Number.isFinite(t.at) ? t.at : 0, wish: text(t.wish, 200) }] : []))
    .sort((a, b) => b.at - a.at || (a.name < b.name ? -1 : 1)); // (the last one made first)
}
