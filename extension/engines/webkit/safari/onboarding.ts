// What only the extension can see of Margin's place in Safari, told to Margin's
// Mac app (native messaging: the app's extension handler passes it on to the app,
// while the app is open, as a distributed notification other apps on the Mac could
// listen to too): whether it's allowed on every website, which Settings › Browser
// shows (app/platforms/macos/shell/ShellBrowsers.swift `hearsSafariSetup`); and new
// tabs and windows opening Margin's page, ⌘T reaching Margin, which the set-up window
// asked for until 2026-12-28 and nobody reads now.
// What's sent: whether Margin may run on every website, and the names of a
// few events with their time. No addresses, no page content. Safari only
// (capabilities.nativeApp); without the app (a temporary extension) the messages
// just fail.
//
// The app can't call the extension, so the extension can't know when it
// opens: events always go (they come from the user: ⌘T, a new tab or
// window); access goes when it changes, and again until the app has heard it
// (on page loads, less and less often while the app stays closed, and at once
// when an event finds it open). Until Margin is allowed everywhere it's looked at every
// few seconds (`watchAccess`): no event says so when it's allowed in Safari's settings, where
// Margin's set-up sends the person, and that step has to tick itself as they do it.
import { capabilities } from '../../../shared/capabilities.ts';
import { api } from '../../../background/store.ts';

const APP = 'com.unibox.margin';
// Every website, as Safari's "every website" grants it. ('<all_urls>' takes in file: and more, and stays not granted: asked
// for, it said no on every Mac, 2026-12-31.)
const EVERYWHERE = { origins: ['*://*/*'] };
const WATCH_MS = [2000, 30_000]; // not allowed yet: looked at this often, and more slowly once it's been this long…
const WATCH_FIRST_MS = 10 * 60_000; // …since the background started, or access was taken back
const REPLY_MS = 3000; // Safari may never answer a message sent while other profiles' copies send theirs (background/link.ts)
const ACCESS_EVERY_MS = 30_000; // a page loading re-checks access at most this often (grants from Safari's own controls send no event)
const RETRY_MS = [15_000, 5 * 60_000]; // access the app didn't hear: tried again after this long, doubling up to the second
const SAME_EVENT_MS = 1000; // one event, reported from two places (the new-tab page's own report and the tab's creation)

let heard: boolean | null = null; // the access the app last heard (null: not heard)
let tried: boolean | null = null; // the access last sent, heard or not
let retryMs = 0;
let retryAt = 0;
let accessCheckedAt = 0;
const lastEvent = new Map();

const enabled = () => !!capabilities?.nativeApp && typeof api.runtime?.sendNativeMessage === 'function';

// Whether the app was open to hear it (the handler says).
async function send(message: { type: string; allSites: any; } | { type: string; name: any; }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const none = new Promise<null>((resolve) => { timer = setTimeout(resolve, REPLY_MS, null); });
    const reply = await Promise.race([api.runtime.sendNativeMessage(APP, { v: 1, ...message, at: Date.now() }), none]);
    return reply?.appOpen === true;
  } catch {
    return false; // no app (a temporary extension), or it failed
  } finally {
    clearTimeout(timer);
  }
}

// Whether Margin may run on every website: when it changed, or the app hasn't
// heard it yet.
export async function reportAccess({ force = false } = {}) {
  if (!enabled()) return;
  accessCheckedAt = Date.now();
  const all = await api.permissions.contains(EVERYWHERE).catch(() => null);
  if (all === false) watchAccess();
  if (all == null || (all === heard && !force)) return;
  if (!force && heard === null && all === tried && Date.now() < retryAt) return; // the app was closed: not yet (a change goes at once)
  tried = all;
  if (await send({ type: 'status', allSites: all })) {
    heard = all;
    retryMs = 0;
    retryAt = 0;
  } else {
    heard = null;
    retryMs = Math.min(Math.max(retryMs * 2, RETRY_MS[0]), RETRY_MS[1]);
    retryAt = Date.now() + retryMs;
  }
}

// Looked at until it's allowed and the app has heard so; allowed and not heard (its message lost, or the app closed), a few
// times more, and from then on as pages load. (One at a time; the background stopped and started again asks anew.)
const TRIES = 4;
let watching = false;
export function watchAccess(since = Date.now()) {
  if (watching || !enabled()) return;
  watching = true;
  let left = TRIES;
  const again = () => {
    const wait = tried === true ? Math.max(retryAt - Date.now(), WATCH_MS[0]) : WATCH_MS[Date.now() - since < WATCH_FIRST_MS ? 0 : 1];
    const timer: any = setTimeout(async () => {
      await reportAccess();
      if (heard === true || tried === true && --left <= 0) watching = false;
      else again();
    }, wait);
    timer?.unref?.(); // (Node's, in the tests: nothing waits for it there)
  };
  again();
}

// A page loaded: a chance to notice access granted from Safari's own controls.
export function pageLoaded() {
  if (Date.now() - accessCheckedAt >= ACCESS_EVERY_MS) void reportAccess();
}

// 'cmdTKey' (⌘T reached Margin), 'safariNewTab' (Safari's own New Tab made a
// tab: ⌘T not moved yet, its + button, its File menu), 'marginNewWindowPage' /
// 'marginNewTabPage' (Safari opened Margin's page for a new window / tab),
// 'otherNewTabPage' (a new tab from nothing opened a web page: Safari's
// homepage, or a link from another app), 'homepageNewTab' (the same page
// twice: Safari's homepage, most likely).
export function reportEvent(name: string) {
  if (!enabled()) return;
  const now = Date.now();
  if (now - (lastEvent.get(name) ?? 0) < SAME_EVENT_MS) return;
  lastEvent.set(name, now);
  void send({ type: 'event', name }).then((open) => {
    if (open && heard === null) void reportAccess({ force: true });
  });
}
