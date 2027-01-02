// The copy's background. Non-persistent: every handler reads state through load(),
// which rehydrates from storage.local after the worker is unloaded.
// Bundled by scripts/build.ts into one classic script (background.bundle.js):
// Chrome's service worker, Safari's non-persistent background page (the link
// to Margin.app needs a page: background/link.ts). Safari ignores "type":
// "module" for backgrounds.
// The parts live in background/; every listener is registered here, at the
// top level, as a service worker must.
// A copy keeps nothing new and tracks nothing (DECISIONS.md 2026-12-02, the TS copy's retirement): spaces, pins,
// folders, items, the archive and kept tabs are Margin's library's (margin-core). What's left here: the windows
// Margin.app hosts (background/hosted.ts), the pages' own features there, the link, themes, and what the copy already
// stored, sent once for the import (handlers.ts importSet).
import * as V from './shared/view.ts';
import { capabilities } from './shared/capabilities.ts';
import { api, decided, freshSession, isOwner, isStale, load, markSynced, recheck, recheckSoon, StaleError } from './background/store.ts';
import { ensureCurrent, forgetCurrent, handingOff, injectIntoOpenTabs, keepHandedOff, pageChanged, setActivationHook, shownAt, tabClosed, tabLeft, tabShown } from './background/tabs.ts';
import { switchLog, switchLogTo } from './background/switch-log.ts';
import { handlers, hostedTabs, mediaHub, newTabHandOff, ownUpdate, privatePages, quickWindows, silentPages, tabHistories } from './background/handlers.ts';
// This engine's own modules (Safari's set-up messages and new-tab note, Chromium's full screen), or null.
import { engine } from '#engine';
import { storeActiveTheme } from './background/theme-package.ts';
import { appLink, marginWindow } from './background/app-link.ts';
import * as pageLoads from './background/page-loads.ts';
import { linkedAgain } from './background/notices.ts';

// ---- which copy is in charge ------------------------------------------------
// Safari can keep an older copy of Margin running beside a newer one until it
// quits; the newest owns the state (background/store.ts, shared/owner.ts).
// Every listener waits until this copy knows, and does nothing in one that
// doesn't own it: the tab events, commands and alarms reach both copies.
// Copies don't hear each other's writes: whether this one still owns the
// state is checked again (at most once a second) before it acts, so a copy a
// newer one replaced doesn't act on the event that tells it (a ⌘T both would
// answer). Events meanwhile wait for the same check, and go on in order
// (store.ts recheckSoon). A change a newer copy took over during isn't
// written, and fails: nothing more to do here.
const owned = <A extends any[]>(fn: (...args: A) => unknown): (...args: A) => Promise<unknown> => async (...args) => {
  await decided();
  if (isOwner()) await recheckSoon();
  if (!isOwner()) return;
  try {
    return await fn(...args);
  } catch (err) {
    if (!(err instanceof StaleError)) throw err;
  }
};

// ---- lifecycle ------------------------------------------------------------

api.runtime.onInstalled.addListener(owned((details) => {
  console.log('[margin] installed', details.reason);
  if (details.reason === 'install' || details.reason === 'update') return repairAfterLink();
}));

// A newer version of this copy, which the browser has brought and puts in place once this one starts again (upgrade.ts).
api.runtime.onUpdateAvailable?.addListener(({ version }) => ownUpdate.found(version));
appLink.onPageState((state) => ownUpdate.link(state));

// A browser starting a fresh session (where there's no storage.session to tell it: below): its open pages repaired.
if (!api.storage.session) {
  api.runtime.onStartup.addListener(owned(repairAfterLink));
} else if (capabilities.listensForStart) {
  // (Firefox starts an add-on's background as it starts only for one that listens for that: engines/gecko.)
  api.runtime.onStartup.addListener(() => {});
}

