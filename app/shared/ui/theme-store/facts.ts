// The facts on a theme's page in the theme store (docs/THEME-STORE.md): only what Margin knows. Its own themes from
// ui/theme-store/catalogue.ts; one from somebody else from its theme.json, as Margin.app's index has it, and from the
// store's signed list. One that isn't known isn't there; one its author left out says so. No page: tests/theme-store.test.ts.
import { FROM_WORDS, sidesWords, type StoreTheme } from './entries.ts';
import { optionCount } from './options.ts';

const NOT_SAID = 'Not said';
const day = (at: number) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(at);
/** A size as macOS says one: thousands of bytes. */
export const sizeWords = (bytes: number) => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
/** A built-in theme's license: Margin's own, and that of the letters and icons it carries. */
export const ownLicence = (parts: string) => ['GPL 3.0 or later, as Margin', parts.replace(/, see \S+?\.txt(?: and \S+?\.txt)*/g, '')].filter(Boolean).join('. ');

/** `used`: the names of the spaces it's in now. */
export function themeFacts(t: StoreTheme, used: readonly string[], features: Record<string, any> | null | undefined): [string, string][] {
  const f = t.facts;
  const out: ([string, string] | false | null | undefined)[] = [
    ['Made by', t.author || NOT_SAID], t.from !== 'made' && ['Version', t.version || NOT_SAID], t.from !== 'made' && ['Comes from', FROM_WORDS[t.from]],
    // (The key a theme of the store is signed with: the same for every theme of one author.)
    !!t.row?.authorKey && ['Author’s key', t.row.authorKey],
    !!t.row?.updated && ['Updated in the store', day(t.row.updated)],
    t.here && !!t.savedAt && [t.from === 'folder' ? 'Last read' : t.from === 'store' ? 'Installed' : t.from === 'made' ? 'Made' : 'Added', day(t.savedAt)],
    t.here ? !!t.bytes && ['Size', sizeWords(t.bytes)] : !!t.row?.size && ['Size', `${sizeWords(t.row.size)} to download`],
    t.here && t.from !== 'made' && ['Options', `${optionCount(t, features)} to change`],
    f && ['Works in', 'Light and dark, full screen or a window'],
    f ? ['Sidebar', `${sidesWords(f)}, ${f.widths[0]} to ${f.widths[1]} wide`] : t.sides.length > 0 && ['Sidebar', sidesWords(t)],
    f && ['Icons', f.icons], f && ['Letters', f.letters],
    t.licence !== null && ['License', f ? ownLicence(t.licence) : t.licence || NOT_SAID],
    ['Used now in', used.length ? used.join(', ') : 'No space'],
  ];
  return out.filter((x): x is [string, string] => Array.isArray(x));
}
