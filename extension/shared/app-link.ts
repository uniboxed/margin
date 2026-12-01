// What pages know of Margin.app's link (docs/PROTOCOL.md), from storage.local
// `appLink`, which the background's link client (background/link.ts) writes:
// { state, epoch, at, drawn, why? }.
//
// - `state`: 'linked' (the app draws Margin's UI around this copy's
//   windows), 'reconnecting' (the link dropped a moment ago and is being
//   tried again: the app keeps the last picture dimmed meanwhile), 'off' (no
//   app). No page draws Margin's UI in any state (Margin 2 Phase 2 step 5),
//   and no page has a box (removed 2026-11-16: DECISIONS.md "Hosted only").
// - `why` (only while 'off'): 'no-link' when Margin.app is running but sent
//   no link (the new-tab page says it isn't answering); 'sockets-off' when
//   the copy's socket guard turned its link off (background/link.ts), with
//   `offAt` and, for a 24 h off, `offUntil` (the new-tab page says so, with
//   Try again); absent otherwise.
// - `drawn`: whether the app draws over each window (`drawn` messages, this
//   link's epoch only): { [windowId]: boolean }. False: Margin.app draws
//   nothing over that window (the person's own: the Mac's Margin.app says so of
//   every window it doesn't host), so Margin does nothing there, as with no app
//   linked (DECISIONS.md "Nothing outside Margin's windows"). Missing: not said
//   (yet, an older app, or Windows' overlay shell, which says nothing): as drawn.
// - `ownKeys`: the app's welcome said it holds Margin's keys itself, from its
//   own settings, in each window it draws (the Mac's Margin.app: Carbon hot
//   keys, which reach it before any page). Absent: not so (Windows' overlay
//   shell, an older app, the tests' fake app): the pages' listener is how the
//   navigation keys work there.
// - `hosts`: the app hosts this copy's windows (background/link.ts `hosting`):
//   its items, their sleep and archive are the app's, not the copy's passes.
//
// Pure: content scripts, the new-tab page and the background use it.

export const APP_LINK_KEY = 'appLink';

/** Whether the app draws Margin around the window (or will again in a moment). */
export const appDraws = (link: any) => link?.state === 'linked' || link?.state === 'reconnecting';

/** Whether the app said it draws nothing over the window (`drawn` false). */
export const undrawn = (link: any, windowId: number | null | undefined) => windowId != null && link?.drawn?.[windowId] === false;
/**
 * Whether the app draws Margin around this window: it draws (appDraws) and
 * hasn't said it draws nothing over the window. The keys a page or the
 * background hears there are left to the app only then.
 * */
export const drawsWindow = (link: any, windowId: number | null | undefined) => appDraws(link) && !undrawn(link, windowId);

/**
 * Whether the app holds Margin's keys itself in this window (it draws it, and its welcome said `ownKeys`): a page's
 * navigation listener stands aside there, so a key moved in Margin.app's own Settings never acts from the copy's
 * (shared/shortcuts.ts installNavigation `standAside`, through pageKeysAside).
 * */
export const appHoldsKeys = (link: any, windowId: number | null | undefined) => link?.ownKeys === true && drawsWindow(link, windowId);

/**
 * Whether a page's navigation listener stands aside in this window (shared/shortcuts.ts installNavigation
 * `standAside`): a window the app doesn't draw (the person's own, or no app linked, or the link not known yet: the
 * browser as it is without Margin, Safari's ⌥⌘ arrows its own tab keys: DECISIONS.md "Nothing outside Margin's
 * windows"), or one where the app holds Margin's keys itself (appHoldsKeys). Only where the app draws and leaves the
 * keys to the pages (Windows' overlay shell, an older app) does the listener take them.
 * */
export const pageKeysAside = (link: any, windowId: number | null | undefined) => !drawsWindow(link, windowId) || appHoldsKeys(link, windowId);
