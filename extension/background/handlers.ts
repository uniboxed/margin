// What pages ask the background for: runtime messages { type, ...payload },
// answered { ok, result } or { ok: false, error } (background.ts routes
// them). types/margin.d.ts derives the protocol's types from this object.
// The copy's own spaces, pins, folders, favorites, splits, tabs and archive are gone (DECISIONS.md 2026-12-02, the TS
// copy's retirement, step f): Margin's library (margin-core) has them. What's left: its pages' own requests, Margin.app's
// requests for the windows it hosts, the import of what the copy stored, the settings its pages read, and the themes.
import { storeUpdate, upgradeWhenIdle } from './upgrade.ts';
import { askPage, type PageJob, type PageResult } from './ask-page.ts';
import { chatExcerpt } from './chat-excerpt.ts';
import { capabilities } from '../shared/capabilities.ts';
import * as V from '../shared/view.ts';
import { api, gate, isOwner, mutate, thisCopy } from './store.ts';
import { importSetFrom } from '../shared/data-set.ts';
import { MOUSE_WHEEL } from '../shared/stored.ts';

// (Every tab, private ones too, looked at only for whether anything is open: a reload would forget Margin's private pages.)
const upgrade = upgradeWhenIdle({
  query: async () => (privatePages.any() ? [{}] : gate.raw.tabs.query({})),
  listen: fn => { const { tabs } = gate.raw; tabs.onRemoved.addListener(fn); tabs.onCreated.addListener(fn); tabs.onUpdated.addListener(fn); },
  reload: () => api.runtime.reload?.(),
});

/** The browser's own update of this copy (upgrade.ts; background.ts has the events). */
export const ownUpdate = storeUpdate({
  inUse: async () => privatePages.any() || await quickWindows.any() || (await api.tabs.query({ audible: true })).length > 0,
  tell: (version) => appLink.push(null, { type: 'extensionUpdate', version }),
  alone: () => appLink.pageState() === 'off',
  reload: () => api.runtime.reload?.(),
  later: (fn, ms) => { setTimeout(fn, ms); },
});

// The settings a copy's pages read, which Margin.app tells it (margin-core session/page_settings.rs `PAGE_SETTINGS`).
const PAGE_SETTINGS = ['blockGestures', 'pullToRefresh', 'swipeNavigation', 'autoPeekPins', 'neverSleepSites', 'siteBoosts', 'newTabHint'] as const;
import { focusTab, reloadCutOff, handingOff, instanceId, keepHandedOff, markMarginOpening, openedByMargin } from './tabs.ts';
import { mayLose } from './sleep.ts';
import { closesWindow, setWindowState, windowCall } from './handoff.ts';
import { iconInflight, iconUrlAllowed, sayIcon } from './site-icons.ts';
import { THEMES } from '../../app/shared/ui/themes/index.ts';
// This engine's own modules, or null where a feature belongs to another engine.
import { engine } from '#engine';
import { appLink } from './app-link.ts';
import { CARD_ITEM, createHostedTabs, pipFlow, type HostedTabsApi, type HostedWindowsApi } from './hosted.ts';
import { colorAt, createDrawnColors } from './drawn-colors.ts';
import { createTabHistories } from './tab-history.ts';
import { createSilentPages } from './silent-pages.ts';
import type { HistorySeen } from '../shared/tab-history.ts';
import { openPrivateWindow } from './private.ts';
import { createPrivatePages } from './private-pages.ts';
import { createQuickWindows, type Kept } from './quick.ts';
import { appLog } from './switch-log.ts';
// Where the quick windows are kept through this copy's background starting again (background/quick.ts).
const QUICK_KEY = 'marginQuickWindows';
import { createMediaHub, type MediaReportInput } from './media.ts';
import { createPeekAnswers, peekFrom } from './peek.ts';
import { shrinkPicture } from './picture.ts';
import { noticeAnswered } from './notices.ts';
import { isNoticeAction } from '../shared/notices.ts';
import * as pageLoads from './page-loads.ts';
import { holdPage, pageDrawn } from './hold.ts';
import { MAX_SETTINGS, PACKAGE_THEMES, SETTING_NAME, USER_THEMES_KEY, USER_THEME_ID, plainSetting } from '../../app/shared/ui/themes/packages.ts';

// The tab a nav request is for: the one named, the page's own, or the one
// in front of the window.
async function frontTab(tabId: number | undefined, windowId: number | undefined, sender: BrowserMessageSender) {
  if (Number.isInteger(tabId)) return tabId;
  const win = windowId ?? sender?.tab?.windowId;
  if (win == null) return sender?.tab?.id ?? null;
  const [front] = await api.tabs.query({ active: true, windowId: win }).catch(() => []);
  return front?.id ?? null;
}

// A package theme's settings (themes/packages.ts: a built-in one, or one the
// user imported), merged into what's saved: names as theme.json's, plain
// values, at most MAX_SETTINGS. The theme's spec checks each value again
// where it's applied (ui/theme-loader.ts resolveSettings).
/** Is `id` one of the person's imported themes (Margin.app's index, storage.local userThemes)? */
async function userThemeListed(id: unknown) {
  if (typeof id !== 'string') return false;
  const index = (await api.storage.local.get(USER_THEMES_KEY).catch((): Record<string, any> => ({})))?.[USER_THEMES_KEY];
  return Array.isArray(index) && index.some((e) => e?.id === id);
}

async function updatePackageThemeSettings(themeId: string, patch: object) {
  if (typeof themeId !== 'string' || !patch || typeof patch !== 'object' || Array.isArray(patch)) return;
  if (!PACKAGE_THEMES.includes(themeId) && !(await userThemeListed(themeId))) return; // not a theme Margin has
  const clean = Object.fromEntries(Object.entries(patch).filter(([k, v]) => SETTING_NAME.test(k) && plainSetting(v)));
  if (!Object.keys(clean).length) return;
  await mutate((s) => {
    const themes = s.settings.themes ?? {};
    const own = { ...(themes[themeId] && typeof themes[themeId] === 'object' ? themes[themeId] : {}), ...clean };
    if (Object.keys(own).length > MAX_SETTINGS) return s;
    return { ...s, settings: { ...s.settings, themes: { ...themes, [themeId]: own } } };
  });
}

