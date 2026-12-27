// A new tab asked for by a page in one of Margin's windows (a link with `target=_blank`, a ⌘ or middle click,
// `window.open`): opened as a popup, which Margin then makes a new item of (background/hosted.ts `opensTab`).
//
// A page's window here is a popup, and Firefox puts a popup's new tab in an ordinary window, made if there's none. That
// window is seen for a moment, with tabs and toolbar; and where Firefox is set to open the last session's windows, all of
// the person's come back with it: Margin starts Firefox so that they stay kept (HostBrowser.swift), until the first
// ordinary window (read in Firefox 163, 2026-12-26). A popup does neither.
//
// Only in a window Margin hosts, by the background's word; anywhere else a page is as it is. The click is the page's first: one it handled is left alone. In every frame (a site's menu of apps is one often enough).

type Hears = { addEventListener(type: string, fn: (e: any) => void, capture?: boolean): void };
export type Opening = { url: string, name: string, rest: string, active: boolean };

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
  const rest = rel.has('noreferrer') ? 'noreferrer' : rel.has('noopener') || blank && !rel.has('opener') || aside ? 'noopener' : '';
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

/** The popup's features: over the window it's opened from, as big. */
export function popupOver(win: { screenX: number, screenY: number, outerWidth: number, outerHeight: number }, rest = ''): string {
  const n = (v: number) => Math.round(Number(v) || 0);
  return `popup=yes,left=${n(win.screenX)},top=${n(win.screenY)},outerWidth=${n(win.outerWidth)},outerHeight=${n(win.outerHeight)}${rest ? `,${rest}` : ''}`;
}

/** Whether a page's window has a title bar and nothing else over the page, as Margin's have (33 pt): a guess, for asking
 * before the page's first scripts run. (`toolbar.visible` is true there: false only in a page's own popups.) */
export function looksBare(win: any): boolean {
  if (win.top !== win) return false;
  const over = Number(win.mozInnerScreenY) - Number(win.screenY);
  return over > 0 && over <= 38;
}

export function startNewTabs(win: any, { hosted, says }: {
  /** Whether Margin hosts this page's window. */
  hosted: () => Promise<boolean>,
  /** The next window from this page is a tab, in front or not. */
  says: (active: boolean) => void,
}) {
  let its: boolean | null = null, asking: Promise<void> | null = null;
  // (Asked at once where the window looks it, else once the pointer or a key comes to the page; asked again when it was no,
  // as the page can move to another window.)
  const ask = () => {
    if (its || asking) return;
    asking = hosted().then((yes) => { its = yes; }, () => {}).finally(() => { asking = null; });
  };
  const here = () => its === true;
  const open = win.open;
  const opens = (o: Opening) => { says(o.active); return open.call(win, o.url, o.name, popupOver(win, o.rest)); };
  const onClick = (e: any) => {
    if (!here()) return;
    const o = opensFrom(e);
    if (!o) return;
    e.preventDefault();
    opens(o);
  };
  for (const type of ['click', 'auxclick']) (win as Hears).addEventListener(type, onClick);
  if (looksBare(win)) ask();
  for (const type of ['pointerover', 'keydown']) (win as Hears).addEventListener(type, () => { if (its === null) ask(); }, true);
  for (const type of ['pointerdown', 'focus']) (win as Hears).addEventListener(type, ask, true);
  for (const type of ['resize', 'pageshow']) (win as Hears).addEventListener(type, () => { if (looksBare(win)) ask(); }, true);
  return {
    /** The page's own `window.open`, with a tab asked for as a popup; anything else as it was asked. */
    open(url: unknown, name: unknown, features: unknown, plain: () => unknown) {
      const target = String(name ?? '').trim().toLowerCase();
      if (!here() || asksWindow(features) || target !== '' && OWN.has(target)) return plain();
      const rest = String(features ?? '').toLowerCase().split(/[\s,]+/).filter((f) => f === 'noopener' || f === 'noreferrer').join(',');
      says(true);
      return open.call(win, url === undefined ? '' : String(url), target === '' ? '_blank' : String(name), popupOver(win, rest));
    },
  };
}
