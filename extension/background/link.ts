// The extension's end of the link to Margin.app (docs/PROTOCOL.md; the app's
// end is app/platforms/macos/shell/ExtensionLink.swift). While it's up, the app draws all of
// Margin's UI around this copy's windows (pages never draw any), and says
// which windows it draws over (`drawn`).
// Safari's copies, and Chrome's and Edge's on the Mac and Windows (shared/capabilities.ts linksApp), in the copy that owns its profile's state.
//
// Getting linked (the app can't open anything into the extension, and the
// extension can reach only the app's extension handler):
//  1. a lasting native port (runtime.connectNative), used at least every
//     PING_MS: Phase 0 found it keeps Safari's background page alive, which a
//     WebSocket alone doesn't (unloaded after about 30 s). What the app
//     dispatches into the extension (SFSafariApplication.dispatchMessage)
//     comes on it: { name, userInfo: { e: <JSON> } }.
//  2. wantLink { nonce } (sendNativeMessage: the handler says whether the app
//     is open and passes the nonce on). Safari may never answer it when
//     several profiles' copies ask at once (REPLY_WAIT_MS), so nothing waits
//     on that answer for long;
//  3. the app's `link` with that nonce: port, token, key (others' nonces, and
//     ones Safari replays, are left). Every copy hears every dispatch;
//  4. ws://127.0.0.1:<port>/?t=<token>; the app's first message is
//     welcome { key }: anything else closes the socket. Then hello, the
//     snapshot, the theme in pieces, the keys and data.hello.
// The link (port, token, key) is kept in storage.session: a background
// starting again tries it first. `appUp` (the app started) asks again at once.
//
// While linked: storage changes go as deltas (site icons as a diff), the
// window list when it changes (looked at every WINDOWS_MS, and on events),
// requests from the app run the background's handlers (`route`, with
// `windowId` standing in for the page's sender.tab.windowId) and are
// answered, ticks are answered, and nothing heard for DEAD_MS drops the link.
// A request is acked as it's read and runs once per id, a cancelled one never
// runs or stops at its next check, the newest show for a window wins, and
// after a pause the queue is read before any request starts; the waits while
// linking are advanced by the extension events Safari still sends on time
// (docs/LINK-RESILIENCE.md, docs/PROTOCOL.md "Requests").
// A drop is tried again with the kept link (RECONNECT_MS), then asked for
// again, less and less often (ASK_MS), and on every page starting (poke).
// Asked for while a try is under way (appUp, a page, the person), it's asked
// again once that try ends unlinked; a try under way STUCK_MS is left; and
// each ping checks an unlinked copy has a try under way or one to come.
//
// What pages see (storage.local appLink, shared/app-link.ts): 'linked', then
// on a drop 'reconnecting' for GONE_MS (the app keeps the last picture,
// dimmed, saying it's reconnecting), and only then 'off' (no Margin then),
// with `why: 'no-link'` while Margin.app is running but sends no link
// (NO_LINK_ASK_MS). The app saying goodbye (it quit) is 'off' at once. Whether
// the app draws each window is kept there too (pages new and old read it), and
// the window's page in front is told at once (`appDrawn`).
//
// The background must be a page here: in a worker WebKit's `new WebSocket`
// never returns and hangs the background until Safari restarts
// (feat/native-panel, DECISIONS.md 2026-10-30). So no socket is made unless
// the background is a document (canSocket); and as there, a socket being
// opened is noted first (storage.local appLinkOpening) and the note removed
// once its handlers are on: a background that finds the note left (it never
// got past a constructor, or Safari quit just then) makes no socket for the
// rest of that Safari session; found again in a later session, for OFF_MS
// (24 h). Never longer, and the new-tab page's Try again ends it at once
// (every build is version 0.1.0, so the old "until another version" was
// never). Each time it turns sockets off it says so in Margin.app's log, and
// in the next hello.
//
// Margin.app's log gets the link's notes (note): the background starting
// (with the kept link and how the one before ended), each try of the kept
// link and how it went, the native port going and coming back, a check
// that ran late (the background paused), and why each drop or close. Notes
// made while the native port is down are kept (HELD_NOTES) and sent once
// it's back, each with the time it was made.
//
// Data (docs/DATA.md "Messages"): data.hello with the queue of changes made while
// unlinked; data.need → data.snapshot from the converter; the app's
// data.snapshot becomes the cache; data.changes both ways; data.ack keeps
// how far the app has stored (`acked`, with the copy's profile id, in
// storage.local `dataMeta:link`, which pages ignore).
import { browserName, linksApp, capabilities } from '../shared/capabilities.ts';
import { APP_LINK_KEY } from '../shared/app-link.ts';
import { navigationFor } from '../shared/shortcuts.ts';
import { appKeyBindings } from '../shared/app-keys.ts';
import { DATA_FORMAT, isName } from '../shared/data-merge.ts';
import { switchLog } from './switch-log.ts';

const APP = 'com.unibox.margin';
const VERSION = 2;
export const PING_MS = 20_000; // the native port, used at least this often (Spike 3)
export const DEAD_MS = 40_000; // no tick for this long: the link is gone (docs/PROTOCOL.md Liveness; 40 s, not 12, since 2026-11-07: Safari slows a background page while it isn't in front)
const CHECK_MS = 2000;
const LINK_WAIT_MS = 2000; // the app's `link` after wantLink
const OPEN_WAIT_MS = 2000; // a socket opening, and the app's welcome
const KEPT_WAIT_MS = 400; // the kept link, at a start
export const RECONNECT_MS = [250, 500, 1000, 2000, 4000];
export const ASK_MS = [5000, 60_000]; // asked again after this long, doubling up to the second
export const GONE_MS = 6000; // a drop not mended in this long: 'off'
export const LAUNCH_ASK_MS = 500; // the app being started on demand: asked again this often…
export const LAUNCH_ASKS = 20; // …this many times (10 s), then as any other time
// Margin.app running but sending no link (the handler said appOpen, nothing came): asked
// again after NO_LINK_ASK_MS, at most NO_LINK_ASKS times in a row, then less and less often
// as any other time. An app replaced under itself by an update quits once it notices
// (app/platforms/macos/shell/BundleWatch.swift), and the handler starts the new one at the next ask.
export const NO_LINK_ASK_MS = 5000;
export const NO_LINK_ASKS = 3;
// Safari refusing the native message itself because another copy of Margin's extension handler (the same
// identifier, another build of Margin) is in use: "Invalid call to runtime.sendNativeMessage(). Other version in
// use" (2026-11-17 real-apps: an installed Margin beside the build under test; a profile's copy refused at 5 s,
// 10 s and 20 s as it doubled, linked 10 s after the other handler went idle, or never). Asked again this often,
// this many times in a row (the other handler goes idle ~5 s after its last use), then as any other time.
export const BUSY_ASK_MS = 1000;
export const BUSY_ASKS = 20;
export const handlerBusy = (error: unknown) => /other version in use/i.test(String(error ?? ''));
// The extension handler's answer to wantLink, waited for this long at most. Safari 27.2 answers
// only one of several native messages its profiles' copies send at once (2026-11-06: five copies
// starting together, one answered, the other four promises never settled), so the link is taken
// whenever it comes, answered or not: the app's dispatch reaches every copy.
export const REPLY_WAIT_MS = 3000;
// A try of the link under way this long is taken to be stuck (a promise Safari never settles):
// left, and the link asked for again. Checked at each ping and whenever something asks.
export const STUCK_MS = 45_000;
const DELTA_MS = 16;
export const WINDOWS_MS = 1000;
const LAYOUT_WRITE_MS = 120;
export const CHUNK_BYTES = 512 * 1024;
export const SESSION_KEY = 'appLinkKept';
export const LINK_META = 'dataMeta:link'; // { profile, acked, rev? }
const OPENING_KEY = 'appLinkOpening';
// A lasting off: { at, until, count, why }, only until `until` (an old { v } is removed).
const OFF_KEY = 'appLinkOff';
// Sockets off for this Safari session: { at, why } (storage.session).
const SESSION_OFF_KEY = 'appLinkSessionOff';
// How many Safari sessions found the opening note left, and when last: { count, at } (storage.local;
// cleared once a link opens, or by Try again).
const HUNG_KEY = 'appLinkHung';
export const OFF_MS = 24 * 3600_000;
// How the last link here ended, for the next background's start note: { what: 'linked' | 'dropped' |
// 'stopped', why, at } (storage.session).
const LAST_KEY = 'appLinkLast';
export const HELD_NOTES = 20; // notes kept while the native port is down
const PORT_NOTE_MS = 60_000; // the native port going and coming back: noted at most this often
const FAST_CLOSE_MS = 100; // a kept link closed this soon: refused (nothing listens there now)
// The stored values the app's UI draws from (as pages read them, before
// shared/stored.ts fromStorage). Not the theme package (sent as `theme`), the
// data set's times, this link's own key, page zoom or user themes.
export const STATE_KEYS = ['openTabs', 'spaces', 'pins', 'favorites', 'airTraffic', 'splits', 'folders', 'archive', 'settings', 'favicons', 'owner'];
// What the app's UI may ask (ui/actions.ts, shared/search.ts rows,
// app/platforms/macos/shell/Shell.swift's keys), and nothing else.
export const APP_REQUESTS = new Set([
  'activateTab', 'closeTab', 'newTab', 'pinTab', 'unpin', 'moveTabToSpace', 'moveTab', 'openPin', 'movePin',
  'resetPin', 'renamePin', 'renameTab', 'nestFolder',
  'addFavorite', 'removeFavorite', 'openFavorite', 'resetFavorite', 'renameFavorite', 'moveFavorite',
  'addAirTrafficRule', 'removeAirTrafficRule', 'toggleAirTrafficRule', 'routeUrl',
  'createSplit', 'addToSplit', 'openSplit', 'breakOutSplit', 'removeFromSplit', 'closeSplitPane', 'swapSplit', 'resizeSplit', 'toggleSplitAxis', 'arrangeSplit',
  'duplicateTab', 'muteTab', 'unloadTab', 'restoreLastArchive',
  'setFolderOpen', 'createFolder', 'renameFolder', 'deleteFolder', 'moveFolder', 'setSpace', 'createSpace',
  'renameSpace', 'setSpaceTheme', 'deleteSpace', 'clearToday', 'goBack', 'goForward', 'reload', 'restoreArchive', 'openLauncher',
  'newWindow', 'search', 'toggleFullscreen', 'updateSettings', 'updateThemeSettings', 'navigate', 'sidebarScroll',
  'setSidebarScroll', 'wakeSleeping', 'windowState', 'openHere', 'cancelNewTab',
  // A button of one of Margin's notices the overlay put up (background/notices.ts).
  'noticeAction',
  // Margin.app's host (app/platforms/macos/shell/HostedSession.swift): a window it made closed, a window's state
  // without taking focus.
  'closeWindow', 'setWindowState', 'hostFocusWindow',
  // …and its relay after a drag asking how Safari lays a window's shown page out (background/handlers.ts).
  'hostPageLayout',
  // Margin.app's index of the person's imported themes (app/platforms/macos/shell/ShellThemes.swift).
  'userThemes',
  // Margin.app hosting this profile's window in its page area (background/hosted.ts): an item's tab shown, closed, muted, navigated, promoted from Peek.
  'hostShow', 'hostClose', 'hostMayClose', 'hostPicture', 'hostMute', 'hostNavigate', 'hostPromotePeek', 'hostAdoptTab',
  // The preview card (background/peek.ts, hosted.ts): the app's answer to a page's click, the card's page closed.
  'peekAnswer', 'hostCardClose',
  // The mini player's buttons for an item's page (M2.4, background/hosted.ts media).
  'hostMedia',
  // Margin.app's import of this profile's stored set, asked once (shared/data-set.ts importSetFrom, read only).
  'importSet',
  // Margin's own page-feature settings, kept where this copy's pages read them (margin-core session/page_settings.rs).
  'pageSettings',
]);
// The requests that call windows.update or windows.remove for one window: each carries `notAfter`
// from the app, and only one runs per window at a time (background/handoff.ts).
export const WINDOW_CALLS = new Set(['setWindowState', 'closeWindow', 'hostFocusWindow']);

