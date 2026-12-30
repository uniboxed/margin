// The host adapter (PLAN.md §1, §2): everything the UI runtime (ui/runtime.ts)
// needs from where it runs, and nothing else. The runtime never talks to the
// browser: it reads the state, hears when it changes, sends requests, and
// says where the theme put the page, all through its host.
//
// Margin.app's overlay (Mac and Windows) implements it over its link (ui/host-app.ts); the
// theme tests use a mock (tests/theme/mock-host.ts).
import type { State } from '../../../types/margin';
import type { FeedbackDevice } from './picker/feedback.ts';
import type { LoadedTheme } from './theme-loader.ts';
import type { createToolbarTints } from './toolbar-tint.ts';
import type { createPageHistory } from './page-history.ts';
import type { PageBrowser } from './platform.ts';
import type { Answer, AskPush } from './ask/messages.ts';

/**
 * Where the theme put the page (ui/render.ts View.measure): `<m-page>`'s
 * content box as insets from the container's edges, its inner corner radius
 * (and each corner's), its border box (`outer`), and the container's size.
 */
export type Geometry = {
  insets: { left: number, top: number, right: number, bottom: number },
  radius: number,
  radii: number[],
  outer: { left: number, top: number, right: number, bottom: number, radius: number },
  container: { width: number, height: number },
  windowId?: number | null,
  mode?: string,
  /** Margin's own window: the colour the theme draws around each of the page's rounded corners (host-app.ts cornerFill). */
  fills?: (string | null)[] | null,
  /** Margin's own window: the colour the theme's loader draws in the page area while an item opens (ui/runtime.ts
   *  pageLoaderColor): the ground the app puts under the page area while it's `loading` (margin-core page `under`). */
  under?: string | null,
  /** Margin's own window: whether it's a page area for a hosted window (host-app.ts reportLayout; none said: as the app
   *  hosts now). One on its way to another theme's says it (ui/next-space.ts). */
  pageHosted?: boolean,
  /** A split shown in Margin's own window (docs/PEEK-SPLIT.md §4): its id, and each `<m-pane>`'s box in the
   *  container (x, y, width, height), by its pane's item, in the split's order (ui/render.ts View.measure). */
  split?: string,
  panes?: { id: string, rect: number[] }[],
};

/** How far to the side the page has moved, as it is and every pane with it (a look's bars may move it up or down too); null: laid
 *  out anew, which needs a fresh native layout. */
export function pageTranslation(a: Geometry, b: Geometry): number | null {
  const dx = b.insets.left - a.insets.left, dy = b.insets.top - a.insets.top;
  if (a.container.width !== b.container.width || a.container.height !== b.container.height
    || a.insets.bottom - b.insets.bottom !== dy || a.insets.right - b.insets.right !== dx
    || a.split !== b.split || a.panes?.length !== b.panes?.length) return null;
  if (!a.panes) return dx;
  for (const [i, pane] of a.panes.entries()) {
    const next = b.panes?.[i];
    if (!next || next.id !== pane.id || pane.rect.some((n, j) => n + ([dx, dy][j] ?? 0) !== next.rect[j])) return null;
  }
  return dx;
}

/**
 * The host adapter interface.
 *
 * - `getState()`: Margin's state as pages read it (shared/stored.ts
 *   fromStorage), or null before the first read;
 * - `onState(cb)`: `cb(state)` on every change worth drawing; returns the
 *   way to stop listening;
 * - `send(type, payload)`: a request to the background's handler `type`
 *   (background/handlers.ts); resolves with its result, or undefined when it
 *   failed or went unanswered;
 * - `reportLayout(geometry)`: the page's place, after every layout change;
 * - `platform`: { browser, os }, in the app its features and browsers (platform.ts);
 * - `windowId`, `tabId`: the browser window the UI is drawn for, and the tab
 *   it's drawn in (in pages; null in the app);
 * - `mode`: 'fullscreen' | 'windowed' | 'inpage';
 * - `focused`: the window is the one in front (left out: it is);
 * - `inNewTab`: drawn in Margin's new-tab page (the palette navigates it);
 * - `launcher`: drawn in Margin's new-tab page or its start page
 *   (#launcher): the launcher shows;
 * - `perform(name, arg)`: what only the host can do (the page's history in
 *   pages, the window's buttons in the app); false when it can't;
 * - `focusLauncherAtMount`: false: the launcher's field isn't focused as the
 *   runtime first draws (Margin.app's overlay isn't on screen then; the app
 *   says when: runtime.focusLauncher); left out, it is.
 */
