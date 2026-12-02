// State owner. Non-persistent: every handler reads state through load(),
// which rehydrates from storage.local after the worker is unloaded.
// Bundled by scripts/build.ts into one classic script (background.bundle.js):
// Chrome's service worker, Safari's non-persistent background page (the link
// to Margin.app needs a page: background/link.ts). Safari ignores "type":
// "module" for backgrounds.
// The parts live in background/; every listener is registered here, at the
// top level, as a service worker must.
import * as M from './state/model.ts';
import * as V from './shared/view.ts';
import { api, cached, decided, isOwner, isStale, isSynced, load, markSynced, mutate, newId, now, recheck, recheckSoon, resync, StaleError } from './background/store.ts';
import { takeClosing } from './background/closing.ts';
import * as restore from './background/restore.ts';
import { ensureCurrent, focusTab, forgetCurrent, handingOff, injectIntoOpenTabs, keepHandedOff, pageChanged, resolveTab, setActivationHook, shownAt, switchAsked, tabClosed, tabLeft, tabShown, userSwitched } from './background/tabs.ts';
import { switchLog, switchLogTo } from './background/switch-log.ts';
import { handlers, hostedTabs, mediaHub, newTabHandOff } from './background/handlers.ts';
// This engine's own modules (Safari's set-up messages and new-tab note, Chromium's full screen), or null.
import { engine } from '#engine';
import { storeActiveTheme } from './background/theme-package.ts';
import { archiveStale, archiveStaleThrottled, ARCHIVE_ALARM } from './background/archive.ts';
import { sleepIdle, sleepIdleThrottled } from './background/sleep.ts';
import { navActivated, navigate, NAV_ACTIONS } from './background/navigation.ts';
import { tabGone, tabUpdated } from './background/tab-updates.ts';
import { appLink, marginWindow } from './background/app-link.ts';
import * as handoff from './background/handoff.ts';
import * as pageLoads from './background/page-loads.ts';
import * as away from './background/away.ts';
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
  if (details.reason === 'install' || details.reason === 'update') injectIntoOpenTabs();
}));

if (!api.storage.session) {
  api.runtime.onStartup.addListener(owned(() => resync({ fresh: true, onSync: restore.synced })));
}