// This copy's start, once per background start: whether it owns the state, which it then marks as this copy's
// (shared/stored.ts: the pages' word on whose tab ids they read). A Safari relaunch can restore pages before it
// injects extensions into them: a fresh session's already-open pages are repaired after the first link attempt (tabs.ts
// injectIntoOpenTabs). Tried again if it fails (a storage error), a few times.
const started = (async () => {
  for (let tries = 0; ; tries++) {
    try {
      await decided();
      if (!isOwner()) return;
      await load();
      await markSynced();
      if (await freshSession()) void repairAfterLink();
      return;
    } catch (err) {
      // A storage error, also while deciding who owns the state (still not
      // known then): tried again. Not in a copy that doesn't own it.
      if (err instanceof StaleError || isStale() || tries >= 3) return void (err instanceof StaleError || isStale() || console.error('[margin] start', err));
      await new Promise<any>((resolve) => setTimeout(resolve, 500 * 2 ** tries));
    }
  }
})();
// A background Safari stops and starts again (idle 30 s, then the next event)
// doesn't redo this each time: once per START_WORK_MS.
const START_WORK_MS = 10 * 60_000;
async function startWorkDue() {
  const { startWorkAt } = await Promise.resolve(api.storage.session?.get('startWorkAt')).catch(() => null) ?? {};
  if (Number.isFinite(startWorkAt) && Date.now() - startWorkAt < START_WORK_MS) return false;
  void Promise.resolve(api.storage.session?.set({ startWorkAt: Date.now() })).catch(() => {});
  return true;
}
started.then(async () => {
  if (!isOwner()) return;
  // Whether it may run on every website, to Margin's Mac app if it's open: Set Up and Settings › Browser show it. At each
  // start of the background, until the app has heard yes: the step in Set Up ticks as it's allowed.
  if (await startWorkDue()) void engine.onboarding?.reportAccess();
  else engine.onboarding?.watchAccess();
}).catch((err) => { if (!(err instanceof StaleError)) console.error('[margin]', err); });

// Margin allowed on more or fewer sites: the Mac app's Settings › Browser shows it.
api.permissions?.onAdded?.addListener(owned(() => void engine.onboarding?.reportAccess()));
api.permissions?.onRemoved?.addListener(owned(() => void engine.onboarding?.reportAccess()));

// ---- tab events -----------------------------------------------------------
// Private tabs and windows aren't in any of these, nor their pages' messages: `api` leaves them out (background/private-gate.ts).
// Margin's own private pages hear theirs from the browser itself (background/private-pages.ts).
privatePages.listen();

// Nothing of a tab is written: the copy tracks none (its pages' features, the windows Margin.app hosts and the pages'
// repair hear them).

