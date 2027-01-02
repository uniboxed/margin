// Showing and reaching into tabs: the plain switch a ⌘T hand-off makes back to the page the person was on
// (handlers.ts newTabHandOff), the copy of Margin in each open page (the open-tab repair, ensureCurrent) and pages cut
// off from Margin (background/cut-off.ts). The copy opens no tab of its own and tracks none (DECISIONS.md 2026-12-02,
// the TS copy's retirement): Margin.app's library shows and opens its items (background/hosted.ts).
// A switch is plain: `tabs.update(active)`, and the window focused if it isn't.
// Each switch's timeline is one line in Margin.app's log (background/switch-log.ts).
import { api, isOwner } from './store.ts';
import { commandKeys } from '../shared/shortcuts.ts';
import { cutOffAction, cutOffInPage, oldOwnPageAddress } from './cut-off.ts';
import { tellNotice } from './notices.ts';
import { oldSleepPage } from '../shared/sleep.ts';
import { appLog, switchLog } from './switch-log.ts';

// When each tab was last shown (a diagnostic in tabs.onUpdated).
export const shownAt = new Map(); // tabId → when it was last activated

// New tabs being handed back (⌘T, handlers.ts newTabPage): gone again in a
// moment, so their activation is left out.
export const handingOff = new Set<any>();
// background.ts's handler of an activation (set once): a ⌘T tab that stays
// after all has its activation, left out meanwhile, told now.
let activated: ((info: { tabId: number, windowId: number }) => unknown) | null = null;
export function setActivationHook(fn: (info: { tabId: number, windowId: number }) => unknown) {
  activated = fn;
}
// A ⌘T tab that stays after all (it was used, Margin couldn't bring the page
// back: handlers.ts handOff; it went somewhere: background.ts): no longer
// handed off, and its activation, left out meanwhile, told now if it's still in front.
export function keepHandedOff(tabId: number) {
  if (!handingOff.delete(tabId)) return;
  void api.tabs.get(tabId).then((t) => t?.active && activated?.({ tabId, windowId: t.windowId }), () => {});
}

// ---- switching -----------------------------------------------------------------
const focusing = new Map(); // tabId → overlapping Margin focus requests
export const isFocusing = (tabId: number) => (focusing.get(tabId) ?? 0) > 0;
// Switches under way (focusTab until it answers): the open-tab repair gives way
// to them (giveWay). Each counts for SWITCH_HOLDS_MS at most.
const switchesAsked: Set<{ at: number }> = new Set();
const SWITCH_HOLDS_MS = 8000;
/** focusTab: a switch asked for; the function returned says it's answered. */
export function switchAsked() {
  const entry = { at: Date.now() };
  switchesAsked.add(entry);
  return () => void switchesAsked.delete(entry);
}
const switchUnderWay = () => {
  for (const entry of switchesAsked) {
    if (Date.now() - entry.at < SWITCH_HOLDS_MS) return true;
    switchesAsked.delete(entry);
  }
  return false;
};

// A Safari call held to `until`: its value, or null if it's not answered by then.
async function answerBy<T>(promise: Promise<T>, until: number): Promise<T | null> {
  let timer: Timer | undefined;
  const late = new Promise<any>((resolve) => { timer = setTimeout(() => resolve(null), Math.max(0, until - Date.now())); });
  try {
    return (await Promise.race([promise, late]) as T | null);
  } finally {
    clearTimeout(timer);
  }
}