// The open tabs matched to the state, once per background start. Until a
// copy's first one, the state's tab ids can be another copy's or the last
// session's, so requests that name tabs wait for it (at most SYNC_WAIT_MS),
// and pages trust the stored tabs only after (shared/stored.ts). A background
// starting again within the same copy (the usual wake) has them matched
// already: nothing waits.
const SYNC_WAIT_MS = 5000;
const firstSyncOnce = () => resync({ onSync: (sync) => {
  restore.synced(sync);
  // Stand-ins left from before this background started (Safari restored them, or their tab is gone): after this
  // sync's write (background/away.ts).
  void Promise.resolve().then(() => away.sweep(sync.tabs)).catch(() => {});
  // A Safari relaunch can restore pages before it injects extensions into
  // them. Repair this session's already-open pages as soon as the background
  // has reconciled their authoritative ids, without waiting for WebKit's
  // delayed static-content-script pass.
  if (sync.fresh) void injectIntoOpenTabs();
} }).then(() => { if (isOwner()) return markSynced(); });
// Tried again if it fails (a storage error), a few times.
const firstSync = (async () => {
  for (let tries = 0; ; tries++) {
    try {
      return await firstSyncOnce();
    } catch (err) {
      // A storage error, also while deciding who owns the state (still not
      // known then): tried again. Not in a copy that doesn't own it.
      if (err instanceof StaleError || isStale() || tries >= 3) return void (err instanceof StaleError || isStale() || console.error('[margin] sync', err));
      await new Promise<any>((resolve) => setTimeout(resolve, 500 * 2 ** tries));
    }
  }
})();
// A request that says when its page stops waiting (`deadline`: a switch)
// waits only so long that SYNC_LEAVES_MS is left for the switch itself; one
// that names its tab by address too (`hint`: found among Safari's open tabs
// without the sync, background/tabs.ts resolveTab, by the sync's own
// question if it's still under way), SYNC_HINTED_MS at most: with Safari slow
// after a relaunch, the sync and its write can take seconds.
const SYNC_LEAVES_MS = 2500;
const SYNC_HINTED_MS = 1000;
const untilSynced = (deadline = Infinity, hinted = false) => {
  if (isSynced()) return null;
  const ms = Math.max(0, Math.min(SYNC_WAIT_MS, deadline - SYNC_LEAVES_MS - Date.now(), deadline !== Infinity && hinted ? SYNC_HINTED_MS : Infinity));
  let timer: Timer | undefined;
  return Promise.race([firstSync, new Promise<any>((resolve) => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
};
// A background Safari stops and starts again (idle 30 s, then the next event)
// doesn't redo this each time: once per START_WORK_MS.
const START_WORK_MS = 10 * 60_000;
async function startWorkDue() {
  const { startWorkAt } = await Promise.resolve(api.storage.session?.get('startWorkAt')).catch(() => null) ?? {};
  if (Number.isFinite(startWorkAt) && Date.now() - startWorkAt < START_WORK_MS) return false;
  void Promise.resolve(api.storage.session?.set({ startWorkAt: Date.now() })).catch(() => {});
  return true;
}
// (The archive's pass once the link has started: it acts only where Margin.app draws, which the link says:
// background/archive.ts.)
firstSync.then(async () => {
  if (!isOwner() || !isSynced()) return;
  if (!(await startWorkDue())) return;
  void engine.onboarding?.reportAccess(); // to Margin's Mac app, if it's open (its set-up window)
  await linkStarted;
  return archiveStale();
}).catch((err) => { if (!(err instanceof StaleError)) console.error('[margin]', err); });

// Margin allowed on more or fewer sites: the Mac app's set-up window shows it.
api.permissions?.onAdded?.addListener(owned(() => void engine.onboarding?.reportAccess()));
api.permissions?.onRemoved?.addListener(owned(() => void engine.onboarding?.reportAccess()));

// ---- tab events -----------------------------------------------------------

api.tabs.onCreated.addListener(owned(async (tab) => {
  // Margin's stand-in for a tab shown in another window is never a Margin tab (background/away.ts).
  if (away.isStandIn(tab.id, tab.windowId, tab)) return;
  // A new tab in Margin.app's preview card window: the card's page now (background/hosted.ts).
  void hostedTabs.tabCreated(tab);
  // ⌘T (a new tab showing the new-tab page, in front): handed back to the
  // page the user was on at once (handlers.ts newTabHandOff); a new tab
  // that stays is tracked as usual.
  if (tab.active && V.isNewTabPage(tab.pendingUrl || tab.url)) {
    void engine.newTabHint?.newTabPageSeen(tab); // ⌘T reaches Margin: the setting is Margin
    if (await newTabHandOff(tab)) return;
    // As it is now: its events were set aside meanwhile.
    tab = (await api.tabs.get(tab.id).catch(() => null))!;
    if (!tab) return;
  }
  engine.newTabHint?.tabCreated(tab);
  mutate((s) => {
    restore.tabCreated(s, tab); // back from before the ids changed?
    return M.upsertTab(s, tab, now());
  });
}));
api.tabs.onUpdated.addListener(owned((tabId, change, tab) => {
  if (away.isStandIn(tabId, tab?.windowId, tab)) return;
  if (handingOff.has(tabId)) {
    // A ⌘T tab about to close (handlers.ts newTabHandOff), unless it goes
    // somewhere else first: then it stays, and is tracked from here.
    if (!change.url || V.isNewTabPage(change.url)) return;
    keepHandedOff(tabId);
  }
  // A tab a script found no page in may have one now (background/tabs.ts noPageFound).
  if (change.status || change.url) pageChanged(tabId);
  // Into the state; a hidden tab's written a moment later (background/tab-updates.ts).
  tabUpdated(tabId, change, tab);
  // The preview card page's address or title, for Margin.app's card bar; a page loaded in an item's tab, for Margin's
  // history (background/hosted.ts).
  hostedTabs.tabUpdated(tabId, change, tab);
  // Loading or done, for Margin.app's sidebar (background/page-loads.ts: not stored).
  if (change.status) pageLoads.statusChanged(tab, change.status);
  if (change.url || change.status === 'complete') restore.tabChanged(tab); // its address may have come with the load
  if (change.url) void engine.newTabHint?.tabAddress(tabId, change.url);
  if (change.status === 'complete') engine.newTabHint?.tabLoaded(tabId);
  // Safari reloading a tab as it's shown: it had unloaded it (diagnostics).
  if (change.status === 'loading' && !change.url && shownAt.get(tabId) > Date.now() - 1000) {
    console.info(`[margin] tab ${tabId} reloaded as it was shown`);
  }
}));
// What becomes of its Margin tab (state/model.ts closedTab): closed on its
// own (Margin's ×, ⌘W, Safari's tab bar), it goes to the archive; lost with
// its window (`isWindowClosing`), it stays, not open, in its space; closed by
// Margin itself (background/closing.ts), as Margin said (put to sleep: kept).
api.tabs.onRemoved.addListener(owned((tabId, removeInfo) => {
  handingOff.delete(tabId);
  tabClosed(tabId); // gone: forgotten
  engine.newTabHint?.tabGone(tabId);
  tabGone(tabId);
  forgetCurrent(tabId);
  const by = takeClosing(tabId);
  const windowClosing = removeInfo?.isWindowClosing === true;
  // The windows that showed it away (another window had it live): each shows its next tab (background/away.ts).
  const awayIn = Object.entries(cached()?.awayByWindow ?? {}).filter(([, id]) => id === tabId).map(([w]) => Number(w));
  away.tabClosed(tabId, awayIn).catch(() => {});
  mutate((s) => {
    const closed = s.tabs[tabId];
    const followed = closed && lastFollow.get(closed.windowId);
    if (followed?.prevTabId === tabId && Date.now() - followed.at < STAY_MS) {
      // The browser already brought a tab of another space to the front (its
      // activation came first) and the window followed it: back.
      lastFollow.delete(closed.windowId);
      stayInSpace(closed.windowId, followed.from, tabId);
    } else if (closed?.active && !windowClosing) {
      closedShown.set(closed.windowId, { spaceId: s.tabSpace[tabId], at: Date.now(), tabId });
    }
    return M.closedTab(s, tabId, { by, windowClosing, now: now(), archiveId: newId() });
  });
  shownAt.delete(tabId);
}));
// The tab in front closed (⌘W, Safari's close button): the browser picks the
// next one, maybe of another space. The window stays in the closed tab's
// space when that has other tabs here (Arc), whichever of the two events
// comes first. (The sidebar's × picks the next tab itself: handlers.ts closeTab.)
const STAY_MS = 1500;
const closedShown = new Map(); // windowId → { spaceId, at, tabId }: removed while in front
const lastFollow = new Map(); // windowId → { from, at, prevTabId }: the space followTab just left, and the tab in front then
function stayInSpace(windowId: number, spaceId: string, closedId: number) {
  // (Only in a window Margin.app draws: in the person's own, the browser's pick stands: app-link.ts marginWindow.)
  if (!marginWindow(windowId)) return;
  mutate((s) => {
    const stay = M.recentTabOfSpace(s, windowId, spaceId, closedId);
    if (!stay) return s; // nothing left there: the window follows the browser's pick
    focusTab(stay.id, { source: 'close' }).catch(() => {});
    return M.setActiveSpace(s, windowId, spaceId);
  });
}
// A tab Margin.app's show brought to the front (background/hosted.ts `raisedByShow`: a run of them is a held key, a
// fast run of picks): which tab is in front and when each was last used (and the space that follows it) are in the
// state at once, and written within ACTIVATION_WRITE_MS, or sooner with any write before then (store.ts mutate
// `within`). Every write reaches every open page (the hidden ones take it as they're shown, on the next switch's way:
// background/tab-updates.ts) and Margin.app (the delta, and the data set's change it saves to disk and acks), so such
// a run is a write or two, not one each; the app follows its own record of what it shows, not this one. Any other
// switch is written at once: one made in the browser (its tab bar, a link), whose sidebar follows the stored state,
// Margin's own (focusTab: its asker follows the stored state to see it land, shared/switching.ts), and one in a window
// that showed a tab away (its stand-in goes: background/away.ts).
const ACTIVATION_WRITE_MS = 1000;
// A tab's copy of Margin checked (tabs.ts ensureCurrent) once its window's switches have settled: the tab in front
// SETTLED_MS after the last one, not each tab a run of quick switches passes (each check asks Safari four times and
// runs a script in the page, in the next switches' way).
const SETTLED_MS = 300;
const settling: Map<number, Timer> = new Map(); // windowId → the check of the tab it shows, due once it's settled
// `left`: the tab it was shown in place of, as the activations came (not the
// state's `active`, which lags a run of quick switches); null if not known.
// Every activation waits for the state, so they go on in the order they came.
const activated = owned(async ({ tabId, windowId }: { tabId: number, windowId: number }, left: number | null) => {
  await load();
  if (handingOff.has(tabId)) return;
  // Margin's stand-in brought to the front (background/away.ts): the window still has its away tab chosen.
  if (away.isStandIn(tabId, windowId)) return;
  const wasAway = cached()?.awayByWindow?.[windowId] != null;
  // One found cut off while in front is loaded again now it's behind (background/tabs.ts).
  if (left != null && left !== tabId) tabLeft(left);
  userSwitched(tabId, windowId);
  tabShown(tabId);
  shownAt.set(tabId, Date.now());
  // The user switched tabs themselves: shortcut chaining restarts from here
  // (not for the activations of a chain's own switches: navigation.ts).
  navActivated(windowId, tabId);
  const closed = closedShown.get(windowId);
  closedShown.delete(windowId);
  const shown = hostedTabs.raisedByShow(tabId);
  mutate((s) => {
    const next = M.activateTab(s, tabId, windowId, now());
    if (closed && Date.now() - closed.at < STAY_MS && next.tabSpace[tabId] !== closed.spaceId) {
      stayInSpace(windowId, closed.spaceId, closed.tabId);
      return next;
    }
    const followed = M.followTab(next, tabId, windowId);
    if (followed !== next) {
      const prev = Object.values(s.tabs).find((t) => t.windowId === windowId && t.active && t.id !== tabId);
      lastFollow.set(windowId, { from: V.activeSpaceId(next, windowId), at: Date.now(), prevTabId: prev?.id ?? null });
    }
    return followed;
  }, { within: (s) => (shown && s.awayByWindow?.[windowId] == null ? ACTIVATION_WRITE_MS : null) });
  // A tab of its own in front: the window's stand-in goes.
  away.shownIn(windowId, tabId, wasAway);
  if (!api.alarms) {
    archiveStaleThrottled();
    sleepIdleThrottled();
  }
  // After the window's switches have settled (not in their way).
  clearTimeout(settling.get(windowId));
  settling.set(windowId, setTimeout(() => {
    settling.delete(windowId);
    if (isOwner()) ensureCurrent(tabId);
  }, SETTLED_MS));
});
// The tab in front of each window as the activations come, in order (the tab
// each one leaves): a tab closed or moved away is no longer in front.
const frontByWindow: Map<number, number> = new Map();
const onActivation = (info: { tabId: number, windowId: number }) => {
  const left = handingOff.has(info.tabId) ? null : frontByWindow.get(info.windowId) ?? (Object.values(cached()?.tabs ?? {}).find((t) => t.windowId === info.windowId && t.active && t.id !== info.tabId)?.id ?? null);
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
// Coming back to a window (or to Safari) shows its tab without onActivated:
// that tab is checked too (a stale copy there: tabs.ts ensureCurrent).
api.windows?.onFocusChanged?.addListener(owned((windowId) => {
  if (windowId == null || windowId < 0) return;
  // Its chosen tab, shown in another window, follows it (background/away.ts).
  away.focusChanged(windowId);
  api.tabs.query({ active: true, windowId }).then(([tab]) => tab && setTimeout(() => isOwner() && ensureCurrent(tab.id), 300), () => {});
}));
api.tabs.onMoved.addListener(owned(() => resync({ fresh: false })));
api.tabs.onAttached.addListener(owned(() => resync({ fresh: false })));
api.tabs.onDetached?.addListener(owned(() => resync({ fresh: false })));
// Chrome: a window going full screen becomes Margin full screen, except a window Margin.app hosts: its state is the
// app's (it puts it in full screen itself; an exit and an entry here would fight it: docs/HOSTED-WINDOWS-CHROMIUM.md).
const { fullscreen } = engine;
// Not in a window the app draws nothing over, nor with no app linked (app-link.ts marginWindow): the browser's own.
if (fullscreen) api.windows?.onBoundsChanged?.addListener(owned((win) => (win.id == null || hostedTabs.isHosted(win.id) || !marginWindow(win.id) ? undefined : fullscreen.followFullscreen(win.id))));
api.windows?.onRemoved.addListener(owned((windowId) => {
  away.windowGone(windowId);
  return mutate((s) => {
    const next = M.setAway(s, windowId, null);
    if (!(windowId in next.activeSpaceByWindow)) return next;
    const activeSpaceByWindow = { ...next.activeSpaceByWindow };
    delete activeSpaceByWindow[windowId];
    return { ...next, activeSpaceByWindow };
  });
}));

// sendResponse + `return true` works in both Safari and Chrome (Chrome
// ignores promises returned from onMessage listeners).
// A request naming a tab by the id its page drew comes with the tab's
// address (content/core.ts send): it gets this copy's id for that tab, or
// fails if the tab is gone (no other tab is closed or moved for it).
// The tab found goes with it (`resolved`): a switch doesn't ask Safari for it
// a second time before it starts (handlers.ts activateTab).
// (`message`: a page's request as it came, checked by its handler.)
async function withTab(message: Record<string, any>, sender: BrowserMessageSender) {
  if (!Number.isInteger(message?.tabId) || !message.hint) return message;
  const target = await resolveTab(message.tabId, message.hint, sender.tab?.windowId, { deadline: message.deadline });
  if (!target) throw new Error('That tab is no longer open');
  return { ...message, tabId: target.id, hint: null, resolved: target };
}
// A copy that doesn't own the state answers `stale`: its pages then stay out
// of the way (content/core.ts). Requests that name no tab (a page starting,
// its scroll and icon) don't wait for the first sync.
const BEFORE_SYNC = new Set(['hello', 'owner', 'sidebarScroll', 'setSidebarScroll', 'pageIcon', 'windowState', 'pageLoading', 'pageScale', 'gesture']);
// Requests whose page stops waiting at their `deadline` (content/core.ts
// TIMED_REQUESTS) are answered before it, whatever is still under way: by
// REPLY_GUARD_MS before it, an answer that the switch didn't happen (it
// won't now: background/tabs.ts focusTab doesn't start one past its
// deadline). A switch under way answers sooner itself (focusTab), so this
// is for a wait before it: the background starting (decided, the first
// sync), a slow storage (a space's write queued behind others), or a Safari
// call that doesn't answer. Unanswered, the page said the switch didn't
// happen, and a second later that Margin wasn't responding (2026-11-03).
const TIMED = new Set(['activateTab', 'openPin', 'setSpace', 'newTab', 'search']);
const REPLY_GUARD_MS = 500;
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  appLink.due(); // (a page's message is an event heard: the link's waits that are due run: background/link.ts)
  const handler = (handlers as Record<string, (message: any, sender: any) => Promise<any>>)[message?.type]; // (an unknown type: none)
  if (!handler) return false;
  const deadline = TIMED.has(message.type) && Number.isFinite(message.deadline) ? message.deadline : Infinity;
  // A page that waits past its deadline (content/core.ts SWITCH_GRACE_MS):
  // answered by then. Its switch still plans to its deadline (focusTab); the
  // grace is for timers that fire late and a Safari slow to carry out the
  // show, so the page hears it was shown rather than that it didn't happen.
  const latest = deadline !== Infinity && Number.isFinite(message.waitsUntil) ? Math.max(deadline, message.waitsUntil) : deadline;
  let answered = false;
  let guard: Timer | null = null;
  // A switch asked for: work that can wait (background/tabs.ts
  // injectIntoOpenTabs) gives way until it's answered (by the guard too).
  const over = TIMED.has(message.type) ? switchAsked() : null;
  const answer = (reply: any) => {
    if (answered) return;
    answered = true;
    clearTimeout(guard);
    over?.();
    sendResponse(reply);
  };
  if (deadline !== Infinity) {
    guard = setTimeout(() => {
      if (answered) return;
      console.warn(`[margin] ${message.type} still under way at its page's deadline: answered that it didn't happen`);
      answer({ ok: false, error: 'Too late: Margin took too long to answer' });
    }, Math.max(0, latest - REPLY_GUARD_MS - Date.now()));
  }
  if (message.type === 'hello') appLink.poke(); // a page starting: the app asked for again, if it wasn't there
  route(message, sender, deadline).then(answer);
  return true;
});
// A request run by its handler, as a page's (above) or Margin.app's UI's
// (background/link.ts, `sender` standing for the app's window) is:
// answered { ok, result } or { ok: false, error, stale? }, never thrown.
// A request's answer: its result, or why there's none (`stale`: a newer copy owns the state).
type Reply = { ok: boolean, result?: unknown, stale?: boolean, error?: string };
function route(message: any, sender: any, deadline: number = Infinity) {
  const handler = (handlers as Record<string, (message: any, sender: any) => Promise<any>>)[message?.type]; // (an unknown type: none)
  if (!handler) return Promise.resolve({ ok: false, error: `no such request: ${message?.type}` });
  // DEVELOPMENT DIAGNOSTICS: how much of its page's wait was left as it came,
  // and what it waited for before its switch started (the switch log's
  // `before`: background/tabs.ts focusTab).
  const arrival = deadline !== Infinity ? { at: Date.now(), left: deadline - Date.now(), decided: 0, sync: 0, resolve: 0 } : null;
  const since = (from: number) => Date.now() - from;
  let step = Date.now();
  // A page starting asks whether this copy still owns the state (a newer
  // one may have taken over since: copies don't hear each other's writes).
  return decided()
    .then(() => (message.type === 'hello' || message.type === 'owner' ? recheck() : null))
    .then(() => {
      if (arrival) [arrival.decided, step] = [since(step), Date.now()];
      return isOwner() && !BEFORE_SYNC.has(message.type) ? untilSynced(deadline, Number.isInteger(message.tabId) && !!message.hint?.url) : null;
    })
    .then(() => {
      if (arrival) [arrival.sync, step] = [since(step), Date.now()];
      return isOwner() ? withTab(message, sender) : null;
    })
    .then((request): Reply | Promise<Reply> => {
      if (arrival) arrival.resolve = since(step);
      return isOwner() ? handler(arrival ? { ...request, arrival } : request, sender).then((result: unknown) => ({ ok: true, result })) : { ok: false, stale: true, error: 'a newer copy of Margin is running' };
    })
    // A change made while a newer copy took over wasn't written (store.ts
    // mutate). Only a copy known not to own the state says `stale` (its pages
    // then stand down for good): a storage error while deciding is an error.
    .then((reply) => reply, (err) => (err instanceof StaleError || isStale() ? { ok: false, stale: true, error: String(err?.message ?? err) } : { ok: false, error: String(err?.message ?? err) }));
}

// ---- Margin.app (background/link.ts) ---------------------------------------------
// Started once this copy knows it owns the state, with the settings it has.
const linkStarted = firstSync.then(async () => {
  if (!isOwner()) return;
  const s = await load().catch(() => null);
  await appLink.start({ route, settings: s?.settings ?? null });
}).catch((err) => console.warn('[margin] link', err?.message ?? err));
api.storage.onChanged.addListener((changes, area) => { if (area === 'local' && isOwner()) appLink.onStorage(changes); });
api.windows?.onCreated?.addListener((win) => appLink.windowCreated(win?.id));
api.windows?.onRemoved?.addListener((windowId) => appLink.windowClosed(windowId));
api.windows?.onRemoved?.addListener((windowId) => hostedTabs.windowRemoved(windowId));
api.windows?.onFocusChanged?.addListener((windowId) => appLink.windowFocused(windowId));
api.windows?.onBoundsChanged?.addListener(() => appLink.windowsChanged());
api.tabs.onActivated.addListener(() => appLink.tabActivated());
// Safari's events come on time while a slowed background's timers don't: each one heard runs the link's waits that are
// due (docs/LINK-RESILIENCE.md §2 rule 5; the windows events above and a page's message below do too).
api.tabs.onUpdated.addListener(() => appLink.due());
// A window closed: what the copy kept of its own windows calls for it goes (background/handoff.ts).
api.windows?.onRemoved?.addListener((windowId) => handoff.windowClosed(windowId));
// What's loading in each window, for its overlay (background/page-loads.ts):
// a tab gone or moved, and every window again when the link comes.
api.tabs.onRemoved.addListener((tabId) => pageLoads.tabMoved(tabId));
// The background mini player's sources (background/media.ts): a tab closed, or its page left (a new document in its
// main frame), goes at once; Safari's `audible` and mute for a tab, as they change. (In memory only: no storage.)
api.tabs.onRemoved.addListener((tabId) => mediaHub.remove(tabId));
api.webNavigation?.onCommitted.addListener((details) => { if (details.frameId === 0) mediaHub.remove(details.tabId); });
// A new tab a page opened (a target=_blank link, window.open, a middle or Ctrl click): one from a Margin item's page in a
// window the app hosts said to the app, which makes it an item of its own (background/hosted.ts navigationTarget).
api.webNavigation?.onCreatedNavigationTarget?.addListener((details) => { void hostedTabs.navigationTarget(details, api.windows); });
api.tabs.onUpdated.addListener((tabId, change, tab) => {
  if ('audible' in change && tab) mediaHub.audible({ id: tabId, windowId: tab.windowId, url: tab.url, title: tab.title, audible: !!change.audible, mutedInfo: tab.mutedInfo });
  if (change.mutedInfo) mediaHub.muted(tabId, !!change.mutedInfo.muted);
});
api.tabs.onAttached.addListener((tabId, info) => pageLoads.tabMoved(tabId, info?.newWindowId ?? null));
appLink.onPageState((state) => {
  // The notices decided while the link was down, said now (background/notices.ts).
  if (state === 'linked') void linkedAgain().catch(() => {});
  if (state === 'linked') mediaHub.tellAll(); // (what plays, told again: Margin.app may have started since)
  if (state === 'linked') void Promise.resolve(api.windows?.getAll?.()).then((wins) => pageLoads.tellAll((wins ?? []).map((w) => w.id)), () => pageLoads.tellAll());
});
// Whether the app draws over a window (its `drawn`): its page in front is told at once (the
// rest read it from storage, appLink, as they're shown or start), for where Margin's keys go.
appLink.onDrawn((windowId, drawn) => {
  void api.tabs.query({ active: true, windowId }).then(([tab]) => tab && api.tabs.sendMessage(tab.id, { type: 'appDrawn', windowId, drawn }).catch(() => {}), () => {});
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

// ---- auto-archive -----------------------------------------------------------

if (api.alarms) {
  // Then the tabs unused for a while put to sleep (background/sleep.ts).
  api.alarms.onAlarm.addListener(owned(async (alarm) => {
    if (alarm.name !== ARCHIVE_ALARM) return;
    await linkStarted; // (a background the alarm started: what the link says first; both act only where it draws)
    await archiveStale();
    await sleepIdle();
  }));
  api.alarms.get(ARCHIVE_ALARM).then((alarm) => alarm || api.alarms!.create(ARCHIVE_ALARM, { periodInMinutes: 15 })); // (in this if: there)
  console.log('[margin] auto-archive via browser.alarms');
} else {
  console.log('[margin] auto-archive via tab events (no browser.alarms)');
}

// Debug hook for Web Inspector and tests: `margin.archiveNow()`;
// `margin.sleepNow(ms)`: a pass of sleeping tabs now, for tabs unused for `ms`
// (the setting's hours if left out).
globalThis.margin = { archiveNow: archiveStale, sleepNow: (ms: number | undefined) => sleepIdle(Number.isFinite(ms) ? { afterMs: ms } : {}), navigate };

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
api.commands?.onCommand.addListener(owned(async (command, tabArg) => {
  const windowId = tabArg?.windowId ?? (await Promise.resolve(api.windows?.getLastFocused?.()).catch(() => null))?.id ?? null;
  if (command === 'new-tab') engine.onboarding?.reportEvent('cmdTKey');
  if (!marginWindow(windowId)) return void console.info(`[margin] ${command} in window ${windowId}: not a window Margin.app draws: nothing`);
  if (APP_KEYS.has(command)) return void console.info(`[margin] ${command} heard while Margin.app draws the UI: left to the app`);
  if (!NAV_ACTIONS.has(command) || windowId == null) return;
  if (!hostedTabs.isHosted(windowId)) return void console.info(`[margin] ${command} in window ${windowId}: not one Margin.app hosts: nothing`);
  appLink.push(windowId, { type: 'appCommand', name: command });
}));