api.tabs.onCreated.addListener(owned(async (tab) => {
  // A new tab in Margin.app's preview card window: the card's page now (background/hosted.ts).
  void hostedTabs.tabCreated(tab);
  silentPages.made(tab);
  if (!api.webNavigation?.onCreatedNavigationTarget) void hostedTabs.createdTarget(tab, api.windows);
  // ...or a page of the browser's own, opened from an item's page (⌘,): in a window over it.
  if (capabilities.ownPagesOver()) void hostedTabs.ownPage(tab, api.windows, true);
  // ...or in a quick window: its page now (background/quick.ts).
  void quickWindows.tabCreated(tab);
  // ⌘T (a new tab showing the new-tab page, in front): handed back to the
  // page the user was on at once (handlers.ts newTabHandOff).
  if (tab.active && V.isNewTabPage(tab.pendingUrl || tab.url)) {
    void engine.newTabHint?.newTabPageSeen(tab); // ⌘T reaches Margin: the setting is Margin
    if (await newTabHandOff(tab)) return;
    // As it is now: its events were set aside meanwhile.
    tab = (await api.tabs.get(tab.id).catch(() => null))!;
    if (!tab) return;
  }
  engine.newTabHint?.tabCreated(tab);
}));
api.tabs.onUpdated.addListener(owned((tabId, change, tab) => {
  if (handingOff.has(tabId)) {
    // A ⌘T tab about to close (handlers.ts newTabHandOff), unless it goes
    // somewhere else first: then it stays.
    if (!change.url || V.isNewTabPage(change.url)) return;
    keepHandedOff(tabId);
  }
  // A tab a script found no page in may have one now (background/tabs.ts noPageFound).
  if (change.status || change.url) pageChanged(tabId);
  // The preview card page's address or title, for Margin.app's card bar; a page loaded in an item's tab, for Margin's
  // history (background/hosted.ts).
  hostedTabs.tabUpdated(tabId, change, tab);
  if (change.url) void hostedTabs.targetAddress(tabId, change.url, api.windows); // (a page's new tab that opened blank)
  if (change.url && capabilities.ownPagesOver()) void hostedTabs.ownPage(tab, api.windows);
  void quickWindows.tabUpdated(tabId, change, tab);
  // Loading or done, for Margin.app's sidebar (background/page-loads.ts: not stored).
  if (change.status) pageLoads.statusChanged(tab, change.status);
  if (change.status === 'loading') silentPages.loads(tabId);
  else if (change.status === 'complete') silentPages.there(tab);
  if (change.url) void engine.newTabHint?.tabAddress(tabId, change.url);
  if (change.status === 'complete') engine.newTabHint?.tabLoaded(tabId);
  // Safari reloading a tab as it's shown: it had unloaded it (diagnostics).
  if (change.status === 'loading' && !change.url && shownAt.get(tabId) > Date.now() - 1000) {
    console.info(`[margin] tab ${tabId} reloaded as it was shown`);
  }
}));
api.tabs.onRemoved.addListener(owned((tabId, info) => {
  handingOff.delete(tabId);
  hostedTabs.forgetTarget(tabId);
  void hostedTabs.tabGone(tabId, info);
  tabClosed(tabId); // gone: forgotten
  engine.newTabHint?.tabGone(tabId);
  forgetCurrent(tabId);
  shownAt.delete(tabId);
}));
// A tab's copy of Margin checked (tabs.ts ensureCurrent) once its window's switches have settled: the tab in front
// SETTLED_MS after the last one, not each tab a run of quick switches passes (each check asks Safari four times and
// runs a script in the page, in the next switches' way).
const SETTLED_MS = 300;
const settling: Map<number, Timer> = new Map(); // windowId → the check of the tab it shows, due once it's settled
// A linked browser can restore windows the app is about to close. Wait for
// confirmation before probing those pages. Standalone repair stays available.
const repairWindow = (windowId: number) => !capabilities.repairHostedOnly || !appLink.linked() ||
  appLink.drawsWindow(windowId);
function checkAfterSwitch(windowId: number, tabId: number) {
  clearTimeout(settling.get(windowId));
  settling.set(windowId, setTimeout(() => {
    settling.delete(windowId);
    if (isOwner() && repairWindow(windowId)) ensureCurrent(tabId);
  }, SETTLED_MS));
}
// `left`: the tab it was shown in place of, as the activations came; null if not known.
const activated = owned(({ tabId, windowId }: { tabId: number, windowId: number }, left: number | null) => {
  if (handingOff.has(tabId)) return;
  // One found cut off while in front is loaded again now it's behind (background/tabs.ts).
  if (left != null && left !== tabId) tabLeft(left);
  tabShown(tabId);
  shownAt.set(tabId, Date.now());
  // After the window's switches have settled (not in their way).
  checkAfterSwitch(windowId, tabId);
});
// The tab in front of each window as the activations come, in order (the tab
// each one leaves): a tab closed or moved away is no longer in front.
const frontByWindow: Map<number, number> = new Map();
const onActivation = (info: { tabId: number, windowId: number }) => {
  const left = handingOff.has(info.tabId) ? null : frontByWindow.get(info.windowId) ?? null;
  if (!handingOff.has(info.tabId)) frontByWindow.set(info.windowId, info.tabId);
  return activated(info, left);
};
api.tabs.onActivated.addListener((info) => {
  switchLog.activated(info.tabId, info.windowId); // (a switch's line in Margin.app's log)
  return onActivation(info);
});
const notInFront = (tabId: number) => { for (const [w, id] of frontByWindow) if (id === tabId) frontByWindow.delete(w); };
api.tabs.onRemoved.addListener(notInFront);
api.tabs.onDetached?.addListener(notInFront);
// A ⌘T tab that stays after all: its activation, left out while it was handed off, told now.
setActivationHook(onActivation);
// Each switch's line goes to Margin.app's log (background/switch-log.ts).
switchLogTo((line) => appLink.note(line));
// Safari: the extension's process held at foreground priority from the start, or its timers and its socket to
// Margin.app run seconds late on a busy Mac (engines/webkit/safari/foreground.ts). Owner or not: a copy that isn't
// yet may be the one that links.
void engine.keepForeground?.((line) => appLink.note(line));
// Coming back to a window (or to Safari) shows its tab without onActivated:
// that tab is checked too (a stale copy there: tabs.ts ensureCurrent).
api.windows?.onFocusChanged?.addListener(owned((windowId) => {
  if (windowId == null || windowId < 0 || !repairWindow(windowId)) return;
  api.tabs.query({ active: true, windowId }).then(([tab]) => {
    if (tab && !settling.has(windowId)) checkAfterSwitch(windowId, tab.id);
  }, () => {});
}));