// ⌘T: the browser opened a new tab (extensions can't stop it) with Margin's
// new-tab page. The page should stay, with the palette over it: so, while Margin.app is linked, the app's palette opens
// over the tab the user was on, that tab is shown again, and the new one closes. Started as soon as the tab is created
// when the browser says what it shows (background.ts onCreated; Chrome does), else when the
// page asks (newTabPage): every moment the new tab is in front shows. In the
// order that shows least of it: out of the sidebar first, the palette ready
// before its page is back, no wake (it was shown a moment ago). False when
// it can't (a new window, a previous tab that isn't a web page, Margin.app
// not linked): the new-tab page stays (linked, the app's palette opens over
// it; not linked, it says the app isn't running: newtab/newtab.ts).
const handOffs = new Map(); // tab id → Promise<boolean>, once per tab
// The tab the user was on, as the browser has it: the window's active one (Chrome reports the new tab before
// activating it), else the one most recently used. (The copy keeps no record of its tabs.)
async function previousTab(tab: BrowserTab) {
  const tabs = await Promise.resolve(api.tabs.query({ windowId: tab.windowId })).catch((): BrowserTab[] => []);
  return tabs.filter((t) => t.id !== tab.id)
    .sort((a, b) => Number(!!b.active) - Number(!!a.active) || ((b as { lastAccessed?: number }).lastAccessed ?? 0) - ((a as { lastAccessed?: number }).lastAccessed ?? 0))[0];
}
export function newTabHandOff(tab: BrowserTab) {
  if (!handOffs.has(tab.id)) handOffs.set(tab.id, handOff(tab).finally(() => setTimeout(() => handOffs.delete(tab.id), 30000)));
  return handOffs.get(tab.id);
}
async function handOff(tab: BrowserTab) {
  // One line per new tab, so what Safari did (⌘T vs ⌘N, a new window or a
  // tab — macOS can turn ⌘N into a tab) is visible in the background console.
  const log = (decision: string, why: string) => console.info(`[margin] new tab ${tab.id} in window ${tab.windowId}: ${decision} (${why})`);
  const prev = await previousTab(tab);
  if (!prev) return log('palette on the new-tab page', 'no other tab in this window: a new window'), false;
  // The Mac app's set-up window: Safari's own New Tab made a tab (its ⌘T, its
  // + button, its File menu). Not a tab Margin opened itself.
  if (!openedByMargin()) engine.onboarding?.reportEvent('safariNewTab');
  if (!/^https?:/.test(prev.url ?? '')) return log('palette on the new-tab page', `tab ${prev.id} isn't a web page`), false;
  // Not linked to Margin.app: no palette to hand off to (pages draw none of
  // Margin's UI); the new-tab page stays, with its notice and address field.
  if (!appLink.linked()) return log('kept', 'Margin.app isn\'t linked: no palette'), false;
  // Linked, but the app draws nothing over this window (`drawn`: not in full screen, or not found
  // among the window server's yet): no palette to hand off to there either.
  if (!appLink.drawsWindow(tab.windowId)) return log('kept', 'Margin.app draws nothing over this window: no palette there'), false;
  handingOff.add(tab.id);
  // The app's palette opens over the page the user was on, in the window's
  // overlay.
  if (!appLink.push(tab.windowId, { type: 'palette', newTab: true })) {
    keepHandedOff(tab.id);
    return log('palette on the new-tab page', 'the link to Margin.app went meanwhile'), false;
  }
  // Still the untouched new tab in front? The user may have typed an address
  // meanwhile, switched away, or another extension opened it to navigate it
  // (background.ts onUpdated then lets it go): it stays.
  const cur = handingOff.has(tab.id) ? await api.tabs.get(tab.id).catch(() => null) : null;
  if (!cur?.active || !V.isNewTabPage(cur.pendingUrl || cur.url)) {
    keepHandedOff(tab.id);
    return log('kept', 'the new tab was used or left meanwhile'), false;
  }
  log(`palette over tab ${prev.id}, new tab closed`, 'web page in this window: ⌘T (or ⌘N made into a tab by macOS)');
  try {
    await focusTab(prev.id, { source: 'new tab hand-off' });
  } catch (err) {
    // The page the user was on couldn't come back: the new tab stays.
    keepHandedOff(tab.id);
    return log('kept', `tab ${prev.id} didn't come back: ${(err as Error | undefined)?.message ?? err}`), false;
  }
  await api.tabs.remove(tab.id).catch(() => {});
  return true;
}

// Whether Margin.app draws the UI for a page's window (background/link.ts):
// in `hello`, so a page knows at once.
// `drawn`: whether the app said it draws over the window (left out: not said).
const appState = (windowId: number | null) => {
  if (appLink.pageState() === 'off') return null;
  const drawn = appLink.drawn(windowId);
  return { state: appLink.pageState(), ...(typeof drawn === 'boolean' ? { drawn } : {}) };
};