// The plain switch: the tab to the front of its window, and the window
// focused only if it isn't already (re-focusing the window in front can move
// the keyboard out of the page in Safari). Resolves { tab } once Safari has
// carried it out; fails if it couldn't (the tab is gone). `source`: what
// asked, for the switch's line in the log (switch-log.ts); `raise: false`
// leaves the window's focus alone.
export type FocusOptions = { source?: string, raise?: boolean };
const UPDATE_ANSWER_MS = 1000;
export async function focusTab(tabId: number, { source = 'other', raise = true }: FocusOptions = {}): Promise<{ tab: any }> {
  const over = switchAsked();
  focusing.set(tabId, (focusing.get(tabId) ?? 0) + 1);
  const line = switchLog.begin(tabId, source, null);
  try {
    line.step('tabs.update');
    // Safari's answer, UPDATE_ANSWER_MS (1 s) at most: one stuck behind the tab's
    // hung process (2026-11-03) is carried out when Safari gets to it, so the
    // switch is answered as made. A tab that's gone fails at once.
    const update = Promise.resolve().then(() => api.tabs.update(tabId, { active: true }));
    const answered = await answerBy(update.then((t) => ({ tab: t })), Date.now() + UPDATE_ANSWER_MS);
    if (!answered) {
      line.step(`no answer in ${UPDATE_ANSWER_MS}`);
      void update.catch(() => {});
    } else line.step('updated');
    const tab = answered?.tab ?? null;
    const windowId = tab?.windowId ?? null;
    line.window(windowId);
    if (raise) await focusWindow(windowId, line);
    return { tab: { ...(tab ?? {}), id: tabId, active: true, windowId } };
  } catch (err) {
    line.fail(err);
    throw err;
  } finally {
    over();
    const left = (focusing.get(tabId) ?? 1) - 1;
    if (left > 0) focusing.set(tabId, left);
    else focusing.delete(tabId);
  }
}

// The window comes forward only if it isn't already (see focusTab).
async function focusWindow(windowId: number | null, line: { step(what: string): void } | null = null) {
  if (!api.windows || windowId == null) return;
  const win = await api.windows.get(windowId).catch(() => null);
  if (win && !win.focused) {
    await api.windows.update(windowId, { focused: true }).catch(() => {});
    line?.step('window focused');
  }
}

// When Margin last opened a tab or window itself (extension/engines/webkit/safari/newtab-hint.ts
// leaves those out).
let marginOpenedAt = 0;
export function markMarginOpening() {
  marginOpenedAt = Date.now();
}
const OWN_TAB_MS = 2000; // a tab created this soon after Margin opened one is Margin's
export const openedByMargin = () => Date.now() - marginOpenedAt < OWN_TAB_MS;

// ---- pages already open when Margin is installed or updated -----------------
// This run of the background: content scripts keep it from their hello, so
// a page running the current copy (it said hello, or started after this run
// did) can be told from one left by an earlier copy (injectIntoOpenTabs).
export const instanceId = globalThis.crypto?.randomUUID?.() ?? String(Math.random()).slice(2);
export const startedAt = Date.now();
// Whether Margin may run scripts on this page (asks, never prompts). Match
// patterns have no port.
// mayAccess, remembered per site until Margin's permissions change. Only a
// yes: a site granted from Safari's own controls may come with no event.
const access = new Map(); // origin pattern → Promise<boolean>
api.permissions?.onAdded?.addListener(() => access.clear());
api.permissions?.onRemoved?.addListener(() => access.clear());
async function mayAccessCached(url: string | undefined) {
  let key;
  try {
    const { protocol, hostname } = new URL(url as string); // (none: it throws, caught: no access)
    key = `${protocol}//${hostname}`;
  } catch {
    return false;
  }
  if (!access.has(key)) {
    const answer = mayAccess(url);
    access.set(key, answer);
    answer.then((ok) => { if (!ok && access.get(key) === answer) access.delete(key); });
  }
  return access.get(key);
}
export async function mayAccess(url: string | undefined) {
  let pattern;
  try {
    const { protocol, hostname } = new URL(url as string); // (none: it throws, caught: no access)
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    pattern = `${protocol}//${hostname}/*`;
  } catch {
    return false;
  }
  return (await api.permissions?.contains({ origins: [pattern] }).catch(() => false)) ?? false;
}
// Tabs where a script found no page (inPage: 'asleep'): not asked again by
// the open-tab repair (runOpenTabRepair), nor taken as cut off, until the
// tab is shown (tabShown) or a tab event says its page changed (background.ts:
// its status or address).
const noPageFound: Set<number> = new Set();
export function pageChanged(tabId: number) {
  noPageFound.delete(tabId);
}
// Runs `func` in the tab's page (Margin's content-script world). 'asleep'
// when it can't run because there's no page (WebKit: no web view; a tab
// Safari unloaded), 'unknown' when Margin has no access or no answer came
// within `ms` (a busy page), else { result }. Messages to content scripts
// aren't used for this: after Margin is reinstalled or updated, WebKit can
// stop delivering them to pages that were open (their listeners stay with
// the old copy), while executeScript keeps working. A view with no page yet
// (WebKit answers with an error in place of a result) is 'asleep' too. A tab
// found so is remembered (noPageFound). The permission is asked once per
// site (mayAccessCached): after a relaunch every probe asked it again.
// (`func` runs in the page: its arguments are `args`.)
export async function inPage<A extends any[]>(tabId: number, url: string | undefined, func: (...args: A) => unknown, args: A = [] as unknown as A, ms = 300) {
  if (!api.scripting?.executeScript || !(await mayAccessCached(url))) return 'unknown';
  let timer: Timer | undefined;
  const answer = await Promise.race([
    api.scripting.executeScript({ target: { tabId }, func, args }).then((r) => (ranAtAll(r) ? { result: r?.[0]?.result } : 'asleep'), () => 'asleep'),
    new Promise<any>((resolve) => { timer = setTimeout(() => resolve('unknown'), ms); }),
  ]);
  clearTimeout(timer);
  if (answer === 'asleep') noPageFound.add(tabId);
  return answer;
}
// Whether a script ran at all (WebKit answers a view with no page with an error in place of a result).
const ranAtAll = (rows: any) => !(Array.isArray(rows) && rows.some((row) => row?.error));

