// Margin.app hosting a browser's windows in its own page area (docs/MARGIN-APP.md; Chrome and Edge as Safari:
// docs/HOSTED-WINDOWS-CHROMIUM.md §3.2): the app owns the spaces and their items (its library) and keeps one window
// per profile in use (and role: a card's, a split's panes) as the page area's; this copy only drives the tabs of
// those windows. The same code in every engine: it uses only the tabs API both have. Two requests (link.ts APP_REQUESTS, docs/PROTOCOL.md "Hosted windows"):
//
// - `hostShow { windowId, itemId, url }`: the item's page shown in that window. The tab tagged with the item before
//   (still open, in that window) is used again; else a tab of that window at the same address no other item has;
//   else, in a window Margin made (its lone new-tab page), a new tab at the address, the new-tab page closed after it;
//   else a new tab. It comes to the front. Answers `{ tabId, created }` (`created`: a tab made or navigated for it).
//   Its tagged tab in another window the app showed items in (this profile's main window, its card, a split's panes:
//   docs/PEEK-SPLIT.md §1) is moved into this one first (`tabs.move`: its page kept), answered with `moved: true`.
//   With `color` (`#rrggbb`) when its page said its background colour (`pageColor`, content/page-color.ts): the app's
//   quiet loader for this item's next show (issue #43). Never the card's.
//   (Not the new-tab page sent there: Safari opens an empty window with the keys in its address field, and a page
//   loaded into that tab leaves them there; in full screen Safari keeps its toolbar down while they are, so it showed
//   half covered over the page until a click in it (Tirth, 2026-11-20 17:34, 17:35, 18:33: each a profile's new
//   window, its toolbar out from its first read; Margin's toolbar trace). A tab opened at an address has the keys in
//   its page, as a link opened in a new tab does. A blank item (about:blank) keeps the new-tab page: blank either way.)
// - `hostClose { itemId }`: the item's tab closed (closed from Margin's sidebar). Answers `{ closed }`.
// - `hostMayClose { itemId, neverSleepSites? }`: whether the item's own window may be closed as sleep would let its page
//   go (Margin.app's cap of windows per item). Answers `{ ok, why? }`.
// - `hostToolbar { itemId, on, bounds? }`, `hostBrowserPage { itemId, page }`: the toolbar of Chrome, Edge or Firefox in an
//   item's window for a moment, and Chrome's or Edge's own page about its site (`toolbar`, `browserPage` below).
//   `hostOrdinaryWindow { waits? }`: whether the browser has an ordinary window yet (`ordinaryWindow`). Answers `{ there }`.
// - `hostHold { windowId, on }`: what's on that window's page held in its place while its toolbar comes or goes (hold.ts);
//   no `on`: answered once that page is drawn in it.
// - `hostPicture { windowId, itemId }`: a picture of the item's page, as that window shows it, for its card in another
//   Margin window (the app's `elsewhere`), asked just before the window leaves. Only while the item's tab is the one in
//   front there (else it'd be of something else). JPEG, at most PICTURE.width px wide. Answers `{ data }` (a data
//   URL, or null). Never kept here, never logged, never stored: the app keeps it in memory while the card shows.
//   `whole: true`: at the size Safari draws it (not made smaller), PICTURE.wholeQuality, for the app's screen cover over
//   a new window's ask (the page held as it is under it, a moment: MarginWindows `coverPage`); with no `itemId`, the
//   window's own, whatever it shows in front, only one of the app's windows (a split's pane while it's restored).
//
// The tags (item → tab) are this copy's memory only: a copy restarted finds an item's tab again by its address.
// Nothing here touches the copy's own spaces: its usual tab tracking goes on as for any tab.
import { isNewTabPage } from '../shared/view.ts';
import { appLog } from './switch-log.ts';

type Tab = { discarded?: boolean, incognito?: boolean, id?: number, windowId?: number, width?: number, height?: number, url?: string, pendingUrl?: string, active?: boolean, status?: string, mutedInfo?: { muted: boolean } };
/** The mini player's buttons on a hosted item's page (`hostMedia`; content/media.ts). */
const MEDIA_COMMANDS = new Set(['toggle', 'prev', 'next', 'mute']);
/** Picture in picture's commands for an item's page (`hostPip`; content/pip.ts). */
const PIP_COMMANDS = new Set(['start', 'stop', 'toggle', 'play', 'pause', 'seek', 'skip', 'mute', 'rate', 'keyframe', 'size']);
/** When a tab sent somewhere from under Safari's warning is looked at: back at the page under it within about 150 ms. */
const BACK_UNDER_MS = [120, 120, 160];
type Bounds = { left: number, top: number, width: number, height: number };
type Win = { id?: number, type?: string, left?: number, top?: number, width?: number, height?: number };
/** What of the browser's windows API the toolbar for a moment uses (`toolbar`, `browserPage`). */
export type HostedWindowsApi = { get(id: number): Promise<Win>, create(props: Record<string, unknown>): Promise<Win | null | undefined>, remove(id: number): Promise<unknown>, update?(id: number, to: Record<string, unknown>): Promise<unknown>, getAll?(of: Record<string, unknown>): Promise<Win[]> };
const boundsOf = (v: unknown): Bounds | null => {
  const b = (v ?? {}) as Win;
  const [left, top, width, height] = [b.left, b.top, b.width, b.height].map((n) => (Number.isFinite(n) ? Math.round(n!) : NaN));
  return [left, top].every(Number.isFinite) && width > 0 && height > 0 ? { left, top, width, height } : null;
};
/** What of the browser's tabs API this uses (the extension's `api.tabs`, a test's stand-in). */
export type HostedTabsApi = {
  get(id: number): Promise<Tab>,
  query(info: { windowId?: number }): Promise<Tab[]>,
  create(props: { windowId: number, url: string, active: boolean }): Promise<Tab>,
  update(id: number, props: { url?: string, active?: boolean, muted?: boolean }): Promise<Tab>,
  move?(id: number, props: { windowId: number, index: number }): Promise<Tab>,
  remove(id: number): Promise<void>,
  sendMessage?(id: number, message: unknown): Promise<any>,
  captureVisibleTab?(windowId: number, options: { format: 'jpeg', quality: number }): Promise<string>,
};
/** A frame's `flow` (content/pip.ts PipFlow) as the copy passes it on: its page's stamps, checked, with `copyAt`, the
 * time this copy took it (Margin's log says where frames stopped, hop by hop: the core's pip.rs). Null: none. */
export function pipFlow(flow: unknown, copyAt: number): Record<string, unknown> | null {
  if (!flow || typeof flow !== 'object') return null;
  const f = flow as Record<string, unknown>;
  const ms = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e13 ? Math.round(v) : null);
  const at = ms(f.at), gap = ms(f.gap), waited = ms(f.waited);
  if (at == null || gap == null || waited == null) return null;
  const by = ['video', 'timer', 'event', 'ask'].includes(f.by as string) ? f.by : 'ask';
  return { at, gap, by, hidden: f.hidden === true, waited, copyAt };
}
/** A picture made smaller (background/picture.ts; a test's stand-in), or as it was when it can't be. */
export type Shrink = (data: string, width: number, quality: number) => Promise<string>;

/** A show this slow says where its time went (development diagnostics, Margin.app's log). */
export const SLOW_SHOW_MS = 100;
/** The tabs API with each call's time put in `steps` ("update 212"), for a slow show's line. */
function timedTabs(api: HostedTabsApi, steps: string[]): HostedTabsApi {
  const timed = <A extends unknown[], R>(name: string, f: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    const at = Date.now();
    try { return await f.apply(api, a); } finally { steps.push(`${name} ${Date.now() - at}`); }
  };
  return {
    get: timed('get', api.get),
    query: timed('query', api.query),
    create: timed('create', api.create),
    update: timed('update', api.update),
    move: api.move && timed('move', api.move),
    remove: timed('remove', api.remove),
    sendMessage: api.sendMessage && timed('sendMessage', api.sendMessage),
    captureVisibleTab: api.captureVisibleTab && timed('captureVisibleTab', api.captureVisibleTab),
  };
}

export const PICTURE = { width: 1600, quality: 60, wholeQuality: 80 } as const;
// What `windows` lists at most (a profile has a few windows of Margin's; the person's own are listed too, never used).
const WINDOWS_LISTED = 50;
const TABS_LISTED = 200;
const URL_LISTED = 2048;
/** The person's windows of the last time, opened again: how long they may take, and how long after the last one of them they
 * are all there (`ordinaryWindow`). */
const LAST_MS = { most: 4000, settled: 250 } as const;
/** The browser's own pages a site's page asks for (`hostBrowserPage`), and the window they come in, at most. */
const BROWSER_PAGES = new Set(['site', 'extensions']);
const BROWSER_PAGE = { width: 860, height: 680, margin: 40 } as const;
/** ...and those the person opens themselves (⌘, its settings, its extensions, a page's source): never a new tab's, a start's
 * or a page's error in their place, and how soon after the item's page had the keys (`ownPage`). */