// sendResponse + `return true` works in both Safari and Chrome (Chrome
// ignores promises returned from onMessage listeners).
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  appLink.due(); // (a page's message is an event heard: the link's waits that are due run: background/link.ts)
  const handler = (handlers as Record<string, (message: any, sender: any) => Promise<any>>)[message?.type]; // (an unknown type: none)
  if (!handler) return false;
  if (message.type === 'hello') appLink.poke(); // a page starting: the app asked for again, if it wasn't there
  route(message, sender).then(sendResponse);
  return true;
});
// A request run by its handler, as a page's (above) or Margin.app's UI's
// (background/link.ts, `sender` standing for the app's window) is:
// answered { ok, result } or { ok: false, error, stale? }, never thrown.
// A request's answer: its result, or why there's none (`stale`: a newer copy owns the state).
type Reply = { ok: boolean, result?: unknown, stale?: boolean, error?: string };
function route(message: any, sender: any) {
  const handler = (handlers as Record<string, (message: any, sender: any) => Promise<any>>)[message?.type]; // (an unknown type: none)
  if (!handler) return Promise.resolve({ ok: false, error: `no such request: ${message?.type}` });
  // A page starting asks whether this copy still owns the state (a newer
  // one may have taken over since: copies don't hear each other's writes).
  return decided()
    .then(() => (message.type === 'hello' || message.type === 'owner' ? recheck() : null))
    .then((): Reply | Promise<Reply> => (isOwner() ? handler(message, sender).then((result: unknown) => ({ ok: true, result })) : { ok: false, stale: true, error: 'a newer copy of Margin is running' }))
    // A change made while a newer copy took over wasn't written (store.ts
    // mutate). Only a copy known not to own the state says `stale` (its pages
    // then stand down for good): a storage error while deciding is an error.
    .then((reply) => reply, (err) => (err instanceof StaleError || isStale() ? { ok: false, stale: true, error: String(err?.message ?? err) } : { ok: false, error: String(err?.message ?? err) }));
}

// ---- Margin.app (background/link.ts) ---------------------------------------------
// Started once this copy knows it owns the state, with the settings it has.
const initialLink = started.then(async () => {
  if (!isOwner()) return;
  const s = await load().catch(() => null);
  await appLink.start({ route, settings: s?.settings ?? null });
}).catch((err) => console.warn('[margin] link', err?.message ?? err));

// Restored tabs can take seconds to answer. Give the native handshake and
// window snapshot first use of the browser, even on an extension update.
// Never strand existing tabs if the native host is missing or unresponsive.
let repairReady: Promise<void> | undefined;
async function repairAfterLink() {
  repairReady ??= new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1500);
    void initialLink.then(() => { clearTimeout(timer); resolve(); });
  });
  await repairReady;
  if (!isOwner()) return;
  // The snapshot can precede the app's reply. Give it one settling interval
  // to exclude restored windows. An older host may never send any bindings.
  if (capabilities.repairHostedOnly && appLink.linked()) {
    if (!Object.keys(appLink.view().drawn).length) await new Promise<void>((resolve) => setTimeout(resolve, SETTLED_MS));
    if (!isOwner()) return;
    const bindings = Object.values(appLink.view().drawn);
    if (bindings.length && !bindings.includes(true)) return;
  }
  return injectIntoOpenTabs({ includeWindow: repairWindow });
}