export type Host = {
  getState(): (Partial<State> & Record<string, any>) | null,
  /** A palette-only reply changes just the search results. All other updates redraw normally. */
  onState(cb: (state: any, only?: 'palette') => void): () => void,
  send(type: string, payload?: Record<string, any>): Promise<any>,
  reportLayout(geometry: Geometry): void,
  readonly platform: { browser: string, os: string, features?: Record<string, any>, browsers?: readonly PageBrowser[] },
  readonly windowId: number | null,
  readonly tabId?: number | null,
  readonly mode?: 'fullscreen' | 'windowed' | 'inpage',
  /** Margin.app's: a new window, smaller than the display, nothing picked in it yet. */
  readonly smallWindow?: boolean,
  readonly focused?: boolean,
  readonly inNewTab?: boolean,
  readonly briefAsked?: boolean,
  readonly settingsAsked?: boolean,
  /** Margin.app's own window with the theme store in front (margin://themes: ui/theme-store/). */
  readonly themesAsked?: boolean,
  readonly startAsked?: boolean,
  readonly launcher?: boolean,
  /** Drawn in Margin.app's own window (ui/host-app.ts): Settings is a tab of its own there (margin://settings). */
  readonly appWindow?: boolean,
  /** The window supplies hover points even when a field or menu has the keys. */
  readonly windowHover?: boolean,
  /**
   * Where a space's picture is served, by its id (M2.9 step 7): Margin.app's `margin-app://app/background/<id>`; none
   * in a browser's extension (the background drawn without it there). `small`: for a card, a few hundred points of it.
   */
  pictureUrl?(id: string, small?: boolean): string | null,
  /**
   * The device the person's gesture comes from, whether a trackpad that plays haptics is there, and whether the system
   * plays its interface sounds (Margin.app on the Mac, M2.9 step 6: Edit Theme Color's ticks); none elsewhere.
   */
  readonly feedbackDevice?: FeedbackDevice | null,
  /**
   * The system's light or dark, as the host says it (Margin.app: its web view draws in the shown space's own light or
   * dark, so the page's media query is that, not the system's); none elsewhere (the page's media query is the system's).
   * A space that follows the system, drawn beside the shown one (a swipe) or on its Library card, is drawn in it.
   */
  readonly systemDark?: boolean | null,
  /** What's typed in the palette, at each change (Margin.app's own window: the engine's suggestions for it, ui/host-app.ts). */
  suggest?(query: string): void,
  /**
   * A row picked in the palette for what was typed (Margin.app's own window: the core learns it, library/learned.rs;
   * `key`: the row's, shared/search.ts PaletteItem `key`). Nowhere else: a browser's extension learns nothing.
   */
  picked?(query: string, key: string): void,
  /**
   * Margin's own history (Margin.app's own window: margin-core library/history.rs). `searchHistory`: what's typed in
   * the palette, at each change (the core's best pages for it come as the state's `history`); `forgetHistory`: a
   * history row's ✕ ("Delete Suggestion"), its page's visits removed; `clearHistory`: Settings' Clear History… for a
   * range (`hour`, `today`, `all`), answered with how many visits went (undefined: not reached).
   */
  searchHistory?(query: string): void,
  forgetHistory?(url: string): void,
  clearHistory?(range: 'hour' | 'today' | 'all'): Promise<number | undefined>,
  /** A space transition (ui/space-transitions.ts) played over the window as it is (Settings' Preview): false, not shown. */
  previewTransition?(style: string): Promise<boolean>,
  /** Why the last request failed, if it did just now (taken once): Margin.app's (ui/host-app.ts). */
  takeFailure?(): { type: string, error: string } | null,
  /**
   * Margin.app's own window (ui/host-app.ts): the page card's state, on the theme's root as `m-page-state`.
   * `shown`: a hosted window shows through the page's place; `loading`: an item is being opened there
   * (`pageOpening`: its name), the card opaque with the loader; `empty`: nothing to show, the launcher.
   * Undefined in every other host (the page is the browser's own).
   */
  readonly pageState?: 'empty' | 'loading' | 'shown' | 'elsewhere' | 'minimized' | 'outside' | 'failed',
  readonly pageOpening?: string | null,
  /** The app whose icon the loader shows (its bundle id: the app's, or the browser's for a web item), as the app says it. */
  readonly pageOpeningBundleId?: string | null,
  /** Margin's start (its default browser starting first): the loader's own words ("Getting you started…"). */
  readonly pageStarting?: boolean,
  /** Margin's start held up (its default browser not ready within its limit, or its extension didn't connect): what's wrong, in Margin's words; the start screen offers Try Again and Continue Without Safari. Null: not held up. */
  readonly pageStuck?: string | null,
  /** The browser's copy asked to show the item opening is slow (`loading`, not Margin's start): "Safari is taking a while…" under the loader. */
  readonly pageSlow?: boolean,
  /** The minimized card's window can be brought back (its Show it here): only while `pageState` is `minimized`. */
  readonly pageRestorable?: boolean,
  /** On the `outside` and `failed` cards: what a quit waits for, or why it couldn't be shown (page-card.ts has the words). Null: none to tell. */
  readonly pageWhy?: string | null,
  readonly outsideActivates?: boolean,
  /** A split's panes are tiles in Margin's Space (macOS's single-Space route): a cut pane's window across starts at its pane's start, its rest past the pane's end (margin-core `pane_frame`). */
  readonly paneTiles?: boolean,
  /** Its item in another Margin window (`elsewhere`), a web page: that page as Safari last showed it (a JPEG or PNG data URL), drawn faded under the card's words. */
  readonly pagePicture?: string | null,
  /** The quiet loader (`loading` only a browser bringing an open tab in front, margin-core session/quiet_loader.rs): each item's page's colour (`#rrggbb`, null: not known) drawn over the loader for `after` seconds. Null: the loader as it is. */
  readonly pageQuiet?: { after: number, fills: { item: string, color: string | null }[] } | null,
  readonly toolbarTints?: ReturnType<typeof createToolbarTints>,
  readonly pageHistory?: ReturnType<typeof createPageHistory>,
  readonly focusLauncherAtMount?: boolean,
  /** The last layout reported (the page's place), where the host keeps it. */
  readonly layout?: Geometry | null,
  /** Margin.app's own window: the hosted window's own minimum width (0 or undefined: none), the page area's floor in a drag. */
  readonly pageMinWidth?: number,
  perform?(name: string, arg?: any): boolean,
  /** Ask, the AIs and a theme's list of changes (Margin.app's own window: ui/ask/messages.ts, ui/theme-edit/messages.ts):
   *  one asked, with the app's answer; `onAsk`: what the app says by itself, until it's let go. */
  ask?(name: string, arg?: any): Promise<Answer>,
  onAsk?(take: (msg: AskPush) => void): () => void,
  /** The script of Ask's panel (ui/ask/index.ts), read once, when the panel is first opened; null: it isn't there. */
  onImport?(take: (msg: import('./start/messages.ts').Push) => void): () => void,
  startScript?(): Promise<{ startPage: typeof import('./start/page.ts').startPage } | null>,
  askScript?(): Promise<{ askPanel: typeof import('./ask/panel.ts').askPanel, settingsAI?: typeof import('./ask/embedded.ts').settingsAI, storeEditor?: typeof import('./theme-edit/store.ts').storeEditor } | null>,
  // Margin.app's imported themes (ui/host-app.ts), for Settings' Remove prompt.
  readonly userThemes?: any[],
  /** Read the saved theme's CSS for the local Share confirmation. */
  shareCSS?(id: string): Promise<string | undefined>,
  /** One of the themes people add, as the app keeps it (JSON: ui/theme-store/drawing.ts StoredPackage), for the theme store to draw. */
  themePackage?(id: string): Promise<string | undefined>,
  /** A theme beside the window's own, for its page in the theme store (ui/theme-store/worn.ts): as it's kept, else once it's
   *  read (null: it can't be). Held until the next one asked for, or none. */
  wearTheme?(id: string | null): LoadedTheme | null | Promise<LoadedTheme | null>,
  /** The window's own theme read and drawn anew: another shape of window was asked for, or other icons. */
  redrawTheme?(): void,
  // Margin.app's theme store as its page shows it (`{ state, rows, message }`), for its Report prompt.
  readonly themeStore?: any,
};
