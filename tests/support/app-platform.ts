// What Margin's page is told of the app in tests (its hello's `platform`: margin-core page/hello.rs): the Mac's and
// Windows' own features and the browsers, as the Rust has them (tests/one-table.test.ts compares each with it).
import { FEATURES, type Feature } from '../../app/shared/ui/platform.ts';

/** Built, and on no OS yet: a test that wants one says so in its own hello. */
export const LATER_FEATURES: readonly Feature[] = ['ask', 'themeChanges'];
export const MAC_FEATURES: readonly Feature[] = FEATURES.filter((f) => f !== 'openAtSignIn' && !LATER_FEATURES.includes(f));
export const WINDOWS_FEATURES: readonly Feature[] = ['defaultBrowser', 'openAtSignIn', 'windowLook'];
export const PAGE_BROWSERS = [
  { id: 'safari', name: 'Safari', engine: 'webkit', tabbed: true, bundle: 'com.apple.Safari' },
  { id: 'chrome', name: 'Chrome', engine: 'chromium', tabbed: false, bundle: 'com.google.Chrome' },
  { id: 'edge', name: 'Edge', engine: 'chromium', tabbed: false, bundle: 'com.microsoft.edgemac' },
  { id: 'brave', name: 'Brave', engine: 'chromium', tabbed: false, bundle: 'com.brave.Browser' },
  { id: 'firefox', name: 'Firefox', engine: 'gecko', tabbed: false, bundle: 'org.mozilla.firefox' },
];

/** A hello's `platform` as Margin.app on the Mac says it. */
export const MAC = { browser: 'safari', os: 'mac', app: true, features: MAC_FEATURES, browsers: PAGE_BROWSERS };
/** The same as Margin for Windows says it. */
export const WINDOWS = { browser: 'edge', os: 'windows', app: true, features: WINDOWS_FEATURES, browsers: PAGE_BROWSERS };
/** The features the page's own drawing asks for (ui/runtime.ts, ui/behaviors/), as the Mac's window has them. */
export const MAC_DRAWN = { liveResize: true, pageToolbar: true, mediaFolders: true, easelFiles: true };
