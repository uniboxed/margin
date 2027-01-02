// Chromium's capabilities: what Chrome, Edge, Brave and the other Chromium browsers can do, as shared code asks it
// (extension/shared/capabilities.ts). The Chromium build takes only this one (scripts/build.ts `#engine/capabilities`).
import type { Capabilities } from '../../shared/capabilities.ts';
import { NAVIGATION_DEFAULTS } from '../../shared/navigation-defaults.ts';

// Edge's user agent says `Edg/` (this build runs in both, and in the other Chromium browsers).
const inEdge = () => /\bEdg\//.test(globalThis.navigator?.userAgent ?? '');
// Brave's user agent is Chrome's; it says itself as `navigator.brave`, in pages and in the service worker (Brave
// 1.101.68, 2026-12-27).
const inBrave = () => 'brave' in (globalThis.navigator ?? {});

// Where Margin's app runs, by the browser's own word (its user agent): the Mac (`Macintosh`) and Windows
// (`Windows NT`). Chrome's and Edge's copies link to the app there, through its connector, over the same
// WebSocket as Safari's (docs/PROTOCOL.md "Transport (Chrome and Edge)").
const linksHere = () => /\b(?:Macintosh|Windows NT)\b/.test(globalThis.navigator?.userAgent ?? '');

export const capabilities: Capabilities = {
  name: 'chrome',
  repairHostedOnly: false,
  // Chrome provides tab.favIconUrl: no extra requests.
  fetchFavicons: false,
  // Chrome always gives ⌘T to the extension's new-tab page.
  newTabHint: false,
  sleepTabs: 'discard', // tabs.discard: Chrome loads the tab again as it's shown
  // Wheel deltas are in the page's zoomed pixels (Chromium divides them by
  // the page's zoom).
  zoomedWheel: true,
  // An extension may open beside the page, in the browser's side panel.
  sidePanels: true,
  ownPagesOver: () => /\bMacintosh\b/.test(globalThis.navigator?.userAgent ?? ''), // (not tried on Windows)
  // Brave goes down, all its pages with it, as a window closes that its settings' tab was moved to, whatever closes it (Brave
  // 1.101.68, 2026-12-27, headless and seen). Its other pages, and Chrome's settings, don't mind.
  ownPageMoves: () => !inBrave(),
  saysOpener: true,
  // No extension handler (Safari's set-up messages). Chrome and Edge still link to Margin's app on the Mac and
  // Windows, through its connector (linksApp, below).
  nativeApp: false,
  // Not needed (and a page-wide non-passive wheel listener costs scroll
  // performance in Chrome).
  blockGestures: false,
  // The engine is named as the browser's own, not by a guess at which (shared/search.ts engineLabel).
  search: 'browser',
  // Chrome's service worker opens WebSockets fine: no socket guard.
  socketInWorker: true,
  socketGuard: false,
  // (Margin.app starts Chrome with no window, where nothing else would start the service worker. A copy from a folder starts
  // at every start anyway, the store's doesn't: tests/e2e/chromium-start.test.ts.)
  listensForStart: true,
  // Chrome matches its commands before the page.
  pageCommandKeys: false,
  toolbarTint: false,
  // Chrome's; none for Edge (it opens that address as an error page) and Brave (it opens Chrome's page there, Google's
  // search on it, never Brave's): their own, `edge://newtab/` and `brave://newtab/`, are Margin's page again, left blank
  // there. Tested headless, Chrome 156 and Edge 2026-11-27, Brave 1.101.68 2026-12-27.
  ownNewTab: () => (inEdge() || inBrave() ? null : 'chrome://new-tab-page/'),
  navigationId: 'chrome',
  navigation: NAVIGATION_DEFAULTS.chrome,
  linksApp: linksHere,
  browser: () => (inEdge() ? 'edge' : inBrave() ? 'brave' : 'chrome'),
};
