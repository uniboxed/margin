// Margin on web pages (Margin 2, PLAN.md §7). Margin.app draws all of
// Margin's UI around the browser's window; a page draws none of it, linked
// or not: no UI runtime, no theme, no element of Margin's in the document,
// and no box (the page box was removed 2026-11-16: DECISIONS.md "Hosted only").
// What a page keeps is what only a page can do: the trackpad's gestures, the
// draft check, ⌘T taken in a window Margin.app draws, its icon, its media and
// its preview clicks.
// It reads the state from storage.local, for its tab and window, its
// settings and its copy of Margin.
import { pageBoost } from '../shared/boosts.ts';
import * as V from '../shared/view.ts';
import { mark } from '../shared/dom.ts';
import { capabilities } from '../shared/capabilities.ts';
import { watchEdits } from './edits.ts';
import { startTrackpad } from './trackpad.ts';
import { SWITCH_GRACE_MS } from '../shared/switching.ts';
import { startLoads } from './loads.ts';
import { startPageScale } from './page-scale.ts';
import { startMedia } from './media.ts';
import { createPipSource } from './pip.ts';
import { readPageColor } from './page-color.ts';
import { watchToolbarTint } from './toolbar-tint.ts';
import { watchTabHistory } from './tab-history.ts';
import { PEEK_ANSWER_MS, startCardKeys, startPeek, startQuickKeys } from './peek.ts';
import { startKeepFullscreen } from './keep-fullscreen.ts';
import { fromStorage, MOUSE_WHEEL, onlyMark, openTabsCurrent, readForPage, takesChanges, withChanges } from '../shared/stored.ts';
import { APP_LINK_KEY, appDraws, drawsWindow } from '../shared/app-link.ts';
import type { MessageType, Request, Result } from '../../types/margin';