// A window's mark (newWindow's `mark`): what Windows finds a window made for the app by, in its title.
const WINDOW_MARK = /^[A-Za-z0-9]{8,40}$/;
// Margin.app hosting this profile's window in its page area (background/hosted.ts): its items' tabs.
// (A hosted item's page's icon as the browser has it, `favIconUrl`: Chrome's and Edge's; Safari's pages say theirs, `pageIcon`.)
export const hostedTabs = createHostedTabs(() => api.tabs as unknown as HostedTabsApi, shrinkPicture, (windowId, msg) => appLink.push(windowId, msg), (origin, href, windowId) => {
  if (!capabilities?.fetchFavicons && iconUrlAllowed(href, origin)) void sayIcon(origin, href, windowId, (w, m) => appLink.push(w, m));
}, async (tabId, message) => {
  // (Picture in picture's word run in the page's content-script world: content/core.ts `Margin.content.pip`.)
  if (!api.scripting?.executeScript) return null;
  const rows: any = await api.scripting.executeScript({
    target: { tabId },
    func: (m: Record<string, unknown>) => (globalThis as any).Margin?.content?.pip?.(m) ?? null,
    args: [message],
  });
  const result = Array.isArray(rows) && !rows[0]?.error ? rows[0]?.result : null;
  return result && typeof result === 'object' ? result : null;
}, () => capabilities?.ownPageMoves() !== false);
// The toolbar's colour as Safari draws the page (its own dark mode for light pages): background/drawn-colors.ts.
const PAINTS_DARK = 'safariPaintsDark'; // (storage.local: whether it was seen at work)
export const drawnColors = createDrawnColors<NonNullable<BrowserMessageSender['tab']>>({
  push: (tab, url, color) => hostedTabs.toolbarTint(tab, url, color),
  tab: (id) => api.tabs.get(id),
  capture: (windowId) => api.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 90 }),
  read: colorAt,
  remembered: async () => { const was = (await api.storage.local.get(PAINTS_DARK))?.[PAINTS_DARK]; return typeof was === 'boolean' ? was : null; },
  remember: (on) => { void api.storage.local.set({ [PAINTS_DARK]: on }).catch(() => {}); },
});
// Whether each tab can go back and forward (the toolbar's buttons): background/tab-history.ts.
export const tabHistories = createTabHistories<NonNullable<BrowserMessageSender['tab']>>((tab, url, ends) => hostedTabs.pageHistory(tab, url, ends));
// Safari's own pages, where no script of Margin's runs (its warnings and errors): background/silent-pages.ts.
export const silentPages = createSilentPages<NonNullable<BrowserMessageSender['tab']>>({
  ours: (tab) => tab.id != null && (hostedTabs.itemOf(tab.id) ?? CARD_ITEM) !== CARD_ITEM,
  tab: (id) => api.tabs.get(id),
  capture: (windowId) => api.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 90 }),
  read: colorAt,
  color: (tab, url, color) => hostedTabs.toolbarTint(tab, url, color),
  history: (tab, url, ends) => hostedTabs.pageHistory(tab, url, ends),
  spokeBefore: (id) => tabHistories.has(id),
});
// The quick windows of links from other apps (background/quick.ts, margin-core session/quick.rs).
export const quickWindows = createQuickWindows({
  focusWindow: (id) => api.windows.update(id, { focused: true }),
  createWindow: (p) => api.windows.create(p as Parameters<typeof api.windows.create>[0]) as Promise<{ id?: number, tabs?: { id?: number }[] } | null>,
  removeWindow: closesWindow,
  getTab: (id) => api.tabs.get(id),
  queryTabs: (q) => api.tabs.query(q),
  moveTab: api.tabs.move ? (id, p) => api.tabs.move(id, p) as Promise<{ id?: number } | null> : undefined,
  activateTab: (id) => api.tabs.update(id, { active: true }),
  removeTab: (id) => api.tabs.remove(id),
  adopt: (tabId, itemId) => hostedTabs.adopt({ tabId, itemId }),
  push: (windowId, msg) => appLink.push(windowId, msg),
  allTabs: () => api.tabs.query({}),
  log: (line) => appLog(line),
  isHosted: (windowId) => hostedTabs.isHosted(windowId),
  store: {
    load: async () => ((await api.storage.session.get(QUICK_KEY))?.[QUICK_KEY] as Kept[] | undefined) ?? null,
    save: (list) => api.storage.session.set({ [QUICK_KEY]: list }),
  },
  tellPage: (tabId, quickId) => { void api.tabs.sendMessage(tabId, { type: 'quickWindow', quickId })?.catch?.(() => {}); },
});
// The private pages Margin opened itself (background/private-pages.ts): the one part that sees private tabs.
export const privatePages = createPrivatePages({
  gate,
  push: (windowId, msg) => appLink.pushPrivate(windowId, msg),
  linked: () => appLink.linked(),
  saysOpener: capabilities?.saysOpener !== false,
  address: (url) => engine.hostedNavigation?.({ url }).url ?? url,
});
// A page's preview clicks waiting for Margin.app's word (background/peek.ts).
const peekAnswers = createPeekAnswers();
// The background mini player's sources (background/media.ts): each tab's, told to Margin.app for its window.
export const mediaHub = createMediaHub({ push: (windowId, msg) => appLink.push(windowId, msg), itemOf: (tabId) => hostedTabs.itemOf(tabId) });