const OWN_PAGE = /^(?:(?:about|chrome|edge):(?!\/*(?:blank|home|newtab|new-tab-page|welcome|privatebrowsing|sessionrestore|neterror|certerror|tabcrashed|restartrequired|firefoxview|opentabs)\b)|view-source:)/i;
const OWN_PAGE_MS = 1500;
/** How long Firefox takes to put a window it opens again on the Desktop it was on, and macOS to be back from there. */
const RESTORED_MS = { gone: 700, back: 550 } as const;
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const NEW_TAB = /^(?:about|chrome|edge):\/*(?:home|newtab|new-tab-page)\b/i;
/** A page opened beside an item's while the toolbar was in: how long the app has to take it as an item. */
const LEFT_OVER_MS = 1500;
// How long a page's word that its next window is a tab holds (`opensTab`).
const OPENING_MS = 2000;
/** A new tab with no address yet (`window.open('')`, its address set a moment later: a payment's, an export's, "Open in…"):
 * how long it's waited for, and a page a site made itself instead of one at an address (a PDF, a print view). */
export const BLANK_MS = 1000;
const NO_ADDRESS = /^(?:about:blank)?$/i;
const MADE_HERE = /^(?:blob|data):/i;
/** How often a page's title that keeps changing is said to the app, at most. */
const TITLE_EVERY_MS = 1000;
const PICTURE_URL = /^data:image\/(jpeg|png);base64,/;

const ITEM = /^[A-Za-z0-9_.:-]{1,256}$/;
// The addresses an item can show: web pages, and a blank page (a new web item with nothing typed yet).
const SHOWN = /^(https?:\/\/|about:blank$)/i;

const plain = (url: unknown) => String(url ?? '').replace(/#.*$/, '').replace(/\/$/, '');

// The preview card (docs/PEEK-SPLIT.md §2): its page is the tab tagged CARD_ITEM in the profile's card window (`hostShow`
// with `role: 'card'`, which marks that window the card's). Never one of the app's library items: not in Margin's
// sidebar, not archived, not counted by its keys, until Expand (`promotePeek`, which tags it with the new item). A new
// tab in the card window (a link the page opens in one) becomes the card's page (`tabCreated`), the one before closed.
// The page's address and title as they change go to the app (`cardPage`), and a page there is told it's in the card's
// window (`cardWindow`: its Esc and ⌘↩ are the card's, content/peek.ts).
export const CARD_ITEM = 'peek-card';
/** A page's colour as `hostShow` gives it (content/page-color.ts), and how many tabs' are kept. */
export const PAGE_COLOR = /^#[0-9a-f]{6}$/;
const COLORS_KEPT = 500;

/** A picture in picture word run in a tab's content-script world (`Margin.content.pip`, content/core.ts), for a page
 * its messages no longer reach (this copy's background started again since its script began): its answer, null when
 * it couldn't run. */
export type PipInPage = (tabId: number, message: Record<string, unknown>) => Promise<{ ok?: boolean, why?: string } | null>;

// A window's place, whole or not at all.
type Placed = { left?: number, top?: number, width?: number, height?: number };
const rect = (w: (Placed & { type?: string }) | null | undefined) => (w && [w.left, w.top, w.width, w.height].every(Number.isFinite) ? { left: w.left, top: w.top, width: w.width, height: w.height } : null);

export function createHostedTabs(tabs: () => HostedTabsApi, shrink: Shrink = async (d) => d, push: (windowId: number, msg: Record<string, unknown>) => unknown = () => false, icon: (origin: string, href: string, windowId: number) => unknown = () => false, pipInPage: PipInPage = async () => null, moves: () => boolean = () => true) {
  const byItem = new Map<string, number>();
  // The tabs whose next window is to be a new tab, by their page's word (`opensTab`), and when it was said.
  type Said = { active: boolean, at: number };
  const opening = new Map<number, Said>();
  // New tabs with no address yet, until they have one (`targetAddress`) or have been blank for BLANK_MS: the tab each came
  // from, and that page's word of it (`opening`'s, which holds for a moment only).
  type Pending = { source: number, said: Said | null, timer?: ReturnType<typeof setTimeout> };
  const pendingTargets = new Map<number, Pending>();
  const waited = (tabId: number) => { const p = pendingTargets.get(tabId); clearTimeout(p?.timer); pendingTargets.delete(tabId); return p; };
  // ...and the tabs that came so in a popup of their own, which has an address bar (as any window a page opens): one
  // without made around each at once, in its place, their item's window then (`popupFor`).
  const inPopup = new Map<number, Promise<{ id?: number } | null>>();
  // Safari says no opener for a page's new tab (no `openerTabId`, no onCreatedNavigationTarget): the tab Margin last
  // showed in each of its windows (a show's, a retag's), taken as the opener of a page's new tab there; and the windows
  // a show is under way in, whose new tabs are the show's own, never a page's.
  const frontIn = new Map<number, number>();
  const showing = new Map<number, number>();
  // A shared host may take only the tab we reported, while it is still where it opened.
  const targets = new Map<number, { source: number, from: number, to: number }>();
  const cards = new Set<number>(); // the card windows (one per copy: its profile's)
  // The popups made for the app (Windows' item windows and the card's): Chromium puts a tab made in a popup into a normal
  // window (the person's), so none is ever left in one; the card's closed by blanking its page there instead.
  const popups = new Set<number>();
  // The windows made for the app (its `newWindow`), before any item is shown in them: with `shownIn` and `cards`, the
  // windows the app hosts (`isHosted`), whose state is the app's (Chromium's own "Margin full screen" leaves them
  // alone: background.ts).
  const made = new Set<number>();
  // Tabs of items that are a pin's or a favorite's in Margin.app's library (`hostShow`'s `pinned`): their pages'
  // links to other sites open in the preview card (auto-preview). The copy's own state doesn't have the library's pins.
  const pinnedTabs = new Set<number>();
  // Each item's tab's page colour, as its page said it (`pageColor`, content/page-color.ts): given to the app with the
  // tab's next show (`hostShow`'s `color`), for its quiet loader. Memory only, the newest COLORS_KEPT tabs.
  const colors = new Map<number, string>();
  // The tab picture in picture runs in (`pip` start), and its item: only its frames and state are passed on.
  let pipTab: { tabId: number, itemId: string } | null = null;
  const pipDrops = new Set<number>(); // the tabs whose dropped frames were said
  const tellPinned = (tabId: number, on: boolean) => { void tabs().sendMessage?.(tabId, { type: 'peekPinned', on })?.catch?.(() => {}); };
  const tellPage = (tabId: number, on: boolean) => { void tabs().sendMessage?.(tabId, { type: 'cardWindow', on })?.catch?.(() => {}); };
  const sayCard = (tab: Tab & { title?: string, incognito?: boolean }, completed = false) => {
    if (tab.windowId == null) return;
    push(tab.windowId, { type: 'cardPage', ...(completed && !tab.incognito && tab.url ? { loaded: true } : {}), url: tab.url || tab.pendingUrl || '', title: String(tab.title ?? '').slice(0, 300) });
  };
  // A tab left in a window that would have none (a window with no tab closes, and it's Margin's): a blank one.
  // (One helper for every move, close and Expand that would empty one of Margin's windows: a split's pane window, the
  // card's, main's. Its creation heard by `tabCreated` is Margin's own: never taken for the card's page.)
  const blanking = new Map<number, number>();
  async function leaveBlank(windowId: number, t = tabs) {
    if (popups.has(windowId)) return;
    const left = await t().query({ windowId }).catch(() => [] as Tab[]);
    if (left.length > 1) return;
    blanking.set(windowId, (blanking.get(windowId) ?? 0) + 1);
    await t().create({ windowId, url: 'about:blank', active: false }).catch(() => null);
    setTimeout(() => { const n = (blanking.get(windowId) ?? 1) - 1; if (n > 0) blanking.set(windowId, n); else blanking.delete(windowId); }, 1000);
  }
  // The browser's own page over an item's (`browserPage`, `ownPage`): one at a time. One the person opened stays while another
  // app is in front.
  let pageWindow: number | null = null, pageStays = false, pageAt = 0, pageOver: number | null = null, pageGone: number | null = null;
  let pageOpens: Promise<unknown> | null = null; // the window `browserPage` makes, its tab heard of before the window's id is known
  // The tabs just made, the window with the keys, and the item's that had them before it.
  const born = new Map<number, number>();
  let ordinary = false; // an ordinary window has been there in this run
  let restoring = false; // the person's windows of the last time opened again, by a window made for an item (`toolbar`)
  let keysIn: number | null = null, before: { windowId: number, at: number } | null = null;
  // What an extension opened in an item's window while its toolbar was in: not the item's, so a window of its own. A web
  // page's first left to the app, which takes it as a new item (`createdTarget`).
  async function sortOut(windowId: number, wins: HostedWindowsApi, at: Bounds | null, web: boolean) {
    const left = (await tabs().query({ windowId }).catch(() => [] as Tab[])).filter((t) => t.id != null && !tagged(t.id));
    for (const t of left) {
      const url = String(t.pendingUrl || t.url || '');
      if (/^https?:/i.test(url) && !web) continue;
      if (!url || url === 'about:blank' || isNewTabPage(url)) await tabs().remove(t.id!).catch(() => {});
      else await over(t, url, at, wins);
    }
    return left.length > 0;
  }
  // One of the browser's own pages, from the tab it opened in to a window over the item's: the tab moved, or, where it may not
  // (`moves`), its address opened there and the tab closed. That window's id.
  const overs = new Set<number>();
  async function over(tab: Tab, url: string, at: Bounds | null, wins: HostedWindowsApi): Promise<number | null> {
    const move = moves();
    const win = wins.create({ type: 'popup', ...(move ? { tabId: tab.id } : { url }), focused: true, ...(at ? inside(at) : {}) })
      .catch((e: unknown) => { appLog(`the browser's own page left where it opened: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return null; });
    const known = pageOpens = win.then((w) => {
      if (w?.id != null) overs.add(w.id);
      if (pageOpens === known) pageOpens = null;
    });
    await known;
    const id = (await win)?.id ?? null;
    if (id != null && !move) await tabs().remove(tab.id!).catch(() => {});
    return id;
  }
  // (Not waited for: Firefox never answers one that closes at once, handoff.ts `closesWindow`.)
  function pageGoes(wins: { remove(id: number): Promise<unknown> }) {
    const its = pageGone = pageWindow;
    pageWindow = null;
    if (its != null) void wins.remove(its).catch(() => {});
  }
  const heard = async (yes: () => boolean, ms: number) => { for (const until = Date.now() + ms; !yes() && Date.now() < until;) await wait(30); };
  // The item's window in front, and macOS on its Desktop again: where another of the browser's had the keys on its own Desktop,
  // macOS went there with it, and a window is made on the Desktop that's shown.
  async function backTo(windowId: number, wins: HostedWindowsApi) {
    void wins.update?.(windowId, { focused: true }).catch(() => {});
    await wait(RESTORED_MS.back);
  }
  const inside = (b: Bounds): Bounds => {
    const width = Math.max(320, Math.min(BROWSER_PAGE.width, b.width - 2 * BROWSER_PAGE.margin)), height = Math.max(240, Math.min(BROWSER_PAGE.height, b.height - 2 * BROWSER_PAGE.margin));
    return { left: Math.round(b.left + (b.width - width) / 2), top: Math.round(b.top + (b.height - height) / 2), width, height };
  };
  const tagged = (tabId: number) => [...byItem.values()].includes(tabId);
  const hosts = (windowId: number) => made.has(windowId) || shownIn.has(windowId) || cards.has(windowId);
  // Margin's history (margin-core session/visits.rs and library/history.rs, whose rules decide what's kept): a page
  // loaded in a tab of an item Margin.app hosts, said to it as `visit { itemId, tabId, url, title, load }`, from the tab
  // changes heard here already (no watcher of its own): a load done (`complete`, at the address it ended on: a
  // redirect's hops never), a site's own address change of a page already loaded (`load` again: the app counts the
  // same page in a short while once), and the title it gets as it loads (`load: false`, the page said loaded first).
  // Never a private window's tab, a tab that isn't an item's (the person's own), one outside the windows the app hosts,
  // or the preview card's. Only web pages: the app takes no other, so none is sent.
  const visits = new Map<number, string>(); // tab → the address and title last said ("url\ntitle")
  // A title that keeps changing (a timer, a chat blinking "(1) New message") is said at once, then once a second at most, its
  // last always: for each one the app draws its row again and saves its tabs.
  const titles = new Map<number, { waits: (() => void) | null }>();
  function sayTitle(tabId: number, say: () => void) {
    const under = titles.get(tabId);
    if (under) { under.waits = say; return; }
    const mine: { waits: (() => void) | null } = { waits: null };
    titles.set(tabId, mine);
    const next = () => setTimeout(() => {
      const last = mine.waits;
      mine.waits = null;
      if (!last) { titles.delete(tabId); return; }
      last();
      next();
    }, TITLE_EVERY_MS);
    say();
    next();
  }
  const adopted = new Set<number>(); // the tabs a page opened, an item's since: in no window of the app's yet
  // One such whose page had loaded before it was the item's (a quick one's): its load is said once it's in one (one opened behind is shown
  // only when it's picked).
  function loadedBefore(tabId: number, tab: Tab & { title?: string, status?: string, incognito?: boolean }) {
    if (adopted.delete(tabId) && tab.status === 'complete' && !visits.has(tabId)) visit(tabId, { status: 'complete' }, tab);
  }
  // Autoplay can be reported before the initial load finishes. Retain only the matching pending page.
  type Activity = 'audio' | 'video' | 'download';
  const pendingActivity = new Map<number, { item: string, url: string, kinds: Set<Activity> }>();
  const hostedWindow = (id: number) => made.has(id) || shownIn.has(id) || cards.has(id);
  const hostedItemTab = (tabId: number, windowId: number) => {
    const item = [...byItem.entries()].find(([, t]) => t === tabId)?.[0];
    return !!item && item !== CARD_ITEM && hostedWindow(windowId);
  };
  function visit(tabId: number, change: { url?: string, title?: string, status?: string }, tab: Tab & { title?: string, status?: string, incognito?: boolean }) {
    const item = [...byItem.entries()].find(([, t]) => t === tabId)?.[0];
    if (!item || item === CARD_ITEM || tab?.incognito === true || tab?.windowId == null || !hostedWindow(tab.windowId)) return;
    const url = typeof tab.url === 'string' && tab.url.length <= 8192 ? tab.url : '';
    const title = String(tab.title ?? '').slice(0, 300);
    // (A page the site made itself: its name alone, once it has one. Never in the history.)
    const windowId = tab.windowId;
    const titled = (address: string) => sayTitle(tabId, () => { if (byItem.get(item) === tabId) push(windowId, { type: 'visit', itemId: item, tabId, url: address, title, load: false }); });
    if (MADE_HERE.test(url) && change.title && title) titled('');
    if (!/^https?:\/\//i.test(url)) return;
    const both = `${url}\n${title}`;
    const load = change.status === 'complete' || (!!change.url && change.status === undefined && tab.status === 'complete');
    if (!load) {
      // (A title: only for the page said loaded in this tab, and a new one.)
      const was = visits.get(tabId);
      if (change.title === undefined || was == null || !was.startsWith(`${url}\n`) || was === both) return;
    }
    visits.delete(tabId);
    visits.set(tabId, both);
    if (visits.size > 500) visits.delete(visits.keys().next().value!);
    if (!load) return titled(url);
    const under = titles.get(tabId);
    if (under) under.waits = null; // (the page before's, or said here)
    push(tab.windowId, { type: 'visit', itemId: item, tabId, url, title, load });
    const pending = pendingActivity.get(tabId);
    pendingActivity.delete(tabId);
    if (pending?.item === item && pending.url === url) {
      for (const activity of pending.kinds) push(tab.windowId, { type: 'visit', itemId: item, tabId, url, activity, load: false });
    }
  }
  // A hosted item's sound, for Margin's rows (the mini player, Unmute: margin-core session/route.rs `item_sound`): its
  // tab's own `audible` and `mutedInfo`, said as `hostSound { itemId, audible, muted }` when they change (the tab changes
  // heard here already) and at a show (from the tab the show has: no call of its own), only when it differs from what
  // was last said (quiet and not muted at first: nothing). The same windows as `visit`'s: never the person's own tab, a
  // private window's, one outside the windows the app hosts, the card's. (Not the copy's own state: it keeps none.)
  const sounds = new Map<number, string>(); // tab → "audible,muted" last said
  function sound(tabId: number, tab: Tab & { audible?: boolean, mutedInfo?: { muted?: boolean }, incognito?: boolean }) {
    const item = [...byItem.entries()].find(([, t]) => t === tabId)?.[0];
    if (!item || item === CARD_ITEM || tab?.incognito === true || tab?.windowId == null || !hostedWindow(tab.windowId)) return;
    const audible = tab.audible === true;
    const muted = tab.mutedInfo?.muted === true;
    const now = `${audible},${muted}`;
    if ((sounds.get(tabId) ?? 'false,false') === now) return;
    sounds.delete(tabId);
    sounds.set(tabId, now);
    if (sounds.size > 500) sounds.delete(sounds.keys().next().value!);
    push(tab.windowId, { type: 'hostSound', itemId: item, audible, muted });
  }
  // The windows the app has shown items in (its hosted windows of this profile: main, a card, a split's panes; docs/
  // PEEK-SPLIT.md §1): a tab of an item in one of them, asked for in another, is moved there, never made again.
  const shownIn = new Set<number>();
  // The address each window Margin.app asked for at a page was made at (`newWindow { url }`: a profile's main window
  // opened at the page of the item being shown, never Safari's start page first, which showed for a frame as the app
  // opened its hole, before the item's tab replaced it: the real screen, 2026-12-10). Its lone tab, untagged, is the
  // item's at the window's first show when the item is at that address (nothing made, nothing to replace), else
  // replaced as a blank one is. Forgotten at that first show.
  const madeAt = new Map<number, string>();
  // Where this copy last showed each item: its tab and that window (a show's end; a tab attached to another window
  // since: that one, `tabAttached`). Only a hint for the next show in the same window, which then brings the tab to
  // the front with its one Safari call and takes it only if Safari's answer has it there (`showIn`); the tag
  // (`byItem`) is what says which tab is the item's.
  const placed = new Map<string, { tabId: number, windowId: number }>();
  const placedIn = (itemId: string, win: number) => {
    const p = placed.get(itemId);
    return p && p.windowId === win && byItem.get(itemId) === p.tabId ? p.tabId : null;
  };
  // A tab sent to an address. Under Safari's own warning ("This Connection Is Not Secure": its tab only goes on loading),
  // Safari spends that on closing the warning and stays at the page under it, done at once (27.3, 2026-12-25): sent again.
  // (`tab`, as read just before.) A page merely slow to come isn't done that soon.
  async function goTo(tab: Tab, url: string, t = tabs) {
    await t().update(tab.id!, { url, active: true });
    if (tab.status === 'loading') void (async () => {
      for (const ms of BACK_UNDER_MS) {
        await new Promise((r) => { setTimeout(r, ms); });
        const now = await tabs().get(tab.id!).catch(() => null);
        if (!now) return;
        if (now.status !== 'complete') continue;
        if (plain(now.url || now.pendingUrl) !== plain(url)) await tabs().update(tab.id!, { url }).catch(() => null);
        return;
      }
    })();
  }
  // The item's tagged tab `tab` (read by the caller), in another of those windows, moved into `win` (keeps its page:
  // logins, scroll, history). A tab alone in its window gets a blank one left behind first (a window with no tab
  // closes, and it's Margin's).
  async function moveHere(tab: Tab | null, win: number, t = tabs): Promise<Tab | null> {
    const move = t().move;
    if (!move) return null;
    if (tab?.id == null || tab.windowId == null || tab.windowId === win || !shownIn.has(tab.windowId)) return null;
    await leaveBlank(tab.windowId, t);
    const moved = await move.call(t(), tab.id, { windowId: win, index: -1 }).catch(() => null);
    if (moved?.id == null) return null;
    return { ...moved, windowId: moved.windowId ?? win };
  }
  // The item's tagged tab, if it's still open in `windowId` (any window when null).
  async function own(itemId: string, windowId: number | null, t = tabs) {
    const id = byItem.get(itemId);
    if (id == null) return null;
    const tab = await t().get(id).catch(() => null);
    if (tab?.id === id && (windowId == null || tab.windowId === windowId)) return tab;
    byItem.delete(itemId);
    return null;
  }
  // An item's tab for a request that names its item (the mini player's `hostMedia`, picture in picture's `hostPip`): its
  // tag; else (this copy started again since: its tags gone, every tab with a new id, and an id from before may be
  // another tab's now) the tab `tabId` names, only when it shows the item's address `url` (none sent: as before); else
  // the one untagged tab at that address (the audible one when several are). More than one: none, never a guess. The
  // tab found is kept as the item's; `found` is told when it was found by its address.
  async function itemTab(itemId: string, tabId: unknown, url: unknown, t = tabs, found?: (tab: number, there: number) => void) {
    const address = typeof url === 'string' && SHOWN.test(url) && url.length <= 8192 ? plain(url) : null;
    const at = (tab: Tab | null) => address == null || (tab != null && plain(tab.url || tab.pendingUrl) === address);
    let tab = await own(itemId, null, t);
    if (!tab && Number.isInteger(tabId) && !tagged(tabId as number)) {
      tab = await t().get(tabId as number).catch(() => null);
      if (tab && tab.id === tabId && at(tab)) byItem.set(itemId, tabId as number); else tab = null;
    }
    if (!tab && address != null) {
      const list = (await t().query({}).catch(() => [] as Tab[])).filter((x) => x.id != null && !tagged(x.id) && at(x));
      const audible = list.filter((x) => (x as Tab & { audible?: boolean }).audible === true);
      tab = list.length === 1 ? list[0] : audible.length === 1 ? audible[0] : null;
      if (tab?.id != null) {
        byItem.set(itemId, tab.id);
        found?.(tab.id, list.length);
      }
    }
    return tab?.id == null ? null : tab;
  }
  // A new tab's opener when the browser says none (Safari): in one of the app's windows (an item shown there; never
  // the card's, a popup, one the person's), not a show's own tab or a blank one left by a move, nor a new-tab page
  // (⌘T, handed back: handlers.ts), the tab Margin last showed there while it's still an item's. Else none.
  function openerIn(tab: Tab, url: string | undefined) {
    const win = tab.windowId;
    if (tab.id == null || win == null || !shownIn.has(win) || cards.has(win) || popups.has(win)) return undefined;
    if (showing.has(win) || blanking.has(win) || (url && isNewTabPage(url))) return undefined;
    const front = frontIn.get(win);
    return front != null && front !== tab.id && tagged(front) ? front : undefined;
  }

  return {
    /** A new window made around an item's tab open in another of Margin's windows (a split's pane window, docs/
     * PEEK-SPLIT.md §4): the tab moved in as the window is made (keeps its page), so no blank page is ever its first —
     * Safari puts the keys in a new window's address field, which keeps its full-screen toolbar down over the page (the
     * real screen, 2026-11-21: a pane opened blank, its tab moved in after, the toolbar stayed down). A tab alone in its
     * window gets a blank one left behind first. Null: no such tab, or the browser didn't take it (the caller opens the
     * window as before). */
    async windowAround<W extends { id?: number }>(itemId: string, create: (props: { tabId: number, focused: boolean, state?: string }) => Promise<W | null>, full: boolean): Promise<W | null> {
      const tab = await own(itemId, null);
      if (tab?.id == null || tab.windowId == null || !shownIn.has(tab.windowId)) return null;
      await leaveBlank(tab.windowId);
      const props = { tabId: tab.id, focused: true };
      const win = (full ? await create({ ...props, state: 'fullscreen' }).catch(() => null) : null) ?? await create(props).catch(() => null);
      if (win?.id == null) return null;
      shownIn.add(win.id);
      return win;
    },
    /** An item's own popup (Windows' item windows, `itemWindowType: "popup"`; docs/HOSTED-WINDOWS-CHROMIUM.md §4.4):
     * Chromium never moves a tab into a popup, so it's made around the item's own tab wherever it is (its page kept: no
     * reload), a blank left in a Margin window it would empty; an item with no tab: at its address, that tab tagged as
     * the item's. With its tab's title once its page is drawn (the app finds the window by it and its bounds: its
     * title is the page's, never Margin's mark). Null: no address it may open, or the browser refused. */
    async popupFor<W extends { id?: number, tabs?: (Tab & { title?: string, status?: string })[] }>(itemId: string, url: string, create: (props: Record<string, unknown>) => Promise<W | null>): Promise<{ win: W, title?: string, there?: boolean } | null> {
      const tab = await own(itemId, null);
      let win: W | null;
      // (Made already, as its page opened it: that one, never another around it.)
      const its = tab?.id != null ? await inPopup.get(tab.id) as W | null | undefined : null;
      if (tab?.id != null) inPopup.delete(tab.id);
      // (Refused: said in the copy's log, the caller makes a window as before.)
      const refused = (e: unknown) => { appLog(`an item's popup not made: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return null; };
      if (its?.id != null) win = its;
      else if (tab?.id != null && tab.windowId != null) {
        if (shownIn.has(tab.windowId)) await leaveBlank(tab.windowId);
        win = await create({ type: 'popup', tabId: tab.id, focused: true }).catch(refused);
      } else {
        if (typeof url !== 'string' || !SHOWN.test(url) || url.length > 8192) return null;
        win = await create({ type: 'popup', url, focused: true }).catch(refused);
        const first = win?.tabs?.[0];
        if (first?.id != null) byItem.set(itemId, first.id);
      }
      if (win?.id == null) return null;
      shownIn.add(win.id);
      popups.add(win.id);
      if (tab?.id != null && adopted.has(tab.id)) await tabs().get(tab.id).then((t) => loadedBefore(tab.id!, t), () => {});
      const first = win.tabs?.[0];
      const title = first?.status === 'complete' && first.title ? String(first.title).slice(0, 512) : '';
      return { win, ...(title ? { title } : {}), ...(its?.id != null ? { there: true } : {}) };
    },
    /** The browser's toolbar in an item's window for a moment (`hostToolbar`, the Mac's): its page has a popup, which
     * has none, and a window's kind is given at its making, so a window of the other kind is made around its tab (its page
     * kept, nothing loaded again) and the emptied one goes by itself. `on` false: a popup again. That way already, or no
     * `on` (only asked how it is): as it is. With its page's size (`page`): what's beside it (an extension's side panel) and
     * above it (the person's bookmarks) is known by that. `background`: out of sight, never the keys. Null: no such tab, or
     * the browser refused. */
    async toolbar({ itemId, on, bounds, background }: { itemId?: unknown, on?: unknown, bounds?: unknown, background?: unknown }, wins: HostedWindowsApi): Promise<{ windowId: number, bounds: Bounds | null, page: { width: number, height: number } | null, color?: string, behind?: boolean } | null> {
      if (typeof itemId !== 'string' || !ITEM.test(itemId) || itemId === CARD_ITEM) throw new Error('no item');
      const tab = await own(itemId, null);
      const from = tab?.windowId;
      if (tab?.id == null || from == null || !shownIn.has(from)) return null;
      const was = await wins.get(from).catch(() => null);
      if (!was) return null;
      const page = tab.width! > 0 && tab.height! > 0 ? { width: tab.width!, height: tab.height! } : null;
      if (typeof on !== 'boolean' || (was.type === 'normal') === on) return { windowId: from, bounds: boundsOf(was), page, ...(colors.has(tab.id) ? { color: colors.get(tab.id)! } : {}), ...(tab.active === false ? { behind: true } : {}) };
      const at = boundsOf(bounds) ?? boundsOf(was);
      const make = () => wins.create({ type: on ? 'normal' : 'popup', tabId: tab.id, focused: background !== true, ...at })
        .catch((e: unknown) => { appLog(`an item's window with${on ? '' : 'out'} the toolbar not made: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return null; });
      restoring = on === true;
      let win = await make();
      // (Firefox puts the windows and tabs of the person's last time into a run's first ordinary window, where it's set to
      // open them again or it crashed: that window is theirs, and the item's is the next.)
      if (on && win?.id != null && (await tabs().query({ windowId: win.id }).catch(() => [] as Tab[])).some((t) => t.id !== tab.id)) {
        const theirs = win.id;
        appLog(`window ${theirs} has the person's tabs of the last time: left to them`);
        win = await make();
        await heard(() => keysIn === theirs, RESTORED_MS.gone);
        if (win?.id != null && background !== true) await backTo(win.id, wins); // (before anything is pressed)
        born.clear();
      }
      if (on) ordinary = true;
      restoring = false;
      if (win?.id == null) return null;
      shownIn.add(win.id);
      made.add(win.id);
      if (!on) popups.add(win.id);
      frontIn.set(win.id, tab.id);
      placed.delete(itemId);
      if (!on && await sortOut(from, wins, at, false)) setTimeout(() => { void sortOut(from, wins, at, true); }, LEFT_OVER_MS);
      return { windowId: win.id, bounds: boundsOf(win), page: null };
    },
    /** The page in front in one of the app's windows: held where it is on the screen (background/hold.ts), or let go; no `on`: once it's drawn there. */
    async hold({ windowId, on }: { windowId?: unknown, on?: unknown }, hold: (tabId: number, on?: boolean) => Promise<boolean>): Promise<{ held: boolean }> {
      if (typeof windowId !== 'number' || on !== undefined && typeof on !== 'boolean' || !hostedWindow(windowId)) return { held: false };
      // (An extension's own tab may be in front in it by now: the item's, behind that one.)
      const its = (await tabs().query({ windowId }).catch(() => [] as Tab[])).filter((t) => t.id != null && tagged(t.id)), tab = its.find((t) => t.active) ?? its[0];
      return { held: tab?.id != null && await hold(tab.id, on) };
    },
    /** Whether an ordinary window of the browser's is there (`hostOrdinaryWindow`, asked before the first `toolbar`). Without one,
     * a browser set to open the person's last windows again puts them into the next one made. `waits`: those being opened now,
     * answered once they're all there. */
    async ordinaryWindow({ waits }: { waits?: unknown }, wins: HostedWindowsApi): Promise<{ there: boolean }> {
      const count = async () => (await wins.getAll?.({ windowTypes: ['normal'] }).catch(() => []))?.length ?? 0;
      let now = await count();
      for (let since = Date.now(), until = since + (waits === true ? LAST_MS.most : 0); Date.now() < until && !(now && Date.now() - since >= LAST_MS.settled);) {
        await wait(50);
        const n = await count();
        if (n !== now) [now, since] = [n, Date.now()];
      }
      return { there: now > 0 };
    },
    /** The browser's own page about an item's site (what it may do there), or its extensions' page (`hostBrowserPage`): in a
     * window of its own over the item's, until something else is in front (`windowFocused`). The site is its tab's own.
     * `extensionId`: this extension's. */
    async browserPage({ itemId, page, url: settings }: { itemId?: unknown, page?: unknown, url?: unknown }, wins: HostedWindowsApi, extensionId?: string): Promise<{ windowId: number } | null> {
      if (page === 'settings') {
        // No page needs to be open. Only the built-in settings page may come from the app, or this extension's own page among
        // the browser's extensions (its switch for private windows is there: ShellBrowsers.swift `privateSwitch`).
        const its = typeof settings === 'string' ? /^(?:chrome|edge|brave):\/\/(?:settings\/|extensions\/\?id=([a-p]{32}))$/.exec(settings) : null;
        if (typeof settings !== 'string' || !its || its[1] && its[1] !== extensionId) throw new Error('not a settings page');
        pageGoes(wins);
        const win = wins.create({ type: 'popup', url: settings, focused: true, width: BROWSER_PAGE.width, height: BROWSER_PAGE.height }).catch(() => null);
        const known = pageOpens = win.then((w) => {
          if (w?.id != null) [pageWindow, pageStays, pageOver, pageAt] = [w.id, true, null, Date.now()];
          if (pageOpens === known) pageOpens = null;
        });
        await known;
        const id = (await win)?.id;
        return id == null ? null : { windowId: id };
      }
      if (typeof itemId !== 'string' || !ITEM.test(itemId) || itemId === CARD_ITEM) throw new Error('no item');
      if (typeof page !== 'string' || !BROWSER_PAGES.has(page)) throw new Error('not a page of the browser\'s');
      const tab = await own(itemId, null);
      if (tab?.windowId == null || !shownIn.has(tab.windowId)) return null;
      let origin = '';
      try { origin = new URL(tab.url ?? '').origin; } catch { /* no page */ }
      if (page === 'site' && !/^https?:/.test(origin)) return null;
      const at = boundsOf(await wins.get(tab.windowId).catch(() => null));
      pageGoes(wins);
      const url = page === 'site' ? `chrome://settings/content/siteDetails?site=${encodeURIComponent(origin)}` : 'chrome://extensions/';
      const win = wins.create({ type: 'popup', url, focused: true, ...(at ? inside(at) : {}) })
        .catch((e: unknown) => { appLog(`the browser's own page not opened: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return null; });
      const known = pageOpens = win.then((w) => {
        if (w?.id != null) [pageWindow, pageStays, pageOver] = [w.id, false, tab.windowId!];
        if (pageOpens === known) pageOpens = null;
      });
      await known;
      const id = (await win)?.id;
      return id == null ? null : { windowId: id };
    },
    /** A page of the browser's own the person opened from an item's page (⌘, the menus): no popup takes a new tab, so the
     * browser puts it in an ordinary window, one made for it or the person's. In a window over the item's instead, as the
     * ones above. Asked as a tab is made (`fresh`) and as it has its address. Whether it was. */
    async ownPage(tab: Tab, wins: HostedWindowsApi, fresh = false): Promise<boolean> {
      const now = Date.now(), url = String(tab.pendingUrl || tab.url || '');
      if (tab.id == null) return false;
      if (fresh) { for (const [t, at] of born) if (now - at > OWN_PAGE_MS) born.delete(t); born.set(tab.id, now); }
      const at = born.get(tab.id), its = tab.windowId;
      if (at == null || !OWN_PAGE.test(url)) return false;
      if (pageOpens) await pageOpens; // (Margin's own on its way, whose tab this may be: not the person's)
      if (now - at > OWN_PAGE_MS || its == null || hosts(its) || its === pageWindow || overs.has(its) || tagged(tab.id)) return false;
      const from = keysIn != null && shownIn.has(keysIn) ? keysIn : before && now - before.at < OWN_PAGE_MS ? before.windowId : null;
      if (from == null || !shownIn.has(from)) return false;
      const itsPlace = boundsOf(await wins.get(from).catch(() => null));
      const all = await tabs().query({ windowId: its }).catch(() => [] as Tab[]);
      // (The one opened is in front in its window. The others made with it are the person's of the last time, `toolbar`, which
      // are theirs too as this one goes.)
      if (restoring || !born.has(tab.id) || !all.some((t) => t.id === tab.id && t.active)) return false;
      // (A window made for it closes once the new one is in front, with what else a new window has: nothing, or its first pages,
      // as old as this one. Closed by the move, it would give the keys to whichever page of the browser's is next. A run's first
      // ordinary window may have the person's own tabs in it, whose addresses aren't known yet: closed only with nothing or a
      // new tab's page beside this one. Where its tab doesn't move, Brave, a window with two tabs left asks before it closes: left too.)
      const rest = all.filter((t) => t.id !== tab.id), first = !ordinary, move = moves();
      const mine = (move || rest.length < 2) && rest.every((t) => now - (born.get(t.id!) ?? 0) < OWN_PAGE_MS) && (!first || rest.length < 2 && rest.every((t) => NEW_TAB.test(String(t.pendingUrl || t.url || ''))));
      ordinary = true;
      born.clear();
      pageGoes(wins);
      // (In a window of the person's: it may be on another Desktop, or, of the last time, about to be put there.)
      if (!mine) {
        if (first) {
          void wins.update?.(from, { focused: true }).catch(() => {});
          await heard(() => keysIn === from, RESTORED_MS.gone / 2);
          await heard(() => keysIn === its, RESTORED_MS.gone);
        }
        await backTo(from, wins);
      }
      if (move && !rest.length) rest.push(...[await tabs().create({ windowId: its, url: 'about:blank', active: false }).catch(() => null)].filter((t) => t != null));
      const id = await over(tab, url, itsPlace, wins);
      if (id == null) return false;
      [pageWindow, pageStays, pageAt, pageOver] = [id, true, Date.now(), from];
      const left = mine ? await tabs().query({ windowId: its }).catch(() => [] as Tab[]) : [];
      if (left.length && left.every((t) => rest.some((r) => r.id === t.id))) void wins.remove(its).catch(() => {});
      return true;
    },
    /** Another window in front (`windows.onFocusChanged`): the browser's own page over an item's goes. */
    windowFocused(windowId: number, wins: { remove(id: number): Promise<unknown>, update?(id: number, to: Record<string, unknown>): Promise<unknown> }) {
      if (keysIn != null && keysIn !== windowId && shownIn.has(keysIn)) before = { windowId: keysIn, at: Date.now() };
      keysIn = windowId;
      if (pageWindow == null || windowId === pageWindow || pageStays && windowId < 0) return;
      // (The person's window it opened in, on another Desktop, still has the keys coming as macOS goes there; and Chrome gives them
      // to the item's as the window it opened in closes: back to the page.)
      if (pageStays && Date.now() - pageAt < (hosts(windowId) ? OWN_PAGE_MS / 2 : OWN_PAGE_MS)) return void wins.update?.(pageWindow, { focused: true }).catch(() => {});
      pageGoes(wins);
    },
    async createdTarget(tab: Tab & { openerTabId?: number }, windows: { get(id: number): Promise<{ type?: string }> }) {
      const url = tab.pendingUrl || tab.url;
      const sourceTabId = tab.openerTabId ?? openerIn(tab, url);
      if (tab.id == null || sourceTabId == null || !tagged(sourceTabId) || cards.has(tab.windowId ?? -1)) return false;
      // (Never given up here: what else opens a blank tab in Safari can't be told from a page's.)
      if (!url || NO_ADDRESS.test(url)) {
        pendingTargets.set(tab.id, { source: sourceTabId, said: null });
        return false;
      }
      return this.navigationTarget({ sourceTabId, tabId: tab.id, url }, windows);
    },
    /** A new tab's address, once it has one. */
    async targetAddress(tabId: number, url: string, windows: { get(id: number): Promise<{ type?: string }> }) {
      if (!pendingTargets.has(tabId) || NO_ADDRESS.test(url)) return false;
      const { source, said } = waited(tabId)!;
      return this.navigationTarget({ sourceTabId: source, tabId, url }, windows, said);
    },
    /** A page of an item's said the window it opens next is a tab (content/new-tabs.ts), in front or not. */
    opensTab(tabId: number, active: boolean) { if (tagged(tabId)) opening.set(tabId, { active, at: Date.now() }); },
    forgetTarget(tabId: number) { waited(tabId); targets.delete(tabId); opening.delete(tabId); adopted.delete(tabId); inPopup.delete(tabId); },
    /** A new tab a page opened (`webNavigation.onCreatedNavigationTarget`: a `target=_blank` link, `window.open`, a
     * middle or Ctrl click): said to the app (`hostTabOpened`, for the source's window) when its source is a Margin
     * item's tab in a window the app hosts, with the new tab's window's type (a page's own sized window is a `popup`:
     * the app leaves it as the browser's) and whether it's in front. The app makes it an item (margin-core
     * session/tab_opened.rs) and takes the tab as its own (`adopt`). Whether it was said.
     * A tab with no address yet is waited for (`held`: what its page had said of it by then); one still blank after BLANK_MS
     * (`still`), or at an address only its own page has, in a window of its own: that page's, kept with it as a sized one. */
    async navigationTarget(d: { sourceTabId?: number, tabId?: number, url?: string, still?: boolean }, windows: { get(id: number): Promise<{ type?: string }>, create?(p: Record<string, unknown>): Promise<{ id?: number } | null | undefined> }, held?: Said | null): Promise<boolean> {
      const { sourceTabId, tabId } = d;
      if (sourceTabId == null || tabId == null) return false;
      const opener = [...byItem.entries()].find(([, t]) => t === sourceTabId)?.[0];
      if (!opener || opener === CARD_ITEM || tagged(tabId)) return false;
      let said = held ?? null;
      if (held === undefined) {
        const word = opening.get(sourceTabId);
        opening.delete(sourceTabId);
        if (word && Date.now() - word.at < OPENING_MS) said = word;
      }
      let url = typeof d.url === 'string' ? d.url.slice(0, 8192) : '';
      // (Kept before anything is asked: its address can come meanwhile.)
      const mine: Pending | null = NO_ADDRESS.test(url) && !d.still ? { source: sourceTabId, said } : null;
      if (mine) pendingTargets.set(tabId, mine);
      const source = await tabs().get(sourceTabId).catch(() => null);
      const tab = source?.windowId != null && shownIn.has(source.windowId) ? await tabs().get(tabId).catch(() => null) : null;
      const w = tab?.windowId != null ? await windows.get(tab.windowId).catch(() => null) : null;
      if (mine && pendingTargets.get(tabId) !== mine) return false; // (it came: said with it, or the tab gone)
      if (source?.windowId == null || tab?.windowId == null || !w || targets.has(tabId) || tagged(tabId)) {
        if (mine) waited(tabId);
        return false;
      }
      const sized = w.type === 'popup' && !said;
      if (mine) {
        const now = String(tab.pendingUrl || tab.url || '').slice(0, 8192);
        // (A sign-in's window often opens blank too: the app keeps it with its item from the start.)
        if (!sized && NO_ADDRESS.test(now)) {
          mine.timer = setTimeout(() => {
            if (pendingTargets.get(tabId) !== mine) return;
            waited(tabId);
            void this.navigationTarget({ ...d, still: true }, windows, said);
          }, BLANK_MS);
          return false;
        }
        waited(tabId);
        if (!sized) url = now;
      }
      const popup = sized || w.type === 'popup' && (d.still === true || MADE_HERE.test(url));
      const asTab = popup ? null : said;
      if (!popup) targets.set(tabId, { source: sourceTabId, from: tab.windowId, to: source.windowId });
      // (A page's own window: its bounds and title, which the app finds it by to keep it with its item.)
      const bounds = popup ? rect(w) : null;
      const there = !!asTab && w.type === 'popup' && !!windows.create;
      if (there) {
        // (Where the window it's opened from is, as big; a place mostly off the screen is refused: wherever the browser puts
        // it, the app places it.)
        const around = (at: object) => windows.create!({ type: 'popup', tabId, ...at });
        inPopup.set(tabId, windows.get(source.windowId).then(rect, () => null)
          .then((at) => at ?? rect(w)).then((at) => (at ? around(at).catch(() => around({})) : around({}))).then((n) => n ?? null, () => null));
      }
      // (Safari's PDF or image a site made: its row has only this name, no address.)
      const title = (popup || MADE_HERE.test(url)) && typeof (tab as { title?: string }).title === 'string' ? (tab as { title: string }).title.slice(0, 512) : '';
      push(source.windowId, { type: 'hostTabOpened', openerItemId: opener, tabId, url, active: asTab ? asTab.active : tab.active === true, windowType: popup ? 'popup' : 'normal', ...(there ? { there } : {}), ...(bounds ? { bounds } : {}), ...(title ? { title } : {}) });
      return true;
    },
    /** A page's new tab behind (a ⌘ or middle click in Chromium, engines/chromium/new-tabs-page.ts): made here, a popup with
     * neither the keys nor the front, where the page's own window is; opened by the page it comes over it for a moment (a tenth
     * of a second, 2026-12-27). It says nothing of where it came from (no referrer), as an address typed. False: not an
     * item's page, or refused: the page opens it. */
    async opensBehind(sourceTabId: number, url: unknown, windows: { get(id: number): Promise<{ type?: string }>, create(p: Record<string, unknown>): Promise<{ id?: number, tabs?: { id?: number }[] } | null | undefined> }): Promise<boolean> {
      const opener = [...byItem.entries()].find(([, t]) => t === sourceTabId)?.[0];
      if (!opener || opener === CARD_ITEM || typeof url !== 'string' || !/^https?:/i.test(url) || url.length > 8192) return false;
      const source = await tabs().get(sourceTabId).catch(() => null);
      if (source?.windowId == null || !shownIn.has(source.windowId)) return false;
      const at = await windows.get(source.windowId).then(rect, () => null);
      const make = (at: object) => windows.create({ type: 'popup', url, focused: false, ...at });
      const win = await (at ? make(at).catch(() => make({})) : make({})).catch(() => null);
      const tab = win?.tabs?.[0]?.id;
      if (win?.id == null || tab == null) return false;
      inPopup.set(tab, Promise.resolve(win));
      push(source.windowId, { type: 'hostTabOpened', openerItemId: opener, tabId: tab, url, active: false, windowType: 'normal', there: true });
      return true;
    },
    /** The app's new item's tab (`hostAdoptTab`): tagged as that item's, so its window is made around it and it's shown
     * in place, never made again. False: no such tab, or another item's already. */
    async adopt({ tabId, itemId, sharedWindow }: { tabId?: unknown, itemId?: unknown, sharedWindow?: boolean }): Promise<boolean> {
      if (!Number.isInteger(tabId) || typeof itemId !== 'string' || !ITEM.test(itemId)) return false;
      if (tagged(tabId as number)) return false;
      const tab = await tabs().get(tabId as number).catch(() => null);
      const target = targets.get(tabId as number);
      targets.delete(tabId as number);
      if (!tab || tab.id !== tabId || tagged(tabId as number)) return false;
      if (sharedWindow) {
        if (!target || target.from !== tab.windowId || !shownIn.has(target.to)) return false;
        if (target.from !== target.to) {
          const api = tabs();
          const source = await api.get(target.source).catch(() => null);
          if (!api.move || source?.windowId !== target.to || !tagged(target.source)) return false;
          const moved = await api.move(tabId as number, { windowId: target.to, index: -1 }).catch(() => null);
          if (moved?.id !== tabId) return false;
        }
      }
      byItem.set(itemId, tabId as number);
      adopted.add(tabId as number);
      return true;
    },
    /** A popup's tabs back in a normal window as Margin quits (never closed with their pages): into one of the
     * person's own normal windows (never one of Margin's), or one made around each, not focused. The popup then has
     * none and closes. `not a popup`: nothing done (the caller closes it as before). */
    async popupOut(windowId: number, wins: { getAll(q?: unknown): Promise<{ id?: number, type?: string }[]>, create(p: Record<string, unknown>): Promise<{ id?: number } | null> }): Promise<'moved' | 'made' | 'not a popup' | 'failed'> {
      const all = await wins.getAll({ windowTypes: ['normal', 'popup'] }).catch(() => [] as { id?: number, type?: string }[]);
      if (all.find((w) => w.id === windowId)?.type !== 'popup') return 'not a popup';
      const target = all.find((w) => w.type === 'normal' && w.id != null && !made.has(w.id) && !shownIn.has(w.id) && !cards.has(w.id));
      const list = await tabs().query({ windowId }).catch(() => [] as Tab[]);
      const move = tabs().move;
      let out: 'moved' | 'made' = 'moved';
      for (const t of list) {
        if (t.id == null) continue;
        if (target?.id != null && move) {
          const moved = await move.call(tabs(), t.id, { windowId: target.id, index: -1 }).catch(() => null);
          if (moved?.id != null) continue;
        }
        const w = await wins.create({ tabId: t.id, focused: false }).catch(() => null);
        if (w?.id == null) return 'failed';
        out = 'made';
      }
      shownIn.delete(windowId);
      return out;
    },
    /** A tab closed (`tabs.onRemoved`): an item's, by its page or in the browser, is said to the app, whose row for it goes
     * (`hostTabClosed`, margin-core session/page_closed.rs); its own closes drop the tag first. Not one that goes with its
     * window (`isWindowClosing`: a quit, a window the app closes), nor one still there (only moved). */
    async tabGone(tabId: number, info: { windowId?: number, isWindowClosing?: boolean } | undefined): Promise<boolean> {
      const itemId = this.itemOf(tabId);
      if (!itemId || itemId === CARD_ITEM || info?.isWindowClosing === true || info?.windowId == null) return false;
      const still = await tabs().get(tabId).catch(() => null);
      if (still?.id === tabId || byItem.get(itemId) !== tabId) return false;
      byItem.delete(itemId);
      placed.delete(itemId);
      push(info.windowId, { type: 'hostTabClosed', itemId, tabId });
      return true;
    },
    /** A page's colour (`pageColor`, content/page-color.ts: `#rrggbb`), kept for its tab when it's an item's (not the
     * card's): false otherwise, nothing kept. The card's is said to the app at once, for its close (`peekColor`; still
     * false: a card made a tab says it again, for its own). `tab`: the page's. */
    pageColor(tabId: number, color: unknown, tab?: Tab & { incognito?: boolean }) {
      if (!Number.isInteger(tabId) || typeof color !== 'string' || !PAGE_COLOR.test(color)) return false;
      const item = [...byItem.entries()].find(([, t]) => t === tabId)?.[0];
      if (item === CARD_ITEM && tab?.windowId != null && !tab.incognito && /^https?:\/\//i.test(tab.url ?? '') && tab.url!.length <= 8192) push(tab.windowId, { type: 'peekColor', url: tab.url, color });
      if (!item || item === CARD_ITEM) return false;
      colors.delete(tabId);
      colors.set(tabId, color);
      if (colors.size > COLORS_KEPT) colors.delete(colors.keys().next().value!);
      return true;
    },
    // The page touching the toolbar can differ from the canvas used by the loader.
    // No entry in the loader's cache, even when a site clears its colour.
    toolbarTint(tab: Tab & { incognito?: boolean }, url: unknown, color: unknown) {
      if (tab.incognito || tab.id == null || tab.windowId == null || !hostedWindow(tab.windowId)
        || typeof url !== 'string' || url.length > 8192 || !/^https?:\/\//i.test(url)
        || (color !== null && (typeof color !== 'string' || !PAGE_COLOR.test(color)))) return false;
      const itemId = this.itemOf(tab.id);
      if (!itemId || itemId === CARD_ITEM) return false;
      return !!push(tab.windowId, { type: 'toolbarTint', itemId, tabId: tab.id, url, color });
    },
    /** Whether an item's page can go back and forward (background/tab-history.ts), said to the app; not known: it can. */
    pageHistory(tab: Tab & { incognito?: boolean }, url: string, { back, forward }: { back: boolean | null, forward: boolean | null }) {
      if (tab.incognito || tab.id == null || tab.windowId == null || !hostedWindow(tab.windowId) || url.length > 8192 || !/^https?:\/\//i.test(url)) return false;
      const itemId = this.itemOf(tab.id);
      if (!itemId || itemId === CARD_ITEM) return false;
      return !!push(tab.windowId, { type: 'pageHistory', itemId, tabId: tab.id, url, back: back !== false, forward: forward !== false });
    },
    activity(tab: { id?: number, windowId?: number, incognito?: boolean, url?: string, status?: string }, activity: Activity) {
      if (tab.incognito || tab.id == null || tab.windowId == null || !hostedItemTab(tab.id, tab.windowId)) return;
      const url = tab.url;
      if (!url || !/^https?:\/\//i.test(url) || url.length > 8192) return;
      const itemId = [...byItem].find(([, id]) => id === tab.id)?.[0];
      if (!itemId) return;
      if (tab.status === 'loading') {
        const pending = pendingActivity.get(tab.id);
        if (pending?.item === itemId && pending.url === url) pending.kinds.add(activity);
        else pendingActivity.set(tab.id, { item: itemId, url, kinds: new Set([activity]) });
        if (pendingActivity.size > 100) pendingActivity.delete(pendingActivity.keys().next().value!);
        return;
      }
      push(tab.windowId, { type: 'visit', itemId, tabId: tab.id, url, activity, load: false });
    },
    /** For the tests: the item each tab is tagged with. */
    tags: () => new Map(byItem),
    /** The item a tab is tagged with (the mini player's sources name it: background/media.ts), null: none. */
    itemOf(tabId: number): string | null {
      for (const [item, id] of byItem) if (id === tabId) return item;
      return null;
    },
    /** A window made for the app (its `newWindow`): hosted from now on, until it closes. */
    madeForApp(windowId: number) { if (Number.isInteger(windowId)) made.add(windowId); },
    /** A window Margin.app asked for made at a page (`newWindow { url }`): its first show there takes its tab when the
     * item is at that address (`showIn`). The newest WINDOWS_LISTED kept. */
    madeAtPage(windowId: number, url: string) {
      if (!Number.isInteger(windowId) || typeof url !== 'string') return;
      madeAt.set(windowId, url);
      if (madeAt.size > WINDOWS_LISTED) madeAt.delete(madeAt.keys().next().value!);
    },
    /** Whether the app hosts `windowId`: made for it, or an item (or the card) shown in it. */
    isHosted: hosts,
    /** Whether `windowId` is the card's window (the preview card's, Margin.app's `hostShow` with `role: 'card'`). */
    isCard: (windowId: number) => cards.has(windowId),
    /** Whether a tab shows a pin's or favorite's item in Margin.app (auto-preview). */
    isPinned: (tabId: number) => pinnedTabs.has(tabId),
    // `fresh` (the card's only): a new preview's page: the card's tab sent there if it shows another one.
    // `stopped` (the link's: docs/LINK-RESILIENCE.md §1 rules 12–13): the app cancelled it. Checked before each of its
    // Safari calls: a cancelled show makes no more of them (`overtaken`). (A newer show for its window waits for it.)
    // A show over SLOW_SHOW_MS says in Margin.app's log how long each of its Safari calls took (development
    // diagnostics: with the link's line for its request, read late or worked on long; nothing is decided by it).
    async show(args: { windowId?: unknown, itemId?: unknown, url?: unknown, role?: unknown, fresh?: unknown, pinned?: unknown }, stopped: () => boolean = () => false) {
      const steps: string[] = [];
      const started = Date.now();
      try {
        return await this.showTimed(args, stopped, steps);
      } finally {
        const ms = Date.now() - started;
        if (ms >= SLOW_SHOW_MS) appLog(`hostShow took ${ms} ms: ${steps.join(', ') || 'no Safari call'}`);
      }
    },
    async showTimed({ windowId, itemId, url, role, fresh, pinned }: { windowId?: unknown, itemId?: unknown, url?: unknown, role?: unknown, fresh?: unknown, pinned?: unknown }, stopped: () => boolean, steps: string[]) {
      const tabsNow = () => {
        if (stopped()) throw new Error('overtaken');
        return timedTabs(tabs(), steps);
      };
      if (!Number.isInteger(windowId)) throw new Error('no window');
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      if (typeof url !== 'string' || !SHOWN.test(url)) throw new Error('not an address');
      const win = windowId as number;
      // (The card's page: in its own window only, which is the card's from now on.)
      if ((itemId === CARD_ITEM) !== (role === 'card')) throw new Error('the card\'s page is shown in its window only');
      if (role === 'card') {
        cards.add(win);
        const out = await this.showIn(win, itemId, url, tabsNow);
        if (fresh === true && !out.created) {
          const t = await tabsNow().get(out.tabId).catch(() => null);
          if (t && (t.status === 'loading' || plain(t.url || t.pendingUrl) !== plain(url))) await goTo(t, url, tabsNow);
        }
        tellPage(out.tabId, true);
        return out;
      }
      if (cards.has(win)) throw new Error('the card\'s window shows the card only');
      const out = await this.showIn(win, itemId, url, tabsNow);
      // (Said to its page when it changes: its clicks decide auto-preview at once, with no question asked.)
      if (typeof pinned === 'boolean' && pinned !== pinnedTabs.has(out.tabId)) {
        if (pinned) pinnedTabs.add(out.tabId); else pinnedTabs.delete(out.tabId);
        tellPinned(out.tabId, pinned);
      }
      // (Its page's colour as its page last said it, for the app's quiet loader next time: none said yet, none.)
      const color = colors.get(out.tabId);
      return color ? { ...out, color } : out;
    },
    /** An item's tab shown in `win` (`showInNow`), the window's new tabs meanwhile its own (`openerIn`), its tab then the
     * one a page's new tab there is taken as opened from. */
    async showIn(win: number, itemId: string, url: string, tabsNow = tabs) {
      showing.set(win, (showing.get(win) ?? 0) + 1);
      try {
        const out = await this.showInNow(win, itemId, url, tabsNow);
        frontIn.set(win, out.tabId);
        return out;
      } finally {
        const n = (showing.get(win) ?? 1) - 1;
        if (n > 0) showing.set(win, n); else showing.delete(win);
      }
    },
    async showInNow(win: number, itemId: string, url: string, tabsNow = tabs) {
      // The item's tab where this copy last showed it, in this window (a split's pane, main, switched back to): brought
      // to the front with one Safari call (Safari's calls are most of a show's time, each slower with Safari behind
      // Margin: issue #43). Taken only if Safari's answer has that tab in this window; else, or gone, found as below.
      const known = placedIn(itemId, win);
      if (known != null) {
        const front = await tabsNow().update(known, { active: true }).catch(() => null);
        if (front?.id === known && front.windowId === win) {
          shownIn.add(win);
          sound(known, front);
          loadedBefore(known, front);
          return { tabId: known, created: false };
        }
        placed.delete(itemId);
      }
      // (One read of its tag: in this window, used; in another of Margin's, moved here; anywhere else, its tag forgotten.)
      const found = await own(itemId, null, tabsNow);
      let tab: Tab | null = found?.windowId === win ? found : await moveHere(found, win, tabsNow);
      const moved = tab != null && tab !== found;
      if (found && !tab) byItem.delete(itemId);
      const first = madeAt.get(win);
      madeAt.delete(win);
      // (Moved into a window Margin made that had only its first page (a blank page, the new-tab page, the page it was
      // made at): that page goes, the moved tab alone there, the keys in its page: docs/PEEK-SPLIT.md §4.)
      if (moved && tab?.id != null) {
        const movedId = tab.id;
        const rest = (await tabsNow().query({ windowId: win }).catch(() => [] as Tab[])).filter((t) => t.id != null && t.id !== movedId);
        const blank = (t: Tab) => first != null || isNewTabPage(t.url || t.pendingUrl) || !(t.url || t.pendingUrl) || t.url === 'about:blank';
        if (rest.length === 1 && !tagged(rest[0].id!) && blank(rest[0])) await tabsNow().remove(rest[0].id!).catch(() => {});
      }
      let created = false;
      shownIn.add(win);
      if (!tab) {
        const list = await tabsNow().query({ windowId: win });
        const alone = list.length === 1 && list[0].id != null && !tagged(list[0].id) ? list[0] : null;
        // (The window made at this item's address: its one tab is the item's, whatever Safari says its address is
        // while it's still loading.)
        if (alone && first != null && plain(first) === plain(url)) {
          tab = alone;
          created = true;
        }
        tab ??= list.find((t) => t.id != null && !tagged(t.id) && plain(t.url || t.pendingUrl) === plain(url)) ?? null;
        const lone = alone && (first != null || isNewTabPage(alone.url || alone.pendingUrl) || !(alone.url || alone.pendingUrl) || alone.url === 'about:blank') ? alone : null;
        if (!tab && lone) {
          if (/^about:blank$/i.test(url)) tab = await tabsNow().update(lone.id!, { url, active: true });
          else {
            // (Made first, so the window never has no tab; one Safari refuses: the new-tab page sent there, as before.)
            tab = await tabsNow().create({ windowId: win, url, active: true }).catch(() => null);
            if (tab?.id != null) await tabsNow().remove(lone.id!).catch(() => {});
            else tab = await tabsNow().update(lone.id!, { url, active: true });
          }
          created = true;
        }
        if (!tab) {
          tab = await tabsNow().create({ windowId: win, url, active: true });
          created = true;
        }
      }
      if (tab?.id == null) throw new Error('no tab');
      byItem.set(itemId, tab.id);
      sound(tab.id, { ...tab, windowId: tab.windowId ?? win });
      loadedBefore(tab.id, { ...tab, windowId: tab.windowId ?? win });
      // (One made or sent there is in front already, and so is its own tab Safari has in front of this window.)
      if (!created && !(tab === found && found?.active === true)) await tabsNow().update(tab.id, { active: true });
      if ((tab.windowId ?? win) === win) placed.set(itemId, { tabId: tab.id, windowId: win });
      return moved ? { tabId: tab.id, created, moved } : { tabId: tab.id, created };
    },
    /** Every window of this profile and the addresses of its tabs (`hostWindows`): what Margin.app finds its windows by
     * after this copy's background started again, when Safari has given each window a new id (issue #124). At most
     * WINDOWS_LISTED windows and TABS_LISTED addresses each, each address cut at URL_LISTED characters (a cut one
     * only matches less). With the browser's windows API, each one's place, and the places of the ones with no tab of
     * this profile's (`others`: its developer tools): how Margin.app tells a window of a page's from one no copy knows
     * (margin-core session/private.rs). Never a private window, whether or not this copy may see them. Nothing kept. */
    async windows(api?: HostedWindowsApi) {
      const list = await tabs().query({}).catch(() => [] as Tab[]);
      const by = new Map<number, string[]>();
      for (const t of list) {
        if (t.windowId == null || t.incognito === true) continue;
        if (!by.has(t.windowId)) {
          if (by.size >= WINDOWS_LISTED) continue;
          by.set(t.windowId, []);
        }
        const urls = by.get(t.windowId)!;
        const url = String(t.url || t.pendingUrl || '');
        if (urls.length < TABS_LISTED && url) urls.push(url.slice(0, URL_LISTED));
      }
      const all = api?.getAll ? await api.getAll({ windowTypes: ['normal', 'popup', 'devtools'] }).catch(() => api.getAll!({})).catch(() => []) : [];
      const at = new Map((all as (Win & { incognito?: boolean })[]).flatMap((w) => {
        const place = w.incognito === true || w.id == null ? null : boundsOf(w);
        return place ? [[w.id!, place] as const] : [];
      }));
      const windows = [...by].map(([windowId, urls]) => ({ windowId, urls, ...at.get(windowId) }));
      const others = [...at].filter(([id]) => !by.has(id)).slice(0, WINDOWS_LISTED).map(([, place]) => place);
      return others.length ? { windows, others } : { windows };
    },
    /** Margin.app's word of what each of its windows of this profile holds (`hostTags`), once it has found them again
     * after this copy's background started again: its tags, its windows and its pins are gone then (memory only, every
     * tab with a new id), so a page an item's tab went to was never said (`visit`: its row and address stayed on the
     * page before, the real screen 2026-12-19), its pin's links stopped opening the card, and its next show made the
     * item's page again in a new tab. Each window kept as one the app hosts (the card's as the card's), and each item's
     * tab found again there, never guessed:
     * - a tag still kept, its tab still open: kept;
     * - the item it shows (`front`): the one untagged tab of its window at its address, else its window's tab in front
     *   (the page it went to), only when no other item of that window is at that tab's address;
     * - each other item: the one untagged tab of its window at its address.
     * A pin's tab said to its page again (`peekPinned`), the card's (`cardWindow`). Answers each item's tab found and
     * its page now (`tags`), for the app to take a page gone to meanwhile; nothing made, moved or closed. */
    async retag({ windows }: { windows?: unknown }) {
      const list = Array.isArray(windows) ? windows.slice(0, WINDOWS_LISTED) : [];
      const out: { itemId: string, tabId: number, url: string, title: string, status: string }[] = [];
      for (const w of list as { windowId?: unknown, role?: unknown, front?: unknown, items?: unknown }[]) {
        if (!Number.isInteger(w?.windowId) || !Array.isArray(w.items)) continue;
        const win = w.windowId as number;
        const card = w.role === 'card';
        const items = (w.items as { itemId?: unknown, url?: unknown, pinned?: unknown }[])
          .filter((i) => typeof i?.itemId === 'string' && ITEM.test(i.itemId) && (i.itemId === CARD_ITEM) === card)
          .slice(0, TABS_LISTED)
          .map((i) => ({ itemId: i.itemId as string, address: typeof i.url === 'string' && SHOWN.test(i.url) && i.url.length <= 8192 ? plain(i.url) : null, pinned: i.pinned === true }));
        const there = await tabs().query({ windowId: win }).catch(() => null);
        if (!there) continue;
        if (card) cards.add(win); else shownIn.add(win);
        const front = typeof w.front === 'string' ? w.front : null;
        const at = (address: string | null) => (t: Tab) => address != null && t.id != null && !tagged(t.id) && plain(t.url || t.pendingUrl) === address;
        // (The item it shows first: its tab is the one most likely to have gone to another page.)
        for (const i of [...items].sort((a, b) => Number(b.itemId === front) - Number(a.itemId === front))) {
          let tab: Tab | null = await own(i.itemId, null);
          if (!tab) {
            const same = there.filter(at(i.address));
            tab = same.length === 1 ? same[0] : null;
            if (!tab && i.itemId === front && same.length === 0) {
              const shown = there.find((t) => t.active && t.id != null && !tagged(t.id));
              const others = new Set(items.filter((o) => o.itemId !== i.itemId).map((o) => o.address));
              if (shown && !others.has(plain(shown.url || shown.pendingUrl))) tab = shown;
            }
            if (tab?.id == null) continue;
            byItem.set(i.itemId, tab.id);
            placed.set(i.itemId, { tabId: tab.id, windowId: tab.windowId ?? win });
          }
          if (tab.id == null) continue;
          if (i.itemId === front && (tab.windowId ?? win) === win) frontIn.set(win, tab.id);
          if (card) tellPage(tab.id, true);
          else if (i.pinned !== pinnedTabs.has(tab.id)) {
            if (i.pinned) pinnedTabs.add(tab.id); else pinnedTabs.delete(tab.id);
            tellPinned(tab.id, i.pinned);
          }
          const t = tab as Tab & { title?: string, status?: string };
          out.push({ itemId: i.itemId, tabId: tab.id, url: String(t.url || t.pendingUrl || '').slice(0, 8192), title: String(t.title ?? '').slice(0, 300), status: String(t.status ?? '') });
        }
      }
      return { tags: out };
    },
    // Approval is for this tagged tab, in a known hosted window and at
    // the exact address reviewed in the app. Never wake or activate a tab.
    async askPage<T>(itemId: unknown, expected: string, foreground: boolean,
      read: (id: number, windowId: number) => Promise<T>): Promise<T | null> {
      if (typeof itemId !== 'string' || !ITEM.test(itemId) || itemId === CARD_ITEM || !/^https:\/\//i.test(expected)) return null;
      const id = byItem.get(itemId);
      if (id == null) return null;
      const current = async () => {
        const tab = await tabs().get(id).catch(() => null);
        return tab?.id === id && byItem.get(itemId) === id && (!foreground || tab.active === true) && tab.incognito === false &&
          !tab.discarded && !tab.pendingUrl && tab.status !== 'loading' && tab.windowId != null && shownIn.has(tab.windowId) &&
          tab.url === expected ? tab.windowId : null;
      };
      const win = await current();
      if (win == null) return null;
      const answer = await read(id, win).catch(() => null);
      return await current() === win ? answer : null;
    },
    // Read only an already-tagged foreground item, never search other windows by address.
    async chatText(itemId: unknown, read: (tabId: number, url: string) => Promise<unknown>): Promise<string | null> {
      if (typeof itemId !== 'string' || !ITEM.test(itemId) || itemId === CARD_ITEM) return null;
      const id = byItem.get(itemId);
      if (id == null) return null;
      const current = async () => {
        const tab = await tabs().get(id).catch(() => null);
        return tab?.id === id && byItem.get(itemId) === id && tab.active && !tab.incognito &&
          tab.windowId != null && shownIn.has(tab.windowId) && !tab.pendingUrl && tab.url && /^https?:\/\//i.test(tab.url) ? tab : null;
      };
      const before = await current();
      if (!before?.url) return null;
      const text = await read(id, before.url).catch(() => null);
      const after = await current();
      if (!after || after.url !== before.url || after.windowId !== before.windowId || typeof text !== 'string') return null;
      return text.trim().slice(0, 1800) || null;
    },
    async picture({ windowId, itemId, screenshot, whole, tabId, url }: { windowId?: unknown, itemId?: unknown, screenshot?: boolean, whole?: boolean, tabId?: number, url?: string }) {
      if (!Number.isInteger(windowId)) throw new Error('no window');
      // The app's screen cover's picture of a window it shows (`whole`, no item named: what's on the screen, whatever
      // that window shows in front now; a split restored before the app knows which item each pane shows). Any of this
      // profile's windows the app names but a private one's: this copy's own record of the app's windows is lost when
      // its background starts again (Safari's own unload, an update), and the restored panes' windows read as none.
      if (itemId === undefined && whole === true && !screenshot) {
        const capture = tabs().captureVisibleTab;
        if (!capture) return { data: null, why: 'no capture' };
        const front = (await tabs().query({ windowId: windowId as number }).catch(() => [] as Tab[])).find((t) => t.active) as (Tab & { incognito?: boolean }) | undefined;
        if (!front || front.windowId !== windowId) return { data: null, why: 'no such window' };
        if (front.incognito === true) return { data: null, why: 'a private window' };
        const shot = await capture.call(tabs(), windowId as number, { format: 'jpeg', quality: PICTURE.wholeQuality }).catch(() => null);
        return typeof shot === 'string' && PICTURE_URL.test(shot) ? { data: shot } : { data: null, why: 'not captured' };
      }
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      const capture = tabs().captureVisibleTab;
      if (!capture) return { data: null };
      const tab = await own(itemId, screenshot ? null : windowId as number);
      if (!tab?.active || tab.windowId !== windowId) return { data: null };
      // A user-requested copy keeps the visible viewport at native resolution. Never guess a tab
      // by URL. If it moved, navigated or lost focus during capture, discard the image.
      if (screenshot && (tab.id !== tabId || !url || !/^https?:\/\//i.test(url) || tab.url !== url || tab.pendingUrl)) return { data: null };
      const shot = await capture.call(tabs(), windowId as number, { format: 'jpeg', quality: screenshot ? 95 : whole === true ? PICTURE.wholeQuality : PICTURE.quality }).catch(() => null);
      if (typeof shot !== 'string' || !PICTURE_URL.test(shot)) return { data: null };
      if (!screenshot && whole === true) return { data: shot };
      if (screenshot) {
        const after = await own(itemId, null);
        return after?.active && after.windowId === windowId && after.id === tabId && after.url === url && !after.pendingUrl && shot.length <= 16 * 1024 * 1024
          ? { data: shot, screenshot: true } : { data: null };
      }
      const small = await shrink(shot, PICTURE.width, PICTURE.quality / 100).catch(() => shot);
      return { data: typeof small === 'string' && PICTURE_URL.test(small) ? small : shot };
    },
    async close({ itemId }: { itemId?: unknown }) {
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      const tab = await own(itemId, null);
      byItem.delete(itemId);
      placed.delete(itemId);
      if (tab?.id == null) return { closed: false };
      // (The last tab of a window the app shows items in (a split's pane window, its card): a blank one left first, as
      // a move does, so that window, Margin's, isn't closed with it; the app shows what comes next there, or parks it.)
      if (tab.windowId != null && shownIn.has(tab.windowId)) await leaveBlank(tab.windowId);
      await tabs().remove(tab.id);
      return { closed: true };
    },
    // `hostMayClose { itemId, neverSleepSites? }`: whether the item's window may be closed, its page lost, as sleep
    // would let it go (`check`: background/sleep.ts `mayLose`, asked of its tab): Margin.app closing a web item's own
    // window past its cap of them. No tab: nothing to lose. Answers `{ ok, why? }`; nothing closed here.
    async mayClose({ itemId, neverSleepSites }: { itemId?: unknown, neverSleepSites?: unknown }, check: (tabId: number, sites: unknown) => Promise<{ ok: boolean, why?: string }>) {
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      const tab = await own(itemId, null);
      if (tab?.id == null) return { ok: true, why: 'no tab' };
      return check(tab.id, neverSleepSites);
    },
    async mute({ itemId, muted }: { itemId?: unknown, muted?: unknown }) {
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      const tab = await own(itemId, null);
      if (tab?.id == null) return { muted: false, ok: false };
      const next = typeof muted === 'boolean' ? muted : !tab.mutedInfo?.muted;
      const updated = await tabs().update(tab.id, { muted: next });
      return { muted: updated?.mutedInfo?.muted ?? next, ok: true };
    },
    // The mini player's button for an item's page (Margin.app's `hostMedia`): play or pause, the previous or next
    // track, done by its page (content/media.ts `mediaCommand`); mute as `hostMute`. Its tab as `itemTab` finds it
    // (`tabId`: the tab the copy's `media` push named for it; `url`: the item's address). Answered with that tab.
    async media({ itemId, command, tabId, url }: { itemId?: unknown, command?: unknown, tabId?: unknown, url?: unknown }) {
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      if (typeof command !== 'string' || !MEDIA_COMMANDS.has(command)) throw new Error('not a media command');
      const tab = await itemTab(itemId, tabId, url, tabs, (id, there) => appLog(`the mini player: its item's tab found again at its address (${there} there): tab ${id}`));
      if (tab?.id == null) return { ok: false };
      if (command === 'mute') {
        const updated = await tabs().update(tab.id, { muted: !tab.mutedInfo?.muted });
        return { ok: true, muted: updated?.mutedInfo?.muted ?? !tab.mutedInfo?.muted, tabId: tab.id };
      }
      const answer = await tabs().sendMessage?.(tab.id, { type: 'mediaCommand', command }).catch(() => null);
      return answer?.ok === true ? { ok: true, tabId: tab.id } : { ok: false };
    },
    // Picture in picture for an item's page (Margin.app's `hostPip`, docs/PICTURE-IN-PICTURE.md): `start` (its frames
    // and state sent as `pipFrame` and `pipState` pushes from then: content/pip.ts), `stop`, or one of the person's
    // buttons (`toggle`, `play`, `pause`, `seek`, `skip`, `mute`, `keyframe`, `size`), done by its page. `tabId` as
    // `hostMedia`'s. The tab it runs in is kept (`pipOf`): only that tab's frames are passed on. Answered `{ ok, why? }`.
    // (One over SLOW_SHOW_MS says where its time went in Margin.app's log, as a show does.)
    async pip(args: { itemId?: unknown, tabId?: unknown, url?: unknown, command?: unknown, arg?: unknown, width?: unknown, height?: unknown, fps?: unknown }) {
      const steps: string[] = [];
      const started = Date.now();
      try {
        return await this.pipTimed(args, () => timedTabs(tabs(), steps));
      } finally {
        const ms = Date.now() - started;
        if (ms >= SLOW_SHOW_MS) appLog(`hostPip ${String(args.command).slice(0, 12)} took ${ms} ms: ${steps.join(', ') || 'no Safari call'}`);
      }
    },
    // Its tab as `itemTab` finds it. Answered with the tab it's done in (`tabId`): the app learns it.
    async pipTimed({ itemId, tabId, url, command, arg, width, height, fps }: { itemId?: unknown, tabId?: unknown, url?: unknown, command?: unknown, arg?: unknown, width?: unknown, height?: unknown, fps?: unknown }, tabsNow = tabs) {
      if (typeof itemId !== 'string' || !ITEM.test(itemId) || itemId === CARD_ITEM) throw new Error('no item');
      if (typeof command !== 'string' || !PIP_COMMANDS.has(command)) throw new Error('not a picture in picture command');
      const tab = await itemTab(itemId, tabId, url, tabsNow, (id, there) => appLog(`picture in picture: its item's tab found again at its address (${there} there): tab ${id}`));
      if (tab?.id == null) {
        if (command === 'stop' && pipTab?.itemId === itemId) pipTab = null;
        return { ok: false, why: 'no tab' };
      }
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
      const size = arg && typeof arg === 'object' ? { width: num((arg as any).width), height: num((arg as any).height) } : undefined;
      const message = { type: 'pip', command, arg: num(arg) ?? size, width: num(width), height: num(height), fps: num(fps), itemId };
      if (command === 'start') { pipTab = { tabId: tab.id, itemId }; pipDrops.delete(tab.id); }
      let failed = '';
      let answer = await tabsNow().sendMessage?.(tab.id, message).catch((e: unknown) => { failed = String((e as Error)?.message ?? e).slice(0, 80); return null; });
      // (No one answered: its page's script began before this copy's background did. Run in its world instead.)
      if (answer?.ok !== true && typeof answer?.why !== 'string') {
        const ran = await pipInPage(tab.id, message).catch(() => null);
        if (ran && typeof ran === 'object') {
          appLog(`picture in picture: tab ${tab.id}'s page took its ${command} run in its world (its messages answered by no one: ${failed || 'no answer'})`);
          answer = ran;
          failed = '';
        }
      }
      const ok = answer?.ok === true;
      if ((command === 'stop' || (command === 'start' && !ok)) && pipTab?.tabId === tab.id) pipTab = null;
      if (!ok && typeof answer?.why !== 'string') appLog(`picture in picture: tab ${tab.id}'s page didn't answer its ${command}: ${failed || JSON.stringify(answer ?? null).slice(0, 80)}`);
      return ok ? { ok: true, tabId: tab.id } : { ok: false, why: typeof answer?.why === 'string' ? answer.why.slice(0, 40) : 'its page didn\'t' };
    },
    /** The item picture in picture runs for in this tab, if it does (its frames and state are passed on). */
    pipOf(tabId: number): string | null { return pipTab?.tabId === tabId ? pipTab.itemId : null; },
    /** A frame or word from a page running picture in picture this copy didn't start (its background started again
     * since: every tab with a new id, nothing remembered), naming the item it was started for (content/pip.ts): taken
     * as that item's again when this copy runs none and that item is the tab's or no tab's (the app checks it's the
     * one it runs: the core's pip.rs). Another page while this copy runs one: told to stop, once (one runs at a time).
     * The item, or null (not taken). */
    pipAgain(tabId: number, itemId: unknown): string | null {
      if (pipTab?.tabId === tabId) return pipTab.itemId;
      if (typeof itemId !== 'string' || !ITEM.test(itemId) || itemId === CARD_ITEM) return null;
      if (pipTab) {
        if (!pipDrops.has(tabId)) {
          pipDrops.add(tabId);
          const stop = { type: 'pip', command: 'stop' };
          void Promise.resolve(tabs().sendMessage?.(tabId, stop)).catch(() => null).then((a) => (a?.ok === true ? a : pipInPage(tabId, stop))).catch(() => {});
          appLog(`picture in picture: tab ${tabId}'s page told to stop: this copy runs it in tab ${pipTab.tabId}`);
        }
        return null;
      }
      const its = byItem.get(itemId);
      const other = [...byItem.entries()].find(([, t]) => t === tabId)?.[0];
      if ((its != null && its !== tabId) || (other != null && other !== itemId)) return null;
      byItem.set(itemId, tabId);
      pipTab = { tabId, itemId };
      pipDrops.delete(tabId);
      appLog(`picture in picture: tab ${tabId}'s page taken again for its item (this copy started again since it was started)`);
      return itemId;
    },
    /** A frame from a tab picture in picture doesn't run for in this copy: dropped, said once a tab in Margin.app's log
     * (a copy started again since its page was started: its page goes on sending). Always false (not taken). */
    pipDropped(tabId: number): false {
      if (!pipDrops.has(tabId)) {
        pipDrops.add(tabId);
        appLog(`picture in picture: frames from tab ${tabId} dropped: not started by this copy (its background started again since?)`);
      }
      return false;
    },
    async navigate({ itemId, url }: { itemId?: unknown, url?: unknown }) {
      if (typeof itemId !== 'string' || !ITEM.test(itemId)) throw new Error('no item');
      if (typeof url !== 'string' || !SHOWN.test(url)) throw new Error('not an address');
      const tab = await own(itemId, null);
      if (tab?.id == null) return { ok: false };
      await goTo(tab, url);
      return { ok: true, tabId: tab.id };
    },
    /** Promote a preview / Quick Tab Safari tab into the main hosted Space window (preserving logins, cookies, scroll). */
    async promotePeek({ fromItemId, toWindowId, toItemId, inPlace }: { fromItemId?: unknown, toWindowId?: unknown, toItemId?: unknown, inPlace?: unknown }) {
      if (typeof fromItemId !== 'string' || !ITEM.test(fromItemId)) throw new Error('no source item');
      if (typeof toItemId !== 'string' || !ITEM.test(toItemId)) throw new Error('no target item');
      const tab = await own(fromItemId, null);
      // (Windows' Chrome and Edge, items each in a popup of their own (a tab never moves into a popup): `inPlace`, the
      // card's popup becomes the item's own, its tab the item's, nothing moved; no window named, its tab the item's
      // where it is, the item's own popup then made around it (`popupFor`).)
      if (inPlace === true) {
        if (fromItemId !== CARD_ITEM || tab?.id == null || tab.windowId == null || !cards.has(tab.windowId) || !popups.has(tab.windowId)) return { ok: false };
        cards.delete(tab.windowId);
        shownIn.add(tab.windowId);
        byItem.delete(fromItemId);
        byItem.set(toItemId, tab.id);
        tellPage(tab.id, false);
        return { ok: true, tabId: tab.id, inPlace: true };
      }
      if (toWindowId === undefined) {
        if (tab?.id == null) return { ok: false };
        byItem.delete(fromItemId);
        byItem.set(toItemId, tab.id);
        if (fromItemId === CARD_ITEM) tellPage(tab.id, false);
        return { ok: true, tabId: tab.id, moved: false };
      }
      if (!Number.isInteger(toWindowId)) throw new Error('no target window');
      if (tab?.id == null) return { ok: false };
      const move = tabs().move;
      if (move) {
        // (Its window keeps a tab: the card's window is Margin's, parked for the next preview.)
        if (tab.windowId != null && tab.windowId !== toWindowId) await leaveBlank(tab.windowId);
        const moved = await move.call(tabs(), tab.id, { windowId: toWindowId as number, index: -1 }).catch(() => null);
        if (moved?.id != null) {
          byItem.delete(fromItemId);
          byItem.set(toItemId, moved.id);
          shownIn.add(toWindowId as number);
          await tabs().update(moved.id, { active: true }).catch(() => null);
          if (fromItemId === CARD_ITEM) tellPage(moved.id, false);
          return { ok: true, tabId: moved.id, moved: true };
        }
      }
      return { ok: false, url: tab.url ?? '' };
    },
    /** The preview card closed (Margin.app's `hostCardClose`): its tab closed, a blank one left so its window stays (parked). */
    async closeCard() {
      const tab = await own(CARD_ITEM, null);
      // (The card's popup (Windows): its page blanked where it is, its tab kept as the card's, the popup kept for the
      // next card; a tab made in a popup would land in the person's own window.)
      if (tab?.id != null && tab.windowId != null && popups.has(tab.windowId)) {
        tellPage(tab.id, false);
        await tabs().update(tab.id, { url: 'about:blank' }).catch(() => null);
        return { closed: true, blanked: true };
      }
      byItem.delete(CARD_ITEM);
      if (tab?.id == null) return { closed: false };
      if (tab.windowId != null) await leaveBlank(tab.windowId);
      await tabs().remove(tab.id).catch(() => {});
      return { closed: true };
    },
    /** A tab made in the card's window (a link its page opened in a new tab): the card's page from now, the one before closed. */
    async tabCreated(tab: Tab & { title?: string }) {
      if (tab?.id == null || tab.windowId == null || !cards.has(tab.windowId)) return false;
      const before = byItem.get(CARD_ITEM);
      if (before === tab.id) return false;
      // (Margin's own blank one, left as the card closed or expanded: not a page.)
      if (blanking.has(tab.windowId) && /^(about:blank)?$/i.test(tab.url || tab.pendingUrl || '')) return false;
      byItem.set(CARD_ITEM, tab.id);
      tellPage(tab.id, true);
      sayCard(tab);
      if (before != null) {
        const old = await tabs().get(before).catch(() => null);
        if (old?.windowId === tab.windowId) await tabs().remove(before).catch(() => {});
      }
      return true;
    },
    /**
     * A tab's change (background.ts tabs.onUpdated, the listener every tab change already goes through): the card's
     * page's address or title, told to Margin.app for the card's bar; a page loaded in an item's tab, told for
     * Margin's history (`visit`). True: the card's.
     */
    tabUpdated(tabId: number, change: { url?: string, title?: string, status?: string, audible?: boolean, mutedInfo?: unknown }, tab: Tab & { title?: string, status?: string, incognito?: boolean }) {
      if (byItem.get(CARD_ITEM) === tabId) {
        const completed = change?.status === 'complete';
        if (!(completed || change?.url || change?.title !== undefined)) return false;
        sayCard(tab, completed);
        return true;
      }
      if (change?.status === 'loading') pendingActivity.delete(tabId);
      visit(tabId, change ?? {}, tab);
      if (change && ('audible' in change || 'mutedInfo' in change)) sound(tabId, tab);
      // (Its page's icon as the browser has it, not Safari's: for the app's site icons, background/site-icons.ts.)
      const favIconUrl = (change as { favIconUrl?: unknown } | undefined)?.favIconUrl;
      if (typeof favIconUrl === 'string' && favIconUrl && tab?.windowId != null && hostedItemTab(tabId, tab.windowId) && tab.incognito !== true) {
        let origin = '';
        try { origin = new URL(tab.url ?? '').origin; } catch { /* no page */ }
        if (/^https?:/.test(origin)) icon(origin, favIconUrl, tab.windowId);
      }
      return false;
    },
    /** Whether a tab is an item's (not the card's) in a window the app hosts: what Margin draws, never the person's own. */
    hostedItemTab,
    /** A window closed: not the card's any more. */
    windowRemoved(windowId: number, wins?: { remove(id: number): Promise<unknown> }): boolean {
      const its = made.has(windowId) || cards.has(windowId) || pageWindow === windowId || pageGone === windowId;
      if (pageWindow === windowId) pageWindow = null;
      // (Left there as the browser quits, it would be among the windows it opens again.)
      else if (wins && pageOver === windowId) pageGoes(wins);
      cards.delete(windowId); shownIn.delete(windowId); made.delete(windowId); overs.delete(windowId); popups.delete(windowId); frontIn.delete(windowId);
      for (const [item, p] of placed) if (p.windowId === windowId) placed.delete(item);
      return its;
    },
    /** A tab attached to a window (tabs.onAttached: a move, this copy's or not): where it is now, for an item's next show. */
    tabAttached(tabId: number, windowId: number) {
      if (!Number.isInteger(windowId)) return;
      for (const p of placed.values()) if (p.tabId === tabId) p.windowId = windowId;
    },
  };
}