// Starts Margin in this page; false when it shouldn't (or already did).
export function startCore() {
  const api = globalThis.browser ?? globalThis.chrome;
  // Load timing, in ms since navigation start (see logTiming below).
  const timing: { injected: number, storage?: number, rendered?: number } = { injected: Math.round(performance.now()) };
  if (location.href.startsWith(api.runtime.getURL(''))) return false;
  // A page in a private window: nothing of Margin's runs in it, and nothing of it is told. (Where the browser doesn't say so
  // here, the background's hello does: `apart`, below.)
  if (api.extension?.inIncognitoContext === true) return false;

  const Margin = (globalThis.Margin ??= {});
  // Already running in this page: WebKit runs the content scripts again in
  // open pages, in the same world, when Margin's site permissions change.
  if (Margin.content) return false;
  Margin.content = { api, startedAt: Date.now() }; // see background.ts injectIntoOpenTabs
  // What the user typed here and hasn't sent: a tab with a draft isn't put to
  // sleep (background/sleep.ts asks: content/edits.ts).
  if (capabilities?.sleepTabs) Margin.content.edits = watchEdits();
  // This copy's address: the stored tabs say whether they're this copy's
  // (shared/stored.ts). A copy a newer one replaced stays out of the way
  // (`dormant`, below).
  const origin = api.runtime.getURL('');
  let dormant = false;
  const retired = () => dormant;
  // State shown for tests and nothing else (shared/dom.ts mark: only under a
  // test harness): `Margin.content.marks()`.
  const marks = { dataset: ({} as Record<string, string>) };
  Margin.content.marks = () => ({ ...marks.dataset });

  // ---- Margin.app ---------------------------------------------------------------
  // Linked (or reconnecting: shared/app-link.ts), the app draws Margin around
  // this window. Known from storage (appLink, in the page's first read), then
  // from the background (hello, its `appDrawn` messages, appLink's change events).
  let appLink: any; // undefined until the first read
  let apart = false; // a private window's page (hello's `private`): Margin isn't there, whatever its link says later
  const appUi = () => !apart && appDraws(appLink);
  // This page's tab and window, as its background (hello) and the state say.
  let tabId: number | null = null;
  let helloWindowId: number | null = null;
  let windowId: number | null = null;
  // Whether Margin acts in this page at all: its window one Margin.app draws (linked or reconnecting, not said `drawn`
  // false), in a copy that hasn't stood back. Elsewhere (the person's own window, or no app linked, or not known yet)
  // the page is as it is without Margin (DECISIONS.md "Nothing outside Margin's windows"): no keys taken, no gesture
  // guarded or made, no ⌘T; only what it tells the background (its loads, icon, media, scroll) goes on.
  function marginHere() {
    return !dormant && !apart && appLink !== undefined && drawsWindow(appLink, windowId ?? helloWindowId);
  }

  // If the background was unloaded and the first message doesn't wake it in
  // time, retry once.
  // A switch usually lands at once (the background answers in well under a
  // second, waking a tab at most 0.4s), but a background just starting first
  // matches the open tabs (background.ts firstSync): a switch waits that
  // long before it's given up; anything else gets a cold start's time.
  const NO_ANSWER = 'no answer';
  const SEND_TIMEOUT_MS: Record<string, number> = { activateTab: 7000, openPin: 7000, setSpace: 7000, newTab: 12000, search: 12000, default: 8000 };
  const SWITCH_REQUESTS = new Set(['activateTab', 'openPin', 'setSpace']);
  // These, and a new tab, say when this page stops waiting.
  const TIMED_REQUESTS = new Set([...SWITCH_REQUESTS, 'newTab', 'search']);
  // A switch waits SWITCH_GRACE_MS past that for the answer (`waitsUntil`):
  // the background plans the switch to the deadline, and answers by it, but
  // on a Mac that busy its timers fire late (background/tabs.ts focusTab).
  let helloAnswered = false; // this page's background has said which tab it is
  /**
   * @param type a handler in background.ts
   * undefined when it failed
   */
  async function send<K extends MessageType>(type: K, payload: Request<K> = {}, retry: boolean = true): Promise<Result<K> | undefined> {
    // Margin was reloaded or removed since this copy started (Chrome takes its
    // id away, and sendMessage throws "Extension context invalidated"): a
    // new copy has the page now, this one stays quiet. So does one a newer
    // copy replaced.
    if (!api.runtime?.id || dormant || apart) return;
    // A request naming a tab also says the tab's address and place, so the
    // background finds it even if its id is from before (background/tabs.ts
    // resolveTab), and trusts the id only if they're its own. Not for this
    // page's own tab as its background named it (hello).
    const ownTab = helloAnswered && ((payload as any)).tabId === tabId;
    if (Number.isInteger(((payload as any)).tabId) && !((payload as any)).hint && !ownTab) {
      const tab = state?.tabs?.[(payload as any).tabId];
      if (tab) payload = ({ ...payload, hint: { url: tab.url, index: tab.index, title: tab.title, from: (state as any)?.openTabsBy ?? null } } as any);
    }
    // And when this page stops waiting for it: the background doesn't switch
    // after that. Asked again (retry), it keeps its first deadline.
    if (TIMED_REQUESTS.has(type) && !Number.isFinite(((payload as any)).deadline)) {
      const deadline = Date.now() + SEND_TIMEOUT_MS[type];
      payload = ({ ...payload, deadline, ...(SWITCH_REQUESTS.has(type) ? { waitsUntil: deadline + SWITCH_GRACE_MS } : {}) } as any);
    }
    const until = ((payload as any)).waitsUntil ?? ((payload as any)).deadline;
    const waitMs = Number.isFinite(until) ? Math.max(0, until - Date.now()) : (SEND_TIMEOUT_MS[type] ?? SEND_TIMEOUT_MS.default);
    let timer;
    try {
      // Never waited on forever: in WebKit a copy left from before Margin
      // was updated sends into nothing, and the message neither arrives nor
      // fails.
      const reply = api.runtime.sendMessage({ ...payload, type }); // (its name last: no field of the payload's is ever taken for it)
      const res = await Promise.race([
        reply,
        new Promise<any>((_, reject) => { timer = setTimeout(() => reject(new Error(NO_ANSWER)), waitMs); }),
      ]);
      if (res?.ok) return res.result;
      if (res?.stale) return void standDown();
      if (res) return void console.warn('[margin]', type, res.error);
    } catch (err) {
      if ((err as Error | undefined)?.message === NO_ANSWER) return void console.warn('[margin]', type, 'no answer from the background (yet)');
      if (!retry) return void console.warn('[margin]', type, err);
    } finally {
      clearTimeout(timer);
    }
    if (retry) {
      await new Promise<any>((r) => setTimeout(r, 250));
      // No time left for a switch: it didn't happen.
      if (Number.isFinite(until) && until - Date.now() < 500) return;
      return send(type, payload, false);
    }
  }
  Margin.content.send = send;

  // ---- what Margin does on the page ----------------------------------------
  // Each part reads what it shares through `page`.

  let state: import('../../types/margin').State | null = null;
  // (Whether this copy acts here: it hasn't stood back. Where Margin acts is a window Margin.app draws, `marginHere`;
  // Chrome's "only in full screen" went with the hosted design: decisions/2026-12-18-chromium-old-fullscreen-removed.md.)
  const active = () => !retired();
  Margin.content.active = active;

  const page = {
    api, marks, send,
    state: () => state,
    active,
    dormant: retired,
    // Not a window Margin acts in (marginHere): the gestures stand aside, as in a copy that stood back.
    outside: () => !marginHere(),
    // A trackpad gesture's feedback as it goes (content/trackpad.ts), for
    // Margin.app's overlay to draw while it draws Margin around this window.
    tellGesture: (g: any) => { if (appUi() && active()) void send('gesture', g, false); },
  };

  const trackpad = startTrackpad(page);
  // (Next and previous tab and space are Margin.app's keys: a page takes none.)
  // What the background says of the link, and of what the app draws.
  const appKey = (l: any) => JSON.stringify([l?.state ?? null, l?.drawn ?? null]);
  // What the log last said of the app here, said again as it changes (the window known later too).
  let saidOfApp: string | null = null;
  function sayApp() {
    if (appLink === undefined) return;
    // (Its window not known yet, from Margin's state or the background's hello: not said either way.)
    const known = state?.tabs?.[tabId as number]?.windowId ?? helloWindowId; // (no id yet: no tab, undefined)
    const said = !appUi() ? 'Margin.app isn\'t linked' : known == null ? 'Margin.app is linked (this page\'s window not known yet)' : drawsWindow(appLink, known) ? 'Margin.app draws Margin around this window' : 'Margin.app is linked but draws nothing over this window';
    if (said !== saidOfApp) console.debug(`[margin] ${said}`);
    saidOfApp = said;
  }
  // (The copy linked with a new epoch: its background may have started again, remembering nothing of this page.)
  let relinked: () => void = () => {};
  let linkedEpoch: unknown = null; // the last epoch this page saw linked
  const applyBoost = pageBoost(document, location.href);
  function updateBoost() {
    applyBoost(active() && marginHere() ? state?.settings?.siteBoosts : undefined);
  }
  const updateTint = capabilities?.toolbarTint
    ? watchToolbarTint(marginHere, (url, color, spot, pictured) => send('toolbarTint', { url, color, ...(spot ? { spot } : {}), ...(pictured ? { pictured } : {}) })) : null;
  // (Its place in the tab's history, whether or not the app shows it yet: a tab's first pages count too.)
  const updateHistory = watchTabHistory((seen) => send('pageHistory', seen, false));
  function setAppLink(next: any) { // (storage's appLink: shared/app-link.ts)
    const value = next && typeof next === 'object' ? next : { state: 'off' };
    if (value.state === 'linked' && value.epoch != null && value.epoch !== linkedEpoch) {
      const was = linkedEpoch;
      linkedEpoch = value.epoch;
      if (was != null) relinked();
    }
    if (appLink !== undefined && appKey(value) === appKey(appLink)) return;
    appLink = value;
    mark(marks, 'app', String(appLink.state ?? 'off')); // test/debug hook
    sayApp();
    updateBoost();
    updateTint?.();
    updateHistory();
    trackpad.update(); // (the gestures follow whether Margin acts here: marginHere)
  }
  Margin.content.appDraws = () => appUi();
  // ⌘T reaching the page (WebKit gives a page every ⌘ key before Safari's menu). In a window Margin.app draws, it's
  // the app's (its hot key, PLAN.md §6): taken from the page, nothing here. Anywhere else (the person's own window, no
  // app linked) it's left alone: Safari's own New Tab, or Margin's `new-tab` command where the person moved that
  // (background.ts: it does nothing there).
  addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.code !== 'KeyT' || !e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !marginHere()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // The page being left, or a site's own same-page navigation under way:
  // told for Margin.app's sidebar to show it loading (content/loads.ts).
  startLoads({ on: () => appUi() && active(), send: (type, payload) => send(type, payload, false) });
  // Safari drawing the page shrunk to fit its window, for Margin.app's log (content/page-scale.ts): looked at again once
  // the link is known (a page that starts shrunk, a reload of one).
  const pageScale = startPageScale({ on: () => appUi() && active(), send: (type, payload) => send(type, payload, false) });

  // ---- this copy, and standing back ---------------------------------------------
  // Until this copy owns the state and has matched the open tabs (after Safari
  // starts, or Margin is updated), the stored tabs are another copy's. Its
  // background says whether a newer copy runs (`hello`, and `owner` when
  // another copy has claimed the state since): this one then stands back.
  let storedOwner: { origin: string, [more: string]: unknown } | null = null; // (storage's `owner`: shared/owner.ts)
  let waitedSince = 0;
  let readySaid = false; // (whether the page has said this copy is ready: after a wait, or matched already)
  let mySince: number | null = null; // this copy's start, from hello
  let storedTabsBy: { origin?: string, since?: number, synced?: boolean } | null = null;
  let storageSeen = false;
  function ownerSeen(owner: { origin: string, [more: string]: unknown } | null | undefined, openTabsBy: { origin?: string, since?: number, synced?: boolean } | null | undefined) {
    storageSeen = true;
    const before = storedOwner;
    storedOwner = owner ?? null;
    storedTabsBy = openTabsBy ?? null;
    const isCurrent = openTabsCurrent(openTabsBy, origin, mySince);
    if (!dormant && !isCurrent && !waitedSince) {
      waitedSince = Date.now();
      console.debug('[margin] getting ready: waiting for this copy of Margin to match the tabs');
    } else if (isCurrent && waitedSince) {
      console.debug(`[margin] getting ready: done after ${Date.now() - waitedSince}ms`);
      waitedSince = 0;
      readySaid = true;
    } else if (isCurrent && !readySaid && mySince != null) {
      // (This copy had matched the tabs before the page first knew which copy it is: nothing to wait for.)
      console.debug('[margin] getting ready: this copy had matched the tabs already');
      readySaid = true;
    }
    // Another copy claimed the state since this page started: is this copy
    // the older one (then it stands back), or will it claim it again?
    if (helloAnswered && storedOwner && storedOwner.origin !== origin && before?.origin !== storedOwner.origin) void send('owner');
  }
  // Out of the way: no keys or gestures from this copy (Safari runs both
  // copies until it quits; this page can only reach the older one).
  function standDown() {
    if (dormant) return;
    dormant = true;
    updateTint?.();
    console.info('[margin] a newer copy of Margin runs here: this one stays out of the way');
    updateBoost();
    trackpad.update();
  }

  // ---- the state, as the page is shown -----------------------------------------
  // Read again whenever the page is shown (Safari suspends tabs it isn't
  // showing, and they miss storage events meanwhile; a page from the
  // back/forward cache missed them too).
  function shown() {
    // Drawn at once from what changed while hidden (below), before storage
    // is read again.
    if (changedWhileHidden && state) render();
    changedWhileHidden = false;
    void refresh();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') shown(); });
  addEventListener('pageshow', (event) => event.persisted && shown());

  // The state taken: this page's tab and window, the gestures' settings.
  let firstRender = true; // until the page first takes the state
  function render() {
    if (!state) return;
    // Known tab → its window. Until the background answers `hello`, guess.
    windowId = state.tabs?.[tabId as number]?.windowId ?? helloWindowId ?? V.guessWindow(state, location.href);
    updateBoost();
    trackpad.update();
    if (firstRender) {
      firstRender = false;
      timing.rendered = Math.round(performance.now());
    }
  }

  // Storage reads can resolve out of order; only the latest one renders.
  let version = 0;
  let reading = 0; // reads of storage under way
  // A change taken (hidden) while a read was under way: that read may be
  // older than it and put the old value back, so the page reads again before
  // it takes changes from events once more.
  let staleRead = false;
  let changedDuringRead = 0; // hidden changes taken while a read was under way
  // Storage keys this page has seen, in reads and change events: read again
  // with the rest (shared/stored.ts pageKeys).
  const seenKeys = new Set<any>();
  async function refresh() {
    const mine = ++version;
    reading++;
    const missedBefore = changedDuringRead;
    let raw;
    try {
      // All of storage the first time; then all but the site icons, unless
      // they changed (shared/stored.ts readForPage).
      raw = await readForPage((keys) => api.storage.local.get(keys), () => state, seenKeys);
    } finally {
      reading--;
    }
    for (const key of Object.keys(raw)) seenKeys.add(key);
    seenKeys.add(APP_LINK_KEY); // read every time from now on
    if (mine === version || appLink === undefined) setAppLink(raw[APP_LINK_KEY]);
    const missed = changedDuringRead !== missedBefore;
    if (missed) staleRead = true;
    const next = fromStorage(raw);
    if (mine === version) ownerSeen(next.owner, next.openTabsBy);
    timing.storage ??= Math.round(performance.now());
    if (mine !== version || !next.spaces?.length) return false; // stale, or background not initialized yet
    if (!missed) staleRead = false; // what's taken now is storage as read, newer than any change taken before
    state = next;
    render();
    return true;
  }
  Margin.content.getState = () => ({ state, tabId, windowId });
  // Hidden, a page keeps its state current from the change events (they
  // carry the values) without taking them further: shown() does it at once.
  // Shown, it takes them the same way; it reads storage again only when an
  // event can't be taken (shared/stored.ts takesChanges), before it first has
  // the state, and whenever it's shown.
  // The background's note of a tab being shown is for that tab's page only.
  const onlyShowing = (changes: Record<string, BrowserStorageChange>) => Object.keys(changes).every((key) => key === 'showing');
  let changedWhileHidden = false;
  const onStorageChanged = (changes: Record<string, BrowserStorageChange>, area: string) => {
    if (area !== 'local' || dormant) return;
    // The theme a copy before 0.2.1 kept for Margin.app, cleared away (background.ts): nothing here.
    if ('uiTheme' in changes) {
      const { uiTheme: _, ...rest } = changes;
      if (!Object.keys(rest).length) return;
      changes = rest;
    }
    // Margin.app's link (background/link.ts): not state.
    if (APP_LINK_KEY in changes) {
      setAppLink(changes[APP_LINK_KEY].newValue);
      const { [APP_LINK_KEY]: _, ...rest } = changes;
      if (!Object.keys(rest).length) return;
      changes = rest;
    }
    // The data set's times for Margin.app, written on their own (background/
    // store.ts): nothing the state has.
    if (Object.keys(changes).every((key) => key.startsWith('dataMeta:'))) return;
    for (const key of Object.keys(changes)) seenKeys.add(key);
    if (!firstRender && onlyShowing(changes)) return;
    const read = () => void refresh();
    if (firstRender || !state) return read();
    if (!document.hidden) {
      if (tabId == null || staleRead || !takesChanges(changes, { reading, openTabsBy: (state as any).openTabsBy })) return read();
      const next = withChanges(state, changes);
      if (!next.spaces?.length) return read();
      version++; // newer than any read started before it
      state = next;
      if ('owner' in changes || 'openTabs' in changes) ownerSeen(next.owner, next.openTabsBy);
      if (onlyMark(changes)) return;
      render();
      return;
    }
    if (reading) changedDuringRead++;
    const next = withChanges(state, changes);
    state = next;
    changedWhileHidden = true;
    if ('owner' in changes || 'openTabs' in changes) ownerSeen(next.owner, next.openTabsBy);
    // The trackpad's listeners follow the settings now: a swipe right after
    // this page is shown is already guarded.
    if ('settings' in changes) updateBoost();
    if ('settings' in changes || MOUSE_WHEEL in changes) trackpad.update();
  };
  api.storage.onChanged.addListener(onStorageChanged);

  // One debug-level line per page (hidden unless the console shows Debug
  // messages), once it has loaded. All numbers are ms since navigation
  // start: if "injected" is late, Safari ran the content script late; if
  // "storage" is late, the storage.local read was slow.
  function logTiming() {
    const nav = (performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined);
    const fmt = (n: number | undefined) => (n == null ? '–' : `${Math.round(n)}`);
    console.debug(
      `[margin] timing (ms) injected=${fmt(timing.injected)} storage=${fmt(timing.storage)} state=${fmt(timing.rendered)}` +
        ` | page DOMContentLoaded=${fmt(nav?.domContentLoadedEventStart)} load=${fmt(nav?.loadEventStart)} app=${appLink?.state ?? '–'}`,
    );
  }
  if (document.readyState === 'complete') setTimeout(logTiming);
  else addEventListener('load', () => setTimeout(logTiming), { once: true });
  void refresh();
  // Which tab and window this page is, asked as it starts and again after its background started again (relinked,
  // below): Safari numbers every tab and window anew then, and a page holding the old ones takes its window for one
  // Margin.app doesn't draw (no preview's Shift-click, no keys) or, through the stored tabs, another tab's.
  // (Not answered: the background is starting again, and a page that began just then would never know its window. Asked
  // again a few times, further apart.)
  let unanswered = 0;
  const greet = (): Promise<void> => send('hello').then((ctx) => {
    if (dormant) return;
    if (!ctx) {
      if (++unanswered <= 4) setTimeout(() => { if (!dormant) void greet(); }, 500 * 2 ** unanswered);
      return render(); // no background: what the state says
    }
    if (unanswered) updateHistory(); // (lost with it)
    unanswered = 0;
    helloAnswered = true;
    if ((ctx as { private?: boolean }).private === true) {
      apart = true;
      updateBoost();
      updateTint?.();
      trackpad.update();
      return;
    }
    tabId = ctx.tabId;
    Margin.content.instanceId = ctx.instanceId; // see background.ts injectIntoOpenTabs
    // Which copy's tab ids this page may trust: the stored ones are checked
    // again against it (Chrome keeps its address across restarts).
    if (Number.isFinite(ctx.since)) {
      mySince = ctx.since;
      if (storageSeen) ownerSeen(storedOwner, storedTabsBy);
    }
    helloWindowId = ctx.windowId;
    cardKeys.set((ctx as { card?: boolean }).card === true);
    quickId = typeof (ctx as { quickId?: unknown }).quickId === 'string' ? (ctx as { quickId: string }).quickId : null;
    quickKeys.set(quickId != null);
    appPinned = (ctx as { pinned?: boolean }).pinned === true;
    // The background's word on the link (it may be newer than storage's).
    if (ctx.app !== undefined) {
      const drawn = { ...(appLink?.drawn ?? {}) };
      if (typeof ctx.app?.drawn === 'boolean' && ctx.windowId != null) drawn[ctx.windowId] = ctx.app.drawn;
      setAppLink(ctx.app ? { ...(appLink ?? {}), state: ctx.app.state, drawn } : { state: 'off', drawn: {} });
    }
    sayApp();
    pageScale.check();
    render(); // its window is known now
    reportColor(); // (and whether it's one Margin.app draws: below)
    updateTint?.();
  });
  void greet();

  // Safari gives extensions no favicons: tell the background which icon this
  // page uses (it fetches and stores it once per site). Again on load, for
  // pages that add their icon from script.
  let reportedIcon: string | null = null;
  function reportIcon() {
    if (!capabilities?.fetchFavicons) return; // the browser provides icons (Chrome)
    const links = [...(document.querySelectorAll('link[rel]') as NodeListOf<HTMLLinkElement>)].map((l) => ({
      rel: l.rel,
      href: l.href,
      sizes: l.getAttribute('sizes') ?? '',
      type: l.type,
    }));
    const href = V.pickIconHref(links, location.href);
    if (!href || href === reportedIcon) return;
    reportedIcon = href;
    send('pageIcon', { href });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reportIcon, { once: true });
  else reportIcon();
  addEventListener('load', reportIcon, { once: true });

  // This page's background colour (content/page-color.ts), for Margin.app's quiet loader: told to the background when
  // it changes, read as the page's content is in, once it has loaded, and each time its tab is shown (a page's colour
  // may come from its script). The background keeps it in memory for the tab and gives it to Margin.app with the tab's
  // next show (background/hosted.ts). Top frame only (the manifest's), only in a window Margin.app draws, never in a
  // copy that stood back. Not taken by the background (no answer, or not one of Margin's items' tabs yet): said again
  // at the next read.
  let reportedColor: string | null = null;
  function reportColor() {
    if (dormant || !marginHere() || document.visibilityState === 'hidden') return;
    const color = readPageColor();
    if (!color || color === reportedColor) return;
    reportedColor = color;
    void send('pageColor', { color }).then((taken) => {
      if (taken !== true && reportedColor === color) reportedColor = null;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reportColor, { once: true });
  else reportColor();
  addEventListener('load', reportColor, { once: true });
  document.addEventListener('visibilitychange', reportColor);

  // Picture in picture's source (content/pip.ts): idle until Margin.app starts it for this page.
  const pip = createPipSource({ send: (type, payload) => (dormant ? undefined : send(type, payload, false)) });
  addEventListener('pagehide', () => pip.stop());
  // Its copy's word (`{ type: 'pip', command, … }`), answered: by message, or run in this world by the copy
  // (`Margin.content.pip`, background/handlers.ts) when its messages no longer reach this page: a background started
  // again since this page's script began has its messages answered by no one here (WebKit keeps the listener with the
  // background before), while scripts it runs reach this world (2026-12-05: "tab 187's page didn't answer its start").
  function pipMessage(message: any): { ok: boolean, why?: string } {
    if (!message || message.type !== 'pip' || typeof message.command !== 'string') return { ok: false, why: 'not one' };
    if (dormant) return { ok: false, why: 'stood back' };
    if (message.command === 'start') {
      const ok = pip.start({ width: message.width, height: message.height, fps: message.fps, itemId: typeof message.itemId === 'string' ? message.itemId.slice(0, 256) : undefined });
      return ok ? { ok } : { ok, why: 'no video' };
    }
    if (message.command === 'stop') { pip.stop(); return { ok: true }; }
    return { ok: pip.command(message.command, message.arg) };
  }
  Margin.content.pip = pipMessage;
  // A download link is an intent, never evidence that the browser finished a transfer.
  window.addEventListener('click', e => {
    if (!e.isTrusted || e.defaultPrevented || e.button !== 0 || !marginHere()) return;
    if (e.composedPath().some(n => n instanceof HTMLAnchorElement && n.hasAttribute('download') && !!n.href)) {
      void send('downloadRequested', {}, false);
    }
  });
  const mediaWatcher = startMedia({
    send: (report) => {
      if (!dormant) void send('mediaState', report);
    },
  });
  // A background that started again: which tab and window this page is asked again (greet), and what it plays said
  // again (the mini player's and picture in picture's).
  relinked = () => {
    void greet();
    updateHistory(); // (said while the background was gone: lost)
    mediaWatcher.again();
  };
  // The preview's link clicks (content/peek.ts): only in a window Margin.app draws, never in a copy that stood back; the
  // card asked of the background (which asks the app: background/peek.ts), the link opening as it would have when
  // the app doesn't take it in time.
  // (This tab's window one Margin.app draws: main's, a card's or a split pane's; never in a copy that stood back.)
  startPeek({
    isDrawn: marginHere,
    isPinnedOrFav: () => {
      // (Margin.app's library says so for its items: the copy's own state doesn't have its pins.)
      if (appPinned) return true;
      const s = state;
      if (!s) return false;
      const t = tabId != null ? s.tabs?.[tabId] : null;
      if (t?.pinnedBy || t?.favoriteId) return true;
      const key = V.normalizeUrl(location.href);
      const sp = tabId != null ? s.tabSpace?.[tabId] : null;
      if (sp && (s.pins ?? []).some((p: any) => p.spaceId === sp && V.normalizeUrl(p.url) === key)) return true;
      return (s.favorites ?? []).some((f: any) => V.normalizeUrl(f.url) === key);
    },
    autoPeekEnabled: () => state?.settings?.autoPeekPins !== false,
    ask: async (url, source, newTab, from) => {
      const res = await send('openPeek', { url, source, newTab, notAfter: Date.now() + PEEK_ANSWER_MS - 50, ...(from ? { from } : {}) }, false);
      // (Refused, but the background opened the new tab already: done as the page would have had it.)
      return res?.hosted === true || res?.opened === true;
    },
    fallback: ({ url, newTab }) => {
      if (!newTab) return void location.assign(url);
      // (No background to open it: the page's own way, which Safari may block this long after the click.)
      window.open(url, '_blank', 'noopener');
    },
  });
  // A pin's or favorite's item in Margin.app (the copy says so: hello's `pinned`, then `peekPinned`).
  let appPinned = false;
  // Esc and ⌘↩ in a page of the card's window (the copy says which: hello's `card`, then `cardWindow`).
  const cardKeys = startCardKeys({ send: (key) => { if (!dormant) void send('cardKey', { key }, false); } });
  // ⌘↩ in a quick window's page: Open in Margin (the copy says which: hello's `quick`, then `quickWindow`).
  let quickId: string | null = null;
  const quickKeys = startQuickKeys({ send: () => { void send('quickKey', { key: 'expand', ...(quickId ? { quickId } : {}) }, false); } });
  // An Esc the page left alone never takes Safari's window out of full screen where Margin.app draws it
  // (content/keep-fullscreen.ts): decided after the page's listeners and the card's.
  startKeepFullscreen({ isDrawn: marginHere });
  const onMessage = (message: any, _: BrowserMessageSender, sendResponse: (response?: any) => void) => {
    // Whether this page was opened from nothing (no referrer, its first
    // history entry), for the note on Safari's "New tabs open with"
    // (extension/engines/webkit/safari/newtab-hint.ts: Margin.app's overlay says it).
    if (message?.type === 'newtab-hint') return sendResponse({ fromNothing: !document.referrer && history.length === 1 });
    // This page's tab in the card's window of Margin.app's Peek, or out of it (background/hosted.ts).
    if (message?.type === 'cardWindow' && typeof message.on === 'boolean') {
      cardKeys.set(message.on);
      // (An item's tab now: its colour and its place, refused while it was the card's, said again.)
      if (!message.on) { updateTint?.(); updateHistory(); }
      return;
    }
    // This page's tab a quick window's, or not any more (background/quick.ts).
    if (message?.type === 'quickWindow') { quickId = typeof message.quickId === 'string' ? message.quickId : null; return quickKeys.set(quickId != null); }
    // ...and which one, asked by the toolbar button's press after the copy's background started again.
    if (message?.type === 'quickWhich') return sendResponse({ quickId });
    if (message?.type === 'peekPinned' && typeof message.on === 'boolean') { appPinned = message.on; return; }
    if (message?.type === 'mediaCommand' && typeof message.command === 'string') {
      return sendResponse({ ok: mediaWatcher.command(message.command) });
    }
    // Picture in picture (content/pip.ts): Margin.app's start and stop, and the person's buttons in its window.
    if (message?.type === 'pip' && typeof message.command === 'string') return sendResponse(pipMessage(message));
    // Margin.app's relay after a drag asking how Safari lays this page out (content/page-scale.ts `layout`).
    if (message?.type === 'pageLayout') {
      const below = typeof message.below === 'number' && Number.isFinite(message.below) ? message.below : null;
      const deadline = typeof message.deadline === 'number' && Number.isFinite(message.deadline) ? message.deadline : 0;
      void pageScale.layout({ whole: message.whole === true, below, deadline }).then(sendResponse, () => sendResponse(null));
      return true;
    }
    // Whether Margin.app draws over this window, as it changes (background.ts appLink.onDrawn).
    if (message?.type === 'appDrawn' && Number.isInteger(message.windowId) && typeof message.drawn === 'boolean') {
      if (!appLink) return;
      // (Said to the tab in front of that window: this page's window, though the page held another number for it.)
      if (helloWindowId !== message.windowId) {
        helloWindowId = message.windowId;
        render();
      }
      setAppLink({ ...appLink, drawn: { ...(appLink.drawn ?? {}), [message.windowId]: message.drawn } });
    }
  };
  api.runtime.onMessage.addListener(onMessage);
  // Off as the page is left, back on if it comes back from the back/forward
  // cache (pageshow above has shown() read storage again). WebKit holds a
  // listener on a browser.* event, and with it the page's whole document,
  // after that page has gone into the cache and been dropped from it.
  let listening = true;
  addEventListener('pagehide', () => {
    if (!listening) return;
    listening = false;
    api.storage.onChanged.removeListener(onStorageChanged);
    api.runtime.onMessage.removeListener(onMessage);
  });
  addEventListener('pageshow', (event) => {
    if (!event.persisted || listening) return;
    listening = true;
    api.storage.onChanged.addListener(onStorageChanged);
    api.runtime.onMessage.addListener(onMessage);
  });
  return true;
}
