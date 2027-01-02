// The themes the store lists (docs/THEME-STORE.md): Margin's own, the ones people add (from a file, from a folder being
// followed, from the theme store) and the store's not here yet, each with only what's known of it. Which are shown, in
// what order, and which spaces use each. No page, no DOM: tests/theme-store.test.ts.
import { BUILTIN_FACTS, THEME_GROUPS, type ThemeFacts, type ThemeGroup } from './catalogue.ts';
import { BUILTIN_PICTURES, type PictureFacts } from './pictures.ts';
import { yourThemes } from '../made-themes.ts';
import { storeRows, userThemeList } from '../settings-form.ts';
import { spaceThemeId, themeChoices } from '../space-theme.ts';
import type { Side } from '../sidebar-side.ts';

export type StoreRow = ReturnType<typeof storeRows>[number];
export type StoreTheme = {
  id: string, name: string, tagline: string, description: string, author: string, version: string,
  /** Where it comes from: Margin's own, made here, the theme store, a copy (a file or a folder imported), a folder followed. */
  from: 'margin' | 'made' | 'store' | 'copy' | 'folder',
  group: ThemeGroup | 'people' | 'yours',
  /** What one made here is drawn on (ui/made-themes.ts); every other is itself. */
  base?: string,
  /** It's on this computer: a space can use it. (A store theme not here yet can only be tried.) */
  here: boolean,
  /** What Margin knows of its own themes; null for the others. */
  facts: ThemeFacts | null,
  /** Margin's own have pictures, and with them their two colours. */
  pictures: PictureFacts | null,
  /** Its row in the theme store's list, if it's there. */
  row: StoreRow | null,
  /** The license its theme.json names ('': none; null: Margin doesn't know). */
  licence: string | null,
  /** The sides its sidebar can be on, as far as they're known. */
  sides: readonly Side[],
  /** What it takes up here, in bytes, and when it was put here or last read again (ms); 0: one of Margin's own, or not here. */
  bytes: number, savedAt: number,
};

/** Every theme there is to show: those made here, the last one first, then Margin's own in the order every list has them. */
export function storeThemes(features: Record<string, any> | null | undefined): StoreTheme[] {
  const rows = storeRows(features?.themeStore);
  const own: StoreTheme[] = BUILTIN_FACTS.map((f) => ({
    id: f.id, name: f.name, tagline: f.tagline, description: f.description, author: f.author, version: f.version,
    from: 'margin', group: f.group, here: true, facts: f, pictures: BUILTIN_PICTURES[f.id] ?? null, row: null, licence: f.licence, sides: f.sides, bytes: 0, savedAt: 0,
  }));
  const yours = yourThemes(features).map((t): StoreTheme => ({
    id: t.id, name: t.name, tagline: t.wish, description: t.wish ? `You asked for “${t.wish}”.` : 'A theme you made.', author: 'You', version: '',
    from: 'made', group: 'yours', base: t.base, here: true, facts: null, pictures: null, row: null, licence: null, sides: ['left', 'right'], bytes: 0, savedAt: t.at,
  }));
  const added = userThemeList(features?.userThemes).map((t): StoreTheme => {
    const row = t.store ? rows.find((r) => r.id === t.id) ?? null : null;
    return {
      id: t.id, name: t.name || t.id, tagline: t.tagline, description: t.description || (row?.description ?? ''), author: t.author, version: t.version,
      from: t.store ? 'store' : t.linked ? 'folder' : 'copy', group: 'people', here: true, facts: null, pictures: null, row, licence: t.licence, sides: t.sides, bytes: t.bytes, savedAt: t.savedAt,
    };
  });
  const there = new Set(added.map((t) => t.id));
  const more = rows.filter((r) => !there.has(r.id)).map((r): StoreTheme => ({
    id: r.id, name: r.name, tagline: '', description: r.description, author: r.author, version: r.version,
    from: 'store', group: 'people', here: false, facts: null, pictures: null, row: r, licence: null, sides: [], bytes: 0, savedAt: 0,
  }));
  return [...yours, ...own, ...added, ...more];
}