// A windows call that mustn't run, and its answer: past its `notAfter` (milliseconds since 1970, the
// app's clock and this copy's being the same), `{ refused: 'late', pastMs }`; another windows call for
// that window still pending, `{ busy: true }`; else null (run it). A request with no `notAfter`
// (today's switch) is never late. Only the arrival is checked: a call made can't be taken back.
export function windowCallRefusal(message: { windowId?: number, notAfter?: number }, pending: { has(id: number): boolean }, at: number = Date.now()) {
  const { windowId, notAfter } = message ?? {};
  if (typeof notAfter === 'number' && Number.isFinite(notAfter) && at > notAfter) return { refused: 'late', pastMs: Math.round(at - notAfter) };
  if (Number.isInteger(windowId) && pending.has((windowId as number))) return { busy: true };
  return null;
}

// A time as Margin.app's log shows its own (local, to the millisecond), for lines sent there.
const clock = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};
const random = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${String(Math.random()).slice(2)}`;
const PROFILE = /^[A-Za-z0-9_.:-]{1,64}$/;
// The app's requests this copy remembers per epoch (running or answered), for a repeated id (docs/LINK-RESILIENCE.md §1
// rule 11), and the largest reply kept to be sent again (a picture's isn't: answered that it's no longer kept).
export const SEEN_REQUESTS = 64;
const KEPT_REPLY = 64 * 1024;
// A timed wait that judges (gives up on something) and ran later than this many times what it asked for ran through a
// pause: it judges nothing (§2 rule 6). The same evidence as a link check that ran late. And over this much besides: a
// timer's own lateness (Windows' 15.6 ms ticks) is never a pause.
const LATE = 1.5;
const TIMER_SLACK_MS = 50;
// The window a `hostShow` is for (its payload's, else the req's): the newest show for a window wins (§1 rule 13).
const showWindow = (m: Said) => {
  if (m?.type !== 'hostShow') return null;
  const w = m.payload?.windowId ?? m.windowId;
  return Number.isInteger(w) ? (w as number) : null;
};

/** The app's keys from the settings (`keys`: docs/PROTOCOL.md): each command's combinations. */
export function keyBindings(settings: any, commandKeys = {}) {
  const nav = navigationFor(settings);
  const out: Record<string, string[]> = {};
  const add = (command: string, combo: string | undefined) => { if (combo && !(out[command] ??= []).includes(combo)) out[command].push(combo); };
  const names: Record<string, string> = { nextTab: 'next-tab', prevTab: 'prev-tab', nextSpace: 'next-space', prevSpace: 'prev-space' };
  for (const [name, command] of Object.entries(names)) {
    add(command, nav[name]);
    add(command, (commandKeys as Record<string, string | undefined>)[name]); // Safari's manifest commands' keys (⌃⌘ + arrows) too, as pages take them
  }
  add('palette', 'Meta+KeyT');
  add('toggle-sidebar', settings?.sidebarShortcut ?? 'Alt+KeyS');
  // Margin.app's own keys (Settings' appKeys): every one named, [] when off, so the app never falls back to its default.
  Object.assign(out, appKeyBindings(settings));
  return out;
}

/** UTF-8 bytes of a theme package, cut into `theme` pieces (docs/PROTOCOL.md Chunks). */
export async function themePieces(pkg: any, sha256: (bytes: Uint8Array) => Promise<string>, chunkBytes = CHUNK_BYTES) {
  const whole = new TextEncoder().encode(JSON.stringify(pkg));
  const transfer = await sha256(whole);
  const parts = Math.max(1, Math.ceil(whole.length / chunkBytes));
  const out: { k: string; id: any; transfer: string; part: number; parts: number; size: number; data: string; }[] = [];
  for (let part = 0; part < parts; part++) {
    const piece = whole.subarray(part * chunkBytes, (part + 1) * chunkBytes);
    let bin = '';
    for (let i = 0; i < piece.length; i += 0x8000) bin += String.fromCharCode.apply(null, (piece.subarray(i, i + 0x8000) as any));
    out.push({ k: 'theme', id: pkg.id, transfer, part, parts, size: whole.length, data: btoa(bin) });
  }
  return out;
}
const webSha256 = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', (bytes as any)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// A message as it came (JSON from Margin.app, or a page's): an object whose fields each use checks.
export type Said = Record<string, any>;
// Where Margin.app listens, as it said (its port), and the link's secret and key.
type KeptLink = { port: number, token: string, key: string, pid?: number };

export function createLink({
  api,
  isOwner,
  copy,
  instanceId = null,
  WebSocket: Socket = globalThis.WebSocket,
  enabled = () => linksApp() && typeof api.runtime?.connectNative === 'function' && typeof Socket === 'function',
  // (A worker's WebSocket hangs WebKit's background, Transport step 9; Chrome's service worker has none of that.)
  canSocket = () => !!capabilities?.socketInWorker || (typeof globalThis.document === 'object' && typeof ((globalThis as any)).WorkerGlobalScope === 'undefined'),
  // The socket guard (Transport step 9): WebKit's alone.
  socketGuard = !!capabilities?.socketGuard,
  data = null,
  theme = async () => null,
  commandKeys = () => ({}),
  log = (...args) => console.info('[margin] link:', ...args),
  sha256 = webSha256,
  // A monotonic clock (ms) for how long the app's been quiet and whether a check ran late.
  now = () => performance.now(),
  timing = {},
}: {
  api: MarginBrowserApi,
  isOwner: () => boolean,
  copy: () => { origin: string, since: number },
  instanceId?: string | null,
  WebSocket?: any,
  enabled?: () => boolean,
  canSocket?: () => boolean,
  socketGuard?: boolean,
  data?: { pendingQueue: (since: number) => Promise<any[]>, snapshot: () => Promise<any>, adopt: (set: any, options?: { changes?: any[], omitted?: any[] }) => Promise<unknown>, take: (changes: any[]) => Promise<unknown>, onChanges: (cb: (changes: any[]) => void) => unknown } | null,
  theme?: () => Promise<any>,
  commandKeys?: () => Record<string, string>,
  log?: (...args: any[]) => void,
  sha256?: (bytes: Uint8Array) => Promise<string>,
  now?: () => number,
  timing?: Partial<{ ping: number, dead: number, check: number, linkWait: number, openWait: number, keptWait: number, reconnect: number[], ask: number[], gone: number, windows: number, layoutWrite: number, launchAsk: number, launchAsks: number, noLinkAsk: number, noLinkAsks: number, busyAsk: number, busyAsks: number, offFor: number, replyWait: number, stuck: number }>,
}) {
  const T = {
    ping: PING_MS, dead: DEAD_MS, check: CHECK_MS, linkWait: LINK_WAIT_MS, openWait: OPEN_WAIT_MS, keptWait: KEPT_WAIT_MS,
    reconnect: RECONNECT_MS, ask: ASK_MS, gone: GONE_MS, windows: WINDOWS_MS, layoutWrite: LAYOUT_WRITE_MS, launchAsk: LAUNCH_ASK_MS, launchAsks: LAUNCH_ASKS,
    noLinkAsk: NO_LINK_ASK_MS, noLinkAsks: NO_LINK_ASKS, busyAsk: BUSY_ASK_MS, busyAsks: BUSY_ASKS, offFor: OFF_MS, replyWait: REPLY_WAIT_MS, stuck: STUCK_MS, ...timing,
  };
  // What the link does, in the background's console and, through the lasting
  // native port, in Margin.app's own log (the extension handler writes it to
  // the system log: subsystem com.unibox.margin, category extension), so a link
  // that fails can be read in one place. The same line again within a minute
  // of being sent isn't sent again. With no port (not yet, or it went), the
  // newest HELD_NOTES are kept and sent once it's back, each with its time.
  // Never a page's address or title.
  const sentLines: Map<string, number> = new Map();
  let held: { line: string, at: number }[] = [];
  let heldLost = 0;
  const post = (line: string) => {
    const p = port;
    if (!p) return false;
    try {
      p.postMessage({ type: 'log', line: line.slice(0, 300) });
      return true;
    } catch {
      if (port === p) port = null; // gone: the next ping makes another
      return false;
    }
  };
  const sent = (line: string) => {
    sentLines.set(line, Date.now());
    if (sentLines.size > 50) sentLines.delete(sentLines.keys().next().value!); // (it has some)
  };
  function flushHeld() {
    if (heldLost && post(`(${heldLost} earlier notes lost while the native port was down)`)) heldLost = 0;
    while (held.length && !heldLost) {
      const { line, at } = held[0];
      if (!post(`(at ${clock(at)}) ${line}`)) return;
      held.shift();
      sent(line);
    }
  }
  const note = (...args: any[]) => {
    log(...args);
    const line = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ').slice(0, 300);
    if ((sentLines.get(line) ?? -Infinity) > Date.now() - 60_000) return;
    if (held.length && port) flushHeld();
    if (!held.length && post(line)) return sent(line);
    if (held.some((h) => h.line === line)) return;
    held.push({ line, at: Date.now() });
    if (held.length > HELD_NOTES) {
      held.shift();
      heldLost++;
    }
  };
  let route: (message: any, sender: any) => Promise<any> = async () => ({ ok: false, error: 'not started' });
  let on = false;
  // (The browser's native port and the socket: Margin has no types for the extension APIs.)
  type NativePort = { postMessage(message: any): void, disconnect(): void, onMessage?: any, onDisconnect?: any };
  let port: NativePort | null = null;
  let ws: WebSocket | null = null;
  let epoch: string | null = null;
  let seq = 0;
  let nonce: string | null = null;
  let linkWaiter: ((info: { port: number, token: string, key: string } | null) => void) | null = null;
  let busy: Promise<any> | null = null;
  // When the try under way (busy) started, and whether something asked for the link while it was
  // under way (the app saying it's up, a page starting, the person): asked again once it ends.
  let busySince = 0;
  let askAgain = false;
  let askMs = 0;
  let askTimer: Wait | null = null;
  let lastHeard = 0;
  // When a late check (a pause) last probed the app: its quiet is counted from then at the earliest.
  let resumedAt = -Infinity;
  // How the last link here ended (LAST_KEY), written in order.
  let lastWrite = Promise.resolve();
  const setLast = (what: string, why: string) => {
    const value = { what, why: String(why).slice(0, 120), at: Date.now() };
    lastWrite = lastWrite.then(() => session()?.set({ [LAST_KEY]: value })).catch(() => {});
  };
  let timers: Timer[] = [];
  let pingTimer: Timer | null = null;
  let pending: Record<string, { newValue?: any }> | null = null;
  let pendingTimer: Timer | null = null;
  let sentIcons: Map<string, string> | null = null;
  let lastWindows = '';
  let lastKeys = '';
  let lastTheme = '';
  let snapshotting: Promise<void> | null = null;
  let appUp = false;
  // The socket guard, once read: { off: false } or { off: true, at, why, until (null: this Safari session) }.
  let guard: { off: boolean, at?: number, why?: string, until?: number | null } | null = null;
  // The guard's sightings (HUNG_KEY), said in the next hello and cleared once a link opens.
  let hung: { count: number, at: number } | null = null;
  let toldWorker = false;
  // What pages see (storage.local appLink).
  // (`why`, `offAt`, `offUntil`: while off, why.)
  // (`ownKeys`: the app's welcome said it holds Margin's keys itself in the windows it draws: shared/app-link.ts appHoldsKeys.)
  // (`hosts`: the app hosts this copy's windows (it asked for a hosted window or showed an item in one: `hosting`), so
  // the app and margin-core own the items, their sleep and their archive, never the copy's own passes (background/
  // archive.ts, sleep.ts). Kept while reconnecting and across a background's start; gone when off.)
  let pageState: { state: string, epoch: any, at: number, drawn: Record<number, boolean>, ownKeys?: boolean, hosts?: boolean, why?: string, offAt?: number, offUntil?: number } = { state: 'off', epoch: null, at: 0, drawn: {} };
  let goneTimer: Timer | null = null;
  let layoutTimer: Timer | null = null;
  let stateWrite = Promise.resolve();
  let profile: string | null = null;
  // Whether `profile` is Safari's own id for this profile (`s-…`: from the handler's answer, now or
  // kept from one before), so hello needn't wait for an answer to say it.
  let profileSure = false;
  // The browser's process, as Chrome's and Edge's relay says (none from Safari's handler).
  let browserPid: number | null = null;
  let acked = 0;
  // The app's set's revision this copy's cache matches (docs/DATA.md "Revisions"): a
  // string, compared only for being the same; null when it has none.
  let rev: string | null = null;
  let dataQueue: Promise<unknown> = Promise.resolve();
  const inOrder = (fn: () => Promise<unknown> | undefined) => { dataQueue = dataQueue.then(fn).catch((err) => note('the app\'s data not taken:', err?.message ?? err)); };
  const local = () => api.storage.local;
  const session = () => api.storage?.session;
  const listeners = new Set<any>();

  const sendText = (text: string) => {
    if (ws?.readyState !== 1) return false;
    try {
      ws.send(text);
      return true;
    } catch {
      return false;
    }
  };
  const send = (message: any) => sendText(JSON.stringify(message));

  // ---- the link's own waits (docs/LINK-RESILIENCE.md §2 rules 5–7) ------------------------------------------
  // Each timed wait (the ask's pacing and the reconnect's, the extension handler's answer, the app's `link`, the
  // welcome) is due at a time. Its timer runs it, and so does any extension event this background hears (`due()`:
  // windows and tabs events, a page's message, the native port's), whichever comes first: Safari's events come on time
  // while a slowed background's timers and socket don't. One that judges (gives up on what it waited for) and ran late,
  // its time gone over LATE × what it asked for (a pause), judges nothing: it's armed again for its whole time from now,
  // so whatever came during the pause is seen first; only one that ran on time with nothing come gives up. A try in
  // which that happened isn't counted in the ask's doubling (`lateInTry`): its next one is paced from when it could act.
  type Wait = { ms: number, since: number, judges: string | null, fire: () => void, timer: Timer | null };
  const waits = new Set<Wait>();
  let lateInTry = false;
  // `judges`: what it waits for (for the log), or null for a wait that only paces.
  function after(ms: number, fire: () => void, judges: string | null = null): Wait {
    const w: Wait = { ms, since: 0, judges, fire, timer: null };
    waits.add(w);
    arm(w);
    return w;
  }
  function arm(w: Wait) {
    clearTimeout(w.timer);
    w.since = now();
    w.timer = setTimeout(() => runWait(w), w.ms);
  }
  function runWait(w: Wait) {
    if (!waits.has(w)) return;
    const gone = now() - w.since;
    if (gone < w.ms) {
      // (A timer a moment early, by its clock's rounding: the rest.)
      clearTimeout(w.timer);
      w.timer = setTimeout(() => runWait(w), w.ms - gone);
      return;
    }
    if (w.judges && gone > Math.max(LATE * w.ms, w.ms + TIMER_SLACK_MS)) {
      lateInTry = true;
      note(`${w.judges}: its ${w.ms} ms wait ran late (${Math.round(gone)} ms): nothing judged, waited again from now`);
      arm(w);
      return;
    }
    stopWait(w);
    w.fire();
  }
  function stopWait(w: Wait | null) {
    if (!w) return;
    waits.delete(w);
    clearTimeout(w.timer);
    w.timer = null;
  }
  // An extension event heard: every wait past its time run, once what the event itself settles has been taken (a
  // microtask later: a `link` that came on the native port ends its wait first).
  let dueSoon = false;
  function due() {
    if (dueSoon || !waits.size) return;
    dueSoon = true;
    queueMicrotask(() => {
      dueSoon = false;
      for (const w of [...waits]) if (now() - w.since >= w.ms) runWait(w);
    });
  }
  // What `promise` gives within `ms`, else null (it's left: Safari may never settle it). `what`: what it waits for.
  const within = <T>(promise: Promise<T>, ms: number, what: string): Promise<T | null> => new Promise<T | null>((resolve) => {
    const w = after(ms, () => resolve(null), what);
    promise.then((value) => { stopWait(w); resolve(value); }, () => { stopWait(w); resolve(null); });
  });

  // ---- what pages see -------------------------------------------------------
  // A new state is written at once; what the app draws a moment later (several at once in one write).
  // A new epoch's hello, or off: what the app said of each window (whether it draws it) is another
  // epoch's, and goes; a new link says it again.
  function setPageState(state: string) {
    if (state === pageState.state && pageState.epoch === epoch) return;
    const changed = state !== pageState.state;
    const fresh = state === 'off' || (state === 'linked' && epoch !== pageState.epoch);
    pageState = { ...pageState, state, epoch, at: Date.now(), ...(fresh ? { drawn: {} } : {}) };
    if (state === 'off') {
      delete pageState.ownKeys;
      delete pageState.hosts;
    }
    if (state !== 'off') {
      delete pageState.why;
      delete pageState.offAt;
      delete pageState.offUntil;
    }
    if (changed) for (const cb of [...listeners]) cb(state);
    writePageState(0);
  }
  function writePageState(ms: number) {
    if (!isOwner()) return;
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(() => {
      layoutTimer = null;
      const value = { ...pageState };
      stateWrite = stateWrite.then(() => local().set({ [APP_LINK_KEY]: value })).catch((err) => note('writing appLink failed', err?.message ?? err));
    }, ms);
  }
  // A drop: 'reconnecting', then 'off' unless it's mended within GONE_MS.
  function dropping() {
    if (pageState.state === 'off') return;
    setPageState('reconnecting');
    clearTimeout(goneTimer);
    goneTimer = setTimeout(() => { if (!ws) gone(); }, T.gone);
  }
  function gone() {
    clearTimeout(goneTimer);
    goneTimer = null;
    setPageState('off');
  }
  // Why there's no link, for the new-tab page: 'no-link' (Margin.app is
  // running but sent none), 'sockets-off' (the socket guard turned the link
  // off: `offAt`, and `offUntil` unless it's for this Safari session), or
  // nothing said (it isn't running, or not known).
  function setWhy(why: string | null | undefined, { offAt = undefined, offUntil = undefined }: { offAt?: number, offUntil?: number } = {}) {
    if (pageState.why === why && pageState.offAt === offAt && pageState.offUntil === offUntil) return;
    pageState = { ...pageState };
    delete pageState.why;
    delete pageState.offAt;
    delete pageState.offUntil;
    if (why) pageState.why = why;
    if (offAt != null) pageState.offAt = offAt;
    if (offUntil != null) pageState.offUntil = offUntil;
    writePageState(0);
  }

  // ---- the native port --------------------------------------------------------
  function ensurePort() {
    if (port) return port;
    try {
      port = api.runtime.connectNative(APP) as NativePort;
    } catch {
      return (port = null);
    }
    const mine = port;
    // (Any message on the port is an event heard, a ping's answer too: the waits due run after it's taken.)
    port.onMessage?.addListener((m: Said) => { onNative(m); due(); });
    port.onDisconnect?.addListener(() => { if (port === mine) { port = null; portLost(); } });
    portBack();
    flushHeld();
    return port;
  }
  // The native port going and coming back, at most once a PORT_NOTE_MS each (counted between).
  let portDownAt: number | null = null;
  let portDrops = 0;
  let portLostNoted = -Infinity;
  let portBackNoted = -Infinity;
  function portLost() {
    portDownAt ??= Date.now();
    portDrops++;
    if (Date.now() - portLostNoted < PORT_NOTE_MS) return;
    portLostNoted = Date.now();
    let error = '';
    try { error = String(api.runtime.lastError?.message ?? ''); } catch {}
    note(`the native port disconnected${error ? ` (${error.slice(0, 80)})` : ''}; it's made again at the next ping`);
  }
  function portBack() {
    if (portDownAt == null) return;
    const down = Date.now() - portDownAt;
    portDownAt = null;
    if (Date.now() - portBackNoted < PORT_NOTE_MS) return;
    portBackNoted = Date.now();
    note(`the native port is back after ${(down / 1000).toFixed(1)} s (${portDrops} disconnect${portDrops === 1 ? '' : 's'} since the last such note)`);
    portDrops = 0;
  }
  function ping() {
    const p = ensurePort();
    try {
      p?.postMessage({ type: 'ping', at: Date.now() });
    } catch {
      if (port === p) {
        port = null;
        portLost();
      }
    }
  }
  function onNative(message: Said) {
    if (!on || !message?.name) return; // (the handler's replies to pings have no name)
    let info = message.userInfo ?? {};
    if (typeof info.e === 'string') {
      try {
        info = JSON.parse(info.e);
      } catch {
        return;
      }
    }
    if (message.name === 'link') {
      if (info?.v !== VERSION || !info.nonce || info.nonce !== nonce || !validLink(info)) return;
      linkWaiter?.({ port: info.port, token: info.token, key: info.key });
    } else if (message.name === 'appUp' && !ws) {
      appUp = true; // the kept link is the app's before
      askMs = 0;
      void link({ kept: false }); // (a try under way: asked again once it ends)
    }
  }

  // ---- getting linked ---------------------------------------------------------
  const validLink = (l: Said | null | undefined): l is KeptLink => Number.isInteger(l?.port) && l!.port > 0 && l!.port < 65536 && typeof l!.token === 'string' && !!l!.token && typeof l!.key === 'string' && !!l!.key;
  async function keptLink() {
    const got = await Promise.resolve(session()?.get(SESSION_KEY)).catch(() => null);
    const kept = got?.[SESSION_KEY];
    if (!validLink(kept)) return null;
    if (typeof kept.pid === 'number' && Number.isInteger(kept.pid) && kept.pid > 0) browserPid ??= kept.pid; // (kept with the link: a worker started again)
    return kept;
  }
  // One try at a time. Asked for while one is under way, the link is asked for again as soon as
  // that one ends unlinked (what it waits on may be an app that's gone, or an answer Safari lost);
  // one under way STUCK_MS is left, and a new one made.
  function link({ kept = true } = {}) {
    if (!on || ws) return Promise.resolve(!!ws);
    if (busy && !stuck()) {
      askAgain = true;
      return busy;
    }
    stopWait(askTimer);
    askTimer = null;
    return attempt(async () => {
      if (kept && !appUp) {
        const k = await keptLink();
        if (k) {
          const tried = await open(k, T.keptWait);
          note(`kept link at the background's start (port ${k.port}): ${tried.how}`);
          if (tried.ok) return true;
        }
      }
      return await ask();
    });
  }
  // A try (link, reconnect) as `busy`. Only the newest one clears it: one left as stuck that ends
  // later changes nothing. Ended unlinked with something having asked meanwhile: asked again now.
  function attempt(run: () => Promise<boolean>) {
    askAgain = false;
    lateInTry = false;
    busySince = now();
    // (Declared first: the finally can't come before it's set, even if `run` threw at once.)
    let mine: Promise<boolean> | null = null;
    mine = (async () => {
      try {
        return await run();
      } finally {
        if (busy === mine) busy = null;
      }
    })();
    busy = mine;
    void mine.then((ok) => {
      if (busy || !on || ws || ok || !askAgain) return;
      askAgain = false;
      askMs = 0;
      void link({ kept: false });
    }, () => {});
    return mine;
  }
  // A try under way longer than STUCK_MS: noted, and left (busy cleared, so a new one can start).
  function stuck() {
    if (!busy || now() - busySince < T.stuck) return false;
    note(`the link's try has been under way ${Math.round((now() - busySince) / 1000)} s (something it waits on never ended): left, and the link asked for again`);
    busy = null;
    return true;
  }
  // At each ping: an unlinked copy always has a try under way or one to come. A try stuck, or
  // none of either (it never should be): the link asked for now.
  function watch() {
    if (!on || ws) return;
    if (busy) {
      if (!stuck()) return;
    } else if (askTimer) {
      return;
    } else {
      note('unlinked with no try under way or to come: the link asked for now');
    }
    askMs = 0;
    void link({ kept: false });
  }
  // wantLink, and the app's `link` with its nonce taken as soon as it comes: before the handler's
  // answer, which Safari may never give (REPLY_WAIT_MS). Only a copy whose profile id Safari
  // hasn't given yet (none kept from an answer before) waits for the answer to say hello with it.
  async function ask() {
    if (!on) return false;
    if (standDown()) return false;
    if (noSocketHere()) return failed();
    if (socketGuard && await noSockets()) return failed({ socketsOff: true });
    appUp = false;
    const mine = (nonce = random());
    const given: Promise<{ port: number, token: string, key: string } | null> = new Promise((resolve) => { linkWaiter = resolve; });
    const taken = () => { if (nonce === mine) linkWaiter = null; };
    ensurePort(); // the link comes on it
    const asked = now();
    const answered = within(
      Promise.resolve()
        .then(() => api.runtime.sendNativeMessage(APP, { type: 'wantLink', nonce: mine }))
        .then((reply) => ({ reply }), (err) => ({ error: String(err?.message ?? err) })),
      T.replyWait,
      'the extension handler\'s answer',
    );
    const first = await Promise.race([given.then((value) => ({ link: value })), answered]);
    let got = first && 'link' in first ? first.link : null;
    const answer = got ? null : first;
    if (got && !profileSure) {
      // The link came first, but hello must carry Safari's id for this profile (takeProfile).
      const late = await answered;
      if (late && 'reply' in late) await heardFrom(late.reply);
      if (!late) {
        taken();
        note(`wantLink: the link came but the extension handler's answer didn't within ${T.replyWait} ms, and this profile's id isn't known yet: asked again`);
        return failed({ lost: true });
      }
    }
    if (!got) {
      if (!answer) {
        taken();
        if (!on) return false;
        note(`wantLink: no answer from the extension handler within ${T.replyWait} ms (${Math.round(now() - asked)} ms), and no link`);
        return failed({ lost: true });
      }
      const reply = 'reply' in answer ? answer.reply : null;
      if ('error' in answer) note('wantLink: the extension handler didn\'t answer:', answer.error);
      if ('error' in answer && handlerBusy(answer.error)) {
        taken();
        if (!on) return false;
        if (busies === 0) note(`wantLink: Safari refused it (another copy of Margin's extension handler in use): asked again every ${T.busyAsk} ms, ${T.busyAsks} times at most`);
        return failed({ busy: true });
      }
      await heardFrom(reply);
      if (reply?.appOpen !== true || !on) {
        taken();
        // The handler started the app (it wasn't running): asked again soon,
        // and again when it says it's up. Not running and not started: it's
        // gone, no waiting for it.
        if (reply?.launching === true) {
          note('wantLink: Margin.app wasn\'t running; the handler is starting it');
          return failed({ launching: true });
        }
        if (reply) note('wantLink: Margin.app isn\'t running and wasn\'t started');
        return failed({ appGone: reply?.appOpen === false });
      }
      // The link in the handler's answer itself, from the app's note (docs/PROTOCOL.md "Transport (Safari)" step
      // 1): taken at once, nothing for Safari to pass on. Else the app's `link`, dispatched.
      const inReply = reply?.link;
      if (inReply?.v === VERSION && inReply.nonce === mine && validLink(inReply)) {
        got = { port: inReply.port, token: inReply.token, key: inReply.key };
        note(`wantLink: the link in the extension handler's answer (${Math.round(now() - asked)} ms)`);
      } else {
        got = await within(given, T.linkWait, "the app's link");
      }
    }
    taken();
    if (!got || !on) {
      if (on) note(`wantLink: Margin.app is running but sent no link within ${T.linkWait} ms`);
      return failed({ noLink: true });
    }
    const tried = await open(got, T.openWait);
    if (tried.ok) return true;
    note(`the link on port ${got.port} didn't open: ${tried.how}`);
    return failed(tried.how === 'sockets off' ? { socketsOff: true } : {});
  }
  // No app to link to: asked again later (and when a page starts, or the app
  // says it's up). Pages hear it's off once it's clear.
  let launches = 0;
  let noLinks = 0;
  let busies = 0;
  // `lost`: the handler's answer never came (and no link): asked again like `noLink`, a little
  // apart from the other copies that asked with it, and pages told nothing new.
  // `busy`: Safari refused the native message (another copy's handler in use): asked again soon (BUSY_ASK_MS).
  function failed({ appGone = false, launching = false, noLink = false, socketsOff = false, lost = false, busy = false } = {}) {
    if (appGone || socketsOff) gone();
    else if (pageState.state !== 'off' && !goneTimer) dropping();
    if (socketsOff) setWhy('sockets-off', { offAt: guard?.at ?? Date.now(), offUntil: guard?.until ?? undefined });
    else if (noLink || appGone || launching) setWhy(noLink ? 'no-link' : undefined);
    if (!noLink && !lost) noLinks = 0;
    if (!busy) busies = 0;
    // Starting: every LAUNCH_ASK_MS for a while (its appUp may come first).
    if (launching && launches++ < T.launchAsks) askMs = T.launchAsk;
    else if (busy && busies++ < T.busyAsks) askMs = T.busyAsk;
    // Running, no link: NO_LINK_ASK_MS a few times (it may be quitting for a new build), then as below.
    else if ((noLink || lost) && noLinks++ < T.noLinkAsks) askMs = lost ? Math.round(T.noLinkAsk * (1 + Math.random() / 2)) : T.noLinkAsk;
    // (A try one of whose waits ran through a pause isn't counted: the next is paced as this one was.)
    else askMs = Math.min(Math.max(lateInTry ? askMs : askMs * 2, T.ask[0]), T.ask[1]);
    stopWait(askTimer);
    askTimer = on ? after(askMs, () => { askTimer = null; void link({ kept: false }); }) : null;
    return false;
  }
  function noSocketHere() {
    if (canSocket()) return false;
    if (!toldWorker) note('the background is a worker here; a WebSocket would hang it, so no link');
    toldWorker = true;
    return true;
  }
  const version = () => api.runtime.getManifest?.().version ?? null;
  // Whether sockets are off here (the socket guard): a background before this
  // one never got past opening one (the note was left). The first Safari
  // session to find it: off for the rest of that session. Found again in a
  // later session (the count kept in storage.local): off for OFF_MS. Then
  // tried again; Try again (retrySockets) ends it at once.
  async function noSockets() {
    if (guard && !(guard.off && guard.until != null && Date.now() >= guard.until)) return guard.off;
    const [kept, got] = await Promise.all([
      Promise.resolve(local().get([OPENING_KEY, OFF_KEY, HUNG_KEY])).catch(() => null),
      Promise.resolve(session()?.get(SESSION_OFF_KEY)).catch(() => null),
    ]);
    const h = kept?.[HUNG_KEY];
    hung = Number.isInteger(h?.count) && h.count > 0 && Number.isFinite(h.at) ? { count: h.count, at: h.at } : null;
    const off = kept?.[OFF_KEY];
    if (off && typeof off === 'object') {
      if (Number.isFinite(off.until) && Date.now() < off.until) {
        guard = { off: true, at: Number.isFinite(off.at) ? off.at : null, why: String(off.why ?? ''), until: off.until };
        note(`sockets off since ${clock(guard.at ?? Date.now())} until ${new Date(off.until).toISOString()}: ${guard.why}`);
        return true;
      }
      // Ended, or the old shape ({ v }: until another version of Margin, which never came).
      await Promise.resolve(local().remove(OFF_KEY)).catch(() => {});
      note(Number.isFinite(off.until) ? `the link's lasting off ended at ${new Date(off.until).toISOString()}: sockets on again` : 'an old lasting off (until another version) was left: removed, sockets on again');
    }
    const sessionOff = got?.[SESSION_OFF_KEY];
    if (sessionOff) {
      guard = { off: true, at: Number.isFinite(sessionOff.at) ? sessionOff.at : null, why: String(sessionOff.why ?? 'a socket being opened was never finished'), until: null };
      note(`sockets off for this Safari session${guard.at ? ` since ${clock(guard.at)}` : ''}: ${guard.why}`);
      return true;
    }
    if (kept?.[OPENING_KEY]) {
      const at = Date.now();
      const count = (hung?.count ?? 0) + 1;
      const why = 'a socket being opened was never finished (its constructor hung, or Safari quit just then)';
      hung = { count, at };
      await Promise.resolve(local().remove(OPENING_KEY)).catch(() => {});
      if (count >= 2) {
        const until = at + T.offFor;
        await Promise.resolve(local().set({ [HUNG_KEY]: hung, [OFF_KEY]: { at, until, count, why } })).catch(() => {});
        guard = { off: true, at, why, until };
        note(`the socket guard turned the link off: ${why}, in ${count} Safari sessions; no link until ${new Date(until).toISOString()} (Try again on the new-tab page ends it)`);
      } else {
        await Promise.resolve(local().set({ [HUNG_KEY]: hung })).catch(() => {});
        await Promise.resolve(session()?.set({ [SESSION_OFF_KEY]: { at, why } })).catch(() => {});
        guard = { off: true, at, why, until: null };
        note(`the socket guard turned the link off: ${why}; no link for the rest of this Safari session (Try again on the new-tab page ends it)`);
      }
      return true;
    }
    guard = { off: false };
    return false;
  }
  // A kept or given link opened: { ok, how } (`how` for the log: 'open in 12 ms', 'refused or closed
  // at once (3 ms)', 'no welcome within 400 ms (slow)', …).
  async function open(kept: KeptLink, waitMs: number) {
    if (noSocketHere() || (socketGuard && await noSockets())) return { ok: false, how: 'sockets off' };
    if (socketGuard) await Promise.resolve(local().set({ [OPENING_KEY]: { at: Date.now() } })).catch(() => {});
    let socket = null;
    try {
      socket = new Socket(`ws://127.0.0.1:${kept.port}/?t=${encodeURIComponent(kept.token)}`);
    } catch {
      socket = null;
    }
    // Its handlers on before anything is awaited (a welcome that came meanwhile would be lost), then the note goes.
    const followed = socket ? follow(socket, kept, waitMs) : null;
    if (socketGuard) await Promise.resolve(local().remove(OPENING_KEY)).catch(() => {});
    return followed ? await followed : { ok: false, how: 'the WebSocket constructor threw' };
  }
  // A socket closed with a code and why (a page's WebSocket may send only 1000 or 3000–4999, and up to 123 bytes).
  const closeSocket = (socket: WebSocket | null | undefined, why: string) => { try { socket?.close(1000, String(why).slice(0, 100)); } catch {} };
  // Until it's open and the app has said who it is (or not, in `waitMs`).
  function follow(socket: WebSocket, kept: KeptLink, waitMs: number) {
    const t0 = now();
    const ms = () => Math.round(now() - t0);
    return new Promise<any>((resolve) => {
      let welcomed = false;
      let settled = false;
      const done = (ok: boolean, how: string) => {
        if (settled) return;
        settled = true;
        stopWait(timer);
        resolve({ ok, how });
      };
      const giveUp = (why: string, how = why) => {
        closeSocket(socket, why);
        done(false, how);
      };
      // (Judged only by a wait that ran on time: one that ran through a pause waits again, the welcome seen first.)
      const timer = after(waitMs, () => { if (!welcomed) giveUp(`no welcome within ${waitMs} ms`, `no welcome within ${waitMs} ms (slow)`); }, 'the welcome');
      socket.onopen = () => { if (!on || ws) giveUp('not needed: linked already, or stopped'); };
      socket.onerror = () => {};
      socket.onclose = (event) => {
        const code = `${event?.code ?? '?'}${event?.reason ? ` ${String(event.reason).slice(0, 80)}` : ''}`;
        if (!welcomed) return done(false, ms() < FAST_CLOSE_MS ? `refused or closed at once (${ms()} ms, ${code})` : `closed after ${ms()} ms before the welcome (${code})`);
        if (ws === socket) dropped(`closed by the app (${code})`);
      };
      socket.onmessage = (event) => {
        if (welcomed) {
          if (ws === socket) onApp(event.data);
          return;
        }
        if (!on || ws) return giveUp('not needed: linked already, or stopped');
        let m: { k?: string, v?: number, key?: string, ownKeys?: unknown } | null = null;
        try { m = JSON.parse(String(event.data)); } catch {}
        if (m?.k !== 'welcome' || m.v !== VERSION || m.key !== kept.key) {
          note('what answered on', kept.port, 'isn\'t Margin.app; that link is forgotten');
          void forget(kept);
          return giveUp('not Margin.app\'s welcome', 'not Margin.app (wrong welcome)');
        }
        welcomed = true;
        // (Whether this app holds Margin's keys itself where it draws: pages stand aside there. Not said: they don't.)
        pageState = { ...pageState, ownKeys: m.ownKeys === true };
        linked(socket, kept);
        done(true, `open in ${ms()} ms`);
      };
    });
  }
  async function forget(kept: KeptLink) {
    const got = await Promise.resolve(session()?.get(SESSION_KEY)).catch(() => null);
    if (got?.[SESSION_KEY]?.token === kept.token) await Promise.resolve(session()?.remove(SESSION_KEY)).catch(() => {});
  }

  // ---- linked ------------------------------------------------------------------
  function linked(socket: WebSocket, { port: at, token, key }: KeptLink) {
    // (A copy no longer in charge says no hello: the app would close it, and it would open again at once.)
    if (!isOwner()) {
      closeSocket(socket, 'not the copy in charge');
      standDown();
      return;
    }
    ws = socket;
    epoch = random();
    seq = 0;
    lastHeard = now();
    resumedAt = -Infinity;
    askMs = 0;
    launches = 0;
    noLinks = 0;
    busies = 0;
    lastWindows = '';
    lastKeys = '';
    lastTheme = '';
    clearTimeout(goneTimer);
    goneTimer = null;
    void Promise.resolve(session()?.set({ [SESSION_KEY]: { port: at, token, key, ...(browserPid ? { pid: browserPid } : {}) } })).catch(() => {});
    setLast('linked', `on port ${at}`);
    const { origin, since } = copy();
    // The socket guard's sightings, said once to the app and then forgotten: sockets work here.
    const offBefore = hung ? `the socket guard found an unfinished socket in ${hung.count} Safari session${hung.count === 1 ? '' : 's'}, last at ${new Date(hung.at).toISOString()}` : null;
    send({ k: 'hello', v: VERSION, epoch, profile, browser: browserName(), ...(browserPid ? { pid: browserPid } : {}), owner: isOwner(), ext: version(), instanceId, origin, since, ...(offBefore ? { socketsOff: offBefore } : {}) });
    if (hung) {
      hung = null;
      void Promise.resolve(local().remove(HUNG_KEY)).catch(() => {});
    }
    setPageState('linked');
    void (async () => {
      const at0 = epoch;
      await snapshot();
      if (epoch !== at0) return;
      await sendTheme();
      sendKeys();
      await dataHello();
    })();
    seen = new Map();
    heldReqs = [];
    holding = false;
    shows = new Map();
    running = new Map();
    lastCheck = now();
    timers = [
      setInterval(() => {
        if (!isOwner()) return stop('a newer copy of Margin is running');
        if (paused()) return;
        lastCheck = now();
        judge(socket);
      }, T.check),
      setInterval(() => void windowsNow(), T.windows),
    ];
    note('linked on', at);
  }
  // Every CHECK_MS: nothing heard from the app for DEAD_MS drops the link. A check that ran late (over 3 checks: the
  // background was paused, or the Mac slept) judges nothing itself: it notes the pause, sends the app a tock (it hears
  // this copy is back), and the link is judged after what came in meanwhile (a setTimeout of 0, after the socket's
  // queued messages), the app's quiet counted from that probe, never from before the pause.
  let lastCheck = 0;
  function judge(socket: WebSocket | null) {
    if (socket && ws === socket && now() - Math.max(lastHeard, resumedAt) > T.dead) drop(`no word from the app for ${Math.round(DEAD_MS / 1000)} s`);
  }
  // Whether the copy was just paused: its link check due over 3 checks ago. Seen by the check itself or by the app's
  // first message after the pause (whichever runs first), and then the requests read meanwhile are held one turn of the
  // event loop (§1 rule 14), the same step the judging waits for: the newest show and any cancel behind it seen first.
  function paused() {
    const t = now();
    const gap = t - lastCheck;
    if (!ws || gap <= 3 * T.check) return false;
    lastCheck = t;
    resumedAt = t;
    note(`paused ${(gap / 1000).toFixed(1)} s (a link check ran late); probing the app, judged from now`);
    send({ k: 'tock', at: Date.now() });
    const socket = ws;
    setTimeout(() => judge(socket), 0);
    if (!holding) {
      holding = true;
      const at = epoch;
      setTimeout(() => { if (epoch === at) release(); }, 0);
    }
    return true;
  }
  function drop(why: string) {
    const socket = ws;
    if (!socket) return;
    dropped(why);
    closeSocket(socket, why);
  }
  // `bye`: the app said goodbye (it quit): pages hear it's off at once, and
  // the app is asked for later. Else a drop: tried again.
  function dropped(why: string, { bye = false } = {}) {
    if (!ws) return;
    ws = null;
    epoch = null;
    for (const t of timers) clearInterval(t);
    timers = [];
    clearTimeout(pendingTimer);
    pending = null;
    pendingTimer = null;
    sentIcons = null;
    heldReqs = []; // (this epoch's: the app decides again what it still wants of a new link)
    holding = false;
    note('dropped:', why);
    setLast('dropped', why);
    if (bye || !on) {
      gone();
      void Promise.resolve(session()?.remove(SESSION_KEY)).catch(() => {});
      if (on) failed();
      return;
    }
    if (standDown()) return;
    dropping();
    void reconnect();
  }
  // A copy that isn't the one in charge of its profile's state any more (a newer copy of Margin claimed it: an update,
  // or another build of Margin's beside this one): its link stops for good, as the link's check does while it's linked.
  // Never asked again or reconnected: the app closes a hello from a copy not in charge (1008), and each close was
  // followed by a reconnect (2026-11-17 real-apps: one profile's copy opened a socket every ~470 ms for 40 s).
  function standDown() {
    if (!on || isOwner()) return false;
    note('not the copy in charge of this profile\'s state any more (a newer copy of Margin runs): the link stops');
    stop('a newer copy of Margin is running');
    return true;
  }
  async function reconnect() {
    if (busy && !stuck()) return busy;
    return attempt(async () => {
      let n = 0;
      for (const ms of T.reconnect) {
        await new Promise<void>((resolve) => { after(ms, resolve); });
        if (!on || ws) return !!ws;
        const kept = appUp ? null : await keptLink();
        if (!kept) {
          note(appUp ? 'the kept link not tried: the app said it started again' : 'no kept link to try: asking');
          break;
        }
        const tried = await open(kept, T.openWait);
        note(`kept link try ${++n} of ${T.reconnect.length} (port ${kept.port}): ${tried.how}`);
        if (tried.ok) return true;
        if (tried.how === 'sockets off') break;
      }
      return on && !ws ? await ask() : !!ws;
    });
  }

  // ---- what the app says -----------------------------------------------------------
  function onApp(text: string) {
    let message;
    try {
      message = JSON.parse(String(text));
    } catch {
      return;
    }
    lastHeard = now();
    paused(); // (the first word after a pause can come before the late check)
    switch (message?.k) {
      case 'tick':
        // Its number echoed: the app knows this copy read everything sent before that tick (§1 rule 3).
        return void send({ k: 'tock', at: Date.now(), ...(Number.isInteger(message.seq) ? { seq: message.seq } : {}) });
      case 'req':
        return take(message);
      case 'cancel':
        return cancel(message);
      case 'drawn':
        return drawn(message);
      case 'resync':
        if (message.epoch === epoch) void snapshot();
        return;
      case 'bye': {
        const socket = ws;
        note('the app said goodbye:', message.why);
        dropped(`bye (${message.why})`, { bye: true });
        closeSocket(socket, 'the app said goodbye');
        return;
      }
      case 'data.need':
        if (ours(message) && message.all === true) void dataSnapshot();
        return;
      // In the order they came: an ack's `rev` holds only once what came before it is applied.
      case 'data.snapshot':
        if (ours(message)) inOrder(() => takeSnapshot(message));
        return;
      case 'data.changes':
        if (ours(message) && Array.isArray(message.changes) && message.changes.length) inOrder(() => data?.take(message.changes));
        return;
      case 'data.ack':
        if (ours(message)) inOrder(() => takeAck(message));
        return;
      default:
        return; // unknown kinds are left (docs/PROTOCOL.md)
    }
  }
  // ---- the app's requests (docs/LINK-RESILIENCE.md §1 rules 11–14) ----
  // This epoch's requests by id, the last SEEN_REQUESTS: held (read after a pause, not started), running, answered
  // (its reply's text, unless it was too big to keep), or cancelled. `stop`: cancelled while it ran.
  // (`read`: when it was read, for its reply's `took`: the copy's own time on it, which the app's log says beside a slow
  // request's ack, development diagnostics.)
  type Seen = { state: 'held' | 'running' | 'answered' | 'cancelled', reply?: string | null, stop?: boolean, read?: number };
  let seen: Map<number, Seen> = new Map();
  // Requests read while the copy knows it was just paused, started one turn later (`release`).
  let heldReqs: Said[] = [];
  let holding = false;
  // The newest `hostShow` asked for each window, and the one running there: Safari switches one tab at a time in a
  // window (2026-11-25, measured on the real Mac: shows overlapping, every 110 ms of a held key, each took Safari
  // ~210 ms and none was drawn until the run ended; one at a time, 25-40 ms), so a newer show waits for the running
  // one to finish, and one overtaken while it waits is answered `overtaken` with no Safari call.
  let shows: Map<number, number> = new Map();
  let running: Map<number, Promise<unknown>> = new Map();
  function remember(id: number, entry: Seen) {
    seen.delete(id);
    seen.set(id, entry);
    while (seen.size > SEEN_REQUESTS) seen.delete(seen.keys().next().value!);
    return entry;
  }
  // A `req` read: acked at once, before anything runs (the app knows it's taken); an id seen this epoch runs once (one
  // running or held: left, its reply comes; one answered: its reply again; one cancelled: nothing).
  function take(m: Said) {
    if (!Number.isInteger(m.id)) return;
    send({ k: 'ack', id: m.id });
    // (Another epoch's id is none of this epoch's: refused, not remembered.)
    if (m.epoch !== epoch) return void send({ k: 'reply', id: m.id, ok: false, error: 'stale epoch' });
    const was = seen.get(m.id);
    if (was) {
      if (was.state !== 'answered') return;
      if (was.reply) sendText(was.reply);
      else send({ k: 'reply', id: m.id, ok: false, error: 'answered before; that answer is no longer kept' });
      return;
    }
    remember(m.id, { state: 'held', read: Date.now() });
    if (holding) heldReqs.push(m);
    else void request(m);
  }
  // The held requests started, the queue read: of the shows for one window only the newest runs, the older ones
  // answered `overtaken` (a cancelled one was taken out as it was read).
  function release() {
    holding = false;
    const list = heldReqs;
    heldReqs = [];
    const newest = new Map<number, Said>();
    for (const m of list) { const w = showWindow(m); if (w != null) newest.set(w, m); }
    for (const m of list) {
      const w = showWindow(m);
      if (w != null && newest.get(w) !== m) answer(m.id, { ok: false, error: 'overtaken' });
      else void request(m);
    }
  }
  // `cancel { id }`: the app no longer waits for it. Not started: dropped. Running: its check says stop (a show stops
  // before its next Safari call). Neither is answered.
  function cancel(m: Said) {
    if (!Number.isInteger(m.id)) return;
    const was = seen.get(m.id);
    if (!was) return void remember(m.id, { state: 'cancelled' });
    if (was.state === 'held') {
      heldReqs = heldReqs.filter((h) => h.id !== m.id);
      was.state = 'cancelled';
    } else if (was.state === 'running') {
      was.stop = true;
    }
  }
  // A request's reply, sent and kept for a repeated id (unless it's over KEPT_REPLY).
  function answer(id: number, body: Said) {
    const read = seen.get(id)?.read;
    const text = JSON.stringify({ k: 'reply', id, ...body, ...(read != null ? { took: Date.now() - read } : {}) });
    const entry = seen.get(id) ?? remember(id, { state: 'answered' });
    entry.state = 'answered';
    entry.reply = text.length <= KEPT_REPLY ? text : null;
    sendText(text);
  }
  async function request(m: Said) {
    const { id, epoch: theirs, windowId, type, payload } = m;
    const entry = seen.get(id) ?? remember(id, { state: 'running' });
    entry.state = 'running';
    if (theirs !== epoch) return answer(id, { ok: false, error: 'stale epoch' });
    if (!APP_REQUESTS.has(type)) return answer(id, { ok: false, error: `not a request Margin's UI makes: ${type}` });
    if (windowId != null && !Number.isInteger(windowId)) return answer(id, { ok: false, error: 'no window' });
    const message = { ...(payload && typeof payload === 'object' ? payload : {}), type };
    if (message.windowId == null && windowId != null) message.windowId = windowId;
    // A show for its window: after the one running there (one tab switch at a time), unless a newer one is asked first.
    const window = showWindow(m);
    if (window != null) {
      shows.set(window, id);
      const before = running.get(window);
      if (before) await before.catch(() => {});
      if (epoch !== theirs) return;
      if (entry.stop) return void (entry.state = 'cancelled');
      if (shows.get(window) !== id) return answer(id, { ok: false, error: 'overtaken' });
    }
    const stopped = () => entry.stop === true;
    // The page's sender, as the app's window: handlers that use the page's
    // sender.tab.windowId get the window the UI was drawn for; nothing has a
    // tab id (the app's UI isn't a page). `stopped()` (not enumerable: the sender's shape is a page's): whether the app
    // cancelled it, checked between its Safari calls.
    const sender = { app: true, tab: windowId != null ? { windowId } : undefined };
    Object.defineProperty(sender, 'stopped', { value: stopped, enumerable: false });
    const at = epoch;
    const run = route(message, sender).catch((err) => ({ ok: false, error: String(err?.message ?? err) }));
    if (window != null) running.set(window, run);
    const result = await run;
    if (window != null && running.get(window) === run) running.delete(window);
    if (window != null && shows.get(window) === id) shows.delete(window);
    if (epoch !== at) return;
    if (entry.stop) return void (entry.state = 'cancelled');
    answer(id, result && typeof result === 'object' ? result : { ok: true, result: result ?? null });
  }
  // Whether the app draws over a window (its binding, not whether its overlay is on screen now):
  // false, Margin's keys there go the unlinked way (shared/app-link.ts drawsWindow). Only a change is sent; this
  // epoch's only.
  function drawn(m: Said) {
    if (m.epoch !== epoch || !Number.isInteger(m.windowId) || typeof m.on !== 'boolean') return;
    if (pageState.drawn?.[m.windowId] === m.on) return;
    pageState = { ...pageState, drawn: { ...pageState.drawn, [m.windowId]: m.on } };
    note(`the app ${m.on ? 'draws' : 'draws nothing'} over window ${m.windowId}`);
    writePageState(T.layoutWrite);
    for (const cb of [...drawnListeners]) cb(m.windowId, m.on);
  }
  const drawnListeners = new Set<any>();
  // A window gone: what the app said of it goes too.
  function forgetWindows(ids: string[]) {
    const drawnNow = { ...pageState.drawn };
    let changed = false;
    for (const id of ids) {
      if (id in drawnNow) { delete (drawnNow as Record<string, unknown>)[id]; changed = true; }
    }
    if (!changed) return;
    pageState = { ...pageState, drawn: drawnNow };
    writePageState(T.layoutWrite);
  }

  // ---- the state, to the app ---------------------------------------------------------
  async function snapshot() {
    if (!ws) return;
    const at = epoch;
    const run = (async () => {
      const raw = await Promise.resolve(local().get(STATE_KEYS)).catch(() => null);
      const windows = await windowList();
      if (!raw || epoch !== at) return;
      sentIcons = iconsOf(raw.favicons);
      lastWindows = JSON.stringify(windows);
      send({ k: 'snapshot', epoch, seq: ++seq, state: raw, windows });
      noteFlags(windows);
    })();
    snapshotting = run;
    await run.catch(() => {});
    if (snapshotting === run) snapshotting = null;
    if (pending && !pendingTimer) flushSoon();
  }
  const iconsOf = (favicons: Record<string, unknown> | null | undefined) => new Map(Object.entries(favicons ?? {}).map(([origin, entry]) => [origin, JSON.stringify(entry)] as [string, string]));
  function flushSoon() {
    pendingTimer ??= setTimeout(() => {
      pendingTimer = null;
      if (snapshotting) return; // after it
      flush();
    }, DELTA_MS);
  }
  function flush() {
    if (!ws || !pending) return;
    const changes = pending;
    pending = null;
    const message: any = { k: 'delta', epoch, seq: 0, changes: {} };
    for (const [key, change] of Object.entries(changes)) {
      if (key !== 'favicons') message.changes[key] = 'newValue' in change ? { newValue: change.newValue } : {};
    }
    if ('favicons' in changes) {
      const now = iconsOf(changes.favicons.newValue);
      const set: Record<string, any> = {};
      const del: string[] = [];
      for (const [origin, json] of now) if (sentIcons?.get(origin) !== json) set[origin] = changes.favicons.newValue[origin];
      for (const origin of sentIcons?.keys() ?? []) if (!now.has(origin)) del.push(origin);
      sentIcons = now;
      if (Object.keys(set).length || del.length) message.favicons = { set, del };
    }
    if (!Object.keys(message.changes).length && !message.favicons) return;
    message.seq = ++seq;
    const sent = send(message);
    if ('openTabs' in message.changes) switchLog.delta(sent);
  }
  // Each window's place, state and focus. Not its tab in front: the app never read it, and asking Safari for it (and
  // for the list on every tab switch, to keep it current) was in the next switch's way (docs/PROTOCOL.md "windows").
  async function windowList() {
    const wins = await Promise.resolve(api.windows?.getAll?.()).catch((): BrowserWindow[] | null => null);
    return (wins ?? ([] as BrowserWindow[])).filter((w) => w?.id != null).map((w) => known({
      windowId: w.id, left: w.left ?? 0, top: w.top ?? 0, width: w.width ?? 0, height: w.height ?? 0,
      state: w.state ?? 'normal', focused: !!w.focused,
      ...(focusedAt.has(w.id) ? { focusedAt: focusedAt.get(w.id) } : {}),
      ...(createdAt.has(w.id) ? { createdAt: createdAt.get(w.id) } : {}),
    }));
  }
  // What only this copy knows, on a window's entry: the last blur it heard.
  function known(entry: { windowId: number, [field: string]: any }) {
    return { ...entry, ...(blurredAt != null ? { blurredAt } : {}) };
  }
  // When this copy heard each of its windows focused and created (Date.now(), the app's clock too): the app
  // knows the windows a copy restored from the ones made since by `createdAt` (HostedSession.swift). Not kept
  // past the background.
  const focusedAt: Map<number, number> = new Map();
  const createdAt: Map<number, number> = new Map();
  // When this copy last heard windows.onFocusChanged with WINDOW_ID_NONE (none of its windows
  // focused: Safari left the front, or another profile's window took it). Null: not heard.
  let blurredAt: number | null = null;
  // The focus flags of each windows report, in Margin.app's log when they change (ids and times only).
  // A line when the flags change (the times in it aren't a change: each focus has its own line), at
  // most one each FLAGS_NOTE_MS: a change within it is said once it's over, as it is then.
  const FLAGS_NOTE_MS = 1000;
  let lastFlags = '';
  let flagsAt = -Infinity;
  let flagsTimer: any = null;
  let flagsList: any[] = [];
  function noteFlags(list: { windowId: number, [field: string]: any }[]) {
    flagsList = list;
    if (flagsTimer) return;
    const flags = (times: boolean) => {
      const at = (t: number) => (times ? ` ${clock(t)}` : '');
      const line = flagsList.map((w) => `${w.windowId}${w.focused ? ' focused' : ''}${w.focusedAt ? ` (focus heard${at(w.focusedAt)})` : ''}`).join('; ');
      return `${line}${blurredAt != null ? `; blur heard${at(blurredAt)}` : ''}`;
    };
    if (flags(false) === lastFlags) return;
    const wait = flagsAt + FLAGS_NOTE_MS - Date.now();
    if (wait > 0) { flagsTimer = setTimeout(() => { flagsTimer = null; noteFlags(flagsList); }, wait); return; }
    lastFlags = flags(false);
    flagsAt = Date.now();
    note(`windows report at ${clock(Date.now())}: ${flags(true) || 'no windows'}`);
  }
  // Sent when any of it changed; what the app said of a closed window goes too.
  async function windowsNow() {
    if (!ws || snapshotting) return;
    const at = epoch;
    const list = await windowList();
    if (!ws || epoch !== at) return;
    const ids = new Set(list.map((w) => w.windowId));
    forgetWindows(Object.keys(pageState.drawn ?? {}).filter((id) => !ids.has(Number(id))));
    const json = JSON.stringify(list);
    if (json === lastWindows) return;
    lastWindows = json;
    send({ k: 'windows', epoch, seq: ++seq, list });
    noteFlags(list);
  }
  // The last list sent, for a change only this copy knows (a page's area: the docked inspector),
  // sent at once without asking Safari again; windowsNow follows with Safari's own.
  async function sendTheme() {
    if (!ws) return;
    const at = epoch;
    const pkg = await theme().catch(() => null);
    if (!pkg || typeof pkg.id !== 'string' || !ws || epoch !== at) return;
    const key = JSON.stringify([pkg.id, pkg.html.length, pkg.css.length, pkg.manifest]);
    if (key === lastTheme) return;
    const pieces = await themePieces(pkg, sha256);
    if (!ws || epoch !== at) return;
    lastTheme = key;
    for (const piece of pieces) send({ ...piece, epoch });
  }
  let settingsNow: Record<string, any> | null = null; // (the stored settings, as they came)
  function sendKeys(settings = settingsNow) {
    const bindings = keyBindings(settings, commandKeys());
    const json = JSON.stringify(bindings);
    if (!ws || json === lastKeys) return;
    lastKeys = json;
    send({ k: 'keys', epoch, bindings });
  }

  // ---- the data ------------------------------------------------------------------------
  async function readMeta() {
    const got = await Promise.resolve(local().get(LINK_META)).catch(() => null);
    const meta: { profile?: unknown, acked?: unknown, rev?: unknown } | undefined = got?.[LINK_META];
    if (meta && typeof meta.profile === 'string' && PROFILE.test(meta.profile)) {
      profile = meta.profile;
      profileSure = profile.startsWith('s-');
      acked = Number.isFinite(meta.acked) ? (meta.acked as number) : 0; // (finite: a number)
      rev = typeof meta.rev === 'string' && meta.rev ? meta.rev : null;
      // The cache started from defaults since (Safari wiped the rest, or it was
      // never written): no longer the app's set, so the next hello gets it.
      if (rev && !('spaces' in ((await Promise.resolve(local().get('spaces')).catch(() => null)) ?? {}))) {
        rev = null;
        await writeMeta();
      }
      return;
    }
    // Made once per profile's storage, and kept (a profile Safari wiped gets a new one).
    profile = `p-${random().replace(/[^A-Za-z0-9]/g, '').slice(0, 20)}`;
    acked = 0;
    rev = null;
    await writeMeta();
  }
  // Safari's own id for this copy's profile (the handler's reply), when it
  // gives one: kept over the copy's own, so a profile whose storage Safari
  // wiped finds its data in the app again. A different id than before is a
  // profile the app knows apart: no acked, no rev (the app's data.need or
  // snapshot follows).
  async function takeProfile(id: string) {
    if (typeof id !== 'string' || !PROFILE.test(id)) return;
    profileSure = true;
    if (id === profile) return;
    profile = id;
    acked = 0;
    rev = null;
    await writeMeta();
  }
  // The handler's answer: Safari's id for the profile kept; an answer with none (a handler that
  // gives none) means none will come, so nothing waits for one.
  async function heardFrom(reply: Said) {
    // Chrome's and Edge's relay: the browser's process, for hello.
    if (Number.isInteger(reply?.pid) && reply.pid > 0) browserPid = reply.pid;
    if (reply && typeof reply === 'object' && !('profile' in reply)) profileSure = true;
    await takeProfile(reply?.profile);
  }
  const writeMeta = () => Promise.resolve(isOwner() ? local().set({ [LINK_META]: { profile, acked, ...(rev ? { rev } : {}) } }) : null).catch(() => {});
  // `upTo` kept as acked (never lower); a `rev`, when the ack has one.
  async function takeAck(m: Said) {
    let changed = false;
    if (Number.isFinite(m.upTo) && m.upTo > acked) [acked, changed] = [m.upTo, true];
    if (typeof m.rev === 'string' && m.rev && m.rev !== rev) [rev, changed] = [m.rev, true];
    if (changed) await writeMeta();
  }
  // This copy's changes since its last data.hello: merged on top of a
  // snapshot from the app that crosses them (docs/DATA.md "For the extension's end").
  let sinceHello: any[] = []; // (data changes: shared/data-merge.ts)
  async function dataHello() {
    if (!ws || !data) return;
    const at = epoch;
    const queue = await data.pendingQueue(acked).catch(() => []);
    if (!ws || epoch !== at) return;
    sinceHello = [];
    parts = null;
    send({ k: 'data.hello', epoch, profile, format: DATA_FORMAT, acked, ...(rev ? { rev } : {}), queue });
  }
  // The converter's set (data.need: the app has none, or one older than this
  // copy's `acked`), whole: the app takes up to 64 MB.
  async function dataSnapshot() {
    if (!ws || !data) return;
    const at = epoch;
    const set = await data.snapshot().catch(() => null);
    if (!set || !ws || epoch !== at) return;
    send({ k: 'data.snapshot', epoch, profile, format: DATA_FORMAT, transfer: random(), part: 0, parts: 1, set });
  }
  // The app's data set, in parts (each a data set of its own, sharing a
  // `transfer`; part 0 names every collection and lists the items left out),
  // taken once every part is here.
  let parts: { transfer: string, count: number, got: Map<number, any>, omitted: [string, string][], rev: string | null } | null = null;
  async function takeSnapshot(m: Said) {
    if (!data || m.format !== DATA_FORMAT || !m.set || typeof m.set !== 'object') return;
    const count = Number.isInteger(m.parts) && m.parts >= 1 ? m.parts : 1;
    const part = Number.isInteger(m.part) ? m.part : 0;
    if (part < 0 || part >= count) return;
    const transfer = String(m.transfer ?? '');
    if (!parts || parts.transfer !== transfer || parts.count !== count) parts = { transfer, count, got: new Map(), omitted: [], rev: null };
    parts.got.set(part, m.set);
    if (part === 0 && Array.isArray(m.omitted)) parts.omitted = m.omitted.filter((o) => Array.isArray(o) && o.length === 2);
    if (part === 0 && typeof m.rev === 'string' && m.rev) parts.rev = m.rev;
    if (parts.got.size < parts.count) return;
    const items = {};
    for (const piece of parts.got.values()) for (const [c, list] of Object.entries(piece?.items ?? {})) if (isName(c)) (items as Record<string, any>)[c] = { ...((items as Record<string, any>)[c] ?? {}), ...(list && typeof list === 'object' ? list : {}) };
    const { omitted, rev: setRev } = parts;
    parts = null;
    // A set not taken leaves no `rev`: the next hello gets it again.
    const took = await Promise.resolve(data.adopt({ format: DATA_FORMAT, items }, { changes: sinceHello, omitted })).then(() => true, (err) => (note('the app\'s data set not taken:', err?.message ?? err), false));
    const next = took ? setRev : null;
    if (next !== rev) {
      rev = next;
      await writeMeta();
    }
  }
  // This copy's changes as they're written, while linked (unlinked, they're queued).
  function dataChanged(changes: any[]) {
    if (!ws || !changes.length) return;
    sinceHello.push(...changes);
    if (sinceHello.length > 5000) sinceHello = sinceHello.slice(-5000);
    send({ k: 'data.changes', epoch, profile, changes });
  }
  // The app's data messages carry this link's epoch and profile (another's are left).
  const ours = (m: Said) => (m.epoch == null || m.epoch === epoch) && (m.profile == null || m.profile === profile);

  // ---- starting and stopping --------------------------------------------------------------
  // The page state left by the background before this one: kept while this
  // one tries the link it kept (the app may still be there), else off once
  // the first try fails.
  // Only the windows windows.getAll() lists keep what the app said of them (Safari's ids change
  // across a relaunch); none are kept while off.
  async function readPageState() {
    const got = await Promise.resolve(local().get(APP_LINK_KEY)).catch(() => null);
    const before = got?.[APP_LINK_KEY];
    const was = before && typeof before === 'object' ? String(before.state ?? '?') + (before.why ? ` (${before.why})` : '') : 'none';
    if (before && typeof before === 'object') {
      const wins = await Promise.resolve(api.windows?.getAll?.()).catch(() => null);
      const ids = Array.isArray(wins) ? new Set(wins.map((w) => String(w?.id))) : null;
      const listed = (o: unknown) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([id]) => !ids || ids.has(id)));
      const off = before.state === 'off';
      pageState = { state: off ? 'off' : 'reconnecting', epoch: null, at: Date.now(), drawn: off ? {} : listed(before.drawn), ...(!off && before.ownKeys === true ? { ownKeys: true } : {}), ...(!off && before.hosts === true ? { hosts: true } : {}) };
    }
    if (pageState.state !== 'off') writePageState(0);
    return was;
  }
  // The last link's end, for the start note.
  function lastStop(last: Said | null | undefined) {
    if (!last || typeof last !== 'object' || !Number.isFinite(last.at)) return 'none noted this Safari session';
    if (last.what === 'linked') return `none since linked at ${clock(last.at)} (the background before was torn down while linked)`;
    return `${last.what} at ${clock(last.at)}: ${String(last.why ?? '').slice(0, 120)}`;
  }
  async function start(options: { route: typeof route, settings?: any }) {
    route = options.route;
    settingsNow = options.settings ?? null;
    if (on || !enabled() || !isOwner()) return;
    on = true;
    await readMeta();
    const before = await readPageState();
    data?.onChanges(dataChanged);
    ensurePort();
    const [kept, last] = await Promise.all([keptLink(), Promise.resolve(session()?.get(LAST_KEY)).then((g) => g?.[LAST_KEY], () => null)]);
    note(`background started (kept link: ${kept ? 'yes' : 'no'}, page state before: ${before}, last stop: ${lastStop(last)})`);
    pingTimer = setInterval(() => { ping(); watch(); }, T.ping);
    ping();
    await link();
  }
  function stop(why = 'turned off') {
    if (!on) return;
    on = false;
    if (ws) {
      send({ k: 'bye', why });
      drop(why);
    }
    setLast('stopped', why);
    gone();
    clearInterval(pingTimer);
    stopWait(askTimer);
    askTimer = null;
    clearTimeout(flagsTimer);
    flagsTimer = null;
    try { port?.disconnect(); } catch {}
    port = null;
  }

  return {
    start,
    stop,
    // A page started: if the app wasn't there when last asked, asked again now.
    // A try under way: asked again once it ends (it may be waiting on an answer Safari lost).
    poke() {
      if (on && !ws && (busy || askTimer)) void link({ kept: false });
    },
    // The link asked for now, from the start of the waits (the handler starts the app if it isn't running). False
    // where there's no link to ask for. (No page asks since 2026-11-27: the new-tab page's Start Margin.app is gone.)
    askNow() {
      if (!on) return false;
      if (ws) return true;
      askMs = 0;
      launches = 0;
      noLinks = 0;
      busies = 0;
      void link({ kept: false });
      return true;
    },
    // Try again with the socket guard's off: its notes cleared, sockets on, and the link asked for now. (No page asks
    // since 2026-11-27, the new-tab page's Try again gone: the guard's own end, `offUntil` or Safari's next start.)
    async retrySockets() {
      if (!on) return false;
      await Promise.all([
        Promise.resolve(local().remove([OFF_KEY, HUNG_KEY, OPENING_KEY])).catch(() => {}),
        Promise.resolve(session()?.remove(SESSION_OFF_KEY)).catch(() => {}),
      ]);
      const was = guard;
      guard = null;
      hung = null;
      note(`sockets on again: Try again chosen${was?.off ? ` (they were off since ${clock(was.at ?? Date.now())})` : ''}`);
      if (pageState.why === 'sockets-off') setWhy(undefined);
      if (ws) return true;
      askMs = 0;
      launches = 0;
      noLinks = 0;
      busies = 0;
      void link({ kept: false });
      return true;
    },
    // storage.onChanged (background.ts), for the app's copy of the state.
    onStorage(changes: Record<string, { newValue?: any, oldValue?: any }>) {
      if ('settings' in changes) {
        settingsNow = changes.settings.newValue ?? null;
        sendKeys();
      }
      if ('uiTheme' in changes) void sendTheme();
      if (!ws) {
        if ('openTabs' in changes) switchLog.delta(false); // (a switch's line ends at its stored state)
        return;
      }
      for (const key of STATE_KEYS) {
        if (!(key in changes)) continue;
        pending ??= {};
        pending[key] = 'newValue' in changes[key] ? { newValue: changes[key].newValue } : {};
      }
      if (pending) flushSoon();
    },
    // Something for one window's UI (no windowId: every window's).
    push(windowId: number | null | undefined, msg: Record<string, any>) {
      return !!ws && send({ k: 'push', epoch, windowId: windowId ?? null, msg });
    },
    // An extension event heard (tabs.onUpdated, a page's runtime message: background.ts; the windows and tabs events
    // below call it too): the link's waits past their time run now (§2 rule 5), as Safari's events come on time while a
    // slowed background's timers don't.
    due,
    // Windows opened, closed, focused, moved, a tab shown: looked at now.
    windowsChanged() { due(); void windowsNow(); },
    // windows.onFocusChanged and onCreated, with their time. WINDOW_ID_NONE (none of this copy's
    // windows focused) is kept as the copy's `blurredAt`. Each focus is a line in Margin.app's log.
    windowFocused(windowId: number, at = Date.now()) {
      due();
      if (!Number.isInteger(windowId)) return;
      if (windowId >= 0) focusedAt.set(windowId, at);
      else blurredAt = at;
      note(`focus heard: ${windowId >= 0 ? `window ${windowId}` : 'none (WINDOW_ID_NONE)'} at ${clock(at)}`);
      void windowsNow();
    },
    windowCreated(windowId: number, at = Date.now()) {
      due();
      if (Number.isInteger(windowId) && windowId >= 0) createdAt.set(windowId, at);
      void windowsNow();
    },
    // A tab shown in its window (tabs.onActivated): an event heard (the window list doesn't change with it).
    tabActivated() { due(); },
    // A switch's timeline (background/switch-log.ts) and other lines for Margin.app's log.
    note: (...args: any[]) => note(...args),
    windowClosed(windowId: number) {
      due();
      focusedAt.delete(windowId);
      createdAt.delete(windowId);
      forgetWindows([String(windowId)]);
      void windowsNow();
    },
    // The window list looked at and sent now if it changed (a windows call for the app landed: it
    // hears the new state without WINDOWS_MS's wait).
    windowsNow: () => windowsNow(),
    linked: () => !!ws,
    // 'linked', 'reconnecting' or 'off', as pages see it.
    pageState: () => pageState.state,
    // What the app said of each window this epoch: whether it draws it.
    view: () => ({ epoch: pageState.epoch, drawn: { ...pageState.drawn } }),
    // Whether the app said it draws over the window (true, false), or hasn't said (undefined).
    drawn: (windowId: number | null | undefined) => (windowId == null ? undefined : pageState.drawn?.[windowId]),
    // Whether the app draws Margin around the window: linked or reconnecting, and not said
    // otherwise for it (shared/app-link.ts drawsWindow).
    drawsWindow: (windowId: number | null | undefined) => pageState.state !== 'off' && (windowId == null || pageState.drawn?.[windowId] !== false),
    // Whether the app hosts this copy's windows (`hosts`: above), and its word that it does (a hosted request of its).
    hosts: () => pageState.state !== 'off' && pageState.hosts === true,
    hosting() {
      if (pageState.state === 'off' || pageState.hosts === true) return;
      pageState = { ...pageState, hosts: true };
      note('the app hosts this copy\'s windows: its own archive and sleep passes stand aside');
      writePageState(0);
    },
    onPageState(cb: (state: string) => void) { listeners.add(cb); return () => listeners.delete(cb); },
    onDrawn(cb: (windowId: number, on: boolean) => void) { drawnListeners.add(cb); return () => drawnListeners.delete(cb); },
    profile: () => profile,
    acked: () => acked,
    rev: () => rev,
  };
}
