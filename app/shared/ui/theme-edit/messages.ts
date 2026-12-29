// What the page may ask of a theme's list of changes, and of the themes made here (`theme.*`), each with its argument
// checked. The core's list is app/shared/core/src/library/changes.rs (tests/ask-messages.test.ts holds the two to each
// other); an answer has Ask's shape (ui/ask/messages.ts `Answer`). `theme` is the name a theme is worn under
// (ui/theme-names.ts), so a made one has a list of its own.
import { idList, isId, isPlain, isWords } from '../ask/messages.ts';

type Check = (arg: any) => Record<string, unknown> | null;
/** `rows`, `parts`, `without`, `only`: lists of ids, each only sent when it was given. */
const lists = (a: any, names: string[]): Record<string, string[]> | null => {
  const out: Record<string, string[]> = {};
  for (const name of names) {
    if (a[name] === undefined) continue;
    const list = idList(a[name]);
    if (!list) return null;
    out[name] = list;
  }
  return out;
};
const NAME_MAX = 60;
const VALUES_MAX = 200;

export const THEME: Readonly<Record<string, Check>> = Object.freeze({
  'theme.changes': (a) => (isId(a?.theme) ? { theme: a.theme } : null),
  // A look ahead: the theme as it would be with some rows off (`without`), or with these alone (`only`).
  'theme.look': (a) => {
    const which = isId(a?.theme) && !(a.without !== undefined && a.only !== undefined) ? lists(a, ['without', 'only']) : null;
    return which && { theme: a.theme, ...which };
  },
  'theme.turn': (a) => {
    const which = a && typeof a.on === 'boolean' && idList(a.rows)?.length ? lists(a, ['rows', 'parts']) : null;
    return which && { ...which, on: a.on };
  },
  // (`to`: the row to go back to; the theme as it came: `original`.)
  'theme.back': (a) => (isId(a?.theme) && isId(a.to) ? { theme: a.theme, to: a.to } : null),
  // A made theme's name, or a row's.
  'theme.name': (a) => {
    if (!isWords(a?.name, NAME_MAX) || isId(a.theme) === isId(a.row)) return null;
    return { ...(isId(a.theme) ? { theme: a.theme } : { row: a.row }), name: a.name.trim() };
  },
  'theme.make': (a) => {
    if (!isId(a?.base) || !isWords(a.name, NAME_MAX) || !isPlain(a.values)) return null;
    const values = Object.entries(a.values);
    const fits = values.length <= VALUES_MAX && values.every(([k, v]) => isId(k) && (typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 400)));
    return fits ? { base: a.base, values: Object.fromEntries(values), name: a.name.trim() } : null;
  },
  'theme.delete': (a) => (isId(a?.theme) ? { theme: a.theme } : null),
});
