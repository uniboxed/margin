// What differs between browsers, as what each one can do: its engine's capabilities (capabilities.ts in
// extension/engines/webkit/safari/, chromium/ and gecko/) answer, and shared code asks them, never which
// browser this is. A build resolves `#engine/capabilities` to its own engine's only (scripts/build.ts), so the
// other's aren't in it; unbuilt (unit tests), extension/shared/any-engine-capabilities.ts picks one from the
// extension's own URL scheme.
import { capabilities } from '#engine/capabilities';
import type { NavigationId } from './navigation-defaults.ts';

type Navigation = { readonly nextTab: string, readonly prevTab: string, readonly nextSpace: string, readonly prevSpace: string };
export type Capabilities = {
  // The build's name, as saved data and the link know it (one Chromium build runs in Chrome, Edge and the rest).
  name: 'safari' | 'chrome' | 'firefox',
  // On a live app link, avoid probing pages in windows the browser restored for itself.
  repairHostedOnly: boolean,
  fetchFavicons: boolean,
  newTabHint: boolean,
  sleepTabs: 'close' | 'discard',
  zoomedWheel: boolean,
  sidePanels: boolean,
  // Where its own pages (settings, a page's source) are tabs, which a popup takes none of: they come in a window over the
  // item's page (background/hosted.ts `ownPage`).
  ownPagesOver: () => boolean,
  // Whether that page's tab may move to that window, else its address is opened there anew and the tab closed.
  ownPageMoves: () => boolean,
  // Whether it says which page opened a new tab or window (`openerTabId`, webNavigation.onCreatedNavigationTarget). Where it
  // doesn't, a private page's links say it themselves (background/private-pages.ts `linksAside`).
  saysOpener: boolean,
  nativeApp: boolean,
  blockGestures: boolean,
  search: 'app' | 'browser',
  // The link's socket (background/link.ts): opened from a worker too, and its guard.
  socketInWorker: boolean,
  socketGuard: boolean,
  // Its background starts with the browser only when it listens for that (background.ts `onStartup`).
  listensForStart: boolean,
  // Margin's page listener also takes the manifest commands' keys (shared/shortcuts.ts commandKeys).
  pageCommandKeys: boolean,
  // Its page says its colour to the app (`toolbarTint`), for the toolbar drawn over it.
  toolbarTint: boolean,
  // Its own new tab's address, for a new tab Margin.app doesn't take (newtab/newtab.ts); null: none it opens, left blank.
  ownNewTab: () => string | null,
  // Its default shortcuts, and the id its settings save them under (shared/navigation-defaults.ts).
  navigationId: NavigationId,
  navigation: Navigation,
  // Whether this copy links to Margin's app (Safari's always, Chrome's and Edge's on the Mac and Windows, Firefox's on the Mac), and the
  // browser it runs in, as the link names it.
  linksApp: () => boolean,
  browser: () => BrowserName,
};
export type BrowserName = 'safari' | 'chrome' | 'edge' | 'brave' | 'firefox';

// This build's (its engine's object itself, one binding in the bundle).
export { capabilities };
// Whether this copy links to Margin's app: Safari's always (`nativeApp`: its extension handler), Chrome's and Edge's
// on the Mac and Windows, Firefox's on the Mac (the app's connector, started by native messaging).
export const linksApp = () => !!capabilities?.linksApp();
// The browser this copy runs in, as the link names it.
export const browserName = (): BrowserName => capabilities.browser();

// Also on the global, for the console and the E2E tests.
(globalThis.Margin ??= {}).capabilities = capabilities;
