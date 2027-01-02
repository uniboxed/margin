// A new tab asked for by a page in one of Margin's windows (a link with `target=_blank`, a ⌘ or middle click,
// `window.open`): opened as a popup, which Margin then makes a new item of (background/hosted.ts `opensTab`).
//
// A page's window here is a popup, and a browser puts a popup's new tab in an ordinary window, made if there's none. That
// window is seen for a moment, with tabs and toolbar; and where the browser is set to open the last session's windows (Brave
// is, until told otherwise), they come back with it, over the page. A popup does neither (read in Firefox 163, 2026-12-26;
// seen in Brave 1.101, 2026-12-27).
//
// Each engine's end is a content script of its own (engines/gecko/new-tabs-page.ts, engines/chromium/new-tabs-page.ts), with
// what differs there (`Ways`). Safari's pages are tabs of one window: it has none.
//
// Only in a window Margin hosts, by the background's word; anywhere else a page is as it is. The click is the page's first: one it handled is left alone. In every frame (a site's menu of apps is one often enough).

type Hears = { addEventListener(type: string, fn: (e: any) => void, capture?: boolean): void };
export type Opening = { url: string, name: string, rest: string, active: boolean };

type Bounds = { screenX: number, screenY: number, outerWidth: number, outerHeight: number };
/** What an engine has its own way for. */
export type Ways = {
  /** Whether a window looks as Margin's do (a title bar and nothing else over the page): a guess, for asking early. */
  bare: (win: any) => boolean,
  /** A popup's features: over the window it's opened from, as big but for a little (`SHORT`). */
  over: (win: Bounds, rest?: string) => string,
  /** A ⌘ or middle click's opened once the click is over: during it the browser goes by the click's own keys, whatever is asked. */
  after?: (open: () => void) => void,
};

const WEB = /^https?:/i;
// The link a click is in, shadow roots included.
export function linkIn(e: { composedPath?: () => unknown[], target?: unknown }): any {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
  return (path as any[]).find((n) => n?.nodeType === 1 && String(n.localName).toLowerCase() === 'a' && typeof n.href === 'string' && n.hasAttribute?.('href')) ?? null;
}
const OWN = new Set(['', '_self', '_top', '_parent']);

/** What a click opens as a new tab, null when it's none: in front with a target of its own or ⇧⌘, else behind. */
export function opensFrom(e: any): Opening | null {
  if (e?.isTrusted !== true || e.defaultPrevented || e.ctrlKey || e.altKey) return null;
  const link = linkIn(e);
  if (!link || link.hasAttribute('download') || !WEB.test(link.href)) return null;
  const aside = e.type === 'auxclick' ? e.button === 1 : e.button === 0 && e.metaKey === true;
  const target = String(link.getAttribute('target') ?? '').trim();
  if (!aside && (e.type !== 'click' || e.button !== 0 || e.shiftKey || OWN.has(target.toLowerCase()))) return null;
  const rel = new Set(String(link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/));
  // (`_blank` alone says `noopener` too, unless the page asks for an opener.)
  const blank = aside || target.toLowerCase() === '_blank';
  const rest = rel.has('noreferrer') || String(link.referrerPolicy ?? '').toLowerCase() === 'no-referrer' ? 'noreferrer' : rel.has('noopener') || blank && !rel.has('opener') || aside ? 'noopener' : '';
  return { url: link.href, name: blank ? '_blank' : target, rest, active: !aside || e.shiftKey === true };
}

/** `window.open`'s features asking for a window of its own size: a window's, never a tab's (as Firefox reads them). */
export function asksWindow(features: unknown): boolean {
  const said = new Map(String(features ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean).map((f) => {
    const [k, v = ''] = f.split('=');
    return [k, !(v === 'no' || v === '0' || v === 'false')] as [string, boolean];
  }));
  said.delete('noopener');
  said.delete('noreferrer');
  if (!said.size) return false;
  if (said.has('popup')) return said.get('popup')!;
  const on = (...names: string[]) => names.some((n) => said.get(n) === true);
  return !(on('location', 'toolbar') && on('menubar') && said.get('resizable') !== false && on('scrollbars') && on('status'));
}

export const whole = (v: number) => Math.round(Number(v) || 0);
/** ...so the app never takes it for the one made round its tab at once, which is as big as that window (`HostEngine.newWindow`
 * goes by a window's place, to 4 points). */
export const SHORT = 6;

export function startNewTabs(win: any, { hosted, says, behind }: {
  /** Whether Margin hosts this page's window. */
  hosted: () => Promise<boolean>,
  /** The next window from this page is a tab, in front or not. */
  says: (active: boolean) => void,
  /** A new tab behind opened by the background instead of the page, where a browser has every popup of a page's in front.
   * False: not opened. */
  behind?: (url: string) => Promise<boolean>,
}, { bare, over, after }: Ways) {
  let its: boolean | null = null, asking: Promise<void> | null = null;
  // (Asked at once where the window looks it, else once the pointer or a key comes to the page; asked again when it was no,
  // as the page can move to another window.)
  const ask = () => {
    if (its || asking) return;
    asking = hosted().then((yes) => { its = yes; }, () => {}).finally(() => { asking = null; });
  };
  const here = () => its === true;
  const open = win.open;
  const opens = (o: Opening) => { says(o.active); return open.call(win, o.url, o.name, over(win, o.rest)); };
  const onClick = (e: any) => {
    if (!here()) return;
    const o = opensFrom(e);
    if (!o) return;
    e.preventDefault();
    if (!o.active && behind) void behind(o.url).then((done) => { if (!done) opens(o); });
    else if (after && (!o.active || e.metaKey)) after(() => { opens(o); });
    else opens(o);
  };
  for (const type of ['click', 'auxclick']) (win as Hears).addEventListener(type, onClick);
  if (bare(win)) ask();
  for (const type of ['pointerover', 'keydown']) (win as Hears).addEventListener(type, () => { if (its === null) ask(); }, true);
  for (const type of ['pointerdown', 'focus']) (win as Hears).addEventListener(type, ask, true);
  for (const type of ['resize', 'pageshow']) (win as Hears).addEventListener(type, () => { if (bare(win)) ask(); }, true);
  /** A `window.open` of the page's own that asks for a tab: the popup's features (the background told); null: as it was asked. */
  const asTab = (name: unknown, features: unknown): string | null => {
    const target = String(name ?? '').trim().toLowerCase();
    if (!here() || asksWindow(features) || target !== '' && OWN.has(target)) return null;
    says(true);
    return over(win, String(features ?? '').toLowerCase().split(/[\s,]+/).filter((f) => f === 'noopener' || f === 'noreferrer').join(','));
  };
  return {
    asTab,
    /** The page's own `window.open`, with a tab asked for as a popup; anything else as it was asked. */
    open(url: unknown, name: unknown, features: unknown, plain: () => unknown) {
      const as = asTab(name, features);
      return as == null ? plain() : open.call(win, url === undefined ? '' : String(url), String(name ?? '').trim() === '' ? '_blank' : String(name), as);
    },
  };
}