export const STORE_GROUPS: readonly { id: string, name: string }[] = Object.freeze([
  { id: 'all', name: 'All' }, { id: 'used', name: 'In use' },
  ...THEME_GROUPS.map((g) => ({ id: g.id, name: g.name })),
  { id: 'people', name: 'From other people' },
]);
/** The groups there are to choose from: Yours, once there's one. */
export const groupsOf = (list: readonly StoreTheme[]) => (list.some((t) => t.from === 'made') ? [...STORE_GROUPS.slice(0, 1), { id: 'yours', name: 'Yours' }, ...STORE_GROUPS.slice(1)] : STORE_GROUPS);
export const STORE_SORTS: readonly { id: string, name: string }[] = Object.freeze([
  { id: 'margin', name: 'Margin’s order' }, { id: 'name', name: 'By name' }, { id: 'used', name: 'In use first' },
]);

export type SpaceUse = { id: string, name: string, emoji: string, color: string };
/** The spaces each theme is drawn in now (ui/space-theme.ts: a space with none of its own has the profile's). */
export function spacesByTheme(state: Record<string, any> | null | undefined, features: Record<string, any> | null | undefined): Map<string, SpaceUse[]> {
  const out = new Map<string, SpaceUse[]>();
  const choices = themeChoices(features);
  for (const s of state?.spaces ?? []) {
    const id = spaceThemeId(s, state?.settings, features, choices);
    const use = { id: s.id, name: s.name || 'Space', emoji: s.emoji ?? '', color: s.color ?? '' };
    if (out.has(id)) out.get(id)!.push(use); else out.set(id, [use]);
  }
  return out;
}

const words = (text: string) => text.toLocaleLowerCase('en').normalize('NFD').replace(/\p{M}/gu, '');
/** The themes shown: a group's, those with every word typed, in the order asked for. */
export function shownThemes(list: readonly StoreTheme[], { group = 'all', find = '', sort = 'margin', used }: { group?: string, find?: string, sort?: string, used: ReadonlyMap<string, readonly unknown[]> }): StoreTheme[] {
  const typed = words(find).split(/\s+/).filter(Boolean);
  // (Margin's own by its id too: Windows XP is `luna`, a name it had and people may remember.)
  const names = (t: StoreTheme) => [t.name, t.facts ? t.id : ''].map(words);
  const says = (t: StoreTheme) => words([...names(t), t.tagline, t.description, t.author, t.facts?.icons ?? '', t.facts?.letters ?? '', STORE_GROUPS.find((g) => g.id === t.group)?.name ?? ''].join('\n'));
  const out = list.filter((t) => (group === 'all' || (group === 'used' ? used.has(t.id) : t.group === group)) && (!typed.length || typed.every((w) => says(t).includes(w))));
  // The name typed (or a word in it: "XP") first, then a name that begins with the first word, then the rest.
  const named = (t: StoreTheme) => names(t).some((n) => ` ${n}`.includes(` ${typed.join(' ')}`)) ? 0 : names(t).some((n) => n.startsWith(typed[0])) ? 1 : 2;
  const byName = (a: StoreTheme, b: StoreTheme) => a.name.localeCompare(b.name, 'en') || (a.id < b.id ? -1 : 1);
  if (sort === 'name') out.sort(byName);
  if (sort === 'used') out.sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id))); // (else as they were: the sort is stable)
  if (typed.length) out.sort((a, b) => named(a) - named(b));
  return out;
}

/** Where a theme comes from, in words. */
export const FROM_WORDS: Readonly<Record<StoreTheme['from'], string>> = Object.freeze({
  margin: 'Built into Margin', made: 'Made by you', store: 'The theme store', copy: 'A file you imported', folder: 'A folder Margin follows',
});
/** The sides its sidebar can be on, in words. */
export const sidesWords = (f: { sides: readonly Side[] }) => (f.sides.length > 1 ? 'Left or right' : f.sides[0] === 'right' ? 'Right only' : 'Left only');
/** What the community part of the store has to say when it has no themes to show; '' when it has. */
export function peopleWords(features: Record<string, any> | null | undefined): string {
  const store = features?.themeStore;
  if (!store) return 'Themes other people made aren’t offered here yet.';
  if (storeRows(store).length) return '';
  if (store.state === 'ready') return 'Nobody has shared a theme yet.';
  if (store.state === 'closed') return 'The part with other people’s themes isn’t open yet.';
  if (store.state === 'error') return 'Margin couldn’t reach other people’s themes. Margin’s own work without a connection.';
  return 'Loading other people’s themes…';
}
