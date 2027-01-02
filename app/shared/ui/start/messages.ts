// Only ids, choices and counts go between Set Up and the app. The browser's files, paths and plan stay in the app.
export type View = 'import' | 'setup' | 'first';
export type Mark = { is: 'before' | 'waiting' | 'open' | 'skipped' | 'done', picked?: string, asked?: boolean };
export type Why = 'blocked' | 'broken' | 'unknown' | 'empty' | 'wrongFolder' | 'noBookmarks' | 'save' | 'offline' | 'busy' | 'notNew';
export type Counts = Partial<Record<'spaces' | 'pins' | 'folders' | 'favorites' | 'archive' | 'rules', number>>;
export type Last = { run: string, at: number, counts: Counts };
export type Source = { id: string, name: string, bundle?: string, icon?: string, brings: 'sidebar' | 'bookmarks',
  way: 'file' | 'folder' | 'browser' | 'none', last?: Last, profiles?: boolean, lockedPins?: boolean, linked?: boolean, installed?: boolean };
export type Group = { why: string, n: number, titles: string[] };
export type Found = { step: 'found', from: string, look: string, counts: Counts, spaces: { key: string, name: string, icon: string, color: string, links: number }[],
  profiles: { key: string, name: string }[], other: number, since?: Last, removed?: number, left: Record<string, number>, opensIn: string };
export type Here = { step: 'here', from: string, run: string, counts: Counts, left: Record<string, number>, spaces: string[],
  opensIn: string, other: number, waits: Record<string, string>, found?: Found };
export type Just = { here?: Here, goneOn?: boolean };
// `others`: the browsers Margin can bring things from that aren't on this Mac, in the table's order.
export type Push = { step: 'sources', rows: Source[], others?: { id: string, name: string }[], busy: boolean, reading?: string, mark?: Mark, just?: Just, opensIn?: string, login?: boolean, older?: boolean }
  | { step: 'looking', from: string } | Found | Here | { step: 'left', groups: Group[] }
  | { step: 'undone', run: string, counts: Counts, stayed: { n: number, spaces: string[] } }
  | { step: 'stopped' } | { step: 'failed', from: string, why: Why };

const fields: Record<string, string[]> = {
  'import.sources': [], 'import.first': ['from'], 'import.look': ['from'], 'import.pick': ['from', 'first', 'file'],
  'import.run': ['look', 'take', 'opensIn', 'instead'], 'import.opens': ['run', 'browser'], 'import.more': ['run'],
  'import.left': ['run'], 'import.undo': ['run'], 'import.stop': [],
  'start.empty': ['browser'], 'start.on': [], 'start.later': [], 'start.close': [], 'start.ready': [],
  'start.login': ['on'], 'start.check': [], 'start.again': [], 'start.outside': [],
};

export function checked(name: string, arg: any) {
  if (!Object.hasOwn(fields, name)) return null;
  const out: Record<string, unknown> = {};
  for (const k of fields[name]) {
    const v = arg?.[k];
    if (v == null && ['first', 'file', 'browser', 'instead', 'take'].includes(k)) continue;
    if (k === 'take') {
      if (!v || typeof v !== 'object') return null;
      const spaces = v.spaces;
      if (spaces != null && (!Array.isArray(spaces) || spaces.length > 5000 || spaces.some(s => typeof s !== 'string' || s.length > 2048))) return null;
      out.take = { spaces, ...Object.fromEntries(['favorites', 'archive', 'rules', 'other', 'again'].filter(f => typeof v[f] === 'boolean').map(f => [f, v[f]])) };
    } else if (['first', 'file', 'on'].includes(k) ? typeof v === 'boolean' : typeof v === 'string' && /^[a-zA-Z0-9:_-]{1,128}$/.test(v)) out[k] = v;
    else return null;
  }
  return out;
}
