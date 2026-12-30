// The private pages Margin opened itself (⌘⇧N: a private window of Margin's own, margin-core session/private_window.rs): each one
// a popup of the browser's, made here, private, under Margin's sidebar and toolbar. The only part of the add-on that has to
// do with private tabs: everything else never hears of one (private-gate.ts), and a private window the person opened
// themselves isn't looked into here either. A page moved into one of those is theirs from then on, and forgotten. What's said of
// a page is said to Margin.app alone (`privatePage`), whole each time.
//
// **Never a normal window in a private one's place**: every window made here is asked for as private (`makes`, the one place),
// and one that comes back as anything else is closed before it has an address.
//
// Kept while the browser runs, for this background starting again: which popup is whose (`KEY`, storage.session: ids and
// window numbers). No address or title is ever stored, logged or in an error: what goes wrong is said by a word of ours.
import { placeOf, privateRefusal, webAddress } from './private.ts';
import { historySeen, historyStep, type HistorySeen, type TabHistory } from '../shared/tab-history.ts';
import type { PrivateGate } from './private-gate.ts';

const KEY = 'marginPrivatePages';
/** The browser's own clock for a copy whose link is gone: a worker that's unloaded meanwhile is started again by it. */
const ALARM = 'marginPrivateAlone';
const ITEM = /^private-[A-Za-z0-9_-]{1,60}$/;
const BLANK = 'about:blank';
const ICON_MAX = 64 * 1024, TITLE_MAX = 1024;
const TIMING = {
  tell: 50, // a page's changes said together
  blank: 3000, // a new popup's blank page, waited for before it goes anywhere
  look: 100,
  settled: 300, // where a page is in its history, looked at once more after its last change
  make: 8000, // the browser's answer to a new window
  offer: 5000, // a page's new tab, waited for to be taken by the app
  alone: 60_000, // the link gone: Margin's private pages closed, with nobody left to show or close them
  back: 5000, // …and what a worker the alarm started gives its link to come
};

type Place = { left: number, top: number, width: number, height: number };
type Made = { windowId: number, tabId: number } & Place;
export type PrivatePageAnswer = Made | { why: 'notAllowed' | 'off' | 'address' | 'failed' } | { unknown: true };
type Mark = { id: string, windowId: number, tabId: number };
type Page = Mark & {
  /** Not to stay (the app didn't name it, or is gone): closing, said nothing of. */
  unkept?: boolean;
  said: string;
  timer: ReturnType<typeof setTimeout> | null;
  changed: boolean;
  // Where it is in its tab's history (shared/tab-history.ts), and the blank page it was made at, which Back never goes to.
  history: TabHistory | null;
  blank: boolean;
  seen: { doc: number, key: string, index: number } | null;
  last: ReturnType<typeof setTimeout> | null;
  ends: { back: boolean | null, forward: boolean | null };
  looks: Promise<void>;
};
/** What a page's own history says (`placeInHistory`). */
type Look = { doc: number, key: string | null, index: number, entries: number, length: number, how: HistorySeen['how'] };

