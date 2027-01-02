// Gecko's capabilities: what Firefox can do, as shared code asks it (extension/shared/capabilities.ts). The Gecko build
// takes only this one (scripts/build.ts `#engine/capabilities`).
import type { Capabilities } from '../../shared/capabilities.ts';
import { NAVIGATION_DEFAULTS } from '../../shared/navigation-defaults.ts';

// Where Margin's app hosts Firefox: the Mac (`Macintosh` in its user agent). Its copy links to the app there through
// Margin's connector, as Chrome's and Edge's do.
const linksHere = () => /\bMacintosh\b/.test(globalThis.navigator?.userAgent ?? '');

export const capabilities: Capabilities = {
  name: 'firefox',
  repairHostedOnly: false,
  // Firefox provides tab.favIconUrl: no extra requests.
  fetchFavicons: false,
  newTabHint: false,
  sleepTabs: 'discard', // tabs.discard: Firefox loads the tab again as it's shown
  // Wheel deltas are in the page's zoomed pixels, as in Chromium.
  zoomedWheel: true,
  // (An extension's sidebar is in Firefox's ordinary windows only: a page's window here has none.)
  sidePanels: false,
  ownPagesOver: linksHere,
  ownPageMoves: () => true,
  saysOpener: true,
  nativeApp: false,
  blockGestures: false,
  // The engine is named as the browser's own (as Chrome's).
  search: 'browser',
  // Its background is a page (an event page): sockets as anywhere.
  socketInWorker: false,
  socketGuard: false,
  listensForStart: true,
  pageCommandKeys: false,
  toolbarTint: false,
  ownNewTab: () => null,
  navigationId: 'chrome',
  navigation: NAVIGATION_DEFAULTS.chrome,
  linksApp: linksHere,
  browser: () => 'firefox',
};
