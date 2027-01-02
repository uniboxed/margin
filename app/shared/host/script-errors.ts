// An error in a script of Margin's own pages, told to the app as its place in that script (Margin.app's ErrorReports.swift:
// counted, and sent only if the person says so). Never what it says, which can have a page's or a tab's words in it, and never
// one of a theme's or anything else's scripts. The same place once in a page's life, and no more than a few.

export type PageError = { filename?: string, lineno?: number, colno?: number, error?: unknown };
const MOST = 10;
const FRAME = /([a-z][a-z-]{0,40}\.js):([1-9]\d{0,6}):([1-9]\d{0,6})$/;

/** `overlay.js:12:345`, from where the error was thrown in `base`'s own scripts; null: not in one of them. */
export function placeOf(e: PageError, base: string): string | null {
  const own = (at: string) => {
    const from = at.indexOf(base), m = from < 0 ? null : FRAME.exec(at);
    return m && at.slice(from + base.length) === m[0] ? `${m[1]}:${m[2]}:${m[3]}` : null;
  };
  const stack = (e.error as Error | undefined)?.stack;
  for (const line of typeof stack === 'string' ? stack.split('\n').slice(0, 40) : []) { const at = own(line.trim().replace(/\)$/, '')); if (at) return at; }
  return e.filename ? own(`${e.filename}:${e.lineno}:${e.colno}`) : null;
}

export function createScriptErrors(tell: (at: string) => void, base: string) {
  const told = new Set<string>();
  return (e: PageError) => {
    const at = placeOf(e, base);
    if (!at || told.has(at) || told.size >= MOST) return;
    told.add(at);
    tell(at);
  };
}

/** From now on, for this page. (One with no folder of its own, `about:blank`, has no scripts from there: nothing to watch.) */
export function watchScriptErrors(tell: (at: string) => void, page: Pick<Window, 'location' | 'addEventListener'> = window) {
  const base = /^[a-z][a-z0-9+.-]*:\/\/[^?#]*\//i.exec(page.location.href)?.[0];
  if (!base) return;
  const on = createScriptErrors(tell, base);
  page.addEventListener('error', (e) => on(e));
  page.addEventListener('unhandledrejection', (e) => on({ error: e.reason }));
}