api.storage.onChanged.addListener((changes, area) => { if (area === 'local' && isOwner()) appLink.onStorage(changes); });
api.windows?.onCreated?.addListener((win) => appLink.windowCreated(win?.id));
api.windows?.onRemoved?.addListener((windowId) => appLink.windowClosed(windowId));
api.windows?.onRemoved?.addListener((windowId) => { if (hostedTabs.windowRemoved(windowId, api.windows)) void engine.forgetClosedWindow?.(); });
api.windows?.onRemoved?.addListener((windowId) => { void quickWindows.windowRemoved(windowId); });
api.windows?.onFocusChanged?.addListener((windowId) => appLink.windowFocused(windowId));
api.windows?.onFocusChanged?.addListener((windowId) => hostedTabs.windowFocused(windowId, api.windows));
api.windows?.onBoundsChanged?.addListener(() => appLink.windowsChanged());
api.tabs.onActivated.addListener(() => appLink.tabActivated());
// Safari's events come on time while a slowed background's timers don't: each one heard runs the link's waits that are
// due (docs/LINK-RESILIENCE.md §2 rule 5; the windows events above and a page's message below do too).
api.tabs.onUpdated.addListener(() => appLink.due());
// What's loading in each window, for its overlay (background/page-loads.ts):
// a tab gone or moved, and every window again when the link comes.
api.tabs.onRemoved.addListener((tabId) => pageLoads.tabMoved(tabId));
// The background mini player's sources (background/media.ts): a tab closed, or its page left (a new document in its
// main frame), goes at once; Safari's `audible` and mute for a tab, as they change. (In memory only: no storage.)
api.tabs.onRemoved.addListener((tabId) => mediaHub.remove(tabId));
api.tabs.onRemoved.addListener((tabId) => { tabHistories.removed(tabId); silentPages.removed(tabId); });
api.webNavigation?.onCommitted.addListener((details) => { if (details.frameId === 0) mediaHub.remove(details.tabId); });
// A new tab a page opened (a target=_blank link, window.open, a middle or Ctrl click): one from a Margin item's page in a
// window the app hosts said to the app, which makes it an item of its own (background/hosted.ts navigationTarget).
api.webNavigation?.onCreatedNavigationTarget?.addListener((details) => { void hostedTabs.navigationTarget(details, api.windows); });
api.tabs.onUpdated.addListener((tabId, change, tab) => {
  if ('audible' in change && tab) mediaHub.audible({ id: tabId, windowId: tab.windowId, url: tab.url, title: tab.title, audible: !!change.audible, mutedInfo: tab.mutedInfo });
  if (change.mutedInfo) mediaHub.muted(tabId, !!change.mutedInfo.muted);
});
api.tabs.onAttached.addListener((tabId, info) => { pageLoads.tabMoved(tabId, info?.newWindowId ?? null); mediaHub.moved(tabId, info?.newWindowId); });
// ...and where an item's tab is now, for its next show there (background/hosted.ts `placed`).
api.tabs.onAttached.addListener((tabId, info) => hostedTabs.tabAttached(tabId, info?.newWindowId));
appLink.onPageState((state) => {
  privatePages.link(state); // (told again; or, the link gone for a minute, closed)
  // The notices decided while the link was down, said now (background/notices.ts).
  if (state === 'linked') void linkedAgain().catch(() => {});
  if (state === 'linked') mediaHub.tellAll(); // (what plays, told again: Margin.app may have started since)
  if (state === 'linked') void Promise.resolve(api.windows?.getAll?.()).then((wins) => pageLoads.tellAll((wins ?? []).map((w) => w.id)), () => pageLoads.tellAll());
});
// Whether the app draws over a window (its `drawn`): its page in front is told at once (the
// rest read it from storage, appLink, as they're shown or start), for where Margin's keys go.
appLink.onDrawn((windowId, drawn, previous) => {
  // No page message to a restored window the app never hosted. Content
  // scripts still receive this first negative through the stored link state.
  if (capabilities.repairHostedOnly && !drawn && previous === undefined) return;
  void api.tabs.query({ active: true, windowId }).then(([tab]) => {
    if (!tab || !isOwner() || appLink.drawn(windowId) !== drawn) return;
    if (capabilities.repairHostedOnly && drawn && !settling.has(windowId)) checkAfterSwitch(windowId, tab.id);
    return api.tabs.sendMessage(tab.id, { type: 'appDrawn', windowId, drawn }).catch(() => {});
  }, () => {});
});

