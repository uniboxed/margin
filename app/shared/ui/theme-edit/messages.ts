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
const STEPS_MAX = 12;
const fits = (v: unknown) => typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 400);
/** `rows`: a row's id, or one thing of it (`<row>/<what>`). */
const rowList = (v: unknown): string[] | null => (Array.isArray(v) && v.length && v.length <= 200 && v.every((r) => typeof r === 'string' && r.split('/').length <= 2 && r.split('/').every(isId)) ? [...v] : null);
/** One thing changed: `what` (a field's id: ui/theme-fields.ts) to a value, or by so many steps. */
const part = (p: any): ThemePart | null => {
  if (!isId(p?.what) || (p.to === undefined) === (p.by === undefined)) return null;
  if (p.by === undefined) return fits(p.to) ? { what: p.what, to: p.to } : null;
  return Number.isInteger(p.by) && p.by !== 0 && Math.abs(p.by) <= STEPS_MAX ? { what: p.what, by: p.by } : null;
};

export const THEME: Readonly<Record<string, Check>> = Object.freeze({
  // (`of: 'settings'`: Margin's own settings' list.)
  'theme.changes': (a) => (a?.of === 'settings' && a.theme === undefined ? { of: 'settings' } : isId(a?.theme) ? { theme: a.theme } : null),
  // A look ahead: the theme's settings as they would be with some rows off (`without`), or with these alone (`only`).
  'theme.look': (a) => {
    if (!isId(a?.theme) || [a.without, a.only, a.rows, a.to].filter((v) => v !== undefined).length > 1) return null;
    const theme = a.theme;
    if (a.to !== undefined) return isId(a.to) && a.parts === undefined && a.on === undefined ? { theme, to: a.to } : null;
    const which = lists(a, ['parts']);
    if (!which) return null;
    if (a.rows !== undefined) {
      const rows = rowList(a.rows);
      return rows && typeof a.on === 'boolean' ? { theme, rows, ...which, on: a.on } : null;
    }
    if (a.on !== undefined) return null;
    for (const name of ['without', 'only']) {
      if (a[name] === undefined) continue;
      const rows = Array.isArray(a[name]) && !a[name].length ? [] : rowList(a[name]);
      return rows && { theme, [name]: rows, ...which };
    }
    return a.parts === undefined ? { theme } : null;
  },
  // One change, by hand. (`theme` left out: the one worn in this window.)
  'theme.change': (a) => {
    if ((a?.theme !== undefined && !isId(a.theme)) || !Array.isArray(a?.parts) || !a.parts.length || a.parts.length > VALUES_MAX) return null;
    const parts = a.parts.map(part);
    return parts.every(Boolean) ? { ...(a.theme !== undefined && { theme: a.theme }), parts } : null;
  },
  'theme.turn': (a) => {
    const rows = rowList(a?.rows), which = rows && typeof a.on === 'boolean' ? lists(a, ['parts']) : null;
    return which && { rows, ...which, on: a.on };
  },
  // (`to`: the row to go back to; the theme as it came: `original`.)
  'theme.back': (a) => (isId(a?.theme) && isId(a.to) ? { theme: a.theme, to: a.to } : null),
  // A made theme's name, or a row's.
  'theme.name': (a) => {
    if (!isWords(a?.name, NAME_MAX) || isId(a.theme) === isId(a.row)) return null;
    return { ...(isId(a.theme) ? { theme: a.theme } : { row: a.row }), name: a.name.trim() };
  },
  // A theme of one's own: from one of Margin's (`base`; null: from nothing) and what's different in it; or as another is
  // now, with its list (`copy`; `row`: that change is then taken out of the other, "Only Here"). `space`: worn there at once.
  'theme.make': (a) => {
    const named = a?.name === undefined ? {} : isWords(a.name, NAME_MAX) ? { name: a.name.trim() } : null;
    if (!named || (a?.space !== undefined && !isId(a.space))) return null;
    const rest = { ...named, ...(a?.space !== undefined && { space: a.space }) };
    if (a?.copy !== undefined) return isId(a.copy) && (a.row === undefined || isId(a.row)) ? { copy: a.copy, ...(a.row !== undefined && { row: a.row }), ...rest } : null;
    if (!(a?.base === null || isId(a?.base)) || !isPlain(a.values) || !('name' in named)) return null;
    const values = Object.entries(a.values);
    return values.length <= VALUES_MAX && values.every(([k, v]) => isId(k) && fits(v)) ? { base: a.base, values: Object.fromEntries(values), ...rest } : null;
  },
  // (`back`: put a deleted theme back. `changes`: forget its changes only. `forever`: delete the whole theme.)
  'theme.delete': (a) => {
    if (!isId(a?.theme)) return null;
    const flags = [a.back, a.changes, a.forever];
    if (flags.some((v) => v !== undefined && typeof v !== 'boolean') || flags.filter(Boolean).length > 1) return null;
    return { theme: a.theme, ...(a.back === true && { back: true }), ...(a.changes === true && { changes: true }), ...(a.forever === true && { forever: true }) };
  },
});

// ---- what's answered (`Answer.result`) ------------------------------------------------------------------------------

export type ThemeValue = string | number | boolean;
export type ThemePart = { what: string, to: ThemeValue } | { what: string, by: number };
/** One thing a row changed. `gone`: this version of the theme hasn't it. `behind`: the space's own background hides it. */
export type ThemeChangePart = ThemePart & { on: boolean, name?: string, was?: ThemeValue, covered?: { row: string, name: string }, gone?: true, behind?: 'background' };
/** A row. `kind`: `made`, a made theme's own look (`fixed`: no switch); `start`, from before there was a list. `covered`:
 *  nothing of it is seen, a newer one lies over all of it. */
export interface ThemeChange {
  id: string, at: number, name: string, named?: boolean, by: 'asked' | 'hand', wish?: string, chat?: string, kind?: string,
  on: boolean, fixed?: true, covered?: { row: string, name: string }, gone?: true, parts: ThemeChangePart[],
}
/** Original, or Go Back to Here: `back`, how many it can still put back (`theme.turn { rows: [id], on: false }`). */
export interface ThemeTurn { id: string, at: number, name: string, by: 'asked' | 'hand', why: 'original' | 'back', back: number }
/** `theme.changes`: both lists the newest first; `fields`: the value of each field now; `original`: nothing is changed
 *  (of a made theme: as it was made); `spaces`: who wears it, so who sees a change. */
export interface ThemeChanges {
  id: string, name: string | null, base: string, fields: Record<string, ThemeValue>, changes: ThemeChange[], turns: ThemeTurn[],
  original: boolean, spaces: { id: string, name: string }[],
}
/** `theme.look`: what the theme's settings (`settings.themes[theme]`) would be. */
export interface ThemeLook { theme: string, values: Record<string, ThemeValue> }
/** `theme.change`, `theme.turn`, `theme.back`: the new row, for its Undo (`theme.turn { rows: [change], on: false }`); null
 *  and `same` when nothing is different. `left`: what this theme hasn't. */
export interface ThemeChanged { change: string | null, name?: string, same?: true, theme?: string, left?: string[], spaces?: { id: string, name: string }[], off?: number, on?: number }
/** `theme.make`. `left`: what no theme like it has; `change`: the row that took "Only Here" out of the other one. */
export interface ThemeMade { theme: string, name: string, base: string, left?: string[], change?: string }