export const handlers = {
  // A page starting: which tab and window it is, this copy, whether the window is in Margin's
  // full screen (Chrome), Margin.app's word on the link and the window's layout.
  async hello(_message: object, sender: BrowserMessageSender) {
    engine.onboarding?.pageLoaded();
    const windowId = sender.tab?.windowId ?? null;
    // `since`: with the page's own address, which copy's tab ids it may trust (shared/stored.ts).
    // `card`: its window is the preview card window in Margin.app (background/hosted.ts): its Esc and ⌘↩ are the card's.
    // `pinned`: Margin.app shows a pin's or favorite's item in it (auto-preview).
    // `quickId`: its tab is that quick window's page (background/quick.ts): its ⌘↩ is Open in Margin.
    const tabId = sender.tab?.id;
    const quickId = tabId != null ? await quickWindows.quickOfTab(tabId) : null;
    return { tabId: tabId ?? null, windowId, instanceId, app: appState(windowId), since: thisCopy().since, ...(windowId != null && hostedTabs.isCard(windowId) ? { card: true } : {}), ...(tabId != null && hostedTabs.isPinned(tabId) ? { pinned: true } : {}), ...(quickId ? { quickId } : {}) };
  },
  // Whether this copy owns the state: only an owner answers this (the others
  // say `stale`, background.ts), after checking the stored owner again.
  async owner() {
    return true;
  },
  // Back, forward, reload and stop for the tab in front of a window (or `tabId`):
  // the runtime's nav.* actions when its host can't do them itself (Margin.app).
  async goBack({ windowId, tabId }: { windowId?: number, tabId?: number }, sender: BrowserMessageSender) {
    const id = await frontTab(tabId, windowId, sender);
    if (id == null || !api.tabs.goBack) return false;
    return api.tabs.goBack(id).then(() => true, () => false);
  },
  async goForward({ windowId, tabId }: { windowId?: number, tabId?: number }, sender: BrowserMessageSender) {
    const id = await frontTab(tabId, windowId, sender);
    if (id == null || !api.tabs.goForward) return false;
    return api.tabs.goForward(id).then(() => true, () => false);
  },
  async reload({ windowId, tabId }: { windowId?: number, tabId?: number }, sender: BrowserMessageSender) {
    const id = await frontTab(tabId, windowId, sender);
    if (id == null) return false;
    return api.tabs.reload(id).then(() => true, () => false);
  },
  // The page's load stopped, as the browser's own Stop does (no extension call for it: the page's `window.stop`).
  async stop({ windowId, tabId }: { windowId?: number, tabId?: number }, sender: BrowserMessageSender) {
    const id = await frontTab(tabId, windowId, sender);
    if (id == null || !api.scripting?.executeScript) return false;
    return api.scripting.executeScript({ target: { tabId: id }, func: () => window.stop() }).then(() => true, () => false);
  },
  // A page's icon link (content/core.ts, Safari's: the browser gives extensions no favIconUrl): for a page in a window
  // Margin.app hosts only, said to the app (background/site-icons.ts sayIcon), whose library keeps the site icons. Any
  // other page's: nothing (the copy keeps none).
  async pageIcon({ href }: { href: string }, sender: BrowserMessageSender) {
    if (!capabilities?.fetchFavicons) return; // the browser provides icons
    const tab = sender.tab;
    if (tab?.id == null || tab.windowId == null || !hostedTabs.hostedItemTab(tab.id, tab.windowId)) return;
    const pageUrl = tab.url ?? sender.url;
    let origin;
    try {
      origin = new URL(pageUrl as string).origin; // (none: it throws, and that's caught)
    } catch {
      return;
    }
    if (!/^https?:/.test(origin) || typeof href !== 'string' || !iconUrlAllowed(href, pageUrl)) return;
    // (One fetch per site at a time: the pages of a site starting together.)
    if (!iconInflight.has(origin)) {
      iconInflight.set(origin, sayIcon(origin, href, tab.windowId, (w, m) => appLink.push(w, m)).finally(() => iconInflight.delete(origin)));
    }
    await iconInflight.get(origin);
  },

  // A real new window of this profile (⌘N through Margin.app, the palette's "New window": docs/BROWSER-WINDOWS.md §5),
  // a Margin window of its own. With `fromWindowId`: in full screen if that window is (or as `fullscreen`
  // says). Its space is the library's (margin-core): nothing of the copy's own is written. Its new-tab page opens the
  // palette. Answers its id, state and
  // bounds, which the app binds it by as Margin's. `url: 'about:blank'`: a window Margin.app makes ready out of sight
  // at its launch (HostedSession.prepareBrowser): nothing loaded in it. Always focused: a hidden Safari (one Margin.app
  // started) asked for an unfocused window answers its id but never orders it in (the real Mac, 2026-11-16), so the
  // app couldn't find it; the app keeps its own Space current while it's made.
  // `hosted: true` (the app's only): a window the app will host (docs/HOSTED-WINDOWS-CHROMIUM.md §3.2), its state the
  // app's from now on. `mark` (the app's only, 8 to 40 letters and digits): the window opened at Margin's new-tab page
  // with `?mark=`, so its title carries the mark until its first item is shown there (Windows finds the window by it).
  // `windowType: 'popup'` with `itemId` (the app's only: Windows' item windows, feat/item-popups): the item's own popup, made
  // around its tab (hosted.ts `popupFor`), answered with its type and its tab's title (the app finds it by them and its
  // bounds); the browser refusing: a window as below. `there` in the answer: made already, as its page opened it.
  async newWindow(message: { fromWindowId?: number, fullscreen?: boolean, url?: string, itemId?: string, hosted?: boolean, mark?: string, windowType?: string, background?: boolean } = {}, sender?: BrowserMessageSender) {
    const { fromWindowId, fullscreen, url, itemId, hosted, mark, windowType, background } =
      sender?.app && engine.hostedNavigation ? engine.hostedNavigation(message) : message;
    const from = Number.isInteger(fromWindowId) ? await api.windows.get(fromWindowId as number).catch(() => null) : null;
    const full = fullscreen ?? from?.state === 'fullscreen';
    // (A web page's address only from Margin.app: its preview card window or a split's pane window, opened at its page
    // (docs/PEEK-SPLIT.md §2, §4), never Safari's empty new-tab page, whose address field keeps the toolbar down over
    // the page. Any other address, or one asked by anything else, is ignored, as before.)
    const page = !!sender?.app && typeof url === 'string' && /^https?:\/\//i.test(url) && url.length <= 8192;
    const marked = !!sender?.app && !page && url !== 'about:blank' && typeof mark === 'string' && WINDOW_MARK.test(mark);
    const props = { focused: true, ...(url === 'about:blank' || page ? { url } : marked ? { url: api.runtime.getURL(`newtab/newtab.html?mark=${mark}`) } : {}) };
    const forApp = !!sender?.app && (hosted === true || marked || typeof itemId === 'string');
    markMarginOpening();
    let win;
    let popupTitle: string | undefined;
    let there = false;
    if (sender?.app && windowType === 'popup' && typeof itemId === 'string' && itemId.length <= 80) {
      // (`background`: a new tab opened in the background, its window parked by the app: never the keys.)
      const made = await hostedTabs.popupFor(itemId, typeof url === 'string' ? url : '', (p) => api.windows.create({ ...p, focused: background !== true } as Parameters<typeof api.windows.create>[0]));
      if (made) {
        win = made.win;
        there = made.there === true;
        popupTitle = made.title;
      }
    }
    // (A split's pane window around its item's tab, open in another of Margin's windows: made with the tab in it, never a
    // blank page first (hosted.ts windowAround). Margin.app's ask only; else, or when the browser doesn't take it, as below.)
    if (!win && sender?.app && typeof itemId === 'string' && itemId.length <= 80) {
      win = await hostedTabs.windowAround(itemId, (p) => api.windows.create(p as Parameters<typeof api.windows.create>[0]), full);
    }
    let atPage = false;
    if (win) { /* made around its tab */ } else try {
      win = await api.windows.create({ ...props, ...(full ? { state: 'fullscreen' } : {}) });
      atPage = page;
    } catch {
      win = await api.windows.create(props).catch(() => null); // a browser that won't make it full screen at once
      atPage = page && !!win;
      win ??= await api.windows.create({ focused: true }); // (or won't take the blank address)
    }
    if (!win) return null;
    // (Made at the page asked for: its first show there takes its tab, never makes another: hosted.ts `showIn`.)
    if (atPage && win.id != null) hostedTabs.madeAtPage(win.id, url as string);
    if (forApp && win.id != null) {
      hostedTabs.madeForApp(win.id);
      appLink.hosting();
    }
    void appLink.windowsNow?.();
    const bounds = [win.left, win.top, win.width, win.height].every(Number.isFinite) && win.width! > 0 && win.height! > 0 // (finite: there)
      ? { left: win.left, top: win.top, width: win.width, height: win.height } : null;
    const popup = (win as { type?: string }).type === 'popup' ? { type: 'popup', ...(popupTitle ? { title: popupTitle } : {}) } : {};
    return { windowId: win.id, state: win.state ?? 'normal', ...(bounds ? { bounds } : {}), ...popup, ...(there ? { there } : {}) };
  },
  // Margin.app bringing a window it hosts in front of its app's others (HostedSession.safariFocus): a card's or pane's
  // window Safari made a moment ago, which Accessibility can't raise yet (docs/PEEK-SPLIT.md, the real screen
  // 2026-11-21). Safari orders its own window in front; never past `notAfter`, one windows call per window at a time.
  async hostFocusWindow(message: { windowId: number, notAfter?: number }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return windowCall('hostFocusWindow', message, async () => {
      await api.windows.update(message.windowId, { focused: true });
      return { windowId: message.windowId, focused: true };
    });
  },
  // Margin.app closing a window of this profile it hosts or made (its tabs are kept, not open: a window closing).
  // Never past `notAfter`, and not while another windows call for it is pending (handoff.ts).
  // `keepTabs` (Margin.app's quit, Windows): an item's popup's tabs moved into a normal window first, never closed with
  // their pages (hosted.ts `popupOut`; the popup, empty, closes with them); a move that failed leaves it open. Any other
  // window: closed as asked.
  async closeWindow(message: { windowId: number, notAfter?: number, keepTabs?: boolean }) {
    return windowCall('closeWindow', message, async () => {
      if (message.keepTabs === true) {
        const out = await hostedTabs.popupOut(message.windowId, api.windows as unknown as Parameters<typeof hostedTabs.popupOut>[1]);
        if (out !== 'not a popup') return null;
      }
      await closesWindow(message.windowId);
      return null;
    });
  },
  // Margin.app's host (HostedSession.safariFullScreen): a window to full screen or normal, its focus
  // left alone unless asked; answered once Safari says it's there (background/handoff.ts).
  async setWindowState(message: { windowId: number, state: 'fullscreen' | 'normal', focused?: boolean, notAfter?: number, land?: boolean }) {
    return setWindowState(message);
  },
  // A button of one of Margin's notices, chosen in Margin.app's overlay
  // (background/notices.ts, shared/notices.ts): done here, and the notice
  // isn't said again for that page. Whether it was a notice's button.
  async noticeAction({ notice, action, tabId }: { notice: string, action: string, tabId?: number }) {
    if (!isNoticeAction(notice, action)) return false;
    const tab = Number.isInteger(tabId) ? await api.tabs.get((tabId as number)).catch(() => null) : null;
    noticeAnswered(notice, tab?.id ?? null, notice === 'new-tab-setting' ? null : tab?.url ?? null);
    console.info(`[margin] notice ${notice}: ${action}${tab ? ` (tab ${tab.id})` : ''}`);
    if (notice === 'not-responding' && action === 'reload' && tab) return reloadCutOff(tab.id);
    if (notice === 'new-tab-setting' && action === 'never') await mutate((s) => ({ ...s, settings: { ...s.settings, newTabHint: false } }));
    return true;
  },
  // The page in front being left, or a site's own same-page navigation under
  // way (content/loads.ts), for Margin.app's sidebar (background/page-loads.ts).
  async pageLoading({ on, why }: { on: boolean, why: 'leaving' | 'navigating' }, sender: BrowserMessageSender) {
    if (sender?.tab?.id == null) return;
    pageLoads.pageSaid(sender.tab.id, sender.tab.windowId ?? null, !!on, why);
  },
  // Safari drawing the page shrunk to fit its window, or whole again (content/page-scale.ts): a line in Margin.app's
  // log, beside its own (a diagnostic: a tab left laid out wider than its window after a drag of the sidebar's edge).
  async pageScale({ n: count, scale, inner, outer, dpr, shown }: { n: number, scale: number, inner: number, outer: number, dpr: number, shown: boolean }, sender: BrowserMessageSender) {
    if (sender?.tab?.id == null) return;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '?');
    const shrunk = typeof scale === 'number' && scale < 1;
    appLink.note(`page scale #${n(count)}: tab ${sender.tab.id} (window ${n(sender.tab.windowId)}, ${shown === true ? 'shown' : 'not shown'}): ${shrunk ? 'SHRUNK to fit' : 'whole again'}: scale ${n(scale)}, laid out ${n(inner)} wide (outer ${n(outer)}), pixel ratio ${n(dpr)}`);
  },
  // Margin.app laying a narrowed Safari tile out again after a drag (one that hosts in full screen; core
  // `safari_page_layout`): the shown tab of window `windowId` says how Safari lays it out (content/page-scale.ts
  // `layout`), now or once it's `whole` / laid out `below` a width, by `notAfter` at the latest. Null: no shown tab, or
  // its page didn't answer.
  async hostPageLayout({ windowId, whole, below, notAfter }: { windowId: number, whole?: boolean, below?: number | null, notAfter?: number }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    if (!Number.isInteger(windowId)) throw new Error('no window');
    const [tab] = await api.tabs.query({ active: true, windowId }).catch(() => []);
    if (tab?.id == null) return null;
    const answer = await api.tabs.sendMessage?.(tab.id, { type: 'pageLayout', whole: whole === true, below: typeof below === 'number' ? below : null, deadline: typeof notAfter === 'number' ? notAfter : Date.now() }).catch(() => null);
    return answer && typeof answer === 'object' ? { tabId: tab.id, ...answer } : null;
  },
  // A trackpad gesture Margin runs in the page (content/trackpad.ts), as it
  // goes: its feedback, drawn by Margin.app's overlay of the window.
  async gesture({ kind, state, progress = 0, direction = 0 }: { kind: 'pull' | 'swipe', state: string, progress?: number, direction?: number }, sender: BrowserMessageSender) {
    if (sender?.tab?.id == null || (kind !== 'pull' && kind !== 'swipe')) return;
    appLink.push(sender.tab.windowId ?? null, { type: 'gesture', tabId: sender.tab.id, kind, state: String(state), progress: Number(progress) || 0, direction: Number(direction) || 0 });
  },
  // A page found that a mouse's wheel turns it, or a trackpad again
  // (content/trackpad.ts, shared/mouse-wheel.ts): remembered for every page,
  // which hear it from storage. Safari builds.
  async mouseWheel({ on }: { on: boolean }, sender: BrowserMessageSender) {
    if (sender?.tab?.id == null || typeof on !== 'boolean' || !capabilities?.blockGestures || !isOwner()) return;
    await api.storage.local.set({ [MOUSE_WHEEL]: on });
  },
  // ⌘T: Margin's new-tab page asks (newTabHandOff below), unless the
  // background already handed the tab off as it was created.
  async newTabPage(_: object, sender: BrowserMessageSender) {
    void engine.newTabHint?.newTabPageSeen(sender.tab);
    if (!sender.tab) return { app: false };
    if (await newTabHandOff(sender.tab)) return { handled: true };
    // Margin.app linked: the new-tab page draws nothing, the app's overlay
    // draws its launcher there and opens the palette over it. Not linked, or
    // in a window the app draws nothing over, the page shows its notice and
    // address field (newtab/newtab.ts).
    if (appLink.linked() && appLink.drawsWindow(sender.tab.windowId)) return { app: true, openPalette: appLink.push(sender.tab.windowId, { type: 'palette', newTab: false }) };
    return { app: false };
  },
  async updateSettings({ patch }: { patch: Record<string, any> }) {
    // Not a theme Margin has: a built-in, or one in Margin.app's index of imported themes (userThemes).
    if ('theme' in patch && !THEMES[patch.theme] && !PACKAGE_THEMES.includes(patch.theme) && !(await userThemeListed(patch.theme))) return;
    await mutate((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  },
  // Margin.app hosting Safari in its page area (docs/MARGIN-APP.md, background/hosted.ts): an item of its library
  // shown as a tab of the window it hosts for this profile, and closed. The app's word only.
  // (`stopped`, the link's: the app cancelled this show; it then makes no more Safari calls. A newer show for its window
  // waits for it: background/link.ts, docs/LINK-RESILIENCE.md §1 rules 12–13.)
  async hostShow(message: { windowId?: number, itemId?: string, url?: string }, sender: BrowserMessageSender & { stopped?: () => boolean }) {
    if (!sender?.app) throw new Error('the app\'s request only');
    appLink.hosting(); // (the app hosts this copy's windows: background/link.ts `hosts`)
    const shown = await hostedTabs.show(engine.hostedNavigation?.(message) ?? message, sender.stopped);
    const { color } = shown as { color?: string };
    if (color && message.url) (shown as { color?: string }).color = drawnColors.drawn(message.url, color); // (its loader's too)
    // (After the app has the answer: it takes only its item's own tab.)
    setTimeout(() => {
      tabHistories.shown({ id: shown.tabId, windowId: message.windowId } as NonNullable<BrowserMessageSender['tab']>);
      if (shown.tabId != null) void api.tabs.get(shown.tabId).then((tab) => { if (tab?.status === 'complete') silentPages.there(tab); }, () => {});
    });
    return shown;
  },
  // Margin's own page-feature settings (margin-core session/page_settings.rs: told at the link and when they change),
  // kept in this copy's settings, where its pages read them (the trackpad's gestures, full-screen-only, auto-preview,
  // the never-sleep list). Only those; anything else in the payload is left out. The copy that owns the state only.
  async pageSettings(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    if (!isOwner()) throw new Error('not the owner');
    const picked = Object.fromEntries(PAGE_SETTINGS.filter((k) => k in (message ?? {})).map((k) => [k, message[k]]));
    if (!Object.keys(picked).length) return { ok: true };
    await mutate((s) => ({ ...s, settings: { ...s.settings, ...picked } } as typeof s));
    return { ok: true };
  },
  // Margin.app's import of this profile's stored set (margin-core session/copy_set.rs, asked once per profile): what
  // storage holds now, the five collections the import reads, read only (nothing written, nothing adopted). The copy
  // that owns the state only: another copy of the same profile has none of its own.
  async importSet(_message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    if (!isOwner()) throw new Error('not the owner');
    return importSetFrom(await api.storage.local.get(null));
  },
  // Margin.app finding its windows again (margin-core session/relearn.rs): Safari gives every window a new id when this
  // copy's background starts again (issue #124), so the app matches its windows by the pages in them.
  async hostWindows(_message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    // (Of the private ones only how many there are: the app then knows a window it can't place may be one. And where the ones
    // this copy made for Margin's own pages are: those alone it may close.)
    const [known, count, own] = await Promise.all([hostedTabs.windows(api.windows as unknown as HostedWindowsApi), gate.count(), privatePages.places()]);
    return { ...known, private: count, privatePages: own };
  },
  // …and what each of them holds, its tabs tagged again (its tags lost with the background: hosted.ts retag).
  async hostTags(message: { windows?: unknown }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.retag(message);
  },
  async hostChatText(message: { itemId?: string, page?: boolean, compare?: string, expected?: string, job?: PageJob }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('Only Margin can ask for an excerpt');
    if (message.job != null) {
      const { job, expected, itemId } = message;
      if (message.page !== true || message.compare != null || typeof expected !== 'string' || typeof itemId !== 'string') return { text: null };
      const foreground = !['text', 'table', 'outline', 'draft'].includes(job.mode);
      const result = await hostedTabs.askPage(itemId, expected, foreground, async (tabId, windowId) => {
        const run = async (work: PageJob): Promise<PageResult | null> => {
          const rows = await api.scripting.executeScript({ target: { tabId }, func: askPage, args: [expected, work] });
          return rows?.[0]?.result as PageResult | null;
        };
        const first = await run(job);
        if (job.mode !== 'picture' || !first?.view) return first;
        const shot = await hostedTabs.picture({ itemId, windowId, tabId, url: expected, screenshot: true });
        if (!shot?.data || shot.data.length > 4 * 1024 * 1024 || (await run({ mode: 'picture', view: first.view }))?.text !== 'Ready') return null;
        return { picture: shot.data };
      });
      return result ?? { text: null };
    }
    if (message.page !== true || message.compare != null || message.expected != null) return { text: null };
    const text = await hostedTabs.chatText(message.itemId, async (tabId, url) => {
      const rows = await api.scripting.executeScript({
        target: { tabId }, func: chatExcerpt, args: [url],
      });
      return rows?.[0]?.result;
    });
    return { text };
  },
  async hostPicture(message: { windowId?: number, itemId?: string, screenshot?: boolean, whole?: boolean, tabId?: number, url?: string }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.picture(message);
  },
  async hostClose(message: { itemId?: string }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.close(message);
  },
  // The app's new item for a tab its hosted item's page opened (margin-core session/tab_opened.rs): that tab tagged as
  // the item's (hosted.ts `adopt`), its window then made around it, nothing reloaded.
  async hostAdoptTab(message: { tabId?: number, itemId?: string, sharedWindow?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return { ok: await hostedTabs.adopt(message) };
  },
  // The browser's own toolbar in an item's window for a moment, whether it has an ordinary window before that, and its own page
  // about the item's site: for the toolbar's two buttons (hosted.ts `toolbar`, `ordinaryWindow`, `browserPage`).
  async hostToolbar(message: { itemId?: string, on?: boolean, bounds?: unknown, background?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    const out = await hostedTabs.toolbar(message, api.windows as unknown as HostedWindowsApi);
    void appLink.windowsNow?.();
    return out;
  },
  async hostOrdinaryWindow(message: { waits?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.ordinaryWindow(message, api.windows as unknown as HostedWindowsApi);
  },
  async hostHold(message: { windowId?: number, on?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    const scripting = api.scripting as Parameters<typeof holdPage>[0];
    return hostedTabs.hold(message, (tabId, on) => on === undefined ? pageDrawn(scripting, tabId) : holdPage(scripting, tabId, on, capabilities?.sidePanels === true));
  },
  async hostUpgrade({ build }: { build: number }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app only');
    return upgrade(build);
  },
  // A version the browser has for this copy (upgrade.ts `storeUpdate`): taken in now, nobody being at the computer; and the
  // browser asked whether its store has a newer one, as this copy isn't of the app's version. (Chrome asks by itself every
  // few hours, and answers `throttled` to one asked more often. Firefox has no such question, and asks once a day.)
  async hostTakeUpdate(_message: object, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app only');
    return ownUpdate.take();
  },
  async hostFindUpdate(_message: object, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app only');
    return (await api.runtime.requestUpdateCheck?.())?.status ?? null;
  },
  async hostBrowserPage(message: { itemId?: string, page?: string, url?: string }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.browserPage(message, api.windows as unknown as HostedWindowsApi, api.runtime.id);
  },
  async hostMayClose(message: { itemId?: string, neverSleepSites?: unknown }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.mayClose(message, mayLose);
  },
  async hostMute(message: { itemId?: string, muted?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.mute(message);
  },
  async hostNavigate(message: { itemId?: string, url?: string }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.navigate(engine.hostedNavigation?.(message) ?? message);
  },
  async hostPromotePeek(message: { fromItemId?: string, toWindowId?: number, toItemId?: string, inPlace?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.promotePeek(message);
  },
  // A link from another app in a quick window of this profile (background/quick.ts): made, its tab moved into the
  // profile's main window as a new item's (Open in Margin), closed. The app's only.
  async hostQuickWindow(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    markMarginOpening();
    return quickWindows.open(message);
  },
  async hostFocusQuick(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error("the app's request only");
    return quickWindows.focus(message);
  },
  async hostPromoteQuick(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return quickWindows.promote(message);
  },
  async hostQuickClose(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return quickWindows.close(message);
  },
  // A private window (⇧⌘N, private.ts): the browser makes it and nothing of it is known here.
  async hostPrivateWindow(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return openPrivateWindow(message, (p) => gate.raw.windows.create({ ...p, incognito: true } as Parameters<typeof api.windows.create>[0]));
  },
  // Margin's own private pages (⇧⌘N, private-pages.ts): one opened in a popup of its own, acted on, the ones that stay; and
  // whether the person lets this copy into private windows. The app's only; a page's own word never gets here.
  async privatePage(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return privatePages.open(message);
  },
  async privateAct(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return privatePages.act(message);
  },
  async privatePages(message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return privatePages.keep(message);
  },
  async privateAccess(_message: Record<string, unknown>, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return { allowed: await gate.askAccess() };
  },
  // ⌘↩ in a quick window's page (content/peek.ts startQuickKeys): Open in Margin, told to Margin.app as `quickKey`,
  // only from that quick window's own tab.
  async quickKey({ key, quickId: said }: { key?: string, quickId?: string }, sender: BrowserMessageSender) {
    const tab = sender?.tab;
    if (sender?.app || tab?.id == null || tab.windowId == null || key !== 'expand') return false;
    // (The page's own word when this background started after it was told: background/quick.ts `claim`.)
    const quickId = await quickWindows.quickOfTab(tab.id) ?? await quickWindows.claim(said, tab);
    const pushed = !!quickId && appLink.push(tab.windowId, { type: 'quickKey', quickId, key });
    appLog(`quick: ⌘↩ in tab ${tab.id} (its page says ${said ?? 'none'}): ${quickId ?? 'not a quick window\'s'}${quickId ? (pushed ? ', told' : ', not told (no link)') : ''}`);
    return pushed;
  },
  // The preview card closed in Margin.app: its page's tab closed, its window kept (parked) with a blank tab.
  async hostCardClose(_message: object, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.closeCard();
  },
  // A page's preview click (content/peek.ts), asked of Margin.app for the page's window (background/peek.ts): `hosted`
  // once the app answered yes by `notAfter`; else no (and the app told to drop it), with the link's new tab opened
  // here (`opened`) when the page's link opens one (`target=_blank`): the page opens a same-tab link itself.
  async openPeek({ url, source = 'shift-click', newTab = false, notAfter, from }: { url: string, source?: string, newTab?: boolean, notAfter?: number, from?: unknown }, sender: BrowserMessageSender) {
    if (sender?.app || typeof url !== 'string' || url.length > 4096 || !/^https?:\/\//i.test(url)) return null;
    const win = sender?.tab?.windowId ?? null;
    const by = Number.isFinite(notAfter) ? Math.min(notAfter as number, Date.now() + 1000) : Date.now() + 300;
    let ok: boolean | null = false;
    if (appLink.linked() && win != null) {
      const id = peekAnswers.id();
      const answer = peekAnswers.wait(id, by);
      // (Where the link is, as the page said: passed on only as numbers in bounds, peek.ts peekFrom; the app checks it again.)
      const box = peekFrom(from);
      if (appLink.push(win, { type: 'peekOpen', id, url, source: source === 'auto-peek' ? 'auto-peek' : 'shift-click', tabId: sender.tab?.id ?? null, notAfter: by, ...(box ? { from: box } : {}) })) ok = await answer;
      else { peekAnswers.answer(id, false); ok = false; }
      if (ok === null) appLink.push(win, { type: 'peekCancel', id });
    }
    if (ok === true) return { ok: true, hosted: true };
    if (!newTab || win == null) return { ok: true, hosted: false };
    const opener = sender.tab;
    const tab = await api.tabs.create({ windowId: win, url, active: true, ...(Number.isInteger(opener?.index) ? { index: (opener!.index as number) + 1 } : {}) }).catch(() => null);
    return { ok: true, hosted: false, opened: tab?.id != null };
  },
  // Margin.app's answer to a `peekOpen` push (above): whether it shows the card. The app's word only.
  async peekAnswer({ id, ok }: { id?: string, ok?: boolean }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return peekAnswers.answer(id, ok);
  },
  // Esc or ⌘↩ in a page of the preview card window (content/peek.ts startCardKeys): told to Margin.app as
  // `cardKey { key }`, only from a tab of a window the app made the card's (background/hosted.ts).
  async cardKey({ key }: { key?: string }, sender: BrowserMessageSender) {
    const win = sender?.tab?.windowId;
    if (sender?.app || win == null || (key !== 'close' && key !== 'expand') || !hostedTabs.isCard(win)) return false;
    return appLink.push(win, { type: 'cardKey', key });
  },
  // A page's new tabs (content/new-tabs.ts): whether Margin hosts this page's window (and then, in Chromium, its own
  // `window.open` reached, by the name `says`), and the window it opens next a tab.
  async hostedPage({ says }: { says?: string }, sender: BrowserMessageSender) {
    const id = sender?.tab?.windowId;
    if (sender?.app || !Number.isInteger(id) || !hostedTabs.isHosted(id as number)) return false;
    if (says && Number.isInteger(sender.tab!.id)) await engine.reachPageOpen?.(api, sender.tab!.id as number, sender.frameId ?? 0, says);
    return true;
  },
  async opensTab({ active }: { active?: boolean }, sender: BrowserMessageSender) {
    if (sender?.app || !Number.isInteger(sender?.tab?.id)) return false;
    hostedTabs.opensTab(sender.tab!.id as number, active !== false);
    return true;
  },
  // ...one behind made here (background/hosted.ts `opensBehind`). False: the page opens it.
  async opensBehind({ url }: { url?: string }, sender: BrowserMessageSender) {
    if (sender?.app || !Number.isInteger(sender?.tab?.id) || !hostedTabs.isHosted(sender.tab!.windowId as number)) return false;
    return hostedTabs.opensBehind(sender.tab!.id as number, url, api.windows);
  },
  // A page's background colour (content/page-color.ts), kept for its tab when it's one of Margin.app's items' and given
  // to the app with the tab's next show (background/hosted.ts `pageColor`, `hostShow`'s `color`). True: kept.
  async pageColor({ color }: { color?: string }, sender: BrowserMessageSender) {
    const tab = sender?.tab;
    if (sender?.app || !tab || !Number.isInteger(tab.id)) return false;
    return hostedTabs.pageColor(tab.id as number, color, tab);
  },
  async toolbarTint({ color, url, spot, pictured }: { color?: string | null, url?: string, spot?: [number, number], pictured?: boolean }, sender: BrowserMessageSender) {
    const tab = sender.tab;
    if (sender.app || sender.frameId || !tab || url !== (tab.url ?? sender.url)) return false;
    silentPages.spoke(tab, url);
    if (spot) await drawnColors.ready;
    return drawnColors.said(tab, url, color, spot, pictured);
  },
  // A page's place in its tab's history (content/tab-history.ts), kept for every tab and said to the app for one it shows.
  async pageHistory({ url, ...seen }: Partial<HistorySeen> & { url?: string }, sender: BrowserMessageSender) {
    if (sender.app || sender.frameId || !sender.tab) return false;
    silentPages.spoke(sender.tab, url);
    return tabHistories.said(sender.tab, url, seen);
  },
  // What a page plays (content/media.ts): the mini player's sources (background/media.ts).
  async downloadRequested(_message: object, sender: BrowserMessageSender) {
    if (!sender?.app && sender?.tab) hostedTabs.activity(sender.tab, 'download');
    return null;
  },
  async mediaState(report: MediaReportInput, sender: BrowserMessageSender) {
    const tab = sender?.tab;
    if (sender?.app || !tab || !Number.isInteger(tab.id)) return null;
    if (report?.playing === true) hostedTabs.activity(tab, report.video === true ? 'video' : 'audio');
    mediaHub.report({ id: tab.id, windowId: tab.windowId, url: tab.url, title: tab.title, mutedInfo: tab.mutedInfo }, report && typeof report === 'object' ? report : { playing: false });
    return true;
  },
  // Picture in picture's frames and state from the page it runs in (content/pip.ts; docs/PICTURE-IN-PICTURE.md), passed
  // to Margin.app for that tab's window as `pipFrame` and `pipState` pushes, with the item they're for. Only from the tab
  // Margin.app asked (`hostPip` start, hosted.ts pipOf): any other page's are dropped.
  // (Each frame's `flow`, its page's stamps, goes on with the time this copy took it: Margin's log says where frames
  // stopped, hop by hop.)
  async pipChunk(chunk: Record<string, unknown>, sender: BrowserMessageSender) {
    const copyAt = Date.now();
    const tab = sender?.tab;
    if (sender?.app || !tab || !Number.isInteger(tab.id) || !chunk || typeof chunk !== 'object') return false;
    const itemId = hostedTabs.pipOf(tab.id as number) ?? hostedTabs.pipAgain(tab.id as number, chunk.itemId);
    if (!itemId || typeof chunk.data !== 'string') return hostedTabs.pipDropped(tab.id as number);
    const { seq, key, ts, data, width, height, codec } = chunk;
    const flow = pipFlow(chunk.flow, copyAt);
    // (Safari kept from slowing its page while it plays: link.ts awake.)
    appLink.awake();
    return appLink.push(tab.windowId, { type: 'pipFrame', itemId, tabId: tab.id, seq, key, ts, data, width, height, codec, ...(flow ? { flow } : {}) });
  },
  async pipState(state: Record<string, unknown>, sender: BrowserMessageSender) {
    const tab = sender?.tab;
    if (sender?.app || !tab || !Number.isInteger(tab.id) || !state || typeof state !== 'object') return false;
    const itemId = hostedTabs.pipOf(tab.id as number) ?? hostedTabs.pipAgain(tab.id as number, state.itemId);
    if (!itemId) return false;
    if (state.playing === true) appLink.awake();
    const { playing, ended, muted, rate, time, duration, aspect, unavailable, title } = state;
    return appLink.push(tab.windowId, { type: 'pipState', itemId, tabId: tab.id, playing, ended, muted, rate, time, duration, aspect, unavailable, title });
  },
  // Margin.app's picture in picture for one of its items' pages (background/hosted.ts pip).
  async hostPip(message: { itemId?: string, tabId?: number, url?: string, command?: string, arg?: unknown, width?: number, height?: number, fps?: number }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.pip(message);
  },
  // Margin.app's mini player's button for one of its items' pages (background/hosted.ts media).
  async hostMedia(message: { itemId?: string, command?: string, tabId?: number }, sender: BrowserMessageSender) {
    if (!sender?.app) throw new Error('the app\'s request only');
    return hostedTabs.media(message);
  },
  // Margin.app's index of the themes the person imported (app/platforms/macos/shell/ThemeStore.swift: they're the
  // Mac's, kept by the app; a copy holds only the list, never a package), sent as a copy links and
  // whenever it changes. Kept in storage.local (`userThemes`) for updateSettings and the theme's settings.
  async userThemes({ list }: { list: any[] }) {
    if (!Array.isArray(list)) return false;
    const clean = list.slice(0, 50).filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && USER_THEME_ID.test(e.id) && !PACKAGE_THEMES.includes(e.id))
      .map((e) => ({ id: e.id, name: String(e.name ?? '').slice(0, 60), version: String(e.version ?? '').slice(0, 16), author: String(e.author ?? '').slice(0, 80) }));
    await api.storage.local.set({ [USER_THEMES_KEY]: clean });
    return true;
  },
  // A theme's own settings (settings.themes[themeId]), merged into what's
  // there (updateSettings replaces whole top-level keys).
  async updateThemeSettings({ themeId, patch }: { themeId: string, patch: object }) {
    const theme = THEMES[themeId];
    if (!theme) return updatePackageThemeSettings(themeId, patch);
    await mutate((s) => {
      const themes = s.settings.themes ?? {};
      const own = theme.settingsOf({ themes: { [themeId]: { ...themes[themeId], ...patch } } });
      return { ...s, settings: { ...s.settings, themes: { ...themes, [themeId]: own } } };
    });
  },
};