// The theme Margin.app draws with follows the settings (background/theme-package.ts), one write at a time.
let themeWrites = Promise.resolve();
const queueTheme = () => (themeWrites = themeWrites.then(storeActiveTheme).catch((err) => console.warn('[margin] theme', err)));
api.storage.onChanged.addListener(owned((changes, area) => {
  if (area === 'local' && changes.settings) void queueTheme();
}));
owned(queueTheme)();
// What the page box left (removed 2026-11-16, DECISIONS.md "Hosted only"): its content script
// registrations (kept by Safari and Chrome across launches) and its kept sheet walks.
owned(async () => {
  const ids = ['margin-page', 'margin-docked'];
  if (api.scripting?.unregisterContentScripts) {
    const there = await Promise.resolve(api.scripting.getRegisteredContentScripts({ ids })).catch(() => []);
    if (there?.length) await Promise.resolve(api.scripting.unregisterContentScripts({ ids: there.map((s) => s.id) })).catch(() => {});
  }
  // (The index names every origin kept: { [origin]: … }.)
  const index = (await api.storage.local.get(['sheetWalkIndex']).catch(() => null))?.sheetWalkIndex;
  if (index && typeof index === 'object') await api.storage.local.remove(['sheetWalkIndex', ...Object.keys(index).map((origin) => `sheetWalk:${origin}`)]).catch(() => {});
  // What the overlay over a browser's windows kept (removed 2026-11-17, DECISIONS.md "Hosted only: the cleanup"):
  // each site's zoom (for where the page's area sat in its window) and the record of the windows the app had parked.
  const old = await Promise.resolve().then(() => api.storage.local.get(['pageZoom', 'parkedWindows'])).catch(() => null);
  if (old && ('pageZoom' in old || 'parkedWindows' in old)) await Promise.resolve().then(() => api.storage.local.remove(['pageZoom', 'parkedWindows'])).catch(() => {});
})();


// The copy's own archive and sleep passes (gone in the TS copy's retirement, step f): their alarm, which the browser
// keeps across launches, cleared.
if (api.alarms) owned(() => Promise.resolve().then(() => { void api.alarms!.clear?.('archive'); }).catch(() => {}))();

// ---- commands -------------------------------------------------------------

// While Margin.app draws the UI (linked, or reconnecting), its keys are the
// app's (its hot keys following Margin's own settings): a UI command that
// reaches the extension anyway (⌘T, the palette's, the sidebar's) does nothing
// visible here. A navigation command (next/previous tab and space: keys the
// person assigned at chrome://extensions/shortcuts; the manifest suggests none)
// in a window the app hosts is told to it (`appCommand`, margin-core
// session/route.rs): it does what Margin's own key does, over the library's
// order; the copy's own tabs are never cycled (DECISIONS.md 2026-12-02, the TS
// copy's retirement, step d). Anywhere else (a window the app draws nothing
// over, or not linked) a command does nothing (DECISIONS.md "Nothing outside
// Margin's windows", background/app-link.ts marginWindow): ⌘T there only tells
// Margin.app's set-up window that it reached Margin (its ⌘T check).
const APP_KEYS = new Set(['new-tab', 'open-palette', 'toggle-sidebar']);
// The manifest's navigation commands (shared/shortcuts.ts ACTIONS).
const NAV_ACTIONS = new Set(['next-tab', 'prev-tab', 'next-space', 'prev-space']);
api.commands?.onCommand.addListener(owned(async (command, tabArg) => {
  const windowId = tabArg?.windowId ?? (await Promise.resolve(api.windows?.getLastFocused?.()).catch(() => null))?.id ?? null;
  if (command === 'new-tab') engine.onboarding?.reportEvent('cmdTKey');
  if (!marginWindow(windowId)) return void console.info(`[margin] ${command} in window ${windowId}: not a window Margin.app draws: nothing`);
  if (APP_KEYS.has(command)) return void console.info(`[margin] ${command} heard while Margin.app draws the UI: left to the app`);
  if (!NAV_ACTIONS.has(command) || windowId == null) return;
  if (!hostedTabs.isHosted(windowId)) return void console.info(`[margin] ${command} in window ${windowId}: not one Margin.app hosts: nothing`);
  appLink.push(windowId, { type: 'appCommand', name: command });
}));