// A tab shown: what was found of its page is asked again (it loads as it's
// shown, if it had none). A tab left: one found cut off while in front is
// loaded again now that it's behind (reloadBehind). A tab closed: forgotten.
export function tabShown(tabId: number) {
  noPageFound.delete(tabId);
}
export function tabLeft(tabId: number) {
  reloadBehind(tabId);
}
export function tabClosed(tabId: number) {
  tabShown(tabId);
  reloadWhenLeft.delete(tabId);
  cutOffLoadedAt.delete(tabId);
}

// A tab brought to the front runs this copy of Margin, or gets it now. A
// tab asleep when Margin was updated (or reinstalled, as in development)
// isn't given the new copy (injectIntoOpenTabs skips sleeping tabs), and
// when it wakes it may still run the previous one, whose messages go
// nowhere and never fail in WebKit: every click in its sidebar hung (seen in
// Safari's log: nothing reached the background from that tab). A copy in
// Margin's own content-script world is this one (an earlier install's lives
// in a world of its own); without one, the scripts go in, and the new copy
// takes the page over from the stale sidebar (content/core.ts). Each tab is
// checked once per run of the background.
const checkedCurrent = new Set<any>();
const checking = new Map(); // tabId → the check in flight (one at a time)
export function ensureCurrent(tabId: number) {
  if (!checking.has(tabId)) checking.set(tabId, checkCurrent(tabId).finally(() => checking.delete(tabId)));
  return checking.get(tabId);
}
async function checkCurrent(tabId: number) {
  if (checkedCurrent.has(tabId) || !api.scripting?.executeScript) return;
  const files = api.runtime.getManifest().content_scripts?.find((c: { world?: string, js?: string[] }) => c.world !== 'MAIN')?.js;
  const tab = await api.tabs.get(tabId).catch(() => null);
  if (await repairOldOwnPage(tab)) return void checkedCurrent.add(tabId);
  if (!files?.length || !tab?.url || tab.discarded) return;
  // Its world still bound to a copy that's gone (background/cut-off.ts): no
  // copy can run there until it's loaded again.
  const cut = await repairCutOff(tab);
  if (cut === 'reloaded') checkedCurrent.add(tabId);
  if (cut || noPageFound.has(tabId)) return; // (no page yet: next time)
  const here = await inPage(tabId, tab.url, () => !!globalThis.Margin?.content, [], 1000);
  if (typeof here === 'string') return; // asleep, no access or busy: next time
  checkedCurrent.add(tabId);
  if (here.result === true) return;
  console.info(`[margin] tab ${tabId} had no current copy of Margin: added`);
  await api.scripting.executeScript({ target: { tabId }, files }).catch(() => {});
}
export const forgetCurrent = (tabId: number) => {
  checkedCurrent.delete(tabId);
  boundHere.delete(tabId);
  cutOffSuspects.delete(tabId);
};