/** Two of a tab's pages began at least this far apart (ms). A page brought back as it was says its beginning anew, 1 ms off (Safari 27.3). */
const APART = 5;
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
/** An answer of the browser's, or 'late' (Safari can lose one). */
async function timed<T>(ms: number, p: Promise<T>): Promise<T | 'late'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<'late'>((done) => { timer = setTimeout(() => done('late'), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Run in the page: its entry's key and place, how many there are, how this page was reached. Nothing of what's in it. */
function placeInHistory() {
  const nav = (globalThis as any).navigation, entry = nav?.currentEntry;
  return { doc: performance.timeOrigin, key: entry?.key ?? null, index: entry?.index ?? 0, entries: nav?.entries?.().length ?? 1, length: history.length, how: nav?.activation?.navigationType ?? null };
}

/** Run in the page (each frame) where the browser never says which page opened a new tab: a link that opens one is told of here
 *  instead, by the rules of content/new-tabs.ts `opensFrom`, and opened by the page after all if Margin doesn't take it. */
export function linksAside(win: any = globalThis) {
  if (win.marginLinksAside) return;
  win.marginLinksAside = true;
  const hears = (e: any) => {
    if (e?.isTrusted !== true || e.defaultPrevented || e.ctrlKey || e.altKey) return;
    const link = e.composedPath().find((n: any) => n?.nodeType === 1 && String(n.localName).toLowerCase() === 'a' && typeof n.href === 'string' && n.hasAttribute('href'));
    if (!link || link.hasAttribute('download') || !/^https?:/i.test(link.href)) return;
    const aside = e.type === 'auxclick' ? e.button === 1 : e.button === 0 && e.metaKey === true;
    const target = String(link.getAttribute('target') ?? '').trim().toLowerCase();
    if (!aside && (e.type !== 'click' || e.button !== 0 || e.shiftKey || target !== '_blank')) return;
    // (One that's to know the page it's from: the browser's own way.)
    if (!aside && /(?:^|\s)opener(?:\s|$)/i.test(String(link.getAttribute('rel') ?? ''))) return;
    e.preventDefault();
    const url = link.href, plain = () => { win.open(url, '_blank', 'noopener'); };
    void Promise.resolve((win.browser ?? win.chrome).runtime.sendMessage({ type: 'privateLink', url, behind: aside && e.shiftKey !== true }))
      .then((said: any) => { if (said?.result !== true) plain(); }, plain);
  };
  for (const type of ['click', 'auxclick']) win.addEventListener(type, hears);
}

export type PrivatePages = ReturnType<typeof createPrivatePages>;
export function createPrivatePages({ gate, push, linked, saysOpener = true, address = (url) => url, timing = {} }: {
  gate: PrivateGate,
  /** To Margin.app (link.ts `pushPrivate`); false: there's no link. */
  push: (windowId: number | null, msg: Record<string, unknown>) => boolean,
  linked: () => boolean,
  /** Whether the browser says which page opened a new tab (shared/capabilities.ts). */
  saysOpener?: boolean,
  /** The address as this browser is to be asked for it (Safari's `hostedNavigation`). */
  address?: (url: string) => string,
  timing?: Partial<typeof TIMING>,
}) {
  const { raw } = gate;
  const T = { ...TIMING, ...timing };
  const pages = new Map<string, Page>();
  const making = new Map<string, Promise<PrivatePageAnswer>>();
  const unwanted = new Set<string>(); // being made as the app said it isn't to stay
  const byTab = (tabId: unknown) => { for (const p of pages.values()) if (p.tabId === tabId) return p; return null; };
  const byWindow = (windowId: unknown) => { for (const p of pages.values()) if (p.windowId === windowId) return p; return null; };

  // ---- which popup is whose, through a restart ------------------------------------------------------
  const session = () => raw.storage?.session;
  let writes: Promise<unknown> = Promise.resolve();
  const save = () => {
    const list: Mark[] = [...pages.values()].map(({ id, windowId, tabId }) => ({ id, windowId, tabId }));
    writes = writes.then(() => (list.length ? session()?.set({ [KEY]: list }) : session()?.remove(KEY))).catch(() => {});
    return writes;
  };
  const add = ({ id, windowId, tabId }: Mark, blank: boolean) => {
    const page: Page = { id, windowId, tabId, said: '', timer: null, changed: false, history: blank ? { keys: ['blank'], at: 0 } : null, blank, seen: null, last: null, ends: { back: null, forward: null }, looks: Promise.resolve() };
    pages.set(id, page);
    return page;
  };
  let loaded = false;
  let loading: Promise<void> | null = null;
  const load = () => (loading ??= (async () => {
    const list: unknown = (await Promise.resolve(session()?.get(KEY)).catch(() => null))?.[KEY];
    const popups = new Set(Array.isArray(list) ? list.map((m) => m?.windowId) : []);
    for (const m of Array.isArray(list) ? list as Mark[] : []) {
      if (typeof m?.id !== 'string' || !ITEM.test(m.id) || !isId(m.tabId) || pages.has(m.id)) continue;
      // (Safari numbers its tabs anew then: one that isn't there, isn't private or isn't in a popup of ours is none of ours.)
      const tab = await Promise.resolve(raw.tabs.get(m.tabId)).catch(() => null);
      if (tab?.incognito !== true || !isId(tab.windowId) || !popups.has(tab.windowId)) continue;
      const page = add({ id: m.id, tabId: m.tabId, windowId: tab.windowId }, false);
      page.looks = look(page);
    }
    loaded = true;
    if (Array.isArray(list) && list.length !== pages.size) void save();
    for (const page of pages.values()) tell(page);
    if (!linked()) alone();
  })());
  // An event, once the marks are read (at once when they are).
  const when = (go: () => void) => { if (loaded) go(); else void load().then(go); };

  // ---- a page, said to Margin.app -------------------------------------------------------------------------
  function tell(page: Page) {
    page.changed = true;
    if (page.timer || page.unkept || making.has(page.id)) return;
    page.timer = setTimeout(async () => {
      page.changed = false;
      const tab = await Promise.resolve(raw.tabs.get(page.tabId)).catch(() => null);
      page.timer = null;
      if (pages.get(page.id) !== page || page.unkept || tab?.incognito !== true) return;
      const url = webAddress(tab.url) ? tab.url : '';
      const icon = typeof tab.favIconUrl === 'string' && /^data:image\//i.test(tab.favIconUrl) && tab.favIconUrl.length <= ICON_MAX ? tab.favIconUrl : '';
      const msg = {
        type: 'privatePage', id: page.id, windowId: page.windowId, tabId: page.tabId, url, title: url ? String(tab.title ?? '').slice(0, TITLE_MAX) : '', icon: url ? icon : '',
        loading: tab.status === 'loading', audible: !!tab.audible, muted: !!tab.mutedInfo?.muted, ...page.ends,
      };
      const json = JSON.stringify(msg);
      if (json !== page.said && push(page.windowId, msg)) page.said = json;
      if (page.changed) tell(page);
    }, T.tell);
  }
  // Its tab or window gone, or no longer Margin's.
  function gone(page: Page) {
    if (pages.get(page.id) !== page) return;
    pages.delete(page.id);
    if (page.timer) clearTimeout(page.timer);
    if (page.last) clearTimeout(page.last);
    void save();
    if (!making.has(page.id)) push(page.windowId, { type: 'privateGone', id: page.id });
    if (!pages.size) together();
  }

  // ---- Back and Forward: where the page is in its tab's history ------------------------------------------------
  // Asked of the page itself, as no browser tells: at each address and once it's loaded, in their order.
  async function look(page: Page) {
    let at: Look | null = null;
    try {
      const rows = await raw.scripting.executeScript({ target: { tabId: page.tabId }, func: placeInHistory, injectImmediately: true });
      at = rows?.[0]?.result ?? null;
    } catch { /* an error page, or gone */ }
    const was = JSON.stringify(page.ends);
    page.ends = at ? endsAt(page, at) : { back: null, forward: null };
    if (!at && page.history) page.history.at = null; // (somewhere it can't say)
    if (JSON.stringify(page.ends) !== was) tell(page);
  }
  function endsAt(page: Page, at: Look): Page['ends'] {
    const last = page.seen, first = page.blank && !last;
    // (Made at a blank page, which the first web page may have taken the place of.)
    if (first && at.length === 1) { page.blank = false; page.history = null; }
    page.seen = { doc: at.doc, key: at.key ?? '', index: at.index };
    let ends: Page['ends'] = { back: null, forward: null };
    const before = page.history?.keys ?? [], place = page.history?.at ?? null;
    const same = !!last && Math.abs(last.doc - at.doc) < APART;
    // Its own word (`at.how`) is how it was reached the first time: one the browser kept and brought back still says that, and
    // Safari's first page that it took the blank one's place, which is still there. So: a page older than the one left, or at a
    // place known already, was gone back or forward to.
    const how: HistorySeen['how'] = first && page.blank ? 'push'
      : same && last!.key === at.key ? null
        : last && at.doc <= last.doc - APART || before.includes(at.key) && (place == null || before[place] !== at.key) ? 'traverse'
          : !same && at.how ? at.how
            : same && at.index === last!.index ? 'replace' : 'push';
    const seen = { key: at.key, length: at.length, index: at.index, entries: at.entries, how };
    if (historySeen(seen)) {
      const { keys, at: place, ...said } = historyStep(page.history, seen);
      page.history = { keys, at: place };
      ends = said;
    } else {
      page.history = null; // (an older browser, which doesn't say where it is)
      if (at.length === 1) ends = { back: false, forward: false };
    }
    // (The blank one is the first of all: Back is there only past the page after it.)
    if (page.blank && ends.back !== false) ends.back = at.length <= 2 ? false : at.index > 0 ? true : page.history?.at != null ? page.history.at > 1 : null;
    return ends;
  }
  // …and once more a moment after the last of its changes: Safari says a page brought back is there before it can be asked, and
  // nothing after.
  const looks = (page: Page) => { page.looks = page.looks.then(() => (pages.get(page.id) === page ? look(page) : undefined)); };
  const looksAgain = (page: Page) => {
    looks(page);
    if (!saysOpener) void Promise.resolve(raw.scripting.executeScript({ target: { tabId: page.tabId, allFrames: true }, func: linksAside, injectImmediately: true })).catch(() => {});
    if (page.last) clearTimeout(page.last);
    page.last = setTimeout(() => { page.last = null; looks(page); }, T.settled);
  };

  // ---- closing ---------------------------------------------------------------------------------------------------
  /** Its window closed (its page may ask first, and stay). Another tab in it, one its page opened: its own tab alone. */
  async function closes({ windowId, tabId }: { windowId: number, tabId?: number }) {
    const tabs = tabId == null ? [] : await Promise.resolve(raw.tabs.query({ windowId })).catch((): BrowserTab[] => []);
    // (Not waited for: Firefox answers a window's closing only at the next one's.)
    void Promise.resolve(tabId != null && tabs.length > 1 ? raw.tabs.remove(tabId) : raw.windows.remove(windowId)).catch(() => {});
  }
  /** Every one whose id isn't in `keep`, those still being made too. */
  function closeOthers(keep: Set<unknown>) {
    for (const id of making.keys()) if (!keep.has(id)) unwanted.add(id);
    for (const page of pages.values()) {
      if (keep.has(page.id)) continue;
      page.unkept = true;
      void closes(page);
    }
  }

  // ---- the link to Margin.app gone --------------------------------------------------------------------------------
  let aloneTimer: ReturnType<typeof setTimeout> | null = null;
  function alone() {
    if (aloneTimer || (!pages.size && !making.size)) return;
    aloneTimer = setTimeout(() => { aloneTimer = null; if (!linked()) closeOthers(new Set()); }, T.alone);
    void Promise.resolve(raw.alarms?.create(ALARM, { when: Date.now() + T.alone })).catch(() => {});
  }
  function together() {
    if (!aloneTimer) return;
    clearTimeout(aloneTimer);
    aloneTimer = null;
    void Promise.resolve(raw.alarms?.clear?.(ALARM)).catch(() => {});
  }

  // ---- one made ---------------------------------------------------------------------------------------------------
  // The only window ever asked for here: private, whatever it's for.
  const makes = (props: { url: string } | { tabId: number }, place: Place | null) => raw.windows.create({ type: 'popup', focused: true, ...props, ...(place ?? {}), incognito: true });
  // A page's tabs offered to the app (`privateOpened`), until it takes them.
  const offers = new Map<number, ReturnType<typeof setTimeout>>();
  // Popups whose blank page is waited for.
  const settles = new Map<number, () => void>();
  /** The blank page there: the browser loses an address it's given before that. */
  function settled(tabId: number) {
    return new Promise<void>((done) => {
      const end = () => { clearTimeout(last); clearInterval(again); settles.delete(tabId); done(); };
      const sees = () => { void Promise.resolve(raw.tabs.get(tabId)).then((tab) => { if (tab?.status === 'complete') end(); }, end); };
      const last = setTimeout(end, T.blank), again = setInterval(sees, T.look);
      settles.set(tabId, end);
      sees();
    });
  }
  async function make(id: string, url: string | null, tabId: number | null, place: Place | null): Promise<PrivatePageAnswer> {
    const letIn = await gate.askAccess();
    if (!letIn) return { why: letIn === false ? 'notAllowed' : 'failed' }; // (not said: tried again, by its card)
    if (tabId != null) {
      const offer = offers.get(tabId);
      const tab = offer ? await Promise.resolve(raw.tabs.get(tabId)).catch(() => null) : null;
      if (tab?.incognito !== true) return { why: 'failed' };
      clearTimeout(offer);
    }
    const props = tabId != null ? { tabId } : { url: BLANK };
    const ask = async (where: Place | null): Promise<BrowserWindow | null> => {
      const asked = Promise.resolve(makes(props, where)), answer = await timed(T.make, asked);
      if (answer !== 'late') return answer;
      // (An answer that comes after all: closed, the app has given it up.)
      void asked.then((w) => { if (isId(w?.id)) void closes({ windowId: w.id }); }, () => {});
      return null;
    };
    let win: BrowserWindow | null;
    try {
      win = await ask(place);
    } catch (e) {
      const why = privateRefusal(e);
      if (why !== 'place') return { why };
      // (The place alone was refused, off its screen by the browser's own count: where it likes, private all the same.)
      try {
        win = await ask(null);
      } catch (again) {
        const still = privateRefusal(again);
        return { why: still === 'place' ? 'failed' : still };
      }
    }
    // Made perhaps, and never seen here: the app looks for it. Never another one in its place.
    if (!isId(win?.id)) return { unknown: true };
    const windowId = win.id;
    const list = win.tabs?.length ? win.tabs : await Promise.resolve(raw.tabs.query({ windowId })).catch((): BrowserTab[] => []);
    const tab = list.find((t) => t.id === tabId) ?? list[0];
    if (win.incognito !== true || (tab && tab.incognito !== true)) {
      void closes({ windowId });
      return { why: 'off' };
    }
    if (!isId(tab?.id) || unwanted.has(id)) {
      void closes({ windowId });
      return { why: 'failed' };
    }
    const page = add({ id, windowId, tabId: tab.id }, tabId == null);
    if (tabId != null) offers.delete(tabId);
    await save();
    if (url) {
      await settled(page.tabId);
      let why: 'address' | 'failed' | null = pages.get(id) !== page || unwanted.has(id) ? 'failed' : null;
      if (!why) {
        await timed(T.blank, Promise.resolve(raw.tabs.update(page.tabId, { url }))).catch((e) => { why = privateRefusal(e) === 'address' ? 'address' : 'failed'; });
      }
      if (why) {
        pages.delete(id);
        void save();
        void closes({ windowId });
        return { why };
      }
    } else if (tabId != null) looksAgain(page);
    return { windowId, tabId: page.tabId, ...(await placeNow(windowId, win) ?? place ?? { left: 0, top: 0, width: 0, height: 0 }) };
  }
  const placeNow = async (windowId: number, win: BrowserWindow | null = null) => placeOf((win ?? {}) as Record<string, unknown>)
    ?? placeOf((await Promise.resolve(raw.windows.get(windowId)).catch(() => null) ?? {}) as Record<string, unknown>);

  // A private page of Margin's opened a tab or a window: offered to the app, which makes a row of it and asks for it here
  // (`privatePage { tabId }`). Not taken in time, or not a web page: where the browser put it. Which page opened it is the
  // browser's word, or the popup it's in: a private window nobody here opened is never guessed to be one's.
  function opened(tabId: number, source: number | undefined, windowId: number | undefined, url: string | undefined) {
    if (!isId(tabId) || offers.has(tabId) || byTab(tabId)) return;
    const from = (source != null && byTab(source)) || (windowId != null && byWindow(windowId)) || null;
    if (!from || from.unkept || (url && url !== BLANK && !webAddress(url))) return;
    if (push(from.windowId, { type: 'privateOpened', from: from.id, tabId, url: webAddress(url) ? url : '' })) offers.set(tabId, setTimeout(() => offers.delete(tabId), T.offer));
  }

  // Back (-1) or Forward (1). Chromium's own passes over a page nobody clicked in (one left for an address typed in Margin's
  // command bar), and with nothing else there says no: where the page itself said there is one, it goes there by its history.
  async function goes({ tabId, ends }: Page, by: -1 | 1): Promise<boolean> {
    const there = by < 0 ? ends.back : ends.forward;
    if (there === false) return false;
    try {
      await (by < 0 ? raw.tabs.goBack(tabId) : raw.tabs.goForward(tabId));
    } catch {
      if (!there) return false;
      await raw.scripting.executeScript({ target: { tabId }, func: (n: number) => history.go(n), args: [by] });
    }
    return true;
  }
  const act = async (page: Page, what: unknown, url: unknown): Promise<boolean> => {
    const { tabId, windowId } = page;
    switch (what) {
      case 'navigate': if (!webAddress(url)) return false; await raw.tabs.update(tabId, { url: address(url) }); return true;
      case 'back': return goes(page, -1);
      case 'forward': return goes(page, 1);
      case 'reload': await raw.tabs.reload(tabId); return true;
      case 'stop': await raw.scripting.executeScript({ target: { tabId }, func: () => window.stop() }); return true;
      case 'mute': case 'unmute': await raw.tabs.update(tabId, { muted: what === 'mute' }); return true;
      case 'focus': await raw.windows.update(windowId, { focused: true }); return true;
      case 'close': await closes(page); return true;
      // (Its window is gone from the screen by the app's own look: its tab may be in a window of the person's by now.)
      case 'forget': gone(page); return true;
      default: return false;
    }
  };

  return {
    // ---- Margin.app's requests (handlers.ts) ----
    /** `privatePage { id, url?, tabId?, left, top, width, height }`: a popup of its own, private, at that place. */
    async open(message: Record<string, unknown>): Promise<PrivatePageAnswer> {
      const { id, url, tabId } = message ?? {};
      if (typeof id !== 'string' || !ITEM.test(id) || (tabId != null && !isId(tabId))) return { why: 'failed' };
      if (url != null && url !== '' && !webAddress(url)) return { why: 'address' };
      await load();
      // (Asked twice for one page: one window.)
      const now = making.get(id);
      if (now) return now;
      const there = pages.get(id);
      if (there && !there.unkept) {
        const place = await placeNow(there.windowId);
        if (place) return { windowId: there.windowId, tabId: there.tabId, ...place };
      }
      unwanted.delete(id);
      const made = make(id, url ? address(url as string) : null, (tabId as number | null | undefined) ?? null, placeOf(message)).catch((): PrivatePageAnswer => ({ why: 'failed' }));
      making.set(id, made);
      const answer = await made;
      making.delete(id);
      const page = pages.get(id);
      if (page && unwanted.has(id)) { page.unkept = true; void closes(page); }
      else if (page) { if (!linked()) alone(); tell(page); }
      unwanted.delete(id);
      return answer;
    },
    /** `privateAct { id, do, url? }`: Back, Forward, an address and the rest for a page of Margin's own, no other's. */
    async act(message: Record<string, unknown>): Promise<{ done: boolean }> {
      const { id, url } = message ?? {};
      await load();
      await making.get(id as string);
      const page = pages.get(id as string);
      if (!page) return { done: false };
      return { done: await act(page, message.do, url).catch(() => false) };
    },
    /** `privatePages { keep }`: the ones the app still has stay, every other window made here closes. */
    async keep(message: Record<string, unknown>): Promise<{ ids: string[] }> {
      const keep = new Set(Array.isArray(message?.keep) ? message.keep : []);
      await load();
      closeOthers(keep);
      const ids: string[] = [];
      for (const page of [...pages.values()]) {
        if (page.unkept) continue;
        if (await Promise.resolve(raw.tabs.get(page.tabId)).then((tab) => tab?.incognito === true, () => false)) ids.push(page.id);
        else gone(page);
      }
      for (const id of making.keys()) if (!unwanted.has(id) && !ids.includes(id)) ids.push(id);
      return { ids };
    },
    /** Where the popups made here are (`hostWindows`): the only private windows whose place is ever said. */
    async places(): Promise<Place[]> {
      await load();
      const all = await Promise.all([...new Set([...pages.values()].map((p) => p.windowId))].map((windowId) => placeNow(windowId)));
      return all.filter((place) => place != null);
    },
    /** Whether any is open or being made (or that isn't known yet). */
    any: () => !loaded || pages.size > 0 || making.size > 0,

    // ---- the browser's and the link's word (background.ts) ----
    /** The browser's own events, private tabs in them: only the ones of Margin's own pages are looked at. */
    listen() {
      void load();
      gate.asks.set('privateLink', (message, tabId) => {
        const url = webAddress(message?.url) ? message.url as string : null;
        const goes = () => {
          const page = byTab(tabId);
          return !!url && !!page && !page.unkept && push(page.windowId, { type: 'privateOpened', from: page.id, url, behind: message.behind === true });
        };
        return loaded ? goes() : load().then(goes);
      });
      raw.tabs.onCreated.addListener((tab) => {
        if (tab?.incognito !== true) return;
        const its = (now: BrowserTab) => opened(now.id, now.openerTabId ?? tab.openerTabId, now.windowId, now.pendingUrl || now.url);
        // (Chromium has no address yet: a moment later it has one, if the event below hasn't said it by then.)
        when(() => {
          if (tab.pendingUrl || tab.url) its(tab);
          else if (byTab(tab.openerTabId) || byWindow(tab.windowId)) void wait(T.tell).then(() => raw.tabs.get(tab.id)).then(its, () => {});
        });
      });
      raw.webNavigation?.onCreatedNavigationTarget?.addListener(({ sourceTabId, tabId, url }) => when(() => {
        if (byTab(sourceTabId)) void Promise.resolve(raw.tabs.get(tabId)).then((tab) => { if (tab?.incognito === true) opened(tabId, sourceTabId, undefined, url); }, () => {});
      }));
      raw.tabs.onUpdated.addListener((tabId, change, tab) => when(() => {
        if (change.status === 'complete') settles.get(tabId)?.();
        const page = byTab(tabId);
        if (!page) return;
        if ((change.url || change.status === 'complete') && webAddress(tab?.url)) looksAgain(page);
        tell(page);
      }));
      raw.tabs.onRemoved.addListener((tabId) => when(() => {
        clearTimeout(offers.get(tabId));
        offers.delete(tabId);
        settles.get(tabId)?.();
        const page = byTab(tabId);
        if (page) gone(page);
      }));
      raw.tabs.onAttached?.addListener((tabId, info) => when(() => {
        const page = byTab(tabId);
        if (!page || !isId(info?.newWindowId) || page.windowId === info.newWindowId) return;
        // (By the browser's own menu, Show as Tab: a window of the person's now, where nothing is followed or closed.)
        if (!byWindow(info.newWindowId)) return gone(page);
        page.windowId = info.newWindowId;
        void save();
        tell(page);
      }));
      raw.tabs.onReplaced?.addListener((added, removed) => when(() => {
        const page = byTab(removed);
        if (!page) return;
        page.tabId = added;
        void save();
        tell(page);
      }));
      raw.windows?.onRemoved?.addListener((windowId) => when(() => { const page = byWindow(windowId); if (page) gone(page); }));
      raw.alarms?.onAlarm?.addListener((alarm) => {
        if (alarm?.name !== ALARM) return;
        void load().then(() => wait(linked() ? 0 : T.back)).then(() => { if (!linked()) closeOthers(new Set()); });
      });
    },
    /** The link came (every page said again, whole) or went. */
    link(state: string) {
      if (state !== 'linked') return when(alone);
      together();
      when(() => { for (const page of pages.values()) { page.said = ''; tell(page); } });
    },
  };
}