// ---- pages cut off from Margin (background/cut-off.ts) -----------------------
// This copy's address, as a page's world bound to it says it.
const ownAddress = api.runtime.getURL('');
// Tabs whose page's world was found bound to this copy (or to another copy
// still running: background/cut-off.ts): not asked again.
const boundHere = new Set<any>();
// When each tab was last loaded again for that.
const CUT_OFF_COOLDOWN_MS = 30000;
const cutOffLoadedAt = new Map();
// Loaded again one after another, a little apart (every page open when
// Margin was reloaded can be cut off).
const CUT_OFF_GAP_MS = 150;
const quietened = new Set<any>(); // said once per tab
// Tabs that may be cut off: found so but in use (put out of sight), or
// silent when asked. A switch to one asks again first (focusTab).
const cutOffSuspects = new Set<any>();
let cutOffLoads = Promise.resolve();
async function askCutOff(tabId: number, url: string | undefined, quiet: boolean, ms: number) {
  const answer = await inPage(tabId, url, cutOffInPage, [ownAddress, quiet, Object.values(commandKeys())], ms);
  return typeof answer === 'string' ? null : answer.result ?? null;
}
// A tab whose page is cut off: loaded again ('reloaded') when nothing in it
// would be lost, else its dead Margin put out of sight ('quiet', asked again
// the next time it's checked). False when it isn't cut off (or didn't say).
// `ms`: how long the page is waited for.
// Never the tab in front (2026-11-04): two of the six tabs shown in Safari's
// proof run right after an update were loaded again in front, about 0.75 s
// after Margin showed them (ensureCurrent, 300 ms after their activation),
// one in the middle of a key run: the old page's dead sidebar, then a page
// loading in front for half a second. One in front is put out of sight at
// once, as a page in use is, and loaded again once it's behind (reloadBehind:
// its next leave, asked again then, nothing in it to lose).
// Nor a tab a switch is under way to (`forSwitch`: focusTab's, or
// isFocusing): loaded then, the load would commit in front, the switch
// carrying a page load (review of 2026-11-04: a wake of a tab after an update
// makes it a suspect, and the switch to it loaded it again 150 ms before its
// show). Put out of sight in the same one script (while it's still hidden, as
// a rule), and loaded again once it's left, as one found in front.
export async function repairCutOff(tab: any, { ms = 1000, forSwitch = false }: { ms?: number, forSwitch?: boolean } = {}): Promise<'reloaded' | 'quiet' | false> {
  if (tab?.id == null || tab.discarded || boundHere.has(tab.id) || !/^https?:/i.test(tab.url ?? '')) return false;
  const probe = await askCutOff(tab.id, tab.url, forSwitch, ms);
  const action = cutOffAction(probe);
  if (action === 'none') {
    // (Not a tab with no page: it loads with this copy's scripts.)
    if (probe || noPageFound.has(tab.id)) {
      if (probe) boundHere.add(tab.id);
      cutOffSuspects.delete(tab.id);
    } else cutOffSuspects.add(tab.id);
    // Bound to an older copy Safari keeps running beside this one: its Margin
    // stood back, and loading it again would bind it to that copy again. In
    // front, the window's overlay says only quitting Safari finishes the
    // update (background/notices.ts; the page itself said it before Margin 2).
    if (probe?.otherCopy && (forSwitch || isFocusing(tab.id) || tab.active === true)) tellNotice(tab.windowId, 'updated-while-open', { tabId: tab.id, url: tab.url });
    return false;
  }
  // In front, or about to be (a switch to it), as Margin or Safari has it now
  // (the probe can take a while).
  const showing = () => forSwitch || isFocusing(tab.id);
  const inFront = action === 'reload' && (showing() || tab.active === true || (await api.tabs.get(tab.id).then((t) => t?.active === true, () => false)));
  if (inFront) reloadWhenLeft.add(tab.id);
  if (action === 'reload' && !inFront && Date.now() - (cutOffLoadedAt.get(tab.id) ?? 0) >= CUT_OFF_COOLDOWN_MS) {
    cutOffLoadedAt.set(tab.id, Date.now());
    reloadWhenLeft.delete(tab.id);
    const load = cutOffLoads.then(async () => {
      // (A switch to it started while this waited its turn, or already landed
      // there (isFocusing ends with the switch): not now, it's in front. Loaded
      // again once it's left, as one found in front.)
      if (showing() || (await api.tabs.get(tab.id).then((t) => t?.active === true, () => false))) return null;
      // A GET of its address (a reload would send a form again); with a
      // #fragment, where that would only scroll, the browser's reload.
      const ok = await (tab.url.includes('#') ? api.tabs.reload(tab.id) : api.tabs.update(tab.id, { url: tab.url })).then(() => true, () => false);
      await new Promise<any>((resolve) => setTimeout(resolve, CUT_OFF_GAP_MS));
      return ok;
    });
    cutOffLoads = load.then(() => {});
    const loaded = await load;
    if (loaded) {
      cutOffSuspects.delete(tab.id);
      console.info(`[margin] tab ${tab.id} still had Margin from before it was reloaded: loaded again`);
      return 'reloaded';
    }
    if (loaded === null) {
      cutOffLoadedAt.delete(tab.id);
      reloadWhenLeft.add(tab.id);
    }
  }
  cutOffSuspects.add(tab.id);
  if (!forSwitch) await askCutOff(tab.id, tab.url, true, ms);
  // In front (or about to be): the window's overlay says Margin isn't
  // responding on this page and offers to reload it (background/notices.ts:
  // once a page; its Reload is handlers.ts noticeAction → reloadCutOff). A
  // page in use is reloaded only by the person; one that isn't, once it's
  // behind, by Margin (reloadBehind).
  const front = inFront || showing() || (await api.tabs.get(tab.id).then((t) => t?.active === true, () => false));
  if (front) tellNotice(tab.windowId, 'not-responding', { tabId: tab.id, url: tab.url });
  if (quietened.has(tab.id)) return 'quiet';
  quietened.add(tab.id);
  console.info(inFront || reloadWhenLeft.has(tab.id) ? `[margin] tab ${tab.id} still has Margin from before it was reloaded, and is in front: its sidebar is put away, and it's loaded again once it's behind` : `[margin] tab ${tab.id} still has Margin from before it was reloaded, and is in use: its sidebar is put away until it's loaded again`);
  return 'quiet';
}
// The person chose Reload on the window's notice that Margin isn't responding
// on a tab's page (handlers.ts noticeAction): loaded again now, in front or
// not, as repairCutOff loads one behind (a GET of its address; with a
// #fragment the browser's reload). Whether it was.
export async function reloadCutOff(tabId: number) {
  const tab = await api.tabs.get(tabId).catch(() => null);
  if (!tab || !/^https?:/i.test(tab.url ?? '')) return false;
  cutOffLoadedAt.set(tab.id, Date.now());
  reloadWhenLeft.delete(tab.id);
  // (Its url: checked above.)
  const ok = await (tab.url!.includes('#') ? api.tabs.reload(tab.id) : api.tabs.update(tab.id, { url: tab.url })).then(() => true, () => false);
  if (!ok) return false;
  cutOffSuspects.delete(tab.id);
  quietened.delete(tab.id);
  console.info(`[margin] tab ${tab.id} loaded again from the notice that Margin wasn't responding there`);
  return true;
}
// Cut off and in front when found (repairCutOff): loaded again once left.
const reloadWhenLeft: Set<number> = new Set();
// How long after the tab was left (another tab's activation in its window)
// its load behind waits, at least: the switch away has landed, and no switch
// is under way (giveWay) when it goes.
const RELOAD_BEHIND_MS = 300;
function reloadBehind(tabId: number) {
  if (!reloadWhenLeft.delete(tabId)) return;
  setTimeout(async () => {
    if (!isOwner()) return;
    await giveWay();
    const tab = await api.tabs.get(tabId).catch(() => null);
    if (!tab || tab.discarded) return;
    // In front again meanwhile: next time it's left.
    if (tab.active || isFocusing(tabId)) return void reloadWhenLeft.add(tabId);
    await repairCutOff(tab);
  }, RELOAD_BEHIND_MS);
}
// A tab showing Margin's new-tab page from a copy that's gone (background/
// cut-off.ts oldOwnPageAddress): sent to this copy's. Whether it was. Also a
// tab an earlier build left on Margin's sleep page (leftOnSleepPage).
async function repairOldOwnPage(tab: BrowserTab | null | undefined) {
  if (await leftOnSleepPage(tab)) return true;
  const to = oldOwnPageAddress(tab?.url, ownAddress);
  if (tab?.id == null || !to || Date.now() - (cutOffLoadedAt.get(tab.id) ?? 0) < CUT_OFF_COOLDOWN_MS) return false;
  cutOffLoadedAt.set(tab.id, Date.now());
  const ok = await api.tabs.update(tab.id, { url: to }).then(() => true, () => false);
  if (ok) console.info(`[margin] tab ${tab.id} still had the new-tab page of Margin from before it was reloaded: loaded again`);
  return ok;
}
// A tab on Margin's sleep page, where builds before Margin 2 Phase 2 step 1 put sleeping tabs
// (shared/sleep.ts oldSleepPage). That page is gone (Phase 3), so its address
// opens nothing: found as Margin starts after the update (the open-tab
// repair) or as the tab comes to the front, it's handled once: loaded at its
// page's address, in front or not (the copy keeps no tab of its own to put it
// to sleep as: the TS copy's retirement, step f). One whose sleep page names no
// web address is left as it is. Whether it was handled.
async function leftOnSleepPage(tab: BrowserTab | null | undefined) {
  const page = oldSleepPage(tab?.url);
  if (tab?.id == null || !page?.url || Date.now() - (cutOffLoadedAt.get(tab.id) ?? 0) < CUT_OFF_COOLDOWN_MS) return false;
  cutOffLoadedAt.set(tab.id, Date.now());
  const ok = await Promise.resolve(api.tabs.update(tab.id, { url: page.url })).then(() => true, () => false);
  if (ok) console.info(`[margin] tab ${tab.id} was on the sleep page of an earlier Margin: loaded at its address`);
  return ok;
}

// Pages already open when Margin is installed, updated, or Safari starts a
// fresh session. WebKit normally adds the content scripts itself, but may do
// so seconds late on a cold launch. Repair immediately from the background,
// then retry pages that were busy or whose permission was not ready yet.
// Sleeping tabs are deliberately skipped; ensureCurrent repairs one when it
// is first shown.
// A tab found with no page (noPageFound: Safari unloaded it, and every tab
// after a relaunch) isn't asked again, by this pass or the next, until it's
// shown or its page changes: once it loads it runs this copy anyway. (Each
// was asked twice per pass, over four passes: about 450 failing scripts in
// the first five minutes after a relaunch in real Safari, 2026-11-03.)
// A few tabs at a time, the one in front of each window first, and none
// while a switch is under way (switchUnderWay: asked for, or in focusTab):
// all at once, the repair's scripts queued ahead of the switch's own calls
// in Safari, and after that relaunch five clicks in a row never started a
// switch (each one's request reached focusTab with under 1 s of its page's
// 7 s left: 'expired', stuck 'before').
const REPAIR_RETRY_MS = [350, 1200, 3000];
const REPAIR_AT_ONCE = 2;
const GIVE_WAY_POLL_MS = 50;
let repairOpenTabs: Promise<void> | null = null;
type IncludeWindow = (windowId: number) => boolean;
export function injectIntoOpenTabs({ retry = true, includeWindow }: { retry?: boolean, includeWindow?: IncludeWindow } = {}) {
  if (!repairOpenTabs) {
    repairOpenTabs = runOpenTabRepair(retry, includeWindow).finally(() => { repairOpenTabs = null; });
  }
  return repairOpenTabs;
}
async function giveWay() {
  const until = Date.now() + SWITCH_HOLDS_MS;
  while (switchUnderWay() && Date.now() < until) await new Promise<any>((resolve) => setTimeout(resolve, GIVE_WAY_POLL_MS));
}

async function runOpenTabRepair(retry: boolean, includeWindow?: IncludeWindow) {
  // The sidebar's entry, whatever the build named its file.
  const files = api.runtime.getManifest().content_scripts?.find((c: { world?: string, js?: string[] }) => c.world !== 'MAIN')?.js;
  if (!files?.length || !api.scripting?.executeScript) return;
  const delays = [0, ...(retry ? REPAIR_RETRY_MS : [])];
  const done = (tab: any) => tab.discarded || checkedCurrent.has(tab.id) || !/^https?:/i.test(tab.url ?? '');
  for (const [pass, delay] of delays.entries()) {
    if (delay) await new Promise<any>((resolve) => setTimeout(resolve, delay));
    const passStart = Date.now();
    let gaveWay = 0;
    const yielded = async () => {
      const from = Date.now();
      await giveWay();
      gaveWay += Date.now() - from;
    };
    await yielded();
    const all = await api.tabs.query({}).catch((): BrowserTab[] => []);
    const tabs = includeWindow ? all.filter((tab) => includeWindow(tab.windowId)) : all;
    const left = tabs.filter((tab) => !checkedCurrent.has(tab.id) && !noPageFound.has(tab.id)).sort((a, b) => Number(!!b.active) - Number(!!a.active));
    // The tabs this pass asked, and found with no page (its line in Margin.app's log).
    const counts = { asked: 0, noPage: 0 };
    const one = async (tab: any) => {
      if (await repairOldOwnPage(tab)) return void checkedCurrent.add(tab.id);
      if (done(tab) || noPageFound.has(tab.id) || checking.has(tab.id)) return;
      counts.asked++;
      const cut = await repairCutOff(tab);
      if (noPageFound.has(tab.id)) counts.noPage++;
      if (cut === 'reloaded') checkedCurrent.add(tab.id);
      if (cut || noPageFound.has(tab.id)) return; // (no page: no second question)
      const current = await inPage(tab.id, tab.url, (id, since) => {
        const content = globalThis.Margin?.content;
        return !!content && (content.instanceId === id || content.startedAt >= since);
      }, [instanceId, startedAt], 1000);
      if (current?.result === true) {
        checkedCurrent.add(tab.id);
        return;
      }
      if (typeof current === 'string') return; // asleep, no access or busy: a retry or activation gets it
      const injected = await api.scripting.executeScript({ target: { tabId: tab.id }, files }).then(() => true, () => false);
      if (injected) checkedCurrent.add(tab.id);
    };
    await Promise.all(Array.from({ length: REPAIR_AT_ONCE }, async () => {
      for (let tab = left.shift(); tab; tab = left.shift()) {
        await yielded();
        if (!includeWindow || includeWindow(tab.windowId)) await one(tab);
      }
    }));
    appLog(`the open-tab repair, pass ${pass}: ${tabs.length} tabs, ${counts.asked} asked, ${counts.noPage} with no page, ${Date.now() - passStart} ms (${gaveWay} ms giving way to switches)`);
    // (A tab with no page keeps the passes going: it may load meanwhile, the
    // tab in front at a relaunch most of all, and is then asked again.)
    if (tabs.every(done)) return;
  }
}
