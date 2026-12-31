// The UI runtime (PLAN.md §2): Margin's own code around a theme. It mounts a
// loaded theme (ui/theme-loader.ts) into a shadow root or a document, keeps
// the UI's own state (the sidebar, the palette, menus, the editor, a name
// being edited), rebuilds the view model (ui/view-model.ts) from its host's
// state and that, renders it (ui/render.ts), reports where `<m-page>` sits
// to the host after every layout change, turns the theme's clicks into
// checked requests (ui/actions.ts) sent through the host (ui/host.ts), and
// runs the behaviors a theme opts into with attributes (ui/behaviors/: the
// palette's keys, peek, resize, menus, renaming, drag and drop, scroll
// memory, the space swipe, presses). Nothing here touches a browser API but
// the DOM it draws in: the host does the rest.
//
// What's shown before the state says so (as today's sidebar does): a folder
// or space renamed, Keep open turned on or off, a space switched to, a
// sidebar width being dragged. Each lasts until the state agrees, or a few
// seconds (the request failed: back to what the state says).
import { stepsFor } from './browsers/steps.ts';
import { markCopied } from './copied-mark.ts';
import { ACCESS_NOTICE, isPrivateWindow, KEEPS_NOTHING, privateMay } from './private-window.ts';
import { colorIsPaint, newSpaceTheme, spaceDark, spaceScheme, spaceThemeId, spaceThemesOn, themeChoices, themeColor } from './space-theme.ts';
import { chosenOf } from './theme-options.ts';
import { wearing, wornId, type Worn } from './theme-names.ts';
import { arcadiaBuilt, isPackaged, PACKAGE_THEMES } from './themes/packages.ts';
import { hexToRgb } from './color.ts';
import { cardGround, knowsGround, paintsCards, themeGround, type ThemeGround } from './theme-grounds.ts';
import { nameShown } from './made-themes.ts';
import type { ArtOf } from './ground-art.ts';
import { groundAround, topColors, topTextures, type Ground, type TopGround } from './top-ground.ts';
import { readOwnLook, type OwnLook } from './own-tokens.ts';
import { pageTranslation, type Host } from './host.ts';
import type { LoadedTheme } from './theme-loader.ts';
import type { LookMarks } from './look-marks.ts';
import type { UiState, ViewModel } from './view-model.ts';
import type { SpaceBackground, State } from '../../../types/margin';
import { View, type Layout, type ViewOptions } from './render.ts';
import { startSettingsPage, type SettingsView } from './settings-switch.ts';
import { holeOf, parseColor } from './space-switch-motion.ts';
import { createBackground } from './background.ts';
import { appearanceOf, drawsBackdrop, type Backdrop } from './background-look.ts';
import type { PageBox } from './background.ts';
import { livePanes, openingsIn } from './live-panes.ts';
import { checkCssValue, checkIconUrl, iconFailed } from './sanitize.ts';
import { chosenSide, sidebarSide } from './sidebar-side.ts';
import { ownToolbar, TOOLBAR_KEY, toolbarShown } from './toolbar-shown.ts';
import { buildViewModel, updatePalette, selectPaletteRow, letGoWords, paletteItems, LIBRARY_SECTIONS } from './view-model.ts';
import { BEHAVIOR_ONLY, checkAction, contextFromState, requestFor } from './actions.ts';
import { paletteWay, type PaletteWay } from '../../../extension/shared/palette-ways.ts';
import { hoverSelector } from './hover-marks.ts';
import { isLocalAddress, keptRow } from '../../../extension/shared/search.ts';
import { resolveSettings } from './theme-loader.ts';
import { sidebarWithin, themeOwnSettings } from './theme-schema.ts';
import { menuItems } from './behaviors/menu-items.ts';
import * as V from '../../../extension/shared/view.ts';
import { createSwitching, NEW_TAB, opensNewTab } from '../../../extension/shared/switching.ts';
import { installPalette } from './behaviors/palette.ts';
import { installPeek, type PeekKept } from './behaviors/peek.ts';
import { installCard } from './behaviors/card.ts';
import { installResize } from './behaviors/resize.ts';
import { installMenus } from './behaviors/menus.ts';
import { installHover } from './behaviors/hover.ts';
import { installHints } from './behaviors/hints.ts';
import { installFolderCard } from './behaviors/folder-card.ts';
import { installPrompts } from './behaviors/prompts.ts';
import { installSplit } from './behaviors/split.ts';
import { installToolbar } from './behaviors/toolbar.ts';
import { installChrome } from './behaviors/chrome.ts';
import { installRename } from './behaviors/rename.ts';
import { installRowKeys } from './behaviors/row-keys.ts';
import { installEditor } from './behaviors/editor.ts';
import { installIconPicker } from './behaviors/icon-picker.ts';
import { installAppIcon } from './behaviors/app-icon.ts';
import { installLibraryPanels } from './behaviors/library-panels.ts';
import { installActivity } from './behaviors/activity.ts';
import { installAddOns } from './behaviors/add-ons.ts';
import { installStart } from './behaviors/start.ts';
import { installAsk, type AskFocus } from './behaviors/ask.ts';
import { installBoosts } from './behaviors/boosts.ts';
import { easelLink, markdownLink } from './easel-art.ts';
import { installThemeStore } from './theme-store/page.ts';
import { installEasels } from './behaviors/easels.ts';
import { installEnds } from './behaviors/ends.ts';
import { installSpaceOrder } from './behaviors/space-order.ts';
import { installLibrarySpaces } from './behaviors/library-spaces.ts';
import { installDownloads } from './behaviors/downloads.ts';
import { installDrag } from './behaviors/drag.ts';
import { installScroll } from './behaviors/scroll.ts';
import { installSwipe } from './behaviors/swipe.ts';
import { installPress } from './behaviors/press.ts';
import { installTabSelection } from './behaviors/tab-selection.ts';
import { installTabKeys } from './behaviors/tab-keys.ts';
import { installSettings } from './behaviors/settings.ts';
import { installEmpty } from './behaviors/empty.ts';
import { frontRow } from './shortcut-targets.ts';
import { installUndo } from './behaviors/undo.ts';
import { installFit } from './behaviors/fit.ts';
import { installClock } from './behaviors/clock.ts';
import { emptySpot } from './empty.ts';
import { installBackgroundPicker } from './behaviors/background-picker.ts';
import { createTickFeedback, feedbackSetting } from './picker/feedback.ts';
import { pickerItemIds } from './picker/view.ts';
import { createIntents } from './intents.ts';
import { afterClearRow, spaceFrontRow } from './picks.ts';
import type { NextSpaces } from './next-space.ts';
import type { Front } from './intents.ts';
import { createRowMotion } from './row-motion.ts';
import { createRoomMotion } from './room-motion.ts';
import { browserOfBundle, pageCard, slowWords, type PageCard } from './page-card.ts';

/** `run`: what its button does; `instead`: the one it takes the place of for good (an Undo's, by a newer Undo). */
export type ToastOptions = { ms?: number, action?: { label: string, run: () => void } | null, instead?: string | null };

const CLOSED_PALETTE = Object.freeze({ open: false, query: '', selected: 0, newTab: false, selectAll: false });
// How long a toast stays: 1.8 s for a few words, a sentence as long as it takes to read (up to 6 s).
const toastMs = (text: string) => (text.length <= 24 ? 1800 : Math.min(6000, 2600 + text.length * 35));
// How long the quiet loader's fill takes to fade out over the page shown (BASE_CSS's .12 s and a little): gone by then
// even with no frame to end its fade.
const QUIET_LEAVE_MS = 300;
// What's shown ahead of the state lasts this long at most (sidebar.js SHOWN_SPACE_MS).
const PENDING_MS = 3000;
// The page was shown this recently: its own tab's space until the state
// records it's in front (content/core.ts JUST_SHOWN_MS, shared/view.ts sidebar).
const JUST_SHOWN_MS = 2000;
// The palette opened for a new tab: "+ New Tab" stays highlighted this long
// after a choice that shows another tab, or until the page is hidden
// (content/palette.js newTabCloser).
const NEW_TAB_HOLD_MS = 1500;
// What shows something in the page area or the sidebar, for the Library's Spaces, which cover both.
const LEAVES_SPACES = new Set(['tab.activate', 'pin.open', 'favorite.open', 'tab.new', 'themes.open', 'settings.open', 'import.open', 'setup.open']);
const SHOWS_ANOTHER_TAB = new Set(['activateTab', 'newTab', 'openPin', 'restoreArchive', 'search', 'openLauncher', 'openMarginPage']);
const SWITCH_REQUESTS = new Set(['activateTab', 'openPin', 'openFavorite', 'setSpace']);
// What a theme's address and its buttons do while a preview's card is up (`vm.address.preview`): its page's.
const IN_CARD: Record<string, string | undefined> = { 'nav.back': 'preview.back', 'nav.forward': 'preview.forward', 'nav.reload': 'preview.reload', 'nav.reloadOrStop': 'preview.reload', 'tab.copyUrl': 'preview.copyUrl' };
// Rows a ⌃-click opens the menu on rather than runs (the Mac's right-click).
const ROW_ACTIONS = new Set(['tab.activate', 'split.focus', 'pin.open', 'favorite.open', 'folder.toggle']);

// The UI's own state (always with a palette: closed, or as it's open).
type Ui = UiState & { palette: NonNullable<UiState['palette']> } & Record<string, any>;
// The stored state, as the host has it.
type HostState = ReturnType<Host['getState']>;
// What each behavior is given (ui/behaviors/): the runtime's parts, and what it does for them (createRuntime).
export type Rt = {
  host: Host, theme: LoadedTheme, themeInfo: Readonly<{ id: string, worn: string, name: string, settings: Record<string, any>, layout?: Record<string, any>, marks?: LookMarks | null }>,
  view: View, doc: Document, win: Window & typeof globalThis, container: ShadowRoot | Document,
  /** Margin's pixels per page pixel. */
  scale: () => number,
  readonly vm: ViewModel | null,
  readonly ui: Ui,
  readonly state: HostState,
  viewState: () => HostState,
  selectPalette: (index: number) => void,
  setUi: (patch: Partial<UiState> & Record<string, any>) => ViewModel | null,
  render: () => ViewModel | null,
  dispatch: (name: string, arg: any, origin?: 'theme' | 'behavior' | 'menu', info?: any) => any,
  send: (type: string, payload: Record<string, any>) => Promise<any>,
  refuse: (name: string, arg: any, reason: string) => boolean,
  warn: (message: string) => void,
  runQuery: (query: string) => any,
  windowId: () => number | null,
  ownTab: () => number | null,
  frontTab: () => number | null,
  /** The space shown is still to be drawn in its own theme, by another runtime. */
  themeWaits: () => boolean,
  switchSpace: (spaceId: string, payload: Record<string, any>) => Promise<any> | null,
  /** Whether the toolbar is shown in this theme (ui/toolbar-shown.ts), a press ahead of the state counted. */
  toolbarShown: () => boolean,
  /** The space asked of the app for this window, else the one shown (a slide keeps the one it leaves shown meanwhile). */
  readonly spaceAsked: string | null,
  /** A row highlighted with nothing asked for (null: none): the tab keys going past it (behaviors/tab-keys.ts). True: a change. */
  pass(row: Front | null, draw?: boolean): boolean,
  holdSpace(spaceId: string, ms: number): void,
  switching: ReturnType<typeof createSwitching>,
  readonly lastToggle: { folderId: string, wasOpen: boolean, at: number } | null,
  setThemeSettings(values: Record<string, any> | null, options?: { live?: boolean }): void,
  busy: (...except: unknown[]) => boolean,
  listen(target: EventTarget, type: string, fn: (e: any) => void, options?: boolean | AddEventListenerOptions): void,
  later(fn: () => void, ms: number): ReturnType<typeof setTimeout>,
  cancel(id: ReturnType<typeof setTimeout> | null | undefined): void,
  readonly destroyed: boolean,
  spaceView(id: string): ViewModel | null,
  /** The space `to` sliding in, `progress` (0 to 1) of the way as drawn (null: none): its background drawn over this
   *  one's, its colour on the theme's root for a theme that mixes it in. True while something is blended. */
  blendSpace(to: string | null, progress: number): boolean,
  /** That background goes on to `to` (0 or 1) by itself with the slide, whatever the page does; null: by `blendSpace` again. */
  playSpace(run: { ms: number, easing: string, to: number } | null): void,
  /** The space marked as the one shown in the list of them, before it's drawn (null: as the state has it). */
  markSpace(id: string | null): void,
  /** The spaces of other themes, drawn in their own to come in once they've slid in (ui/next-space.ts); null: none here, or this is one. */
  next: NextSpaces | null,
  /** A still drawing (`createRuntime`'s `still`): nothing listened to, nothing made ahead. */
  still: boolean,
  slidePage(on: boolean): void,
  resizePage(on: boolean): void,
  /** What theme `id` draws under itself in the space shown (Liquid Glass's silk: ui/ground-art.ts); null: nothing. */
  drawingUnder(theme: Worn): ArtOf | null,
  /** Whether a space sliding in changes anything drawn (the theme mixes its colour, or a background shows). */
  blendsSpaces(): boolean,
  /** A short note at the top of the window (the `toast` part, or Margin's own), for `ms` (else by how long its words are);
   *  `action`: its one button, gone with it once pressed. Its id. */
  showToast(text: string, options?: number | ToastOptions): string | null,
  /** That toast gone, shown or covered by another (one with a button comes back after what covered it). */
  hideToast(id: string | null): void,
  /** A page card's button, or a pane's box's (ui/page-card.ts); `again`: its item asked for again. */
  runCard(card: PageCard, again: () => void): void,
  /** The light or dark an app's loader is drawn in where the space's differs, by its bundle id; and that put on a loader. */
  loaderScheme(bundleId: string | null | undefined): 'dark' | 'light' | null,
  followScheme(el: Element | null | undefined, scheme: 'dark' | 'light' | null): void,
  /** The palette as the host's palette key opens it (`paletteKeyOptions`), unless it's open: true, opened. `by`: what
   *  opened it, for the host's log (behaviors/empty.ts: a double-click on the sidebar). */
  openPaletteAsKey(by: string): boolean,
  /** The palette at the page's address, to edit it (⌘L's; `tab`: a split's pane's, else the page in front). */
  openAddress(tab?: { id: number | string, url?: string } | null): boolean,
  /**
   * A space's background drawn ahead of the state (the picker: ui/behaviors/background-picker.ts): `held` while a
   * gesture runs (until the next call), else until the state has it (PENDING_MS at most). Nothing else is drawn again.
   */
  previewBackground(spaceId: string, value: SpaceBackground | null, options: { held: boolean }): void,
  /** Margin's own panel (colour picker or Easels) opened or closed: the host is told (`onPanel`). */
  panelChanged(): void,
  // Each behavior's own (createRuntime: set before any is installed).
  behaviors: Record<string, any>,
};

/**
 * @param options `ui`: the UI state to start from; `log`: every action refused;
 * `onSwitching`: the tab a switch from the UI is highlighting (null: none);
 * `onPalette`: the palette closed, a row chosen (`run`, with what it sends
 * or does: ui/actions.ts requestFor) or not (`close`), for the new-tab
 * page's hand-off (newtab/newtab.ts);
 * `onSwitchSlow`, `onSwitchFailed`: a switch asked for from the UI takes a
 * while, or didn't happen (shared/switching.ts; the in-page host's loading
 * pill and notice); `onSwitchRun`: each chain of switches as it ends, with a
 * host whose UI stays on screen (shared/switching.ts SwitchRun: Margin.app's log)
 */
export function createRuntime({ host, theme, container, ui: start = {}, onWarn, log, onSwitchSlow, onSwitchFailed, onPalette, onSwitching, onSwitchRun, openPalette, addSplit, onGround, onTopGround, onPanel, materials, themeComing, settingsView, redrawFocus, next = null, still = false, peek = null, preview = false }: {
  host: Host,
  /** The spaces of other themes, each drawn in its own to come in once it has slid in (host/overlay.ts); none: its own is drawn after. */
  next?: NextSpaces | null,
  /** A still drawing: the theme as it is on screen, nothing listened to, drawn again only when its owner says (`render`, `setUi`). */
  still?: boolean,
  /** A theme looked at before it's added (host/overlay.ts): the space shown isn't in it yet. */
  preview?: boolean,
  /** The sidebar out over the page as the runtime before had it (another theme drawn in its place): `sidebar.kept`. */
  peek?: PeekKept | null,
  settingsView?: SettingsView | null,
  redrawFocus?: { settings: boolean, ask: AskFocus },
  /**
   * Whether a space's own theme (its id) is still to be drawn here: the host's last one isn't it, or one is being drawn
   * (host/overlay.ts). None (a theme previewed, a host with one theme): never.
   * */
  themeComing?: (id: string) => boolean,
  theme: LoadedTheme,
  container: ShadowRoot | Document,
  ui?: Partial<UiState>,
  onWarn?: (message: string) => void,
  log?: (entry: { name: string, arg: any, reason: string }) => void,
  onSwitchSlow?: (slow: boolean) => void,
  onSwitchFailed?: () => void,
  onPalette?: (what: 'run' | 'close', request?: any, split?: boolean) => void,
  onSwitching?: (tabId: number | string | null) => void,
  onSwitchRun?: (run: import('../../../extension/shared/switching.ts').SwitchRun) => void,
  /** How the host opens the palette for its own key and what the UI opens as that key does (Margin.app's overlay: timed
   *  and logged, app/shared/host/overlay.ts openPaletteTimed); left out, the runtime's own `palette.open`. */
  openPalette?: (options: { newTab: boolean }, by: string) => void,
  /** A new Split View as the host's own key makes one (Margin.app's overlay: ⌃⇧=, app/shared/host/overlay.ts addSplitPane): `split.new`, Arc's "+" New Split (M2.10). */
  addSplit?: () => void,
  /** The ground Margin draws under the theme changed (a space's background shown, changed or gone): what's around the page's corners may have (`backgroundAt`). */
  onGround?: () => void,
  /** What the ground looks like may have changed, a frame of a space sliding in too (what Margin.app draws above its window: `topGround`). */
  onTopGround?: () => void,
  /** Margin's own panel (colour picker or Easels) opened or closed: while it's open it takes the keys and the pointer where it is (`panelOpen`, `panelRect`). */
  onPanel?: () => void,
  /**
   * The system's materials for Margin's own panel (Edit Theme Color's glass), asked for as it opens (true) and given
   * back as it closes (false); resolves once the page has the answer. Margin.app's (app/shared/host/overlay.ts); none
   * elsewhere: the panel is drawn solid.
   */
  materials?: (on: boolean) => Promise<unknown>,
}) {
  // (Always with a palette: closed, or as it's open.)
  let ui: Ui = { sidebar: null, palette: CLOSED_PALETTE, menu: null, editing: null, editor: null, notice: null, prompt: null, toast: null, focused: true, switchingTo: null, newTabPending: false, opening: null, ...start, ...(peek ? { sidebar: 'peek' as const } : {}) };
  let vm: ViewModel | null = null;
  let drawn: ViewModel | null = null;
  let chosenRow: string | null = null;
  let chosenSuggestion: string | null = null;
  let savedKey: string | null = null; // the theme's saved settings last applied (as JSON)
  let settings = resolveSettings(theme.manifest, null);
  let destroyed = false;
  const refused: { name: string, arg: any, reason: string }[] = [];
  const warn = onWarn ?? ((message) => console.warn('[margin]', message));
  const doc = ((container.nodeType === 9 ? container : container.ownerDocument) as Document);
  const win = (doc.defaultView as Window & typeof globalThis);
  const offs: (() => unknown)[] = [];
  const timers = new Set<ReturnType<typeof setTimeout> | null | undefined>();

  // ---- what's shown ahead of the state ------------------------------------------
  const pending = {
     settings: null as { patch: Record<string, any>, until: number } | null,
     folders: new Map() as Map<string, { name: string, until: number }>,
     spaces: new Map() as Map<string, { patch: Record<string, any>, until: number }>,
     space: null as { spaceId: string, since: number, windowId: number | null } | null,
     themeSettings: null as { values: Record<string, any>, live: boolean, until: number } | null,
     toolbar: null as { shown: boolean, until: number } | null,
    // A space kept shown a moment though the state has moved on: a swipe's slide still coming in, its switch asked
    // of the copy as it settled (behaviors/swipe.js holdSpace). The space asked for (`space`) comes after it.
     hold: null as { spaceId: string, until: number } | null,
  };
  // A row closed, a pin opened: drawn at the click, until the state agrees (ui/intents.ts). What's in front ahead of
  // the state (`front`) is the UI state's, as the last viewState worked it out.
  const intents = createIntents({ onChange: () => { if (!destroyed) render(); } });
  let front: Front | null = null;
  // A row only stood on, with nothing asked for: the tab keys going past it (ui/behaviors/tab-keys.ts). In front of all
  // the rest while it's set, a switch under way too.
  let passing: Front | null = null;
  // Re-drawn when the soonest of them runs out.
  let expiryTimer: Timer | null = null;
  function expireLater() {
    const ends = [intents.nextDeadline() ?? undefined, pending.settings?.until, ...[...pending.folders.values()].map((p) => p.until), ...[...pending.spaces.values()].map((p) => p.until),
      pending.space ? pending.space.since + PENDING_MS + 50 : undefined, pending.hold ? pending.hold.until + 1 : undefined, pending.themeSettings && !pending.themeSettings.live ? pending.themeSettings.until : undefined, pending.toolbar?.until,
      backgroundAhead?.until != null ? backgroundAhead.until + 5 : undefined, wornUntil != null && wornUntil > Date.now() ? wornUntil + 1 : undefined].filter((t) => t != null);
    clearTimeout(expiryTimer);
    if (!ends.length) return;
    expiryTimer = setTimeout(() => render(), Math.max(0, Math.min(...ends) - Date.now()) + 5);
  }

  // The window and tab the UI is for, and the tab in front of that window.
  const windowId = () => host.windowId ?? null;
  const ownTab = () => host.tabId ?? null;
  const frontTab = () => {
    const state = host.getState();
    if (!state?.tabs) return null;
    const own = ownTab();
    if (own != null && state.tabs[own]) return own;
    const w = windowId();
    return (Object.values(state.tabs).find((t) => (t as any).windowId === w && (t as any).active) as any)?.id ?? null;
  };

  const behaviors: Record<string, any> = {};
  // The state as the UI shows it: the stored one, with what's shown ahead of it.
  function viewState(raw: HostState): HostState {
    if (!raw?.spaces) return raw;
    const now = Date.now();
    let state = raw as State & Record<string, any>; // (with spaces: a stored state)
    const p = pending;
    if (p.settings) {
      const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && a !== null && JSON.stringify(a) === JSON.stringify(b));
      const agrees = Object.entries(p.settings.patch).every(([k, v]) => same(v, (raw.settings as Record<string, unknown> | undefined)?.[k]));
      if (agrees || now > p.settings.until) p.settings = null;
      else state = { ...state, settings: { ...state.settings, ...p.settings.patch } };
    }
    for (const [id, entry] of p.folders) {
      const folder = raw.folders?.find((f) => f.id === id);
      if (!folder || folder.name === entry.name || now > entry.until) p.folders.delete(id);
    }
    if (p.folders.size) state = { ...state, folders: state.folders.map((f) => (p.folders.has(f.id) ? { ...f, name: p.folders.get(f.id)!.name } : f)) }; // (has: there)
    for (const [id, entry] of p.spaces) {
      const space = raw.spaces.find((s) => s.id === id);
      if (!space || Object.entries(entry.patch).every(([k, v]) => (space as unknown as Record<string, unknown>)[k] === v) || now > entry.until) p.spaces.delete(id);
    }
    if (p.spaces.size) state = { ...state, spaces: state.spaces.map((s) => (p.spaces.has(s.id) ? { ...s, ...p.spaces.get(s.id)!.patch } : s)) }; // (has: there)
    if (p.hold) {
      if (now > p.hold.until) p.hold = null;
      else state = { ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [windowId() as number]: p.hold.spaceId } };
    }
    // Tab activation and selected-space storage arrive separately. Keep the
    // selected space until its own state agrees, even after its tab lands.
    if (p.space) {
      const w = windowId();
      const over = w !== p.space.windowId || !raw.spaces.some((s) => s.id === p.space!.spaceId)
        || V.activeSpaceId(raw as State, w) === p.space.spaceId || now - p.space.since > PENDING_MS;
      if (over) p.space = null;
      else state = { ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [w as number]: p.space.spaceId } };
    }
    state = asWorn(state);
    const predicted = intents.apply(raw, state);
    front = predicted.front;
    return ui.palette.open ? behaviors.selection?.paletteState(predicted.state) ?? predicted.state : predicted.state;
  }

  // The space shown, given another theme: the library says that theme's background and colour with it, and the theme itself is
  // drawn a moment later (host/overlay.ts `swapTheme`). Till then this one keeps the look it drew the space with: they change
  // together, in the one blend (decisions/2026-12-29-a-background-per-theme.md). WORN_MS at most, if no other theme comes.
  const WORN_MS = 5000;
  type WornLook = { id: string, background?: SpaceBackground | null, color: string, painted?: boolean };
  let worn: WornLook | null = null, wornUntil: number | null = null;
  function asWorn<S extends State & Record<string, any>>(state: S): S {
    const features = (host.platform as any)?.features;
    if (!spaceThemesOn(features)) return state;
    const id = V.activeSpaceId(state, windowId()), space = state.spaces.find((sp) => sp.id === id);
    if (!space) return state;
    const profile = (state.settings as { theme?: unknown } | undefined)?.theme;
    // The installed themes can change even when neither saved name changes. Only a built-in is always there.
    const chosen = space.theme ?? (typeof profile === 'string' ? profile : PACKAGE_THEMES[0]);
    if ((chosen === themeInfo.worn && isPackaged(chosen)) || spaceThemeId(space, state.settings, features) === themeInfo.worn) {
      worn = { id: space.id, background: space.background, color: space.color, painted: space.painted };
      wornUntil = null;
      return state;
    }
    // (A theme tried out before it's added: with its own ground, as the space will have it.)
    if (preview) return { ...state, spaces: state.spaces.map((sp) => (sp.id === id ? { ...sp, background: null, painted: colorIsPaint(sp) } : sp)) };
    if (worn?.id !== id) { worn = wornUntil = null; return state; }
    wornUntil ??= Date.now() + WORN_MS;
    return { ...state, spaces: inLook(state.spaces) };
  }
  /** The spaces, the one shown with the look it's kept in meanwhile. */
  function inLook<T extends { id: string }>(spaces: T[]): T[] {
    if (!worn || wornUntil === null || Date.now() > wornUntil) return spaces;
    const { id, background, color, painted } = worn;
    return spaces.map((sp) => (sp.id === id ? { ...sp, background, color, painted } : sp));
  }

  // ---- the switch highlight (shared/switching.ts) ---------------------------------
  let switchAskedAt = 0;
  let lastShownAt = doc.hidden ? 0 : Date.now();
  let firstRender = true;
  let instantHighlights = false;
  const onVisibility = () => { if (!doc.hidden) lastShownAt = Date.now(); };
  doc.addEventListener('visibilitychange', onVisibility);
  offs.push(() => doc.removeEventListener('visibilitychange', onVisibility));
  // A host whose UI stays on screen through a switch (Margin.app's overlay:
  // `staysOnScreen`) keeps the highlight until the state has the tab in front,
  // through a chain of switches (shared/switching.ts `front`); a page's ends
  // as it's hidden.
  const stays = !!((host as any).staysOnScreen);
  const switching = createSwitching({
    // A new tab's row (`opening`) lasts as long as the switch to it (NEW_TAB).
    // (A switch asked for: a pin opened before it is no longer drawn in front, ui/intents.ts.)
    onChange: (id) => { if (destroyed) return; if (id != null) intents.dropOpens(); onSwitching?.(id); setUi({ switchingTo: id, ...(id !== NEW_TAB && ui.opening ? { opening: null } : {}) }); },
    onSlow: (slow) => { if (!destroyed) onSwitchSlow?.(slow); },
    failed: (result) => result === undefined,
    onFailed: () => { if (!destroyed) onSwitchFailed?.(); },
    doc,
    front: stays ? () => { const id = frontTab(); const mid = id != null ? host.getState()?.tabs?.[id]?.mid : null; return mid && mid === ui.switchingTo ? mid : id; } : null,
    passes: (id) => typeof id === 'number' && intents.passes(host.getState()?.tabs?.[id]),
    onRun: stays && onSwitchRun ? (run) => { if (!destroyed) onSwitchRun(run); } : null,
  });

  // (`worn`: the name everything kept for it is under: ui/theme-names.ts.)
  const themeInfo = Object.freeze({ id: theme.manifest?.id ?? theme.id, worn: theme.worn ?? theme.manifest?.id ?? theme.id, name: theme.manifest?.name ?? '', settings: theme.manifest?.settings ?? {}, layout: theme.manifest?.layout ?? {}, marks: theme.marks ?? null });
  // Whether the theme draws the Settings page's categories (set once its template is compiled, below).
  let drawsSettingsNav = false;
  // (A theme made here goes by its own name, not by the one of what it's drawn on: ui/made-themes.ts.)
  let info = themeInfo;
  const named = () => {
    const name = nameShown(themeInfo, host.platform?.features as any);
    if (name !== info.name) info = Object.freeze({ ...themeInfo, name });
    return info;
  };
  // A space switch's theme to come (UiState `themeComing`): another space shown than the one this theme is drawn for
  // (`themeSpace`: the one shown as it's first drawn, then each one shown not waiting), with a theme of its own still to
  // be drawn. A space with none of its own (the profile's, or the app's next down) never waits: which one the app draws
  // for it isn't known here.
  let themeSpace: string | null = null;
  let waiting = false;
  // The space last asked of the app for this window, until it's the one shown: a slide asks as it sets off, keeping the
  // space left shown meanwhile (holdSpace), and the app shows the item of the one asked for in the page area before the
  // state says so. (A request that failed: none.)
  let spaceAsked: string | null = null;
  function askedSpace(payload: Record<string, any>, request: Promise<unknown>) {
    const id = payload?.spaceId;
    if (typeof id !== 'string' || (payload.windowId != null && payload.windowId !== windowId())) return;
    spaceAsked = id;
    // (Drawn again once the ask is out, if it changes what waits: the page area's item may come before any state.)
    queueMicrotask(() => { if (!destroyed && spaceAsked === id && waitsFor(viewState(host.getState()), id) !== waiting) render(); });
    const failed = () => { if (!destroyed && spaceAsked === id) { spaceAsked = null; render(); } };
    request.then((result) => { if (result === undefined) failed(); }, failed);
  }
  function waitsFor(state: HostState, id: string | null): boolean {
    if (!themeComing || !id || themeSpace == null || id === themeSpace) return false;
    const features = (host.platform as any)?.features;
    if (!spaceThemesOn(features)) return false;
    const own = state?.spaces?.find((s: { id: string }) => s.id === id)?.theme;
    return typeof own === 'string' && themeChoices(features).some((c) => c.id === own) && themeComing(own);
  }
  // The toolbar in this theme (ui/toolbar-shown.ts): shown or hidden at the press, until the state agrees. Without a bar of
  // Margin's to put over the page (`pageToolbar`) there's nothing to choose: a theme's own is always there.
  function toolbarNow() {
    const settings = host.getState()?.settings, own = ownToolbar(themeInfo, settings);
    if (!host.platform?.features?.pageToolbar) return { shown: own, own, page: false };
    const said = toolbarShown(settings, themeInfo), p = pending.toolbar;
    if (p && (p.shown === said || Date.now() > p.until)) pending.toolbar = null;
    return { shown: pending.toolbar?.shown ?? said, own, page: true };
  }
  const mediaOrder = () => (drawn?.mediaDeck.length && view.rootElement()?.querySelector(`.mini-player:is(${hoverSelector(host.windowHover)},:focus-within)`)
    ? drawn.mediaDeck.map((m) => m.id) : null);
  // The UI state with what the host knows (its window, tab and mode).
  const fullUi = () => ({
    ...ui,
    mediaOrder: mediaOrder(),
    // Which side the sidebar is on: the person's choice where this theme draws it there (ui/sidebar-side.ts).
    sidebarSide: sidebarSide(theme.manifest?.layout, chosenSide(host.getState()?.settings, themeInfo.worn)),
    toolbar: toolbarNow(),
    windowId: windowId(),
    tabId: ownTab(),
    mode: host.mode ?? 'inpage',
    focused: ui.focused !== false && host.focused !== false,
    // The window's buttons: a theme's to draw in Margin's own window, the third as its app says (`pageAlone`).
    windowButtons: !!host.appWindow,
    windowLook: host.appWindow ? (host.platform as any)?.features?.windowLook === true : undefined,
    inNewTab: !!host.inNewTab,
    launcherPage: !!host.launcher,
    // Margin.app's own window, an item opening in the page area: the page card's loader, with its name.
    pageOpening: host.pageState && host.pageState !== 'empty' && host.pageState !== 'shown'
      ? { name: host.pageOpening ?? '', bundleId: host.pageOpeningBundleId ?? null, starting: host.pageStarting === true, elsewhere: host.pageState === 'elsewhere',
          minimized: host.pageState === 'minimized', restorable: host.pageState === 'minimized' && host.pageRestorable === true, outside: host.pageState === 'outside',
          failed: host.pageState === 'failed', browser: pageBrowser(), why: host.pageWhy ?? null, activates: host.outsideActivates === true } : null,
    // ...the keys an app reads as it starts held meanwhile: the loader says to let go of them.
    keysHeld: (host as { keysHeld?: { keys: string[], app: string | null } | null }).keysHeld ?? null,
    // Margin.app's own window hosting another app's window beside it: no page area here (ui/host-app.ts).
    pageOutside: !!(host as { pageOutside?: boolean }).pageOutside,
    // The sidebar kept docked by the host (Margin.app hosting: beside a tile, or under an app's window in window mode).
    sidebarDocked: !!(host as { sidebarDocked?: boolean }).sidebarDocked,
    briefPage: !!host.briefAsked || !!ui.briefPage,
    settingsPage: !!host.settingsAsked || !!ui.settingsPage,
    startPage: !!host.startAsked,
    themesPage: !!host.themesAsked || !!ui.themesPage,
    // Margin.app's own window: Settings is its own tab there (margin://settings), never under the launcher's search.
    appWindow: !!host.appWindow,
    // The theme draws the Settings page's categories (it reads `settingsTab`): one category's fields at a time.
    settingsNav: drawsSettingsNav,
    // The active theme, for Settings' "Settings of …" (ui/settings-form.ts): its id, name and theme.json settings.
    theme: named(),
    themeComing: waiting,
    justShown: (firstRender || Date.now() - lastShownAt < JUST_SHOWN_MS) && switchAskedAt <= lastShownAt,
    ...(passing ? { switchingTo: null, opening: null } : {}),
    front: passing ?? front,
  });

  // The shown space's background (M2.9: ui/background.ts): Margin's layer under the theme, cut out of the page card at
  // every layout, its variables on the container.
  // (A space's picture loaded, or failed: drawn again.)
  const background = createBackground({ doc, container, onChange: () => { if (!destroyed) followBackground(); }, panes: () => view.measurePaneCorners() });
  let around: string | null = null; // the colour an imported theme draws round its page card, the last one read
  let ownTop: { id: string, out: boolean, hidden: boolean } | null = null; // (whether the theme has something of its own along the window's top, the sidebar out or hidden: `topGround`)
  // (An imported theme may fade its ground: read as the fade begins it's the old colour, so again as it ends.)
  if (!knowsGround(themeInfo.id)) {
    const faded = (e: Event) => { if (view.pageEl && (e.target as Node).contains(view.pageEl)) onTopGround?.(); };
    container.addEventListener('transitionend', faded);
    offs.push(() => container.removeEventListener('transitionend', faded));
  }
  // A private window (private-window.ts): its theme drawn dark, whatever the Mac is, and without what it doesn't do.
  const privately = isPrivateWindow(host.getState());
  let toPrivate = false;
  const viewOptions: ViewOptions = {
    controlHints: !!host.appWindow,
    ...(privately ? { may: privateMay, scheme: 'dark' as const } : {}),
    sheets: [privately ? theme.inScheme('dark') : theme.sheet, theme.settingsSheet].filter(Boolean),
    onAction: (name, arg, info) => { themeClick(name, arg, info); },
    onWindowRows: () => behaviors.selection?.paint(),
    onInput: (name, value) => { for (const b of list) b.onInput?.(name, value); },
    onLayout: (geometry) => {
      placeLoader();
      behaviors.card?.layout?.();
      behaviors.ask?.follow();
      placeBackground(geometry);
      onTopGround?.(); // (the page card's top)
      followCards();
      host.reportLayout({ ...geometry, windowId: windowId(), mode: host.mode ?? 'inpage' });
    },
    onWarn: (message) => warn(message),
  };
  const view = settingsView ? settingsView.view.complete(container, theme.template, viewOptions) : new View(container, theme.template, viewOptions);
  drawsSettingsNav = view.reads('settingsTab');
  const bindsSettings = view.reads('settings');
  // Rows that come or go slide the others to their places (ui/row-motion.ts); not while a row is being dragged.
  const motion = createRowMotion(view, win, { skip: () => still || !!behaviors.drag?.active?.(), dropped: () => !!behaviors.drag?.justDropped?.() });
  // The player there and gone: its room opens and closes (ui/room-motion.ts).
  const room = createRoomMotion(view, win, { skip: () => still });

  // The theme's settings: what's saved, with a width being dragged (resize).
  function themeSettings(state: (Partial<State> & Record<string, any>) | null) {
    // (Its own as saved, Margin's one sidebar width over them: theme-schema.ts themeOwnSettings.)
    const own = themeOwnSettings(state?.settings, theme.manifest, themeInfo.worn);
    const p = pending.themeSettings;
    if (p && !p.live) {
      const agrees = Object.entries(p.values).every(([k, v]) => own?.[k] === v);
      if (agrees || Date.now() > p.until) pending.themeSettings = null;
    }
    return pending.themeSettings ? { ...(own ?? {}), ...pending.themeSettings.values } : own;
  }

  // The shown space's background drawn (or none), as the system asks now (dark, more contrast, less motion), and what
  // it's drawn as on the theme's root: `m-background` while there's one, `m-appearance` its light or dark (themes
  // README, "A space's background"). Placed at once the first time (later layouts place it: the view's onLayout).
  const media = (query: string) => !!win.matchMedia?.(query).matches;
  // The system's light or dark: as the host says it (Margin.app, whose web view draws in the shown space's own light or
  // dark, which the page's media query then is), else the page's.
  const systemDark = () => (typeof host.systemDark === 'boolean' ? host.systemDark : media('(prefers-color-scheme: dark)'));
  // The dark a space with none of its own is drawn in: its theme's, where one was given a light or dark (ui/theme-options.ts;
  // Margin.app's web view is drawn in it too), else the system's.
  const ownDarkIn = (id: string | null | undefined): boolean => spaceDark(host.getState() as any, id, (host.platform as any)?.features, systemDark());
  // A space of another theme, whose whole window comes in over this one's (ui/next-space.ts), is drawn in the light or dark this
  // theme's own spaces were in, to the end. Turned to its own, a bar of this theme's went from black to white in one frame, and
  // Liquid Glass's glass from light to dark, just before all of it was covered (filmed 2026-12-29).
  let drawnIn: 'light' | 'dark' | null = null;
  const keptIn = (id: string | null | undefined) => (drawnIn && next?.otherTheme(id) ? drawnIn : null);
  const darkIn = (id: string | null | undefined): boolean => { const kept = keptIn(id); return kept ? kept === 'dark' : ownDarkIn(id); };
  // A background drawn ahead of the state (rt.previewBackground): `until` null while held.
  let backgroundAhead: { spaceId: string, value: SpaceBackground | null, until: number | null } | null = null;
  // Composing a swipe's ground only needs these three values. Building the
  // neighbour's entire sidebar again would also build its local page.
  type GroundSpace = { id: string, color: string, background?: SpaceBackground | null, painted?: boolean };
  function groundSpace(id: string): GroundSpace | null {
    if (vm?.space.id === id) return vm.space;
    return viewState(host.getState())?.spaces?.find(space => space.id === id) ?? null;
  }
  const NO_BACKGROUND: SpaceBackground = { colors: [], wheel: 'analogous', intensity: 0.5, texture: 'grain', amount: 0, appearance: 'auto' };
  function backgroundAsked(space: GroundSpace | undefined): SpaceBackground | null {
    const stored = space?.background ?? null;
    const ahead = backgroundAhead;
    if (!ahead || !space || ahead.spaceId !== space.id) return stored;
    if (ahead.until !== null && (JSON.stringify(stored) === JSON.stringify(ahead.value) || Date.now() > ahead.until)) {
      backgroundAhead = null;
      return stored;
    }
    return ahead.value;
  }
  /** What's drawn under the theme for a space: its background, or the theme's own drawing in its place (Liquid Glass's silk:
   *  ui/ground-art.ts) everywhere: slides, holes, the strip above the window, the panel out over the page. In the colours picked
   *  for the space, as strong as they are, its texture over it; in the space's own colour with none. A picture stays the picture.
   *  In the light or dark this theme stays in under another's (`keptIn`); `own`: in the space's own. */
  function backgroundShown(space: GroundSpace | undefined, own = false): Backdrop | null {
    const asked = backgroundAsked(space), art = asked?.image ? null : drawingUnder(themeInfo, space);
    const kept = own ? null : keptIn(space?.id), shown = art ? { ...(asked ?? NO_BACKGROUND), art } : asked;
    return shown && kept ? { ...shown, appearance: kept } : shown;
  }
  /** What a theme draws under itself in a space (null: only a colour, or nothing Margin knows of). */
  function drawingUnder(theme: Worn, space: GroundSpace | null | undefined): ArtOf | null {
    if (!space || !knowsGround(theme.id)) return null;
    const art = themeGround(theme.id, themeColor(space), 'light', chosenOf(host.getState()?.settings, theme))?.art;
    if (!art) return null;
    const asked = backgroundAsked(space), picked = asked?.colors.length ? asked : null;
    return { colors: picked?.colors ?? art.colors, much: art.much * (picked ? 0.4 + 1.2 * picked.intensity : 1), right: vm?.window?.side === 'right' };
  }
  // The light or dark the space shown is drawn in whatever the Mac is: its background's, one with nothing drawn too, or its
  // theme's; null: the system's.
  function shownScheme(): 'light' | 'dark' | null {
    const kept = keptIn(vm?.space?.id);
    if (kept) return kept;
    const drawn = view.rootElement()?.getAttribute('m-appearance') ?? backgroundShown(vm?.space)?.appearance;
    return drawn === 'light' || drawn === 'dark' ? drawn : spaceScheme(host.getState() as any, vm?.space?.id, (host.platform as any)?.features);
  }
  // The theme's panel the sidebar floats in (m-ground="float"), once looked up.
  let groundPanel: HTMLElement | null = null;
  // Each space's own background in the theme's elements marked `m-ground="space"` with its `data-space-id` (the
  // Library's Spaces cards, as Arc's): drawn by Margin (ui/background.ts cards), at each draw and each layout (a card's
  // size); a space with none keeps the theme's own colour, or has the theme's own drawing (in the light or dark on screen).
  // A card of the Library's is its space's whatever the window shows: in its own light or dark, and with no background, on
  // the ground of its own theme where that's another, or has more than a colour (ui/theme-grounds.ts cardGround).
  function cardOf(el: HTMLElement, space: GroundSpace) {
    const state = host.getState(), features = (host.platform as any)?.features, raw = state?.spaces?.find((sp: any) => sp?.id === space.id);
    const changing = space.id === worn?.id && wornUntil !== null && Date.now() <= wornUntil;
    const theme: Worn = !changing && spaceThemesOn(features) && raw ? wearing(spaceThemeId(raw, state?.settings, features), features) : themeInfo;
    const asked = backgroundAsked(space), art = asked?.image ? null : drawingUnder(theme, space), dark = ownDarkIn(space.id);
    const shown: Backdrop | null = art ? { ...(asked ?? NO_BACKGROUND), art } : asked;
    const own = wornId(theme) === wornId(themeInfo) && !paintsCards(theme.id) && !space.painted;
    const ground = drawsBackdrop(shown) || own ? null : cardGround(theme.id, themeColor(space), appearanceOf(asked, dark), chosenOf(state?.settings, theme));
    return { el, space: space.id, background: shown, picture: asked?.image ? host.pictureUrl?.(asked.image.id, true) ?? null : null, dark, ground, scheme: true };
  }
  let cardsLater = 0;
  function followCards() {
    const els = view.marked('m-ground', 'space') as HTMLElement[];
    const spaces = inLook((host.getState() as { spaces?: GroundSpace[] } | null)?.spaces ?? []);
    const left = background.cards(els.map((el) => {
      // (The page area's own, the model's space still the one a slide leaves: the one it shows a page of already. Settings
      // came on the colours of the space before, and turned to its own as the slide ended, 2026-12-28.)
      const page = !!pageSpace && el.dataset.spaceId === vm?.space?.id && !!el.closest('m-launcher');
      const space = spaces.find((sp) => sp.id === (page ? pageSpace : el.dataset.spaceId)), bg = space?.background ?? null;
      if (space && el.closest('.library')) return cardOf(el, space);
      return { el, space: space?.id ?? null, background: backgroundShown(space, !page), picture: bg?.image ? host.pictureUrl?.(bg.image.id) ?? null : null, dark: drawsBackdrop(bg) ? undefined : darkIn(page ? pageSpace! : vm?.space?.id) };
    }), { systemDark: systemDark(), moreContrast: media('(prefers-contrast: more)'), reducedMotion: media('(prefers-reduced-motion: reduce)') });
    if (left && !cardsLater) cardsLater = win.requestAnimationFrame?.(() => { cardsLater = 0; if (!destroyed) followCards(); }) ?? 0;
  }
  // The sidebar out over the page (hidden or out: it floats where the layer is cut out for the page card): the background
  // drawn in the theme's panel too (`m-ground="float"`, ui/background.ts float), the shown space's or one sliding in's.
  // Looked up only then.
  function followFloat() {
    const floating = (background.active() || background.sliding()) && (vm?.window?.sidebar === 'hidden' || vm?.window?.sidebar === 'peek');
    if (floating && !groundPanel?.isConnected) groundPanel = (view.marked('m-ground', 'float')[0] as HTMLElement | undefined) ?? null;
    background.float(floating ? groundPanel : null);
  }
  function followBackground() {
    // (Another space asked for than the one held on its theme's ground: that ground goes.)
    if (held && landedOn() !== held) blendSpace(null, 0);
    const space = vm?.space;
    const shownBackground = backgroundShown(space);
    const was = background.active();
    const before = background.revision();
    const appearance = background.update({
      spaceId: space?.id ?? '', background: shownBackground,
      systemDark: darkIn(space?.id), moreContrast: media('(prefers-contrast: more)'), reducedMotion: media('(prefers-reduced-motion: reduce)'),
      picture: shownBackground?.image ? host.pictureUrl?.(shownBackground.image.id) ?? null : null,
    });
    // The root marked first, before anything here reads the page's layout: a read resolves the theme's styles, and one
    // made before the mark (the page card measured for the layer, below) gave a theme drawn anew a first look without
    // the background, which its transitions then went from (a ground round the card fading out; under a
    // theme swap's cover WebKit held that fade at its start till Margin's window showed again: the ground solid over
    // the background, then its texture all at once. Tirth, 2026-12-09).
    const root = view.rootElement() as HTMLElement | null;
    if (root) {
      if (appearance) {
        if (!root.hasAttribute('m-background')) root.setAttribute('m-background', '');
        if (root.getAttribute('m-appearance') !== appearance) root.setAttribute('m-appearance', appearance);
      } else {
        root.removeAttribute('m-background');
        // (A private window's theme is dark whatever the Mac is.)
        if (privately) root.setAttribute('m-appearance', 'dark'); else root.removeAttribute('m-appearance');
      }
      root.toggleAttribute('m-private-window', privately);
    }
    if (space && !next?.otherTheme(space.id)) drawnIn = appearance ?? (darkIn(space.id) ? 'dark' : 'light');
    if (appearance && !was) background.place(view.measurePageOuter());
    followFloat();
    followCards();
    if (background.revision() !== before) onGround?.();
    onTopGround?.();
  }
  for (const query of ['(prefers-color-scheme: dark)', '(prefers-contrast: more)']) {
    const mq = win.matchMedia?.(query);
    if (!mq?.addEventListener) continue;
    const changed = () => {
      if (destroyed) return;
      followBackground();
      // (A theme's page in the store is made in its own light or dark: `wear`. Nothing else is drawn for this.)
      if (vm?.launcher?.start) behaviors.start.afterRender(vm);
      if (vm?.launcher?.themes) behaviors.themeStore.afterRender(vm);
    };
    mq.addEventListener('change', changed);
    offs.push(() => mq.removeEventListener('change', changed));
  }

  /** The model with space `id` shown in this window (one of vm.spaces), for a swipe drawing it beside the current one;
   *  null if it isn't one. */
  function spaceView(id: string) {
    const entry = vm?.spaces?.find((s) => s.id === id);
    if (!entry) return null;
    let state = viewState(host.getState());
    if (!state) return null;
    const w = windowId();
    state = { ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [w as number]: id } };
    // Only the moving sidebar panes are taken from this disposable copy.
    // Never construct a second Settings form just to take the sidebar.
    // (Its row in front marked, as it will be: it came in with none, and one was lit all at once as it landed.)
    const front = spaceFrontRow(state, id, w);
    const shown = (more: Partial<Ui>) => buildViewModel({ state: state!, platform: host.platform, settings, ui: {
      ...fullUi(), ...(host.appWindow ? { launcherPage: false, settingsPage: false, startPage: false, themesPage: false, settingsOpen: false } : {}),
      palette: {}, editing: null, notice: null, prompt: null, gesture: null, library: null, newSpace: null, ...more,
    } });
    let out = shown({ switchingTo: front, front: null, justShown: false, opening: null });
    // (Its row said to be in front is another space's by now: the sidebar would be that one's. This copy is `id`'s, whatever is
    // on its way elsewhere.)
    if (out.space?.id !== id) out = shown({ switchingTo: null, front: null, justShown: false, opening: null });
    if (out.space?.id !== id) return null;
    // (No more of a long list than the window can show, from its top: the rest was laid out as the fingers began to move, never
    // seen. No theme's row is less than ROW_LEAST tall.)
    const most = Math.ceil(win.innerHeight / ROW_LEAST);
    return out.space.rows.length > most ? { ...out, space: { ...out.space, rows: out.space.rows.slice(0, most) } } : out;
  }
  const ROW_LEAST = 12;

  // The space `id` marked as the one shown where the spaces are listed (the bar's icons), and nothing else drawn anew: its slide is as good as
  // over and its own theme comes in over this drawing, which isn't drawn again (behaviors/swipe.ts). Null: as the state has it.
  let marked: string | null = null, markedOf: ViewModel | null = null;
  /** The model with that mark (one drawn anew meanwhile keeps it), itself with none, or once the state has it so. */
  function asMarked(model: ViewModel): ViewModel {
    if (marked === null || model.spaces.some((s) => s.active && s.id === marked)) { marked = markedOf = null; return model; }
    if (markedOf === model && drawn) return drawn;
    markedOf = model;
    return { ...model, spaceAt: model.spaces.find((s) => s.id === marked)?.index ?? model.spaceAt, spaces: model.spaces.map((s) => (s.active === (s.id === marked) ? s : { ...s, active: s.id === marked })) };
  }
  function markSpace(id: string | null) {
    if (id === marked || destroyed || !vm) return;
    marked = id;
    markedOf = null;
    drawn = asMarked(vm);
    view.update(drawn);
  }

  // A space sliding in (a swipe's, or a click's or key's slide: behaviors/swipe.ts), as far as it's drawn: Arc changes the
  // space's colour with the slide, frame by frame (docs/ARC-SIDEBAR.md "The space's colour in a switch"). Its background
  // over the one shown, or under the theme's ground with none shown (ui/background.ts blend), and on the theme's root,
  // for a theme that mixes it in (themes README, "A space sliding in"): `--m-space-blend` (0 to 1), `--m-space-blend-color`
  // (its colour; none for a space with none of its own: the theme's default), `m-space-blend-appearance` (its light or
  // dark: its own, else the system's; `m-space-blend-past` past halfway), `m-space-blend-background` and its palette (`--m-space-blend-bg` and the rest)
  // while its background is drawn. Only a theme whose style sheet names `--m-space-blend` is given them; only the
  // progress changes frame by frame (each change a style change of the whole theme: in fortieths of the way), the rest once for the space.
  // A theme whose sheet names `m-space-blend-drawn` lets Margin draw both grounds where it can (`drawnGrounds`): no progress then.
  const sheetNames = (name: string) => {
    try { return [...(theme.sheet?.cssRules ?? [])].some((r) => r.cssText.includes(name)); } catch { return false; }
  };
  const themeBlends = sheetNames('--m-space-blend'), themeClears = themeBlends && knowsGround(themeInfo.id) && sheetNames('m-space-blend-drawn');
  // (The space sliding in, its model built once for the whole slide.)
  let blending: { id: string, space: GroundSpace | null, ground?: { dark: boolean, value: ThemeGround | null }, both?: DrawnGrounds | null } | null = null;
  let blendedTo = 0; // (how far it's come)
  // A space of another theme (Margin.app's own window, where each space has its own: ui/space-theme.ts), with none of a
  // background of its own: that theme's own ground (its colour and texture, ui/theme-grounds.ts) is drawn by Margin
  // under this one's, which gives way to it as for a space with a background (Tirth, 2026-12-09: the slide went toward
  // this theme's idea of the space, not the other theme's ground). Null: drawn as this theme draws it (the same theme,
  // an imported one's, a host without themes per space).
  function otherGround(id: string, dark: boolean): ThemeGround | null {
    const other = otherTheme(id);
    if (!other) return null;
    const state = host.getState(), raw = state?.spaces?.find((sp: any) => sp?.id === id);
    return themeGround(other.id, themeColor(raw), dark ? 'dark' : 'light', chosenOf(state?.settings, other));
  }
  function otherTheme(id: string): Worn | null {
    if (next?.otherTheme(id)) return null; // (it comes in whole, once the space has slid in: ui/next-space.ts)
    const features = (host.platform as any)?.features;
    if (!spaceThemesOn(features)) return null;
    const state = host.getState(), raw = state?.spaces?.find((sp: any) => sp?.id === id);
    const other = raw ? wearing(spaceThemeId(raw, state?.settings, features), features) : null;
    return other && wornId(other) !== themeInfo.worn && knowsGround(other.id) ? other : null;
  }
  /** A space's background as it comes in: this theme's own drawing only where it's this theme that draws the space. */
  const backgroundComing = (space: GroundSpace) => (otherTheme(space.id) ? backgroundAsked(space) : backgroundShown(space));
  // (Worked out once for the slide, again only if the system's light or dark changes meanwhile.)
  function groundFor(b: NonNullable<typeof blending>, dark: boolean) {
    if (b.ground?.dark !== dark) b.ground = { dark, value: otherGround(b.id, dark) };
    return b.ground.value;
  }
  // Both spaces' grounds as Margin's layer draws them while one slides in over the other: their backgrounds, or this theme's two
  // colours (`from`, `to`). Only an opacity changes from frame to frame then, whatever the number of tabs: mixed by the theme, each
  // step styled every row anew and painted the whole window (20 ms with 200 tabs). Null: the theme mixes them, as any can: in a look, one with
  // a background to one without (its stripes come and go with it), lights in the space's color, a split (its gaps are the
  // theme's), the sidebar out over the page.
  const sameColor = (a: string, b: string) => { const x = hexToRgb(a), y = hexToRgb(b); return !!x && !!y && Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b)) <= 4 / 255; };
  type DrawnGrounds = { from: string | null, to: ThemeGround | null, turns: boolean };
  // What of the theme is drawn in the ground's own color, however it's mixed (Arcadia's dots of the window's buttons): told how far it has come.
  let followers: HTMLElement[] = [];
  function drawnGrounds(to: GroundSpace, around?: string | null): DrawnGrounds | null {
    const space = vm?.space as GroundSpace | null | undefined;
    if (!themeClears || !space || vm?.window?.sidebar !== 'open' || host.layout?.panes) return null;
    const now = backgroundShown(space), next = backgroundComing(to);
    const fromOne = drawsBackdrop(now), toOne = drawsBackdrop(next);
    if ((fromOne !== toOne && themeInfo.id !== 'arcadia') || otherGround(to.id, darkIn(to.id))) return null;
    const as = appearanceOf(now, darkIn(space.id)), will = appearanceOf(next, darkIn(to.id));
    const chosen = chosenOf(host.getState()?.settings, themeInfo);
    const ground = (s: GroundSpace, appearance: 'light' | 'dark') => themeGround(themeInfo.id, themeColor(s), appearance, chosen);
    const own = fromOne ? null : ground(space, as), its = toOne ? null : ground(to, will), from = fromOne ? null : around ?? groundAround(view.pageEl);
    // (A look whose page paints another color round it than its ground: it isn't clear with that, and would stand till the landing.)
    if (own && from && !sameColor(from, own.color)) return null;
    if (!fromOne && !from) return null;
    return { from, to: its, turns: as !== will || fromOne || toOne };
  }

  // A space's ground drawn whole, uncut at the page card (`groundWhole`), where nothing else would be drawn there but
  // Margin.app's hole (black) or its loader's colour (Tirth, 2026-12-10: Pixel to Material, Settings shown):
  // - the page waiting for its space's own theme (`themeComing`), no app's window in it: that theme's ground in the card
  //   meanwhile (`otherGround`), not an empty card, till that theme is drawn (this runtime goes then);
  // - this theme's card moving to its place in a switch with a page of Margin's own in it (`ownGround`, app/shared/host/
  //   overlay.ts movingSwap): the page area the theme leaves for the page is its new card's, bigger than the card in
  //   between as it grows, its own ground there (ui/theme-grounds.ts; an imported theme's: the colour round its card's
  //   corners, `fallback`).
  // Either way the space's own background (a colour, a picture) when it has one. Margin.app's holes said meanwhile
  // (`holesSaid`) are kept, and cut again as it ends.
  let whole: { spaceId: string, why: 'wait' | 'own', appearance?: 'light' | 'dark', palette?: Record<string, string> | null } | null = null;
  let holesSaid: readonly PageBox[] | null = null;
  // While its windows follow a drag, Margin.app draws what they leave of their places itself, each in its app's own colour
  // (`filled`): the background is open at the card, or its panes, as they're laid out in the very frame, nothing waited for.
  let filled = false;
  // A split's divider: taken to be so from the first move, before Margin.app has said it (four frames later: the gap at the
  // divider was up to 24 px wide until then, 2026-12-24), where it's one that does (`features.fillsPanes`) and
  // didn't say otherwise in the drag before. `ahead`: not said yet.
  let ahead = false, fillsPanes = host.platform?.features?.fillsPanes === true;
  const liveResize = host.platform?.features?.liveResize === true;
  function laidOut(g: Layout): PageBox[] {
    return g.panes ? g.panes.map(({ rect: [left, top, width, height] }) => ({ left, top, width, height, radii: [0, 0, 0, 0] })) : [holeOf(g)];
  }
  function openAsLaidOut(g: Layout | null) {
    if (!filled || !g || whole || slide || movingCard || destroyed || host.pageState !== 'shown') return false;
    background.holes(laidOut(g));
    return true;
  }
  let movingCard = false;
  // During a Library translation, a round trip through the window server puts the background
  // one or two frames behind the toolbar. Move the cut with the card when the host confirmed
  // a full tile. Smaller windows, previews and partial splits still need their native cuts.
  let slide: {
    layout: Layout, last: Layout, shown: number, farInset: number, trim: number,
    holes: readonly PageBox[], follow: boolean, ending: boolean,
  } | null = null;
  let slideTimeout: ReturnType<typeof setTimeout> | undefined;
  function fillsPage(layout: Layout, holes: readonly PageBox[]) {
    const page = holeOf(layout);
    const boxes = layout.panes?.map(p => p.rect) ?? [[page.left, page.top, page.width, page.height]];
    return boxes.length === holes.length && boxes.every(([x, y, w, h]) => holes.some(b =>
      Math.abs(b.left - x) < 1 && Math.abs(b.top - y) < 1 && Math.abs(b.width - w) < 1 && Math.abs(b.height - h) < 1));
  }
  // The handle and measured page always follow the pointer. Reveal only the
  // intersection with the last native opening. This also covers a reversal
  // before the previous frame lands, without sending the smaller size back.
  let resize: {
    first: Layout,
    lastConfirmed?: number, expanding?: boolean, paint?: number, untilPaint?: number,
    peak: number, turn?: ReturnType<typeof setTimeout>, timer?: ReturnType<typeof setTimeout>,
  } | null = null;
  let panePaint: ReturnType<typeof livePanes> = null;
  let paneEnd: ReturnType<typeof setTimeout> | undefined;
  function releasePanes() {
    rt.cancel(paneEnd);
    paneEnd = undefined;
    if (!panePaint) return;
    panePaint.clear();
    panePaint = null;
    if (!whole && !slide && !destroyed) background.holes(holesSaid);
  }
  function presentPanes(g: Layout | null) {
    if (!panePaint) return;
    const shown = paneOpenings(g);
    if (!g || !holesSaid || !shown || whole || slide || host.pageState !== 'shown' ||
        (paneEnd !== undefined && fillsPage(g, holesSaid)) || !panePaint.paint(g, shown)) releasePanes();
    else background.holes(shown);
  }
  // (A split's, while its page is resized: each kept within its pane.)
  function paneOpenings(g: Layout | null): readonly PageBox[] | null {
    return panePaint && g?.panes && holesSaid ? openingsIn(g.panes, holesSaid) : holesSaid;
  }
  function releaseResize() {
    releasePanes();
    if (!resize) return;
    rt.cancel(resize.timer);
    rt.cancel(resize.turn);
    if (resize.paint !== undefined) win.cancelAnimationFrame(resize.paint);
    resize = null;
    view.presentResize(0, 0);
    if (!whole && !destroyed) background.holes(holesSaid);
  }
  function presentResize(g: Layout | null) {
    if (!resize) return false;
    const b = holesSaid?.[0], first = resize.first;
    if (!g || g.panes || whole || slide || movingCard || host.pageState !== 'shown'
        || !b || holesSaid?.length !== 1 || g.container.width !== first.container.width
        || g.container.height !== first.container.height || g.insets.top !== first.insets.top
        || g.insets.bottom !== first.insets.bottom || Math.abs(b.top - g.insets.top) >= 1
        || Math.abs(b.height - (first.container.height - first.insets.top - first.insets.bottom)) >= 1 || (resize.timer !== undefined && fillsPage(g, [b]))) {
      releaseResize();
      return false;
    }
    const page = holeOf(g);
    // At a reversal the reply for the previous, wider sidebar can still
    // be in flight. Do not reveal past that edge until it is accounted for.
    // The pump can coalesce the peak away, so bound the hold to one live wait.
    const side = first.insets.left > first.insets.right ? 'left' : 'right';
    const requested = g.insets[side];
    const confirmed = side === 'left' ? b.left : g.container.width - b.left - b.width;
    if (requested >= resize.peak || confirmed >= resize.peak - 0.5) {
      if (resize.turn !== undefined) rt.cancel(resize.turn);
      resize.turn = undefined;
      resize.peak = requested;
    } else if (resize.turn === undefined) {
      resize.turn = rt.later(() => {
        if (!resize || !view.layout) return;
        resize.turn = undefined;
        resize.peak = view.layout.insets[side];
        presentResize(view.layout);
      }, 50);
    }
    // On a fast expansion the reported origin can lead the displayed
    // pixels. At the turn the next callback can be in the very same
    // rendering update, so keep the edge through one whole paint there.
    // Coalesce replies without postponing that callback or the native fit.
    const previous = resize.lastConfirmed ?? first.insets[side];
    resize.lastConfirmed = confirmed;
    const turning = !resize.expanding;
    if (confirmed !== previous) resize.expanding = confirmed < previous;
    if (liveResize && previous - confirmed > 8 && win.requestAnimationFrame) {
      resize.untilPaint = Math.max(resize.untilPaint ?? 0, previous);
      if (resize.paint === undefined) {
        const drag = resize;
        const reveal = () => {
          if (resize !== drag) return;
          drag.paint = drag.untilPaint = undefined;
          presentResize(view.layout);
        };
        drag.paint = win.requestAnimationFrame(turning ? () => {
          if (resize === drag) drag.paint = win.requestAnimationFrame(reveal);
        } : reveal);
      }
    }
    const held = Math.max(resize.peak, resize.untilPaint ?? 0) - requested;
    const left = Math.max(0, b.left - page.left, side === 'left' ? held : 0);
    // A pointer step is not missing coverage. Clip only to actual bounds.
    const right = Math.max(0, side === 'right' ? held : 0, page.left + page.width - b.left - b.width);
    if (left + right >= page.width) { releaseResize(); return false; }
    view.presentResize(left, right);
    background.holes([{ ...page, left: page.left + left, width: page.width - left - right }]);
    return true;
  }
  function resizePage(on: boolean) {
    if (ahead && !on) { ahead = filled = false; if (!whole && !slide) background.holes(holesSaid); return; } // (over before it was said)
    if (filled) return;
    const g = view.layout;
    if (on) {
      releasePanes();
      if (fillsPanes && g?.panes && holesSaid?.length === g.panes.length) {
        releaseResize();
        filled = true;
        if (openAsLaidOut(g)) { ahead = true; return; }
        filled = false;
      }
      if (liveResize && g?.panes && host.pageState === 'shown'
          && view.pageEl && !whole && !slide && holesSaid?.length === g.panes.length) {
        panePaint = livePanes(view.pageEl, g);
        presentPanes(g);
        return;
      }
      if (resize) { rt.cancel(resize.timer); resize.timer = undefined; return; }
      if (!whole && !movingCard && !slide && g && !g.panes && host.appWindow
          && host.pageState === 'shown' && holesSaid?.length === 1 && fillsPage(g, holesSaid)) {
        resize = { first: g, peak: Math.max(g.insets.left, g.insets.right) };
      }
    } else if (panePaint) {
      if (!g || !holesSaid || fillsPage(g, holesSaid)) return releasePanes();
      paneEnd = rt.later(releasePanes, 180);
    } else if (resize) {
      if (!g || !holesSaid || fillsPage(g, holesSaid)) return releaseResize();
      resize.timer = rt.later(releaseResize, 180);
    }
  }
  function releaseSlide() {
    if (slideTimeout !== undefined) { rt.cancel(slideTimeout); slideTimeout = undefined; }
    view.presentLibraryOffset(0);
    if (slide && !holesSaid && !destroyed) background.place(view.measurePageOuter());
    slide = null;
    if (!whole && !destroyed) background.holes(paneOpenings(view.layout));
  }
  function slidePage(on: boolean) {
    if (on) releaseResize();
    const layout = view.layout;
    if (!on) {
      if (!slide) return;
      if (destroyed || !layout || !holesSaid || fillsPage(layout, holesSaid)) return releaseSlide();
      // Two frames can expire before the final window move even starts on a fast
      // display. Hand off on confirmation, with a backstop for a missing reply.
      slide.ending = true;
      slideTimeout = rt.later(releaseSlide, 180);
      return;
    }
    if (slide) {
      rt.cancel(slideTimeout);
      slideTimeout = undefined;
      slide.ending = false;
      return;
    }
    if (whole || !layout || !holesSaid?.length || host.pageState !== 'shown' || !view.rootElement()?.hasAttribute('m-page-slides')) return;
    if (!fillsPage(layout, holesSaid)) return;
    const follow = liveResize && !!view.pageEl
      && win.getComputedStyle(view.pageEl).getPropertyValue('--m-library-follow').trim() === '1';
    slide = { layout, last: layout, shown: layout.insets.left, farInset: Math.min(layout.insets.left, layout.insets.right),
      trim: 0, holes: holesSaid, follow, ending: false };
  }
  function presentSlide(s: NonNullable<typeof slide>, g: Layout) {
    const page = holeOf(g);
    let left = page.left, trim = 0;
    // Cover immediately on the way out. On return, uncover only as far as the window
    // server has confirmed. A late reply must never pull the card back the other way.
    if (s.follow && holesSaid?.length) {
      const rightward = g.insets.left > g.insets.right;
      let start = Infinity, end = -Infinity;
      for (const b of holesSaid) {
        start = Math.min(start, b.left);
        end = Math.max(end, b.left + b.width);
      }
      if (rightward && left < s.shown) left = Math.max(left, Math.min(start, s.shown));
      if (!rightward && left > s.shown) left = Math.min(left, Math.max(end - page.width, s.shown));

      // Opening uncovers the opposite margin before the window can move. The
      // reported hole can be just the intersection of old and new positions.
      // Advance that edge independently, never backwards on a stale report.
      const wanted = rightward ? g.container.width - left - page.width : left;
      const confirmed = rightward ? g.container.width - end : start;
      s.farInset = Math.max(wanted, Math.min(s.farInset, confirmed));
      if (s.farInset > -g.outer.radius) trim = (rightward ? 1 : -1) * Math.min(page.width, s.farInset - wanted);
    }
    if (s.last === g && s.shown === left && s.trim === trim) return;
    s.last = g;
    s.shown = left;
    s.trim = trim;
    view.presentLibraryOffset(left - page.left, trim);
    const dx = left - s.layout.insets.left, dy = g.insets.top - s.layout.insets.top;
    const boxes = g.panes ? s.holes.map(b => ({ ...b, left: b.left + dx, top: b.top + dy })) : [{ ...page, left }];
    if (trim) {
      const from = left - Math.min(0, trim), to = left + page.width - Math.max(0, trim);
      for (const b of boxes) {
        const end = Math.min(to, b.left + b.width);
        b.left = Math.max(from, b.left);
        b.width = Math.max(0, end - b.left);
      }
    }
    background.holes(boxes);
  }
  function placeBackground(g: Layout) {
    if (openAsLaidOut(g)) return;
    presentPanes(g);
    if (presentResize(g)) return;
    if (slide) {
      const dx = pageTranslation(slide.layout, g);
      if (!whole && !slide.ending && dx !== null && host.pageState === 'shown' && view.rootElement()?.hasAttribute('m-page-slides')) {
        presentSlide(slide, g);
        return;
      }
      releaseSlide();
    }
    background.place(view.measurePageOuter());
  }
  // A theme change moves the frame and toolbar before the native hole comes
  // back. Only take over a confirmed, single full tile. Remember newer reports
  // for the handoff, and yield immediately if the window disappears or splits.
  function moveGround(g: Layout | null, start = false) {
    if (start && g) movingCard = !whole && !slide && !g.panes && host.pageState === 'shown'
      && !!holesSaid && fillsPage(g, holesSaid);
    if (!movingCard) return;
    if (g && !whole && !slide && host.pageState === 'shown') background.holes([holeOf(g)]);
    else {
      movingCard = false;
      if (!whole && !slide) background.holes(holesSaid);
    }
  }
  /** The background cut at the card in between as another space's theme comes in over it (ui/next-space.ts); null: as said. */
  let between = false;
  function groundBetween(list: readonly PageBox[] | null) {
    if (destroyed || (!list && !between)) return;
    between = !!list;
    if (!whole) background.holes(list ?? holesSaid, between);
  }
  function groundHoles(list: readonly PageBox[] | null, byApps = false) {
    holesSaid = list;
    if (between) return;
    if (byApps) fillsPanes = true; else if (ahead) fillsPanes = false;
    ahead = false;
    if (byApps && !filled) releaseResize();
    filled = byApps;
    if (openAsLaidOut(view.layout)) return;
    presentPanes(view.layout);
    if (presentResize(view.layout)) return;
    if (movingCard && !whole && !slide && host.pageState === 'shown' && list?.length === 1) return;
    movingCard = false;
    if (slide && !whole && host.pageState === 'shown' && list?.length === slide.holes.length
      && !(slide.ending && view.layout && fillsPage(view.layout, list))) {
      if (slide.trim || slide.shown !== slide.last.insets.left) presentSlide(slide, slide.last);
      return;
    }
    releaseSlide();
  }
  function groundWhole(at: { spaceId: string, why: 'wait' | 'own' } | null, groundOf: (raw: any, appearance: 'light' | 'dark') => ThemeGround | null = () => null): boolean {
    if (destroyed) return false;
    if (!at) {
      if (!whole) return false;
      whole = null;
      // (Another space sliding in meanwhile, its ground drawn in this one's place: it stays.)
      if (!blending || !background.slides(blending.id)) background.blend(null, 0);
      background.holes(holesSaid);
      return true;
    }
    const raw = host.getState()?.spaces?.find((sp: any) => sp?.id === at.spaceId);
    const space = groundSpace(at.spaceId);
    if (!raw || !space) return false;
    whole = at;
    releaseResize();
    releaseSlide();
    background.holes([]);
    const shown = at.why === 'wait' ? backgroundComing(space) : backgroundShown(space);
    const dark = darkIn(at.spaceId);
    const own = drawsBackdrop(shown);
    const ground = own ? null : groundOf(raw, appearanceOf(shown, dark));
    if (!own && !ground) { background.blend(null, 0); return true; }
    if (own) whole.appearance = appearanceOf(shown, dark);
    whole.palette = background.blend({
      spaceId: at.spaceId, background: shown,
      systemDark: dark, moreContrast: media('(prefers-contrast: more)'), reducedMotion: media('(prefers-reduced-motion: reduce)'),
      picture: shown?.image ? host.pictureUrl?.(shown.image.id) ?? null : null,
      ground,
    }, 1);
    return true;
  }
  function ownGround(on: boolean, fallback: string | null = null): boolean {
    if (!on) return whole?.why === 'own' ? groundWhole(null) : false;
    const id = vm?.space?.id;
    if (typeof id !== 'string') return false;
    return groundWhole({ spaceId: id, why: 'own' }, (raw, appearance) => knowsGround(themeInfo.id)
      ? themeGround(themeInfo.id, themeColor(raw), appearance, chosenOf(host.getState()?.settings, themeInfo))
      : fallback && checkCssValue(fallback) ? { color: fallback, under: null, vars: {} } : null);
  }
  // (Drawn as the page area waits, or not: each render.)
  function followWait(id: string | null) {
    if (whole?.why === 'own') return;
    const next = id && !(host as { pageHosted?: boolean }).pageHosted ? id : null;
    // (The same one still drawn: nothing to do. Let go meanwhile (a swipe's slide, `blendSpace`): drawn again.)
    if ((whole?.spaceId ?? null) === next && (!next || background.sliding())) return;
    if (!next) { groundWhole(null); return; }
    // (On to another space already, its ground sliding in: not this one's over it.)
    if (blending && blending.id !== next) return;
    // (A theme whose ground isn't known here (an imported one): the colour this one's card would have had there.)
    const card = (): ThemeGround | null => {
      const root = view.rootElement() as HTMLElement | null;
      const c = root ? loaderColor(root) : 'Canvas';
      return c !== 'Canvas' && checkCssValue(c) ? { color: c, under: null, vars: {} } : null;
    };
    groundWhole({ spaceId: next, why: 'wait' }, (_raw, appearance) => otherGround(next, appearance === 'dark') ?? card());
    // (Sliding in: the theme's own ground no longer let go clear for it in this same frame, not one of the other theme's between.)
    if (blending) blendSpace(blending.id, blendedTo);
  }
  // The space a swipe landed on, still drawn on another theme's ground (`otherGround`) until that theme is drawn (this
  // runtime goes then: app/shared/host/overlay.ts swapTheme), or another space is asked for; null: none.
  let held: string | null = null;
  const landedOn = () => pending.space?.spaceId ?? (host.getState() as any)?.activeSpaceByWindow?.[windowId() as number] ?? null;
  function blendSpace(to: string | null, progress: number): boolean {
    if (destroyed) return false;
    const root = view.rootElement() as HTMLElement | null;
    if (!to) {
      // (Landed on a space of another theme: its ground kept, whole, till its theme is drawn.)
      if (blending && held !== blending.id && background.groundSliding() && landedOn() === blending.id) {
        const id = blending.id;
        blendSpace(id, 1);
        held = id;
        return true;
      }
      held = null;
      const was = !!blending || background.sliding();
      blending = null;
      background.blend(null, 0);
      if (was) followFloat();
      if (root) blendOnRoot(root, null);
      onTopGround?.();
      return false;
    }
    held = null;
    const from = blending?.both?.from; // (as the theme drew it: clear since)
    if (blending?.id !== to) blending = { id: to, space: groundSpace(to) };
    const space = blending.space;
    if (!space) return blendSpace(null, 0);
    const p = Math.round(Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0)) * 1000) / 1000;
    const shown = backgroundComing(space);
    const dark = darkIn(space.id);
    if (blending.both === undefined) {
      blending.both = drawnGrounds(space, from);
      if (blending.both?.from) background.place(view.measurePageOuter());
    }
    const both = whole ? null : blending.both;
    // (Another theme's ground for a space that draws no background of its own: none, or a light or dark alone (no
    // colour, no picture: Tirth's Material space, 2026-12-09, slid in as nothing changing). In that light or dark.)
    const palette = background.blend({
      spaceId: space.id, background: shown,
      systemDark: dark, moreContrast: media('(prefers-contrast: more)'), reducedMotion: media('(prefers-reduced-motion: reduce)'),
      picture: shown?.image ? host.pictureUrl?.(shown.image.id) ?? null : null,
      ground: drawsBackdrop(shown) ? null : both?.to ?? groundFor(blending, appearanceOf(shown, dark) === 'dark'),
      own: both && !(both.to === null && both.from === null) ? both : null,
    }, p);
    // (Drawn with none shown: in the panel out over the page too, as the shown one's would be.)
    if (palette && !both && !background.active()) followFloat();
    blendedTo = p;
    onTopGround?.();
    if (!root || !themeBlends) return !!palette;
    const its = themeColor(space), color = its && checkCssValue(its) ? its : null;
    // (Drawn by Margin: what of the theme isn't the ground turns once, half way, where the other space's light or dark or
    // background is another.)
    // (Never said to be further than it is: a theme can ask for half.)
    for (const el of both ? followers.length ? followers : (followers = [...root.querySelectorAll<HTMLElement>('m-window-controls')]) : []) el.style.setProperty('--m-space-blend', String(p));
    const step = both ? (both.turns && p >= 0.5 ? 1 : 0) : Math.floor(p * BLEND_STEPS + 1e-6) / BLEND_STEPS;
    blendOnRoot(root, { p: step, past: p >= 0.5, drawn: !!both, color, appearance: appearanceOf(shown, dark), palette: both?.to ? null : palette });
    return true;
  }
  // The space sliding in on the theme's root (null: none), each only where it changed.
  const BLEND_STEPS = 40;
  const BLEND_PALETTE = ['bg', 'fg', 'fg-2', 'accent', 'hover', 'selected'];
  function blendOnRoot(root: HTMLElement, at: { p: number, past: boolean, drawn: boolean, color: string | null, appearance: 'light' | 'dark', palette: Record<string, string> | null } | null) {
    const put = (name: string, value: string | null) => {
      if (value === null ? root.style.getPropertyValue(name) === '' : root.style.getPropertyValue(name) === value) return;
      if (value === null) root.style.removeProperty(name); else root.style.setProperty(name, value);
    };
    const attr = (name: string, value: string | null) => {
      if (root.getAttribute(name) === value) return;
      if (value === null) root.removeAttribute(name); else root.setAttribute(name, value);
    };
    if (!at?.drawn && followers.length) { for (const el of followers) el.style.removeProperty('--m-space-blend'); followers = []; }
    put('--m-space-blend', at ? String(at.p) : null);
    put('--m-space-blend-color', at?.color ?? null);
    attr('m-space-blend-appearance', at?.appearance ?? null);
    // (Past halfway: what of the theme doesn't slide can take the one coming in's light or dark then.)
    attr('m-space-blend-past', at?.past ? '' : null);
    attr('m-space-blend-drawn', at?.drawn ? '' : null);
    for (const k of BLEND_PALETTE) {
      const v = at?.palette?.[`--m-${k}`];
      put(`--m-space-blend-${k}`, typeof v === 'string' && checkCssValue(v) ? v : null);
    }
    attr('m-space-blend-background', at?.palette ? '' : null);
  }

  function applyThemeSettings(raw: ReturnType<typeof host.getState>) {
    const own = drawnSettings(raw);
    const key = JSON.stringify(own ?? null);
    if (key !== savedKey) {
      savedKey = key;
      settings = resolveSettings(theme.manifest, own);
      // (Its type or its sizes changed: whether the spaces' buttons fit is read again.)
      if (theme.setSettings?.(own)) behaviors.fit?.check();
      if (theme.outgrown?.(own)) host.redrawTheme?.();
    }
  }

  // The theme's settings as this window has room for them (theme-schema.ts sidebarWithin). Beside another app's window the
  // sidebar is all this one is. (A zoomed page of the browser has fewer px than Margin's own there, `scale`: a layout's
  // work, so asked only where it matters.)
  function drawnSettings(raw: ReturnType<typeof host.getState>) {
    const saved = themeSettings(raw);
    if ((host as { pageOutside?: boolean }).pageOutside) return saved;
    const own = sidebarWithin(saved, theme.manifest, win.innerWidth);
    return own === saved || host.appWindow ? own : sidebarWithin(saved, theme.manifest, win.innerWidth * scale());
  }

  let incoming: ReturnType<typeof startSettingsPage> = null;
  let pageTheme: LoadedTheme | null = null;
  let pageSpace: string | null = null;
  let settingsSpace: string | null = null;
  // The sidebar may still show the previous Space. Wait for confirmation from
  // the host before enabling any controls belonging to the destination.
  function confirmed(id: string) {
    const state = host.getState();
    const w = windowId();
    if (!pageSpace || destroyed || w == null || state?.activeSpaceByWindow?.[w] !== pageSpace) return false;
    const space = state.spaces?.find(s => s.id === pageSpace);
    return !!space && (space.theme || spaceThemeId(space, state.settings, (host.platform as any).features)) === id;
  }

  function needsSettings(id: string) {
    return !!settingsSpace && !!host.settingsAsked && !!host.launcher && confirmed(id);
  }

  function needsIncoming(id: string) {
    return needsSettings(id) || (!!vm && !!behaviors.toolbar.wantsBar?.(vm) && id !== themeInfo.worn && confirmed(id));
  }

  function followToolbar(model: ViewModel) {
    const toolbar = behaviors.toolbar;
    if (!(waiting || pageTheme || spaceAsked) || !toolbar.wantsBar?.(model)) return toolbar.beforeLayout?.(model);
    const space = model.spaces.find(s => s.id === pageSpace);
    if (!space) return toolbar.beforeLayout(model);
    const target = host.getState()?.spaces?.[space.index];
    // Even with identical themes, the sidebar can still name the old profile
    // and its Developer Mode colours. Reuse the mounted sheets in that case.
    const next = pageTheme ?? (space.id !== model.space.id && isPackaged(themeInfo.id) && confirmed(themeInfo.worn) ? theme : null);
    if (!next) {
      // Don't put a new address in the previous Space's controls while the
      // host is sending the package or its fonts are still being checked.
      const id = target?.theme;
      if (waiting && id && id !== themeInfo.worn && isPackaged(wearing(id, (host.platform as any)?.features).id)) return toolbar.hold();
      return toolbar.beforeLayout(model);
    }
    const bg = target?.background;
    const appearance = drawsBackdrop(bg) ? keptIn(space.id) ?? appearanceOf(bg, darkIn(space.id)) : null;
    toolbar.beforeLayout(model, {
      theme: next, space: { ...space, color: themeColor(target) }, appearance, palette: appearance ? background.paletteFor(space.id) : null,
    });
  }

  function settingsAction(info: { element?: Element } | null) {
    return incoming && info?.element?.getRootNode() === incoming.view.container ? incoming : null;
  }

  function clearIncoming(only?: LoadedTheme) {
    if (only && pageTheme !== only) return;
    if (pageTheme) behaviors.toolbar.hold?.();
    pageTheme = null;
    clearForm();
  }

  function clearForm() {
    const previous = incoming;
    incoming = null;
    previous?.remove();
  }

  function showForm() {
    if (!pageTheme || !settingsSpace || incoming || !needsSettings(pageTheme.id)) return;
    const slot = view.rootElement()?.querySelector<HTMLElement>('m-launcher');
    if (slot) incoming = startSettingsPage(rt, slot, pageTheme, settingsSpace, whole?.spaceId === settingsSpace ? whole : null);
  }

  // One of Margin's own pages (Settings, the Brief, the theme store) and an app's window coming in its place: it stays until
  // that window is there, and its space's own theme begins to come in over it (ui/next-space.ts). Taken away as the
  // window was asked for, the bare ground stood in the card meanwhile: a white or a red flash as long as the switch
  // (2026-12-28). Not while the app starts, has nothing to show or is slow: the loader says so then. LINGERS_MS at most.
  // Nothing in its place (a space with nothing in front): it stays till that space's own theme covers it. An empty page area
  // the same, to a space of another theme: the coming space's colour filled it till the window was there.
  const LINGERS_MS = 900;
  let lingering: { until: number, timer: ReturnType<typeof setTimeout> } | null = null;
  function pageLingers(): boolean {
    const hosted = !!(host as { pageHosted?: boolean }).pageHosted;
    const comes = !still && !!host.appWindow && (ownPageUp() || (!!drawn?.launcher && waiting && !!next?.otherTheme(pageSpace))) && (hosted
      ? !host.launcher && (host.pageState === 'shown' ? !!next?.waits || (waiting && !!next?.otherTheme(pageSpace)) && !next.theme : (host.pageState === 'loading' || host.pageState === 'empty') && !host.pageStarting && !host.pageSlow) // ('empty': hosted, its state said next)
      : waiting && !host.settingsAsked && !host.themesAsked && !host.startAsked && !host.briefAsked && !!next?.otherTheme(pageSpace) && !next.whole);
    if (comes && !lingering) lingering = { until: performance.now() + LINGERS_MS, timer: rt.later(() => render(), LINGERS_MS + 1) };
    if (comes && performance.now() < lingering!.until) return true;
    // (Its time up: never again for the same window.)
    if (!comes && lingering) { rt.cancel(lingering.timer); lingering = null; }
    return false;
  }

  /** Whether one of Margin's own pages is in the page area as drawn now (held there: only ever one of those). */
  const ownPageUp = () => view.holdLauncher || !!(drawn?.launcher?.settingsPage || drawn?.launcher?.themes || drawn?.launcher?.start || drawn?.launcher?.brief);

  function keepChoice(model: ViewModel): ViewModel {
    // History can arrive between pointing at a website and pressing Return.
    // Keep an explicit choice with the row until the next edit or scope change.
    if (!chosenRow) return model;
    // Engine results use slot IDs. Preserve a chosen suggestion by its text,
    // never by the position of an unrelated suggestion in the next answer.
    const at = model.palette.rows.findIndex(r => chosenSuggestion == null ? r.id === chosenRow
      : r.kind === 'suggestion' && r.title === chosenSuggestion);
    if (at < 0) {
      chosenRow = chosenSuggestion = null;
      ui = { ...ui, palette: { ...ui.palette, selected: undefined, kept: undefined } };
      return updatePalette(model, viewState(host.getState()), fullUi(), host.platform);
    }
    chosenRow = model.palette.rows[at].id;
    if (ui.palette.selected !== at) {
      ui = { ...ui, palette: { ...ui.palette, selected: at } };
      model = selectPaletteRow(model, at);
    }
    return model;
  }

  function render() {
    if (destroyed) return vm;
    const raw = host.getState();
    // (Known to be private only now: drawn again as one.)
    if (!privately && !toPrivate && isPrivateWindow(raw)) { toPrivate = true; host.redrawTheme?.(); }
    applyThemeSettings(raw);
    const state = viewState(raw);
    const prev = vm;
    vm = buildViewModel({ state, ui: fullUi(), platform: host.platform, settings }, vm);
    // (The page area's space: the one asked for, till it's shown; else the one shown.)
    const shownSpace = typeof vm.space?.id === 'string' ? vm.space.id : null;
    if (spaceAsked && (spaceAsked === shownSpace || !state?.spaces?.some((sp: { id: string }) => sp.id === spaceAsked))) spaceAsked = null;
    pageSpace = spaceAsked ?? shownSpace;
    const waits = waitsFor(state, pageSpace);
    if (!waits && pageSpace) themeSpace = pageSpace;
    if (waits !== waiting) {
      waiting = waits;
      vm = buildViewModel({ state, ui: fullUi(), platform: host.platform, settings }, vm);
    }
    // A preview and any pending reply belong only to this visit to Settings in this space.
    if (ui.briefSession && (!vm.launcher?.brief || ui.briefSession.space !== shownSpace)) ui = { ...ui, briefSession: null };
    if (ui.briefPreview && (ui.briefPreview.space !== shownSpace || !!ui.briefPreview.page !== !!vm.launcher?.brief || !vm.settingsForm?.fields.some((f) => f.id === 'briefDigest'))) {
      ui = { ...ui, briefPreview: null };
    }
    vm = keepChoice(vm);
    // Settings can stay selected across Spaces without another marginPage message. Leave the visible
    // page in place through the swipe and theme change. Never create it in the outgoing theme or
    // cover a returning hosted window, even if the two models otherwise compare equal.
    const kept = waits && vm.ready && host.appWindow && host.launcher;
    settingsSpace = kept && host.settingsAsked ? pageSpace : null;
    if (pageTheme && !confirmed(pageTheme.id)) clearIncoming();
    if (incoming && (!needsSettings(wornId(incoming.theme)) || settingsSpace !== incoming.spaceId)) clearForm();
    if (view.holdLauncher) showForm();
    // (The theme store the same: a theme chosen in it changes the window round it, and its page never blinks away.)
    // (An app's window coming in its place: `pageLingers`.)
    const lingers = pageLingers();
    const holdLauncher = lingers || !!settingsSpace && !incoming && (view.holdLauncher || !!drawn?.launcher?.settingsPage)
      || !!kept && (!!host.themesAsked && (view.holdLauncher || !!drawn?.launcher?.themes) || !!host.startAsked && (view.holdLauncher || !!drawn?.launcher?.start) || !!host.briefAsked && (view.holdLauncher || !!drawn?.launcher?.brief));
    const shows = asMarked(vm);
    if (shows !== drawn || holdLauncher !== view.holdLauncher) {
      const moving = motion.before(drawn, shows), opening = room.before(drawn, shows), cards = behaviors.librarySpaces?.before(drawn, shows);
      drawn = shows;
      view.holdLauncher = holdLauncher;
      view.update(shows);
      if (opening) room.after(); // (First: the rows are read as they stand before it opens.)
      if (moving) motion.after();
      if (cards) behaviors.librarySpaces.after();
      behaviors.librarySpaces?.place(shows);
    }
    const instant = raw?.settings?.instantHighlights === true;
    if (instant !== instantHighlights) {
      const root = view.rootElement();
      if (root) {
        root.toggleAttribute('m-instant-highlights', instant);
        instantHighlights = instant;
      }
    }
    // (The command bar over everything: a notice stands over it then, to be read and pressed: ui/render.ts BASE_CSS.)
    view.rootElement()?.toggleAttribute('m-bar-open', !!vm.palette.open);
    // The loader and page covers measure the content below this render's toolbar.
    followToolbar(vm);
    followPrivateNote();
    followPage();
    followBackground();
    followWait(waits && !view.holdLauncher ? pageSpace : null);
    if (pageTheme && !incoming) showForm();
    incoming?.update();
    followToast();
    if (vm.ready) firstRender = false;
    for (const b of list) {
      // Between themes the form is absent from the model, but the person never left Settings.
      if (b === behaviors.settings && settingsSpace && !vm.settingsForm) continue;
      b.afterRender?.(vm, prev);
    }
    expireLater();
    next?.follow();
    return vm;
  }

  // ---- the theme's root: the page card's state, and the start ------------------------------
  //
  // `m-page-state` (Margin.app's own window only: host.pageState): `shown`, `loading`, `elsewhere` (its item in another
  // Margin window: its card, faded) or `empty`, for the theme's CSS.
  // While it's `loading` the page card is opaque with a loader: the theme's own (`<template m-part="page-loader">` in
  // its `<m-page-loader>`, drawn by the view), or, when the theme has none, Margin's default, made here: one element
  // on the root, laid over the page's place as the view measures it (a quiet spinner and Margin's words; its look is
  // ui/render.ts BASE_CSS, which a theme's CSS can restyle as `m-page-loader`). It stays in the tree while the state is
  // `shown` for its fade-out, see-through and never taking the pointer.
  // `m-starting`: from the root's first frame until a frame after the state's data was first drawn (a theme's
  // skeleton); never set when the data is there at the first draw.
  let defaultToast: HTMLElement | null = null;
  let toastTimer: Timer | null = null;
  let toastSeq = 0;
  let toastAction: (() => void) | null = null;
  let toastEnds = 0;
  // One with a button (Undo) that another came over: back once that one goes, for what was left of its time.
  type Toast = NonNullable<UiState['toast']>;
  let covered: { toast: Toast, run: () => void, left: number }[] = [];
  const COVERED_MS = 2000; // (at least: long enough to find it again and press it)
  function showToast(text: string, options: number | ToastOptions = {}): string | null {
    const { ms = null, action = null, instead = null } = typeof options === 'number' ? { ms: options } : options;
    const clean = String(text ?? '').trim().slice(0, 140);
    if (!clean || destroyed) return null;
    if (ui.toast && toastAction && ui.toast.id !== instead) covered.push({ toast: ui.toast, run: toastAction, left: Math.max(COVERED_MS, toastEnds - performance.now()) });
    covered = covered.filter((c) => c.toast.id !== instead).slice(-3);
    const id = `toast-${++toastSeq}`;
    putToast({ id, text: clean, ...(action ? { action: action.label } : {}) }, action?.run ?? null, Math.max(300, ms ?? toastMs(clean)));
    return id;
  }
  function putToast(toast: Toast, run: (() => void) | null, ms: number) {
    const { id } = toast;
    clearTimeout(toastTimer);
    toastAction = run;
    toastEnds = performance.now() + ms;
    setUi({ toast });
    const over = () => {
      toastTimer = null;
      // (Under the pointer, where a theme's takes it, or its button focused: being read.)
      if (ui.toast?.id === id && view.rootElement()?.querySelector('m-toast:is(:hover, :focus-within)')) toastTimer = setTimeout(over, 600);
      else hideToast(id);
    };
    toastTimer = setTimeout(over, ms);
  }
  function hideToast(id: string | null) {
    if (destroyed || !id) return;
    covered = covered.filter((c) => c.toast.id !== id);
    if (ui.toast?.id !== id) return;
    clearTimeout(toastTimer);
    toastTimer = null;
    toastAction = null;
    const back = covered.pop();
    if (back) putToast(back.toast, back.run, back.left); else setUi({ toast: null });
  }
  function followToast() {
    const root = (view.rootElement() as HTMLElement | null);
    if (!root) return;
    // (A theme's own with no place for the button, one made before it: Margin's, which has one, over it.)
    const drawn = view.parts.has('toast') ? root.querySelector('m-toast:not([m-default])') : null;
    const own = !!drawn && (!vm?.toast?.hasAction || [...drawn.querySelectorAll('button, a')].some((el) => view.actionAt(el)?.name === 'toast.run'));
    drawn?.toggleAttribute('hidden', !own);
    if (own || !vm?.toast) {
      if (defaultToast) { defaultToast.remove(); defaultToast = null; }
      return;
    }
    if (!defaultToast) {
      defaultToast = doc.createElement('m-toast');
      defaultToast.setAttribute('m-default', '');
      defaultToast.setAttribute('role', 'status');
      defaultToast.setAttribute('aria-live', 'polite');
    }
    if (defaultToast.firstChild?.textContent !== vm.toast.text || (defaultToast.childElementCount > 0) !== vm.toast.hasAction) {
      defaultToast.textContent = vm.toast.text;
      if (vm.toast.hasAction) {
        const button = doc.createElement('button');
        button.setAttribute('type', 'button');
        button.textContent = vm.toast.action;
        button.addEventListener('click', () => { local('toast.run', undefined, null); });
        defaultToast.append(button);
      }
    }
    if (defaultToast.parentNode !== root) root.appendChild(defaultToast);
  }
  function copyText(text: string, label: string) {
    if (!text) return false;
    if (host.perform?.('copyUrl', { url: text })) { showToast(label); return true; }
    try {
      void win.navigator?.clipboard?.writeText?.(text).catch(() => {});
    } catch {}
    showToast(label);
    return true;
  }

  let defaultLoader: HTMLElement | null = null;
  // `elsewhere` with a web item's picture (host.pagePicture): `<m-page-picture>` over the page's place, above any
  // loader: the page as Safari last showed it, faded, and the card's words (BASE_CSS; a theme may restyle it). Made
  // when needed, removed (its image with it) once the state or the picture goes. `m-page-picture` on the root meanwhile.
  let picture: HTMLElement | null = null;
  function followPicture(root: HTMLElement, state: string) {
    const data = state === 'elsewhere' ? host.pagePicture ?? null : null;
    if (!data) {
      if (picture) { picture.remove(); picture = null; }
      if (root.hasAttribute('m-page-picture')) root.removeAttribute('m-page-picture');
      return;
    }
    if (!picture) {
      picture = doc.createElement('m-page-picture');
      picture.setAttribute('role', 'status');
      const img = doc.createElement('img');
      img.setAttribute('alt', '');
      img.setAttribute('aria-hidden', 'true');
      img.setAttribute('decoding', 'async');
      const label = doc.createElement('span');
      label.setAttribute('m-picture-label', '');
      picture.append(img, label);
    }
    const img = picture.firstChild as HTMLImageElement;
    if (img.getAttribute('src') !== data) img.setAttribute('src', data);
    const label = picture.lastChild as HTMLElement;
    const text = vm?.pageLoader?.label ?? '';
    if (label.textContent !== text) label.textContent = text;
    if (!root.hasAttribute('m-page-picture')) root.setAttribute('m-page-picture', '');
    if (picture.parentNode !== root) root.appendChild(picture);
  }
  // The browser's copy asked to show the item is slow (host.pageSlow: Margin.app's, docs/LINK-RESILIENCE.md §1 rule
  // 8): `<m-page-slow>`, Margin's own, over the page's place, says "Safari is taking a while…" under whatever loader the theme
  // draws, the same in every theme (BASE_CSS; a theme may restyle it); `m-page-slow` on the root meanwhile. Gone with
  // the slowness or the loading.
  let slowNote: HTMLElement | null = null;
  function followSlow(root: HTMLElement, state: string) {
    const on = state === 'loading' && host.pageSlow === true && host.pageStarting !== true;
    if (!on) {
      if (slowNote) { slowNote.remove(); slowNote = null; }
      if (root.hasAttribute('m-page-slow')) root.removeAttribute('m-page-slow');
      return;
    }
    if (!slowNote) {
      slowNote = doc.createElement('m-page-slow');
      slowNote.setAttribute('role', 'status');
      slowNote.setAttribute('aria-live', 'polite');
      const label = doc.createElement('span');
      label.setAttribute('m-slow-label', '');
      slowNote.append(label);
    }
    const words = slowWords(pageBrowser());
    if (slowNote.firstChild!.textContent !== words) slowNote.firstChild!.textContent = words;
    if (!root.hasAttribute('m-page-slow')) root.setAttribute('m-page-slow', '');
    if (slowNote.parentNode !== root) root.appendChild(slowNote);
  }
  // An app follows the system's light or dark, never its space's: what opens it is drawn so where the two differ
  // (`m-loader-scheme`, BASE_CSS): a white card came before a dark app, 2026-12-27. Null: as the theme has it.
  function loaderScheme(bundleId: string | null | undefined): 'dark' | 'light' | null {
    if (!bundleId || browserOfBundle(host.platform.browsers, bundleId) || typeof host.systemDark !== 'boolean') return null;
    return host.systemDark === media('(prefers-color-scheme: dark)') ? null : host.systemDark ? 'dark' : 'light';
  }
  function followScheme(el: Element | null | undefined, scheme: 'dark' | 'light' | null) {
    if (!el || el.getAttribute('m-loader-scheme') === scheme) return;
    if (scheme) el.setAttribute('m-loader-scheme', scheme); else el.removeAttribute('m-loader-scheme');
  }
  // The browser of what the loader or the card is for (its icon's app); null: an app.
  function pageBrowser() { return browserOfBundle(host.platform.browsers, host.pageOpeningBundleId); }
  // A card's button (page-card.ts), the page's or a split's pane's: `again` asks for its item again.
  function runCard(card: PageCard, again: () => void, action = card.action) {
    if (action === 'retry') return again();
    if (action === 'restore') return void host.perform?.('minimized.restore');
    if (action === 'take') return void host.perform?.('outside.take');
    if (action === 'quit' || action === 'show') return void host.perform?.('browser.fix', { browser: card.browser, action });
    if (action === 'fix') return void host.perform?.('failed.fix', { why: card.why });
    if (action === 'dismiss' || action === 'outside') return void host.perform?.(`private.${action}`);
    if (action === 'setup') {
      // (Its steps, whatever browser pages open in; `settingsSearch`: a search left there would hide them.)
      setUi({ settingsCategory: 'browser', settingsBrowser: card.browser ?? null, settingsSearch: '', recording: null });
      void host.send('openLauncher', { settings: true });
    }
  }
  // Its item can't be shown as it is (host.pageState `minimized`, `outside`, `failed`: page-card.ts): `<m-page-restore>`,
  // Margin's own, over the page's place, holds what to do about it and the one button that does, under whatever card the
  // theme draws (whose words say what happened), the same in every theme (BASE_CSS; a theme may restyle it);
  // `m-page-restore` on the root meanwhile. (Tirth, 2026-12-03 and 2026-12-07: the minimized and the outside card.)
  let restoreNote: HTMLElement | null = null;
  let restoreCard: PageCard | null = null;
  function followRestore(root: HTMLElement, state: string) {
    restoreCard = state === 'minimized' || state === 'outside' || state === 'failed'
      ? pageCard({ state, name: host.pageOpening ?? '', browser: pageBrowser(), why: host.pageWhy, restorable: host.pageRestorable === true, activates: host.outsideActivates === true }) : null;
    if (!restoreCard?.button && !restoreCard?.detail) {
      if (restoreNote) { behaviors.start.steps(null); restoreNote.remove(); restoreNote = null; unstack(root); }
      if (root.hasAttribute('m-page-restore')) root.removeAttribute('m-page-restore');
      return;
    }
    if (!restoreNote) {
      restoreNote = doc.createElement('m-page-restore');
      const detail = doc.createElement('p');
      detail.setAttribute('m-restore-detail', '');
      detail.setAttribute('role', 'status');
      const button = doc.createElement('button');
      button.setAttribute('type', 'button');
      button.setAttribute('m-restore-action', '');
      // (What it asks: the card's as it is at the click, the button kept from one card to the other.)
      button.addEventListener('click', () => { if (restoreCard) runCard(restoreCard, () => { host.perform?.('failed.retry'); }); });
      restoreNote.append(detail, button);
    }
    const [detail, button] = restoreNote.children as unknown as HTMLElement[];
    // (The few cards with two things to do: the second under the first, there only then.)
    let other = restoreNote.querySelector('[m-restore-other]');
    if (!restoreCard.other) other?.remove();
    else {
      if (!other) {
        other = button.cloneNode(true) as HTMLElement;
        other.setAttribute('m-restore-other', '');
        other.addEventListener('click', () => { if (restoreCard?.other) runCard(restoreCard, () => { host.perform?.('failed.retry'); }, restoreCard.other.action); });
        restoreNote.append(other);
      }
      if (other.textContent !== restoreCard.other.label) other.textContent = restoreCard.other.label;
    }
    if (detail.textContent !== restoreCard.detail) detail.textContent = restoreCard.detail;
    if (button.textContent !== restoreCard.button) button.textContent = restoreCard.button;
    restoreNote.toggleAttribute('m-with-detail', !!restoreCard.detail);
    if (!root.hasAttribute('m-page-restore')) root.setAttribute('m-page-restore', '');
    if (restoreNote.parentNode !== root) root.appendChild(restoreNote);
    const steps = state === 'outside' || (state === 'failed' && ['accessibility', 'protection', 'off', 'missing'].includes(host.pageWhy ?? ''));
    const tab = host.getState()?.tabs?.[frontTab() ?? -1] as any;
    behaviors.start.steps(steps ? restoreNote : null, restoreCard.browser, tab?.title || host.pageOpening, tab?.favIconUrl);
  }
  // The quiet loader (host.pageQuiet: margin-core session/quiet_loader.rs, issue #43): while it's `loading` only for a
  // browser bringing an open tab in front, `<m-page-quiet>`, Margin's own, over the page's place and above whatever
  // loader the theme draws, in the page's own colour (a split's: each pane's colour in its pane's box, the rest the
  // theme's loader's colour; a colour not known: that too), so a short wait looks like the page coming in, not a
  // loader's flash. After `after` seconds it fades and lets the loader through (BASE_CSS: its animation), then goes.
  // Shown meanwhile: it fades out over the page, and the theme's loader under it goes at once (`m-page-quiet` on the
  // root: no fade of the loader's own while it's there), then it goes. A new wait: a new one, its time from then.
  // (`quietFor`: the fills it was made for, the host's own; `quietSpent`: the ones whose time ran out while loading, not
  // drawn again until the page is shown or new fills come: a wait's fill comes once.)
  let quiet: HTMLElement | null = null;
  let quietFor: object | null = null;
  let quietSpent: object | null = null;
  let quietGone: Timer | null = null;
  function dropQuiet(root: HTMLElement) {
    clearTimeout(quietGone);
    quietGone = null;
    if (quiet) { quiet.remove(); quiet = null; }
    quietFor = null;
    if (root.hasAttribute('m-page-quiet')) root.removeAttribute('m-page-quiet');
  }
  function followQuiet(root: HTMLElement, state: string) {
    const q = host.pageQuiet ?? null;
    if (state === 'loading') {
      // (A loader not quiet, its time over, or Margin's start: as it is.)
      if (!q?.fills.length || q === quietSpent || host.pageStarting === true) { dropQuiet(root); return; }
      if (quiet && (quiet.hasAttribute('m-leaving') || quietFor !== q)) dropQuiet(root);
      if (!quiet) {
        const el = doc.createElement('m-page-quiet');
        el.setAttribute('aria-hidden', 'true');
        el.style.setProperty('--m-quiet-after', `${q.after}s`);
        // (Its time over: faded, the loader through; gone, the root's attribute with it.)
        el.addEventListener('animationend', (e) => {
          if (e.target !== el || quiet !== el || el.hasAttribute('m-leaving')) return;
          quietSpent = quietFor;
          dropQuiet(root);
        });
        quiet = el;
        quietFor = q;
      }
      if (!root.hasAttribute('m-page-quiet')) root.setAttribute('m-page-quiet', '');
      // (Put in once, never moved: a move starts its animation, its time, again. Its z-index keeps it on top.)
      if (quiet.parentNode !== root) root.appendChild(quiet);
      return;
    }
    quietSpent = null;
    if (!quiet || quiet.hasAttribute('m-leaving')) return;
    const el = quiet;
    el.setAttribute('m-leaving', '');
    const done = () => { if (quiet === el) dropQuiet(root); };
    el.addEventListener('transitionend', done, { once: true });
    // (No frames while the window is off screen, so no transitionend: gone after the fade's time all the same.)
    quietGone = setTimeout(done, QUIET_LEAVE_MS);
  }
  // Its fills, after it's placed: its own colour the one item's (none matched to a pane), else the theme's loader's;
  // each pane of the split laid out its item's colour in its box (its corners).
  function paintQuiet(root: HTMLElement) {
    const el = quiet;
    const q = host.pageQuiet ?? null;
    if (!el?.isConnected || el.hasAttribute('m-leaving') || !q) return;
    const box = el.getBoundingClientRect();
    const panes = [...root.querySelectorAll('m-pane[m-pane-id]')] as HTMLElement[];
    const fills: { color: string | null, rect: DOMRect, radius: string }[] = [];
    for (const f of q.fills) {
      const pane = panes.find((p) => p.getAttribute('m-pane-id') === f.item);
      if (pane) fills.push({ color: f.color, rect: pane.getBoundingClientRect(), radius: win.getComputedStyle(pane).borderRadius });
    }
    const ground = loaderColor(root);
    const own = fills.length ? ground : (q.fills[0]?.color ?? ground);
    if (el.style.backgroundColor !== own) el.style.backgroundColor = own;
    const kids = [...el.children] as HTMLElement[];
    for (const k of kids.slice(fills.length)) k.remove();
    fills.forEach((f, i) => {
      let k = el.children[i] as HTMLElement | undefined;
      if (!k) { k = doc.createElement('i'); k.setAttribute('m-quiet-pane', ''); el.append(k); }
      const set = (name: string, value: string) => { if (k!.style.getPropertyValue(name) !== value) k!.style.setProperty(name, value); };
      set('left', `${f.rect.left - box.left}px`);
      set('top', `${f.rect.top - box.top}px`);
      set('width', `${f.rect.width}px`);
      set('height', `${f.rect.height}px`);
      set('border-radius', f.radius);
      set('background-color', f.color ?? ground);
    });
  }
  // The theme's loader's colour (its <m-page-loader>, else its first part's), opaque enough to stand for it; else the
  // window's canvas.
  function loaderColor(root: HTMLElement) {
    const loader = (root.querySelector('m-page-loader:not([m-default])') ?? defaultLoader) as HTMLElement | null;
    for (const el of [loader, loader?.firstElementChild ?? null]) {
      if (!el) continue;
      // (One mixed by the theme is written back as `color(srgb …)`: said as `rgb()`, which Margin.app reads.)
      const c = win.getComputedStyle(el).backgroundColor, its = parseColor(c);
      if (its && its[3] >= 0.9) return c.startsWith('rgb') ? c : `rgb(${its.slice(0, 3).map(Math.round).join(', ')})`;
    }
    return 'Canvas';
  }
  // `m-startup` (Margin.app's own window, host.pageStarting: its default browser getting ready, HostedSession.swift
  // resumeLast): the start screen. `<m-startup>`, Margin's, over the whole window and everything in it, takes the
  // pointer (nothing under it can be pressed); a theme draws its loader's own marks in it, with no app's icon and no
  // words (its CSS: `> m-startup`, `::before` and `::after`, its `[m-startup-spin]` hidden), Margin's quiet spinner
  // otherwise. Held up (host.pageStuck), it says what's wrong, with Try Again and Continue Without Safari.
  let startup: HTMLElement | null = null;
  function followStartup(root: HTMLElement) {
    const on = host.pageState === 'loading' && host.pageStarting === true;
    if (!on) {
      if (startup) { startup.remove(); startup = null; }
      if (root.hasAttribute('m-startup')) root.removeAttribute('m-startup');
      return;
    }
    if (!root.hasAttribute('m-startup')) root.setAttribute('m-startup', '');
    if (!startup) {
      startup = doc.createElement('m-startup');
      startup.setAttribute('role', 'status');
      startup.setAttribute('aria-label', 'Margin is starting');
      const spin = doc.createElement('span');
      spin.setAttribute('m-startup-spin', '');
      spin.setAttribute('aria-hidden', 'true');
      startup.append(spin);
      startup.addEventListener('click', (e) => {
        const button = (e.target as Element | null)?.closest?.('[m-startup-action]');
        const action = button?.getAttribute('m-startup-action');
        if (action === 'retry' || action === 'skip') host.perform?.(action === 'retry' ? 'startup.retry' : 'startup.skip');
      });
    }
    // (Its default browser waiting for the keys an app reads as it starts to be let go: words of Margin's under the
    // marks, as the stuck block's, "Let go of ⌥ ⌘ to open Safari".)
    const keys = letGoWords((host as { keysHeld?: { keys: string[], app: string | null } | null }).keysHeld, '');
    let keysSaid = startup.querySelector('[m-startup-keys]');
    if (!keys) keysSaid?.remove();
    else {
      if (!keysSaid) {
        keysSaid = doc.createElement('p');
        keysSaid.setAttribute('m-startup-keys', '');
        keysSaid.setAttribute('m-startup-text', '');
        startup.append(keysSaid);
      }
      if (keysSaid.textContent !== keys) keysSaid.textContent = keys;
    }
    const stuck = host.pageStuck ?? null;
    // (Nothing is getting ready any more: whatever turns in a theme's mark stands still, BASE_CSS.)
    startup.toggleAttribute('m-held', !!stuck);
    let said = startup.querySelector('[m-startup-stuck]');
    if (!stuck) said?.remove();
    else if (said?.querySelector('[m-startup-text]')?.textContent !== stuck) {
      said?.remove();
      said = doc.createElement('div');
      said.setAttribute('m-startup-stuck', '');
      const text = doc.createElement('p');
      text.setAttribute('m-startup-text', '');
      text.textContent = stuck;
      const actions = doc.createElement('div');
      actions.setAttribute('m-startup-actions', '');
      for (const [action, label] of [['retry', 'Try Again'], ['skip', 'Continue Without Safari']] as const) {
        const b = doc.createElement('button');
        b.setAttribute('type', 'button');
        b.setAttribute('m-startup-action', action);
        b.textContent = label;
        actions.append(b);
      }
      said.append(text, actions);
      startup.append(said);
    }
    if (startup.parentNode !== root || startup !== root.lastElementChild) root.appendChild(startup);
  }
  let started = false;
  let startingOn = false;
  function followPage() {
    const root = (view.rootElement() as HTMLElement | null);
    if (!root) return;
    // The resolved side includes a theme's override and its supported sides.
    // Set it even in a browser page, which has no hosted page state.
    const side = vm?.window.side;
    if (side && root.getAttribute('m-sidebar-side') !== side) root.setAttribute('m-sidebar-side', side);
    if (!started) {
      if (vm?.ready) {
        started = true;
        if (startingOn) {
          const done = () => { if (!destroyed) root.removeAttribute('m-starting'); };
          const timer = setTimeout(done, 100); // (no frames while the page is off screen)
          win.requestAnimationFrame?.(() => { clearTimeout(timer); done(); });
        }
      } else if (!startingOn) {
        startingOn = true;
        root.setAttribute('m-starting', '');
      }
    }
    const state = host.pageState;
    if ((resize || panePaint) && state !== 'shown') releaseResize();
    if (!state || (lingering && view.holdLauncher)) return; // (no loader over the page of Margin's own that stays: `pageLingers`)
    // (Drawn as `outside`, by every theme there is: a card with its words, and Margin's button under them.)
    const drawn = state === 'failed' ? 'outside' : state;
    if (root.getAttribute('m-page-state') !== drawn) root.setAttribute('m-page-state', drawn);
    followPicture(root, state);
    followQuiet(root, state);
    followSlow(root, state);
    followRestore(root, state);
    followStartup(root);
    const own = view.parts.has('page-loader') && !!root.querySelector('m-page-loader:not([m-default])');
    const scheme = state === 'loading' ? loaderScheme(host.pageOpeningBundleId) : null;
    if (own) { followScheme(root.querySelector('m-page-loader:not([m-default])'), scheme); defaultLoader?.remove(); defaultLoader = null; placeLoader(); return; }
    if (!defaultLoader) {
      if (state === 'empty' || state === 'shown') return; // (made the first time it's needed)
      defaultLoader = doc.createElement('m-page-loader');
      defaultLoader.setAttribute('m-default', '');
      defaultLoader.setAttribute('role', 'status');
      // (The opening app's icon, the browser's for a web item: shown only with one, render.ts.)
      const icon = doc.createElement('img');
      icon.setAttribute('m-loader-icon', '');
      icon.setAttribute('alt', '');
      icon.setAttribute('aria-hidden', 'true');
      const spin = doc.createElement('span');
      spin.setAttribute('m-loader-spin', '');
      spin.setAttribute('aria-hidden', 'true');
      const label = doc.createElement('span');
      label.setAttribute('m-loader-label', '');
      defaultLoader.append(icon, spin, label);
    }
    if (defaultLoader.parentNode !== root) root.appendChild(defaultLoader);
    followScheme(defaultLoader, scheme);
    if (state !== 'empty' && state !== 'shown') {
      const label = (defaultLoader.lastChild as HTMLElement);
      const text = vm?.pageLoader?.label ?? '';
      if (label.textContent !== text) label.textContent = text;
      const icon = (defaultLoader.firstChild as HTMLElement);
      // (The view model's icon is checked already, checkIconUrl: checked again, as a theme's m-icon is.)
      const src = checkIconUrl(vm?.pageLoader?.icon) ? vm!.pageLoader!.icon! : null;
      if (icon.getAttribute('src') !== src) { if (src) icon.setAttribute('src', src); else icon.removeAttribute('src'); }
    }
    placeLoader();
  }
  // A private window's New Tab page says once what's kept of it (private-window.ts): `<m-private-note>`, Margin's own over
  // the page's place, its words at the foot in the theme's colours, the same in every theme (BASE_CSS). The command bar is
  // open as such a window comes: with an empty list drawn (Windows' menus, a Find window) they're what the list says till
  // something is typed, over a bar at the foot they stand on it, and under one they aren't half seen.
  let privateNote: HTMLElement | null = null;
  function followPrivateNote() {
    const root = privately && vm?.launcher ? view.rootElement() : null;
    if (!root) { privateNote?.remove(); return; }
    if (!privateNote) {
      privateNote = doc.createElement('m-private-note');
      const words = doc.createElement('p');
      // (Too narrow for all of it: a line a sentence.)
      for (const said of KEEPS_NOTHING.split(/(?<=\.) /)) {
        const part = doc.createElement('span');
        part.textContent = said;
        words.append(...(words.firstChild ? [' '] : []), part);
      }
      privateNote.append(words);
      // (The bar slides or grows in: where its list is once it's there.)
      const settled = (e: Event) => { if (privateNote?.isConnected && (e.target as Element).querySelector?.('[role="listbox"]')) placeLoader(); };
      for (const type of ['animationend', 'transitionend']) {
        container.addEventListener(type, settled);
        offs.push(() => container.removeEventListener(type, settled));
      }
    }
    if (privateNote.parentNode !== root) root.appendChild(privateNote);
    placeLoader();
  }
  const NOTE_ROOM = [240, 72]; // px: an empty list this large says the words
  /** Where the open command bar has its answers while it has none: its list, or what's free under its field. */
  function emptyList(list: HTMLElement, bar: HTMLElement) {
    const own = list.getBoundingClientRect(), all = bar.getBoundingClientRect();
    const parts = [...bar.children], field = parts.find((el) => el.querySelector('input,textarea'))?.getBoundingClientRect();
    const under = field ? parts.map((el) => el.getBoundingClientRect()).filter((r) => r.height && r.top >= field.bottom - 1) : [];
    const free = field && { left: all.left, top: field.bottom, width: all.width, height: Math.min(all.bottom, ...under.map((r) => r.top)) - field.bottom };
    return [own, free].find((r) => !!r && r.width >= NOTE_ROOM[0] && r.height >= NOTE_ROOM[1]);
  }
  function placeNote(note: HTMLElement, g: NonNullable<ReturnType<typeof view.measure>>) {
    const root = view.rootElement()!, words = note.firstElementChild as HTMLElement;
    const list = vm?.palette.open ? root.querySelector<HTMLElement>('[role="listbox"]') : null;
    const dialog = list?.closest<HTMLElement>('[role="dialog"]') ?? list, still = !vm?.palette.rows.length;
    const at = list && still ? emptyList(list, dialog!) : null;
    note.toggleAttribute('m-in-bar', !!at);
    words.style.color = at ? win.getComputedStyle(list!).color : '';
    note.style.visibility = note.style.paddingBottom = words.style.width = '';
    if (at) {
      const c = root.getBoundingClientRect();
      Object.assign(note.style, { left: `${at.left - c.left}px`, top: `${at.top - c.top}px`, width: `${at.width}px`, height: `${at.height}px` });
    } else place(note, g);
    // (On two lines the plate is as wide as the longer one.)
    const lines = [...words.children].map((el) => el.getBoundingClientRect());
    if (lines[1].top >= lines[0].bottom - 1) {
      const cs = win.getComputedStyle(words);
      words.style.width = `${Math.ceil(Math.max(...lines.map((r) => r.width)) + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0))}px`;
    }
    if (at || !list) return;
    const bar = dialog!.getBoundingClientRect(), page = note.getBoundingClientRect();
    // (What else is where the words are: the bar, or one of its panels. Its veil, over the page or the window, is behind it.)
    const covered = () => {
      const r = words.getBoundingClientRect(), y = (r.top + r.bottom) / 2;
      return [r.left, (r.left + r.right) / 2, r.right].some((x) => {
        const el = (container as unknown as DocumentOrShadowRoot).elementFromPoint?.(x, y), its = el?.getBoundingClientRect();
        if (!el || !its || el.contains(note) || el.closest('m-launcher,m-page')) return false;
        return dialog!.contains(el) || its.width < page.width || its.height < page.height;
      });
    };
    if (!covered()) return;
    if (still) note.style.paddingBottom = `${Math.max(0, page.bottom - bar.top) + 16}px`;
    if (!still || bar.top - page.top < 2 * NOTE_ROOM[1] || covered()) note.style.visibility = 'hidden';
  }
  // Margin's default loader over the page's place: `<m-page>`'s content box and its corners, as the view measures them.
  function placeLoader() {
    const els = [defaultLoader, picture, slowNote, restoreNote, quiet].filter((el): el is HTMLElement => !!el?.isConnected);
    const note = privateNote?.isConnected ? privateNote : null;
    const g = els.length || note ? view.measure() : null;
    if (g) for (const el of els) place(el, g);
    if (g && note) placeNote(note, g);
    if (restoreNote?.isConnected) stackRestore(restoreNote);
    const root = quiet?.isConnected ? (view.rootElement() as HTMLElement | null) : null;
    if (root) paintQuiet(root);
  }
  // The theme's card (its picture and words) and what Margin says under them are one stack: what to do starts under the
  // last line of the words however many there are, and both go up together where the page is too short for them where
  // they are, the button always in sight. A theme that has them in one box of its own (MS-DOS's dialog) gives
  // `--m-card-gap`, the space under its words, on `m-page-restore`, and makes room with `--m-card-note`, the height of
  // what Margin says, on its loader.
  // Moved so only while the card's there: the loader that comes after it is where the theme has it.
  const unstack = (root: Element | null) => {
    for (const el of root?.querySelectorAll<HTMLElement>('m-page-loader > *') ?? []) el.style.transform = el.style.paddingBottom = '';
  };
  const CARD_GAP = 10, CARD_EDGE = 12, CARD_FOOT = 72; // px: under the words; at the page's edges at least; under the button while there's room above
  function stackRestore(note: HTMLElement) {
    const root = view.rootElement(), card = root?.querySelector<HTMLElement>('m-page-loader');
    const parts = card ? [...card.children] as HTMLElement[] : [];
    note.style.translate = '';
    unstack(root);
    if (note.querySelector('[data-start]')) return;
    const page = note.getBoundingClientRect();
    const said = [...note.children].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0);
    if (!card || !page.height || !said.length) return;
    const from = said[0].top, to = said.at(-1)!.bottom;
    card.style.setProperty('--m-card-note', `${Math.ceil(to - from)}px`);
    // (A box the page's own size is its ground, not a part of the stack.)
    const ground = (r: DOMRect) => r.height > page.height * 0.9;
    let top = from, bottom = -Infinity, foot = -Infinity;
    for (const el of card.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || ground(r)) continue;
      top = Math.min(top, r.top);
      bottom = Math.max(bottom, r.bottom);
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue?.trim())) foot = Math.max(foot, r.bottom);
    }
    if (foot === -Infinity) return;
    const gap = parseFloat(win.getComputedStyle(note).getPropertyValue('--m-card-gap'));
    const down = gap >= 0 ? foot + gap - from : Math.max(0, foot + CARD_GAP - from);
    bottom = Math.max(bottom, to + down);
    const middle = (top + bottom - page.top - page.bottom) / 2;
    const up = Math.round(Math.max(0, Math.min(bottom + CARD_FOOT - page.bottom, middle), bottom + CARD_EDGE - page.bottom));
    note.style.translate = `0 ${Math.round(down) - up}px`;
    if (up) for (const el of parts) {
      if (ground(el.getBoundingClientRect())) el.style.paddingBottom = `${2 * up}px`;
      else el.style.transform = `translateY(${-up}px)`;
    }
  }
  function place(el: HTMLElement, g: NonNullable<ReturnType<typeof view.measure>>) {
    const s = el.style;
    const set = (name: string, value: string) => { if (s.getPropertyValue(name) !== value) s.setProperty(name, value); };
    set('left', `${g.insets.left}px`);
    set('top', `${g.insets.top}px`);
    set('width', `${Math.max(0, g.container.width - g.insets.left - g.insets.right)}px`);
    set('height', `${Math.max(0, g.container.height - g.insets.top - g.insets.bottom)}px`);
    set('border-radius', g.radii.map((r) => `${r}px`).join(' '));
  }

  function renderPalette() {
    if (destroyed || !ui.palette.open || !vm?.palette.open) return vm;
    if (!vm.ready || view.holdLauncher || incoming) return render();
    vm = keepChoice(updatePalette(vm, viewState(host.getState()), fullUi(), host.platform));
    if (vm !== drawn) {
      drawn = vm;
      view.update(vm);
      behaviors.palette.afterRender(vm);
      if (privately) followPrivateNote();
      next?.follow();
    }
    return vm;
  }

  function selectPalette(index: number) {
    if (destroyed || !vm?.palette.open || !vm.palette.rows[index]) return;
    ui = { ...ui, palette: { ...ui.palette, selected: index, kept: vm.palette.rows.slice(0, index + 1).map(keptRow) } };
    vm = selectPaletteRow(vm, index);
    chosenRow = vm.palette.selected;
    chosenSuggestion = vm.palette.rows[index].kind === 'suggestion' ? vm.palette.rows[index].title : null;
    if (vm !== drawn) {
      drawn = vm;
      view.update(vm);
    }
    behaviors.palette.afterRender(vm);
    next?.follow();
  }

  function setUi(patch: Partial<UiState> & Record<string, any>) {
    if (patch.palette) {
      chosenRow = chosenSuggestion = null;
      if (patch.palette.kept) {
        const { kept, ...palette } = patch.palette;
        patch = { ...patch, palette };
      }
    }
    const edited = patch.palette?.open && ui.palette.open && patch.palette.newTab === ui.palette.newTab
      && Object.keys(patch).length === 1;
    ui = { ...ui, ...patch };
    return edited ? renderPalette() : render();
  }

  function refuse(name: string, arg: any, reason: string) {
    const entry = { name: String(name), arg, reason };
    refused.push(entry);
    if (refused.length > 100) refused.shift();
    log?.(entry);
    return false;
  }

  // ---- requests ------------------------------------------------------------------

  /**
   * A request to the background, and what Margin does around it: a switch
   * highlights its tab at once (shared/switching.ts), the list's scroll is
   * saved first (the next page asks for it at once).
   * */
  function send(type: string, payload: Record<string, any>) {
    behaviors.swipe?.sendNow?.();
    if (SWITCH_REQUESTS.has(type) || opensNewTab(type, payload)) behaviors.scroll?.flush();
    if (SWITCH_REQUESTS.has(type)) switchAskedAt = Date.now();
    // (A change shown ahead of the state would be drawn on over what's put back.)
    if (type === 'undo') { pending.folders.clear(); pending.spaces.clear(); if (backgroundAhead?.until != null) backgroundAhead = null; }
    const request = type === 'setSpace' ? askSpace(payload) : host.send(type, payload);
    const state = (host.getState() as any);
    // (A favorite's page of another space comes to the one shown, in Margin's own window: a switch to it would draw that
    // space's list on the way, so the favorite is drawn in front instead, as one with no page.)
    const favoriteTab = (id: number | null) => (id == null || !host.appWindow || id === frontTab() || !vm?.space.id || state.tabSpace?.[id] === vm.space.id ? id : null);
    const target = type === 'activateTab' ? payload.tabId
      : type === 'openPin' && state ? V.pinTabId(state, payload.pinId, payload.windowId ?? windowId())
      : type === 'openFavorite' && state ? favoriteTab(V.favoriteTabId(state, payload.favoriteId, payload.windowId ?? windowId()))
      : opensNewTab(type, payload) ? NEW_TAB : null;
    if (Number.isInteger(target) || typeof target === 'string') {
      // Back to the tab in front: a switch away still under way ends, or, in
      // a chain on screen, goes on to it (shared/switching.ts toFront). (A pin or favorite being opened may still come
      // in front on the way: a switch to it then, held till that's past.)
      if (target === frontTab() && !intents.list().some((i) => i.kind === 'open')) switching.toFront(target, request);
      else if (target !== ui.switchingTo) switching.start(target, request);
    } else if (type === 'openPin' && state) {
      // A pin with no tab yet: the switch has nothing to highlight, so the pin is drawn in front (ui/intents.ts).
      const pin = state.pins?.find((p: { id: string }) => p.id === payload.pinId);
      if (pin) {
        switching.end();
        intents.open(pin, payload.windowId ?? windowId(), request);
      }
    } else if (type === 'openFavorite' && state) {
      const favorite = state.favorites?.find((f: { id: string }) => f.id === payload.favoriteId);
      if (favorite) {
        switching.end();
        intents.openFavorite(favorite, payload.windowId ?? windowId(), request);
      }
    }
    return request;
  }

  // A space asked of the app (`askedSpace`: the page area's item comes before the state).
  function askSpace(payload: Record<string, any>) {
    behaviors.swipe?.sendNow?.();
    const request = host.send('setSpace', payload);
    askedSpace(payload, request);
    return request;
  }

  // A space asked for (its chip pressed or clicked, a swipe): the window
  // switches to it, and the UI shows it at once, from the top of its list
  // (sidebar.js askSpace, switchSpace). Its own space with no switch away
  // under way: only the window's space, as before.
  // `asked`: the request for it already sent (a swipe's or a slide's settle asked for it as it slid in: its own switch
  // as it lands takes that one, never asking again).
  function switchSpace(spaceId: string, payload: Record<string, any>, asked: Promise<unknown> | null = null) {
    const state = host.getState();
    if (!state) return null;
    const own = ownTab() ?? frontTab();
    const shownSpace = vm?.space?.id;
    if (!pending.space && state.tabSpace?.[own] === spaceId && ui.switchingTo == null && shownSpace === spaceId) return asked ?? askSpace(payload);
    behaviors.scroll?.reset();
    pending.hold = null;
    switchAskedAt = Date.now();
    const request = asked ?? askSpace(payload);
    const selection = { spaceId, since: Date.now(), windowId: windowId() };
    pending.space = selection;
    // A failed request rolls back only its own selection; an older answer
    // must not undo a newer click, including another click on the same space.
    const failed = () => {
      if (destroyed || pending.space !== selection) return;
      pending.space = null;
      render();
    };
    request.then((result) => { if (result === undefined) failed(); }, failed);
    if (state.tabSpace?.[own] === spaceId) {
      // Back to this page's own space: a switch away still pending stops (on
      // screen, the chain goes on to the tab in front: shared/switching.ts toFront).
      const back = ui.switchingTo != null && own != null ? host.send('activateTab', { tabId: own }) : null;
      if (back && stays) switching.toFront(own, back);
      else switching.end();
    } else {
      // (The row the switch shows, as Margin's core picks it: the space's item used last, open or not; the state says
      // it ahead, ui/picks.ts. None said: the state's answer shows it.)
      const row = spaceFrontRow(state, spaceId, windowId());
      if (row != null && row !== frontTab()) switching.start(row, request);
    }
    render();
    return request;
  }

  /**
   * Runs one action: checked against the host's state (the tab must be open,
   * the space must exist, the palette row must be on screen), then sent,
   * done here, or handed to the host. False if refused. `origin`: who asked
   * ('theme': a click on the theme; 'behavior', 'menu': Margin's own, which
   * alone may run BEHAVIOR_ONLY actions).
   */
  // Whether a page is in front for a palette row to be split with (Arc's ⌥⏎): a tab shown that isn't one of Margin's
  // own pages (its start page, Settings), as the sidebar's Add to Split View is never on those.
  function splitsWithFront() {
    const t = vm?.tab as { id?: unknown, url?: string } | null | undefined;
    return t?.id != null && !/^margin:/i.test(t.url ?? '') && !V.isLauncherPage(t.url ?? '');
  }

  // True or false (ran, or not), a request's answer to come (tab.move), or a behavior's own.
  function dispatch(name: string, arg: any, origin: 'theme' | 'behavior' | 'menu' = 'theme', info: any = null): unknown {
    if (destroyed) return false;
    if (privately && !privateMay(name, arg)) return refuse(name, arg, `${name}: not in a private window`);
    // (Close Tab with the browser's own whole private window in front: that one, as its command does.)
    const whole = privately && name === 'tab.close' && !arg && !vm?.tab ? vm?.space.privates.find((p) => p.active) : null;
    if (whole) [name, arg] = ['private.close', whole.id];
    behaviors.tabKeys?.acted();
    // (A preview's card up: the address is its page's, and so is what goes with it, the key that copies it too.)
    if ((origin === 'theme' || (origin === 'behavior' && name === 'tab.copyUrl')) && vm?.address.preview && (arg == null || arg === '')) name = IN_CARD[name] ?? name;
    // (One button for both: what it shows is what it does.)
    if (name === 'nav.reloadOrStop' && vm?.tab?.loading) name = 'nav.stop';
    if (origin === 'theme' && BEHAVIOR_ONLY.has(name)) return refuse(name, arg, `${name}: only Margin's behaviors and menus run it`);
    const state = host.getState();
    const now = fullUi();
    // (The palette's rows as drawn: from the state as the UI shows it, a row closed a moment ago not among them.)
    const items = ui.palette.open ? paletteItems(viewState(state), now, host.platform) : [];
    const menu = ui.menu && vm ? menuItems((ui.menu as any), { state: viewState(state), space: vm.space, favorites: vm.favorites, features: (host.platform as any)?.features ?? null }) : [];
    const colors = (vm?.editor ?? vm?.newSpace)?.colors.map((c) => c.id) ?? [];
    const noticeIds = vm?.notice?.actions.map((a) => a.id) ?? [];
    const promptIds = vm?.prompt?.actions.map((a) => a.id) ?? [];
    const settingIds = (settingsAction(info)?.vm ?? vm)?.settingsForm?.fields.filter((f) => f.isButton && !f.disabled).map((f) => f.id) ?? [];
    const themeIds = themeChoices((host.platform as any)?.features).map((c) => c.id);
    // (Edit Theme Color drawn by the theme: its items, as it shows them now.)
    const pickerIds = vm?.picker ? pickerItemIds(vm.picker) : [];
    const verdict = checkAction(name, arg, contextFromState(state, items.map((i) => i.id), { menuIds: menu.filter((i) => !i.separator).map((i) => i.id), colorIds: colors, noticeIds, promptIds, settingIds, themeIds, pickerIds }));
    if (!verdict.ok) return refuse(name, arg, (verdict as any).reason);
    if (name === 'space.switch' || name === 'tab.activate' || name === 'pin.open' || name === 'favorite.open') { behaviors.selection?.clear(); behaviors.folderCard?.close(); }
    // A pane that can't fit in Margin's window's page area beside the others (each one's minimum): not added, said.
    if (name === 'split.add' || name === 'split.addPane') {
      const why = behaviors.split?.refusesAdd?.(arg);
      if (why) { showToast(why); return refuse(name, arg, why); }
    }
    // (A row dropped on the page: the panes it would make, at their place.)
    if (name === 'split.drop' || name === 'split.dropPin' || name === 'split.dropFavorite') {
      const why = behaviors.split?.refusesDrop?.(arg);
      if (why) { showToast(why); return refuse(name, arg, why); }
    }
    // ...nor stacked (or put side by side) when they wouldn't fit along the other axis.
    if (name === 'split.toggleAxis') {
      const why = behaviors.split?.refusesAxis?.(arg);
      if (why) { showToast(why); return refuse(name, arg, why); }
    }
    // Margin's own pages over a browser (the launcher) open their Settings in place; Margin's window opens its Settings
    // tab (the host's openLauncher: HostedSession.swift, a margin://settings item).
    if (name === 'settings.open' && host.launcher && !host.appWindow) return local('settings.toggle', undefined, info);
    // The theme store, for a space: the one named, the one being edited (what's typed there kept first), else the one shown.
    if (name === 'import.open' || name === 'setup.open') {
      if (!host.appWindow || !host.platform.features?.[name === 'import.open' ? 'importing' : 'firstStart']) return false;
      if (name === 'setup.open') {
        const settings = state?.settings as any;
        const setup = settings?.browserSetup;
        const steps = stepsFor(setup);
        if (settings?.firstStart?.is !== 'open' && (setup?.older || steps.length && steps.every(s => s.done))) {
          setUi({ settingsCategory: 'browser', settingsSearch: '', recording: null });
          return dispatch('settings.open', undefined, 'behavior');
        }
      }
      behaviors.start.aim(name === 'import.open' ? 'import' : 'setup');
    }
    if (name === 'themes.open') {
      if (!host.appWindow) return refuse(name, arg, 'themes.open: no theme store here');
      const edited = ui.editor?.spaceId ?? null;
      if (edited) behaviors.editor.save();
      behaviors.themeStore.aim(arg || edited, info?.askSearch);
    }
    // (Margin's window covers the display and is never a window: the third button leaves the page alone on it.)
    if (name === 'window.fullscreen' && now.windowLook === false) return pageAlone(!ui.fullPage);
    if (name === 'sidebar.toggle' && ui.fullPage) {
      // (Out of that by the sidebar's own button: kept open from now, as it was before or by the request below.)
      pageAlone(false);
      if (viewState(state)?.settings?.sidebarPinnedOpen) return true;
    }
    // Made from what's drawn (a fold or Keep open pressed again before the
    // state agrees asks for the other way, not the same again).
    // (A palette row taken with a modifier held, its ⏎'s or its click's: in a split, behind, in the preview card, Arc's:
    // extension/shared/palette-ways.ts. A split of a page needs a page in front to split with, else it opens as ⏎ does.)
    let way: PaletteWay = name === 'palette.run' && !privately ? paletteWay(info?.event ?? null, host.platform?.os, ui.palette.inPlace != null) : 'plain';
    if (way === 'private' && !host.platform?.features?.privateWindows) return false;
    const row = name === 'palette.run' || name === 'palette.forget' ? items.find((i) => i.id === arg) : null;
    // (The bar opened for a split's new pane: ⏎ and a click take it there.)
    if (way === 'plain' && name === 'palette.run' && ui.palette.split) way = 'split';
    if (way === 'split' && !splitsWithFront()) way = 'plain';
    const request = requestFor(name, arg, { state: viewState(state), ui: { windowId: now.windowId, sidebar: vm?.window.sidebar ?? null, tabId: frontTab(), toolbar: host.platform?.features?.pageToolbar ? { theme: themeInfo.worn, shown: toolbarNow().shown } : null }, platform: host.platform, row, way });
    // (A new space: the theme chosen for new ones in the theme store, if there is one.)
    const fresh = request.kind === 'send' && request.type === 'createSpace' ? newSpaceTheme(state?.settings, host.platform?.features) : null;
    if (fresh && request.kind === 'send') request.payload.theme = fresh;
    // (Into a split: refused with a toast, the palette kept open, where the pane can't fit beside the others: as an add.)
    if (((name === 'palette.run' && way === 'split') || name === 'split.addPin' || name === 'split.addFavorite') && request.kind === 'send') {
      const kept = name === 'split.addPin' ? 'pin' : name === 'split.addFavorite' ? 'favorite' : null;
      const open = kept ? behaviors.split?.openPageOf?.(kept, arg) : request.type === 'addToSplit' ? request.payload.tabId : null;
      const why = open != null ? behaviors.split?.refusesAdd?.(open) : behaviors.split?.refusesNewPane?.(request.payload.url ?? '');
      if (why) { showToast(why); return refuse(name, arg, why); }
    }
    // Choosing a row closes the palette first (Arcadia's palette); one opened
    // for a new tab keeps "+ New Tab" lit while another tab comes to the front.
    // A row that opens a new tab (a search, an address) draws that tab's row at
    // once instead, highlighted (shared/view.ts `opening`), until its tab is in front.
    // (A row that can't run now, a greyed command: refused, the palette kept open.)
    if (name === 'palette.run' && request.kind === 'none') return refuse(name, arg, request.reason);
    // (Behind, Arc's ⌘⏎: the palette stays open with what's typed, for the next.)
    if (name === 'palette.run' && way === 'background' && request.kind === 'send' && request.payload.background === true) {
      const picked = items.find((i) => i.id === arg);
      if (picked?.key && ui.palette.query?.trim()) host.picked?.(ui.palette.query, picked.key);
      // (Its row in the sidebar says it's there; with the sidebar away, words do.)
      const opened = Promise.resolve(send(request.type, request.payload));
      if (vm?.window.sidebar !== 'open') void opened.then((res: any) => { if (res?.tabId != null) showToast('Opened in a new tab behind'); });
      render();
      return true;
    }
    if (name === 'palette.run') {
      // The core learns ordinary picks only. Neither a private page nor the command to open a private window leaves a pick.
      if (!privately && way !== 'private' && row?.id !== 'cmd:private-window' && row?.key && ui.palette.query?.trim()) host.picked?.(ui.palette.query, row.key);
      const wasNewTab = ui.palette.newTab, split = !!ui.palette.split;
      const opens = request.kind === 'send' && opensNewTab(request.type, request.payload);
      const shows = request.kind === 'send' && SHOWS_ANOTHER_TAB.has(request.type) && !opens;
      setUi({ palette: CLOSED_PALETTE, newTabPending: wasNewTab && shows, ...(opens ? { opening: openingFor(request.payload) } : {}) });
      if (wasNewTab && shows) holdNewTab();
      behaviors.palette?.closed(opens);
      onPalette?.('run', request, split);
      if (request.kind === 'local' && request.name === 'palette.command' && request.arg?.[0]?.name === 'selection.run') {
        const group = behaviors.selection.current();
        const step = request.arg[0].arg;
        return !!group && behaviors.selection.run(group, step.action, step.arg);
      }
      behaviors.selection.clear();
    }
    switch (request.kind) {
      // (`undo`: a behavior's own change that spans several requests, one undo: ui/behaviors/undo.ts.)
      case 'send': return sent(name, arg, request.type, origin === 'behavior' && info?.undo ? { ...request.payload, undo: info.undo } : request.payload, info);
      case 'local': return local(request.name, request.arg, info);
      case 'host': {
        if (host.perform?.(request.name, request.arg)) return true;
        if (request.fallback) { void host.send(request.fallback.type, request.fallback.payload); return true; }
        return refuse(name, arg, `${request.name}: this host can't`);
      }
      default: return refuse(name, arg, (request as any).reason);
    }
  }

  const unfoldPins = () => { if (vm?.space.pinsExpanded === false) setUi({ foldedPins: ui.foldedPins?.filter(s => s !== vm?.space.id) }); };

  // A sent action, and what follows it.
  // (`arg`: checked by checkAction, ui/actions.ts: the shape its action takes.)
  function sent(name: string, arg: any, type: string, payload: Record<string, any>, info?: any) {
    switch (name) {
      case 'space.switch':
        // A click's or a key's switch slides the space in as Arc's does, where the theme moves its space (its swipe's
        // feel): the slide asks for the space and switches as it lands (ui/behaviors/swipe.ts slideTo). Else at once.
        // (Not to a space whose own theme is still to be drawn: the theme's switch is its motion, and its page (Settings)
        // waits for it, so it starts at once rather than once the slide is in: Tirth, 2026-12-10, "shouldn't setting be
        // able to show up instantly". Where its theme comes in over the window (ui/next-space.ts) it slides as any.)
        if ((next?.otherTheme(arg) || !waitsFor(viewState(host.getState()), typeof arg === 'string' ? arg : null)) && behaviors.swipe?.slideTo?.(arg)) return true;
        // (A switch while a settle is still coming in: its own switch at the end dropped, this one drawn at once.)
        behaviors.swipe?.cancelSettle?.();
        // (With no slide, a hidden sidebar's or with less motion: the window kept in the light or dark it's in before the app hears
        // of the switch, as a slide does; asked for after it, it had turned already. Not again as a slide's own switch lands.)
        if (!behaviors.swipe?.busy?.() && !behaviors.swipe?.askedFor?.(arg) && next && next.theme !== next.otherTheme(arg)) next.turnsBefore(arg);
        // (The swipe's or slide's own switch as it lands: the request its settle sent, not another.)
        // (To one of Margin's own pages in another theme: that comes in over what's there, which the app takes away once it's
        // covered: asked at once, the bare ground stood in the card for as long as the blend.)
        switchSpace(arg, payload, behaviors.swipe?.askedFor?.(arg) ?? (!behaviors.swipe?.busy?.() && next?.ownPage(arg) && next.come(arg)
          ? next.arrived().then(() => (destroyed || pending.space?.spaceId !== arg ? null : askSpace(payload))) : null));
        // (Its own theme with it, or on its way as it lands already; not while the fingers are on it still.)
        if (!behaviors.swipe?.busy?.()) next?.come(arg);
        return true;
      case 'space.new': {
        // A new space opens in the editor once it's there (Arcadia); shown
        // once it's saved, gone again if it's cancelled.
        const before = vm?.space.id;
        void Promise.resolve(host.send(type, payload)).then((res) => { if (typeof res?.spaceId === 'string') behaviors.editor.openWhenThere(res.spaceId, { fresh: true, before }); });
        return true;
      }
      case 'folder.new': case 'folder.newIn': case 'folder.newWithTab': case 'folder.newWithPin':
        // A new folder needs a visible row for its inline editor.
        unfoldPins();
        void Promise.resolve(host.send(type, payload)).then((id) => { if (typeof id === 'string') behaviors.rename.startWhenThere('folder', id); });
        return true;
      case 'tab.pinAt': case 'favorite.pinAt': unfoldPins(); break;
      case 'tab.pin': {
        // The new pin in sight: folded pins unfold; further up or down than the list shows, the toast says it (its Undo too).
        unfoldPins();
        const rows = view.marked('m-drop', 'pins').flatMap((area) => view.marked('m-drag').filter((r) => area.contains(r)));
        if (behaviors.scroll?.hides(rows.at(-1) ?? view.marked('m-drop', 'pins')[0])) payload = { ...payload, undo: { words: 'Pinned Tab' } };
        break;
      }
      case 'folder.setName':
        pending.folders.set(arg.folder, { name: arg.name, until: Date.now() + PENDING_MS });
        break;
      case 'space.setBackground':
        // (Its key colour, the space's colour: shown at once, as a rename's.)
        if (typeof arg.color === 'string') pending.spaces.set(arg.space, { patch: { color: arg.color, painted: arg.painted || undefined }, until: Date.now() + PENDING_MS });
        break;
      case 'space.setName': case 'space.update': {
        const patch: Record<string, unknown> = name === 'space.setName' ? { name: arg.name } : Object.fromEntries(Object.entries({ name: arg.name, emoji: arg.emoji, color: arg.color }).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim()]));
        // (Its icon removed, `emoji: null`: shown at once as none.)
        if (name === 'space.update' && arg.emoji === null) patch.emoji = '';
        if (typeof arg.painted === 'boolean') patch.painted = arg.painted || undefined;
        if (Object.keys(patch).length) pending.spaces.set(arg.space, { patch, until: Date.now() + PENDING_MS });
        break;
      }
      case 'sidebar.toggle':
        // Shown at once, not when storage comes back; a sidebar out over the
        // page docks (Keep open on) or goes (off).
        pending.settings = { patch: { sidebarPinnedOpen: payload.patch.sidebarPinnedOpen }, until: Date.now() + PENDING_MS };
        behaviors.peek?.reset();
        ui = { ...ui, sidebar: null };
        // (Hidden: the Library in its place goes too, or it would keep it docked.)
        if (!payload.patch.sidebarPinnedOpen) behaviors.ends?.closeLibrary();
        break;
      case 'toolbar.toggle': // (At once too, and pressed again before the state agrees, the other way.)
        pending.toolbar = { shown: payload.patch[TOOLBAR_KEY] === 'shown', until: Date.now() + PENDING_MS };
        break;
      case 'media.toggle': case 'media.prev': case 'media.next': case 'media.mute': case 'media.focus': {
        const m = mediaTarget(info);
        if (!m) return false;
        if (name === 'media.focus' && m.tabId != null) return send('activateTab', { tabId: m.tabId, windowId: windowId() ?? undefined });
        if (name === 'media.mute' && m.tabId != null) return send('muteTab', { tabId: m.tabId, windowId: windowId() ?? undefined });
        return send(type, { ...payload, tabId: m.tabId, source: m.source });
      }
      case 'folder.toggle':
        lastToggle = { folderId: arg, wasOpen: !payload.open, at: Date.now() };
        break;
      default: break;
    }
    // Rows closed: gone at once (ui/intents.ts), the row in front next worked out from what's drawn before.
    // (Clear: every row of the list, and a split's panes with it, what the core closes: a pin's or favorite's stays. Of
    // another space, from its card in the Library's Spaces: that space's.)
    const clearing = name === 'today.clear', elsewhere = clearing && !!arg && arg !== vm?.space.id;
    const closing = name === 'tab.close' ? [arg] : !clearing ? []
      : elsewhere ? (vm?.library.spaces.find((s) => s.id === arg)?.today ?? []).map((t) => t.id)
      : (vm?.space.rows ?? []).flatMap((r) => (r.kind === 'split' ? r.panes.filter((p) => p.loose).map((p) => p.tabId) : [r.id]));
    const before = closing.length ? viewState(host.getState()) : null;
    // (Asked for from the Library's Spaces, over all but the page's edge: it goes with the request, so what was asked
    // for is seen.)
    if (LEAVES_SPACES.has(name)) behaviors.ends.leaveSpaces(name, arg);
    const request = send(type, payload);
    const after = clearing && !elsewhere && vm ? afterClearRow(before, vm.space.id, windowId()) : undefined;
    for (const id of closing) intents.close(id, before, windowId(), request, after);
    if (name === 'tab.move') return request;
    render();
    // (⌘D's toast waits for the answer: the new pin's id, or null, ui/shortcut-targets.ts togglePin.)
    if (name === 'tab.pin' || name === 'tab.unpin') return request;
    return true;
  }

  // The page alone to the display's edges, the sidebar and the frame away (as with both off in Settings, and back as they
  // were): this window's, never saved.
  const ALONE_MS = 6000;
  let alone: string | null = null;
  function pageAlone(on: boolean) {
    behaviors.peek?.reset();
    if (on) behaviors.ends?.closeLibrary();
    setUi({ fullPage: on, sidebar: null });
    // (Nothing of Margin's is in sight then: said once each time, with the way back on it.)
    if (on) alone = showToast('Full page. Press ⌃⌘F to go back.', { ms: ALONE_MS, action: { label: 'Go Back', run: () => { pageAlone(false); } } });
    else { hideToast(alone); alone = null; }
    return true;
  }

  let lastToggle: { folderId: string, wasOpen: boolean, at: number } | null = null;

  // What a new tab being opened is drawn as: the search's words, or the address
  // (the tab in front now, `from`: it's drawn until another is).
  function openingFor(payload: any) {
    return { title: typeof payload?.query === 'string' ? payload.query.trim() : '', url: typeof payload?.url === 'string' ? payload.url : '', from: frontTab() };
  }

  let newTabTimer: Timer | null = null;
  function holdNewTab() {
    clearTimeout(newTabTimer);
    const done = () => { clearTimeout(newTabTimer); doc.removeEventListener('visibilitychange', onHidden); if (ui.newTabPending) setUi({ newTabPending: false }); };
    const onHidden = () => { if (doc.hidden) done(); };
    doc.addEventListener('visibilitychange', onHidden);
    newTabTimer = setTimeout(done, NEW_TAB_HOLD_MS);
  }

  function mediaTarget(info: any) {
    const id = info?.element?.closest('[data-media-id]')?.getAttribute('data-media-id');
    return id == null ? vm?.media : vm?.mediaDeck.find(item => item.id === id);
  }

  // The line about Margin in private windows (private-window.ts `accessNotice`): answered, it's gone from this window.
  function answerAccess(type: 'private.allow' | 'private.notNow') {
    setUi({ privateAsked: true });
    void host.send(type, {});
    return true;
  }

  function local(name: string, arg: any, info: any): unknown {
    switch (name) {
      case 'media.dismiss': {
        const m = mediaTarget(info);
        if (!m) return false;
        const others = (ui.hiddenMedia ?? []).filter(item => item.id !== m.id).slice(-15);
        setUi({ hiddenMedia: [...others, { id: m.id, title: m.title }] });
        return true;
      }
      case 'palette.open': {
        // (Under a question of Margin's, the field would take the keys unseen.)
        if (vm?.prompt) return false;
        // (At an address, to edit it: Return goes there in its own tab. An app's or a Margin page's opens another tab.)
        // (A preview card's page over an app or a page of Margin's: the address shown is the card's.)
        const at = arg?.address && (vm?.address.preview || !vm?.localAddress) ? editedAddress(arg.tab) : null;
        const asked = !arg?.newTab && arg?.query == null, own = asked && !at ? vm?.localAddress : '';
        // (A private window's New Tab page has no address to edit, and finds none of Margin's: an empty field, as for a new tab.)
        const address = asked ? at?.query ?? (privately ? '' : vm?.localAddress) : '';
        const query = typeof arg?.query === 'string' ? arg.query : address || '';
        setUi({
          // Blank palettes start on the first row. A typed or prefilled
          // address must still honor results that require an explicit choice.
          palette: { open: true, query, selected: query ? undefined : 0, newTab: !!arg?.newTab || !!own, selectAll: !!arg?.selectAll || !!address, inPlace: at?.tabId ?? null, by: arg?.address ? 'address' : info?.element ? view.actionOf(info.element)?.name : arg?.newTab ? 'tab.new' : 'palette.open', ...(arg?.split && splitsWithFront() ? { split: true } : {}) },
          menu: null, newTabPending: false,
        });
        return true;
      }
      case 'palette.close':
        if (!ui.palette.open) return true;
        setUi({ palette: CLOSED_PALETTE });
        behaviors.palette?.closed(false);
        onPalette?.('close');
        return true;
      case 'palette.scope': return behaviors.palette.scope();
      case 'tab.preview':
      case 'tab.markdown':
      case 'tab.easel':
      case 'tab.copyUrl': {
        if (name === 'tab.copyUrl' && (arg == null || arg === '') && vm?.localAddress) {
          return copyText(vm.localAddress, 'Copied Current URL');
        }
        const state = host.getState();
        const targetId = arg !== undefined && arg !== null && arg !== '' ? arg : frontTab();
        const item = typeof targetId === 'string' ? state?.keptTabs?.[targetId] : targetId != null ? state?.tabs?.[targetId] : null;
        const url = item?.url ?? '';
        if (!/^https?:\/\//i.test(url)) return false;
        if (name !== 'tab.copyUrl') {
          const link = easelLink(url);
          if (!link) { showToast('This address can’t be shared'); return false; }
          const title = item?.title?.trim() || new URL(link).hostname;
          if (name === 'tab.preview') return behaviors.card.openAt({ url: link });
          if (name === 'tab.easel') return behaviors.easels.open(true, { title, links: [link] });
          return copyText(markdownLink(title, link), 'Copied Markdown link');
        }
        return copyText(url, arg == null || arg === '' ? 'Copied Current URL' : 'Copied URL');
      }
      case 'pin.copyUrl': {
        const pin = host.getState()?.pins?.find((p: { id: string }) => p.id === arg);
        const url = pin?.url ?? '';
        if (!/^https?:\/\//i.test(url)) return false;
        return copyText(url, 'Copied URL');
      }
      case 'favorite.copyUrl': {
        const fav = host.getState()?.favorites?.find((f: { id: string }) => f.id === arg);
        const url = fav?.url ?? '';
        if (!/^https?:\/\//i.test(url)) return false;
        return copyText(url, 'Copied URL');
      }
      // The preview card and Quick Tab (behaviors/card.ts).
      case 'preview.close': return behaviors.card.close();
      case 'pins.toggle': {
        const id = vm?.space.id;
        if (!id) return false;
        const folded = ui.foldedPins ?? [];
        setUi({ foldedPins: folded.includes(id) ? folded.filter(s => s !== id) : [...folded, id] });
        return true;
      }
      case 'ask.toggle': return behaviors.ask.toggle('talk');
      case 'theme.edit': return behaviors.ask.toggle('edit');
      case 'theme.changes': return behaviors.ask.toggle('changes');
      case 'activity.history': return behaviors.activity.visited(info?.askSearch);
      case 'activity.media': return behaviors.activity.open(false, info?.askSearch);
      case 'activity.downloads': return behaviors.activity.open(true, info?.askSearch);
      case 'boost.gallery': return behaviors.boosts.open(true);
      case 'boost.open': return behaviors.boosts.open();
      case 'site.controls': return behaviors.toolbar.controls(arg as string | number);
      case 'easel.new': return behaviors.easels.open(true);
      case 'easel.open': return behaviors.easels.open(false, undefined, info?.askTarget ? { id: info.askTarget } : undefined);
      case 'quickTab.pick': return behaviors.card.pick(Number(arg));
      case 'preview.split': return behaviors.card.split();
      case 'folder.copyLinks':
      case 'folder.easel': {
        const row = vm?.space.pinnedFlat.find(f => f.isFolder && f.id === arg);
        if (!row?.isFolder) return false;
        const links = row.pins.map(p => easelLink(p.rootUrl || p.url)).filter((url): url is string => !!url);
        if (!links.length) return false;
        if (name === 'folder.copyLinks') return copyText(links.join('\n'), 'Copied folder links');
        if (links.length > 200) { showToast('An Easel holds up to 200 links'); return false; }
        return behaviors.easels.open(true, { title: row.name, links });
      }
      case 'preview.openIn': return behaviors.card.expand(arg);
      case 'preview.expand': return behaviors.card.expand();
      case 'quickTab.open': return behaviors.card.openLittleArc();
      // Picture in picture for the item in front: Margin.app's (its core starts it, or says nothing plays there).
      case 'pip.open': return !!host.perform?.('pip.open', {});
      case 'preview.copyUrl': {
        const url = ui.peek?.url ?? '';
        if (!/^https?:\/\//i.test(url)) return false;
        return copyText(url, 'Copied URL');
      }
      case 'private.preview': {
        const url = ui.peek?.url ?? '';
        if (!/^https?:\/\//i.test(url)) return false;
        return host.send('private.open', { windowId: host.windowId, url });
      }
      case 'preview.setSpace':
        if (!ui.peek) return false;
        setUi({ peek: { ...ui.peek, spaceId: arg } });
        host.perform?.('peek.setSpace', { spaceId: arg });
        return true;
      case 'preview.back':
        return !!ui.peek && !ui.peek.littleArc && !!host.perform?.('peek.back', {});
      case 'preview.forward':
        return !!ui.peek && !ui.peek.littleArc && !!host.perform?.('peek.forward', {});
      case 'preview.reload':
        return !!ui.peek && !ui.peek.littleArc && !!host.perform?.('peek.reload', {});
      case 'space.edit': return behaviors.editor.open(arg, { coming: info?.coming === true });
      case 'space.editBackground': return behaviors.backgroundPicker.open(arg, info);
      case 'picker.run': return behaviors.backgroundPicker.run(arg, info);
      case 'space.rename':
        // (Of a space whose name isn't on screen, one of the bottom row's icons: its editor, the name selected there.)
        return behaviors.rename.shown('space', arg) ? behaviors.rename.start('space', arg) : behaviors.editor.open(arg);
      case 'space.icon': case 'folder.icon': return behaviors.iconPicker.openFor(name === 'space.icon' ? 'space' : 'folder', arg, info);
      case 'space.askDelete': return behaviors.editor.remove(arg);
      case 'folder.rename': return behaviors.rename.start('folder', arg);
      case 'tab.rename': return behaviors.rename.start('tab', arg);
      case 'pin.rename':
        // (Asked for in a closed folder's card: its row, where the name is typed, comes with the folder open.)
        if (!view.marked('m-rename', 'pin').some((el) => (view.subjectOf(el) as { id?: string } | null)?.id === arg)) {
          const folders = vm?.space?.folders ?? [];
          let folder = folders.find((f) => f.pins.some((p) => p.id === arg && p.folderId === f.id));
          for (let i = 0; folder && i < folders.length; i++) {
            if (!folder.open) dispatch('folder.toggle', folder.id, 'behavior');
            folder = folders.find((f) => f.id === folder!.parentFolderId);
          }
        }
        return behaviors.rename.start('pin', arg);
      case 'favorite.rename': return behaviors.rename.start('favorite', arg);
      case 'split.new': if (!addSplit) return false; addSplit(); return true;
      // (A Library card's own •••: its space's menu, above the button, which is at the card's foot.)
      case 'space.menu': {
        const box = info?.element?.getBoundingClientRect?.();
        return behaviors.menus.open({ kind: 'space', id: arg }, box ? { x: box.left, y: box.top } : { x: 0, y: 0 }, { above: true, button: info?.element });
      }
      case 'library.searchHistory': {
        const query = String(ui.library?.query ?? '').trim();
        if (!query) return false;
        behaviors.ends.closeLibrary();
        return local('palette.open', { query }, info);
      }
      case 'menu.open': {
        const button = info?.element ?? null, box = button?.getBoundingClientRect?.();
        // The space's menu (a button beside its name, at the sidebar's top): the space in front's, under the button.
        // "add" (the bottom bar's "+"): above it; under it where a theme has that bar in the window's upper half.
        if (arg === 'preview') {
          if (!ui.peek || ui.peek.littleArc) return false;
          return behaviors.menus.open({ kind: 'preview' }, box ? { x: box.left, y: box.bottom } : { x: 0, y: 0 }, { button });
        }
        if (arg === 'space') {
          const id = vm?.space?.id;
          if (!id) return false;
          return behaviors.menus.open({ kind: 'space', id }, box ? { x: box.left, y: box.bottom } : { x: 0, y: 0 }, { above: false, button });
        }
        // The row in front's, whichever it is (a menu bar's "Tab"): the menu a right-click on it opens.
        if (arg === 'tab') {
          const row = frontRow(vm);
          if (!row) return false;
          return behaviors.menus.open({ kind: row.kind, id: row.id }, box ? { x: box.left, y: box.bottom } : { x: 0, y: 0 }, { above: false, button });
        }
        // Create a Space's profiles, or the space editor's: under its Profile chip, while it's open.
        if (arg === 'profile') {
          const picking = ui.newSpace ?? ui.editor;
          if (!picking) return false;
          return behaviors.menus.open({ kind: 'profile', id: ui.newSpace ? null : ui.editor!.spaceId, profile: picking.profile }, box ? { x: box.left, y: box.bottom } : { x: 0, y: 0 }, { above: false, button });
        }
        const above = !box || box.top + box.bottom >= win.innerHeight;
        return behaviors.menus.open({ kind: arg, id: null }, box ? { x: box.left, y: above ? box.top : box.bottom } : { x: 0, y: 0 }, { above, button });
      }
      case 'menu.run': return behaviors.menus.run(arg);
      case 'menu.close': behaviors.menus.close(); return true;
      case 'editor.save': return behaviors.editor.save();
      case 'editor.cancel': return behaviors.editor.cancel();
      case 'editor.delete': return behaviors.editor.remove();
      case 'editor.color': return behaviors.editor.color(arg);
      case 'editor.theme': return behaviors.editor.theme(arg);
      case 'editor.profile': return behaviors.editor.profile(arg.profile);
      // Arc's Library and Create a Space (behaviors/ends.ts).
      // (Slid in or out as a swipe's would be, where the theme has Arc's ends; else at once.)
      case 'library.open': {
        if (info?.askTarget && (LIBRARY_SECTIONS as readonly string[]).includes(info.askTarget)) {
          return behaviors.ends.openLibrary({ section: info.askTarget, query: info.askSearch });
        }
        // (Its button, in sight beside it in some themes, pressed again: by where it's going, as it slides. An entry in the
        // command bar's own menu, a Start menu's: to the Library, open or not.)
        const start = !!ui.palette.open;
        if (start) dispatch('palette.close', undefined, 'behavior');
        else if (info?.element && (behaviors.swipe?.libraryTo?.() ?? ui.library?.open)) return local('library.close', undefined, info);
        return behaviors.swipe?.slideLibrary?.(true) || behaviors.ends.openLibrary();
      }
      case 'library.close': return behaviors.swipe?.slideLibrary?.(false) || behaviors.ends.closeLibrary();
      case 'library.filter': {
        const library = ui.library;
        if (!library?.open || (library.section ?? 'archive') !== 'archive') return false;
        setUi({ library: { ...library, filtering: arg === 'toggle' && !library.filtering,
          range: arg === 'toggle' ? library.range : arg } });
        return true;
      }
      case 'library.section': {
        if ((arg === 'media' || arg === 'downloads') && (!rt.ui.library?.open || !arcadiaBuilt(rt.themeInfo.id))) return behaviors.activity.open(arg === 'downloads');
        // (Into Spaces or out of it with the Library open: the panel and the page slide there, from where they're drawn,
        // started before the section changes: behaviors/swipe.ts slideWide.)
        const lib = rt.ui.library;
        if (lib?.open && (LIBRARY_SECTIONS as readonly unknown[]).includes(arg) && (arg === 'spaces') !== (lib.section === 'spaces')) behaviors.swipe?.slideWide?.(arg === 'spaces');
        return behaviors.ends.section(arg);
      }
      case 'newSpace.open': return behaviors.ends.openNewSpace();
      case 'newSpace.cancel': return behaviors.ends.cancelNewSpace();
      case 'newSpace.create': return behaviors.ends.createNewSpace();
      case 'newSpace.theme': return behaviors.ends.createNewSpace({ theme: true });
      case 'newSpace.color': return behaviors.ends.setColor(arg);
      case 'newSpace.profile': return behaviors.ends.setProfile(arg.profile);
      // Margin's notices and prompts: a button is the host's to run (what
      // it does stays in Margin, as a menu item's), then it goes.
      case 'notice.run': case 'prompt.run': {
        const which = name === 'notice.run' ? 'notice' : 'prompt';
        // (A notice the view model made, the app's switch's, isn't the UI's own: its id is the model's.)
        const id = ui[which]?.id ?? vm?.[which]?.id;
        if (id === ACCESS_NOTICE) return answerAccess(arg === 'allow' ? 'private.allow' : 'private.notNow');
        setUi({ [which]: null });
        if (which === 'prompt' && id === 'reset-preferences') return arg !== 'reset' || behaviors.settings.reset();
        if (which === 'prompt' && behaviors.addOns.respond(id, arg)) return true;
        host.perform?.(which, { id, action: arg });
        return true;
      }
      case 'notice.close': {
        // (Closed with no button: the host hears it, so a question of Margin.app's it asked is answered Not now.)
        const id = ui.notice?.id ?? vm?.notice?.id;
        if (id === ACCESS_NOTICE) return answerAccess('private.notNow');
        setUi({ notice: null });
        if (id != null) host.perform?.('notice', { id, closed: true });
        return true;
      }
      case 'prompt.close': behaviors.addOns.respond(ui.prompt?.id, 'cancel'); setUi({ prompt: null }); return true;
      case 'toast.run': {
        const run = toastAction;
        hideToast(ui.toast?.id ?? null);
        run?.();
        return !!run;
      }
      // A history row's ✕ (shared/search.ts historyItems `forget`: its address): the host forgets the page; the
      // palette stays open, the selection where it was (the next row in its place).
      case 'palette.forget': {
        if (typeof arg !== 'string' || !host.forgetHistory) return false;
        host.forgetHistory(arg);
        return true;
      }
      case 'launcher.more': setUi({ launcher: { ...ui.launcher, allArchived: !ui.launcher?.allArchived } }); return true;
      case 'settings.toggle': setUi({ settingsOpen: !ui.settingsOpen, recording: null }); return true;
      case 'settings.run':
        if (arg === 'askSettings' && ui.settingsSearch) return behaviors.ask.compose(ui.settingsSearch);
        return (settingsAction(info)?.controls ?? behaviors.settings).run(arg);
      case 'settings.show': {
        if (!behaviors.settings.show(arg.id)) return false;
        return !!vm?.settingsTab || dispatch('settings.open', undefined, 'behavior') !== false;
      }
      case 'update.settings': return dispatch('settings.show', { id: 'updates' }, 'behavior') !== false;
      case 'update.restart': return host.perform?.('updates', { do: 'restart' }) === true;
      case 'settings.category': return (settingsAction(info)?.controls ?? behaviors.settings).category(arg);
      // The palette's own rows (shared/search.ts `local` actions).
      // A command (margin-core library/commands.rs): its steps in order, each an action checked and run as Margin's own.
      case 'palette.command': {
        if (arg?.[0]?.name === 'personal') return behaviors.addOns.command(arg[0].arg);
        if (arg?.[0]?.name === 'ask.typed' && typeof arg[0].arg === 'string') return behaviors.ask.compose(arg[0].arg);
        let ran = false;
        for (const step of Array.isArray(arg) ? arg : []) if (typeof step?.name === 'string') ran = dispatch(step.name, step.arg ?? undefined, 'behavior') !== false || ran;
        return ran;
      }
      // A row taken with ⌥⌘ (Arc's Little Arc): its page or search in the preview card (behaviors/card.ts).
      case 'palette.card': return behaviors.card.openAt(arg);
      case 'palette.navigate':
        if (host.perform?.('navigate', { url: arg.url })) return true;
        void send('newTab', { windowId: windowId() ?? undefined, url: arg.url });
        return true;
      case 'palette.search':
        void send('search', { query: arg.query, ...(ownTab() != null ? { tabId: ownTab() } : { windowId: windowId() ?? undefined }) });
        return true;
      default:
        return refuse(name, arg, `${name}: not something the UI does`);
    }
  }

  /**
   * What's typed in the new-tab launcher's field, run as the palette would
   * run its first row for it (an address goes there, words are searched),
   * without showing the palette.
   * */
  function runQuery(query: string) {
    const text = String(query ?? '').trim();
    if (!text) return false;
    const state = host.getState();
    const items = paletteItems(viewState(state), { ...fullUi(), palette: { open: true, query: text, selected: 0 } }, host.platform);
    const row = isLocalAddress(text) ? items[0] : items.find((i) => i.kind === 'go');
    if (!row) return false;
    if (row.requiresChoice) return local('palette.open', { query: text, newTab: true }, null);
    const request = requestFor('palette.run', row.id, { state, ui: { windowId: windowId(), sidebar: vm?.window.sidebar ?? null }, platform: host.platform, row });
    if (request.kind === 'send') { void send(request.type, request.payload); return true; }
    if (request.kind === 'local') return local(request.name, request.arg, null);
    if (request.kind === 'host') return !!host.perform?.(request.name, request.arg);
    return false;
  }

  // A click on the theme: some are Margin's to swallow (a name being edited,
  // ⌃-click on a row, a press that switched already, a double-click's second
  // click on a folder), the rest run.
  function themeClick(name: string, arg: unknown, info: { element: Element; event: Event; }) {
    const event = info?.event;
    // A drifted pin's way back with ⌘: its page out of the pin as a tab of today's (Arc's Separate From Pinned Tab).
    if (name === 'pin.reset' && (event as MouseEvent)?.metaKey) name = 'pin.separate';
    // A split's part with ⌥: the whole split separated, its panes tabs of their own again (Arc's).
    if (name === 'split.focus' && (event as MouseEvent)?.altKey) name = 'split.separate';
    if (behaviors.rename?.editingContains(event?.target)) return;
    if ((event as MouseEvent)?.ctrlKey && (!host.appWindow || host.platform.os === 'mac') && ROW_ACTIONS.has(name)) return;
    if (behaviors.drag?.justDropped()) return;
    if (behaviors.press?.consumes(name, arg, info.element, event)) return;
    if (behaviors.selection.press(name, arg, info.element, event as MouseEvent, false)) return;
    if ((event as MouseEvent)?.ctrlKey && ROW_ACTIONS.has(name)) return;
    // (On its name: once no second click has come to rename it.)
    if (name === 'folder.toggle' && behaviors.rename?.waitsForSecond(arg, event?.target, event as MouseEvent)) return;
    if (name === 'folder.toggle' && (event as MouseEvent)?.detail > 1) return;
    if (name === 'palette.open' && info?.element?.matches?.('.address, .m-toolbar-address')) return void openAddress();
    const done = dispatch(name, arg, 'theme', info);
    if (name === 'tab.copyUrl' && done) markCopied(info?.element);
  }

  // The address edited by ⌘L or a click on it: the page's in front (`tab`: a split's pane's own), without the name and
  // password in it, and the tab Return goes there in. A preview card's while one is up, in a new tab: its page has no
  // tab of its own yet.
  function editedAddress(tab: { id: number | string, url?: string } | null | undefined = vm?.tab) {
    const card = !!vm?.address.preview;
    const shown = (card ? vm?.address.url : tab?.url) ?? '';
    const query = /^https?:\/\//i.test(shown) ? shown.replace(/^(https?:\/\/)[^/?#]*@/i, '$1') : '';
    return { query, tabId: !card && tab && (query || shown === 'about:blank') ? tab.id : null };
  }
  /** The palette at the address (⌘L; the address in the sidebar or the page's toolbar clicked). */
  const openAddress = (tab?: { id: number | string, url?: string } | null) => !!local('palette.open', { address: true, tab: tab ?? undefined }, null);

  // The palette's key (Margin.app's ⌘T and the palette's own key, app/shared/host/overlay.ts `command palette`): in
  // Margin's own window, and in a page that isn't Margin's launcher, the palette to choose a new tab; on the launcher,
  // the palette over it. One rule for the key and what opens as it does (behaviors/empty.ts).
  function paletteKeyOptions() {
    return { newTab: !!host.appWindow || !host.launcher };
  }
  function openPaletteAsKey(by: string) {
    if (destroyed || ui.palette.open) return false;
    if (openPalette) openPalette(paletteKeyOptions(), by);
    else local('palette.open', paletteKeyOptions(), null);
    return !!ui.palette.open;
  }

  // ---- the behaviors ------------------------------------------------------------

  // Margin's own pixels per pixel of the page: the page's zoom (⌘+ / ⌘−)
  // scales the page, and the in-page host scales Margin back
  // (shared/dom.ts setPageZoom), so pointer positions and element boxes come
  // in the page's (zoomed) pixels while lengths written in CSS are Margin's.
  // 1 where nothing is zoomed (the app, tests).
  const scale = () => {
    const root = (view.rootElement() as HTMLElement | null);
    const width = root?.getBoundingClientRect().width;
    return width && root.offsetWidth ? root.offsetWidth / width : 1;
  };

  // Edit Theme Color's ticks (M2.9 step 6, ui/picker/feedback.ts): a haptic or a click, as the setting and the device
  // the host says the gesture comes from (Margin.app's, on the Mac) have it.
  const feedback = createTickFeedback({
    win,
    setting: () => feedbackSetting((host.getState()?.settings as { pickerFeedback?: unknown } | undefined)?.pickerFeedback),
    device: () => host.feedbackDevice ?? null,
    haptic: (pattern) => host.perform?.(pattern === 'level' ? 'haptic.level' : 'haptic.alignment'),
  });

  // (`behaviors`: set just below, before the behaviors are installed.)
  const rt = {
    host, theme, themeInfo, view, doc, win, container, scale, next, still,
    get vm() { return vm; },
    get ui() { return ui; },
    get state() { return host.getState(); },
    viewState: () => viewState(host.getState()),
    setUi, selectPalette, render, dispatch, send, refuse, warn, runQuery, showToast, hideToast, openPaletteAsKey, openAddress, runCard, loaderScheme, followScheme,
    windowId, ownTab, frontTab, switchSpace,
    toolbarShown: () => toolbarNow().shown,
    /** The space shown has a theme of its own still to come: it's drawn by a runtime of its own (host/overlay.ts). */
    themeWaits: () => waiting || !!next?.otherTheme(vm?.space?.id),
    get spaceAsked() { return spaceAsked ?? vm?.space?.id ?? null; },
    pass(row: Front | null, draw = true) {
      if (row === passing) return false;
      passing = row;
      if (draw) render();
      return true;
    },
    /** Space `spaceId` kept shown for `ms`, whatever the state says meanwhile (a swipe's slide coming in). */
    holdSpace(spaceId: string, ms: number) {
      pending.hold = typeof spaceId === 'string' ? { spaceId, until: Date.now() + Math.max(0, ms) } : null;
      expireLater();
    },
    switching,
    get lastToggle() { return lastToggle; },
    /** Shown ahead of the state: the theme's settings (a width being dragged, `live`, or just saved). */
    setThemeSettings(values, { live = false } = {}) {
      pending.themeSettings = values ? { values, live, until: Date.now() + PENDING_MS } : null;
      // A sidebar drag changes only the theme variables. Keep the model current for a state push during the
      // drag, without rebuilding every tab or running unrelated afterRender hooks for each pointer move.
      // Templates binding settings still get a full draw. Release always reconciles and saves as usual.
      if (live && !destroyed && vm && !bindsSettings) {
        const direct = behaviors.resize.sizeBoxes();
        if (!direct) applyThemeSettings(host.getState());
        const liveSettings = direct ? { ...vm.settings, ...values } : settings;
        vm = Object.freeze({ ...vm, settings: Object.freeze(liveSettings) });
        if (vm.split) behaviors.split?.afterRender(vm);
        return;
      }
      render();
    },
    /** Anything under way that a sidebar out over the page waits for (sidebar.js isBusy). */
    busy: (...except: unknown[]) => list.some((b) => !except.includes(b) && b.busy?.()),
    /** A listener, removed with the runtime. */
    listen(target: EventTarget, type: string, fn: (e: any) => void, options?: boolean | AddEventListenerOptions) {
      if (still) return;
      target.addEventListener(type, fn, options);
      offs.push(() => target.removeEventListener(type, fn, options));
    },
    later(fn: () => void, ms: number) {
      const id = setTimeout(() => { timers.delete(id); if (!destroyed) fn(); }, ms);
      timers.add(id);
      return id;
    },
    cancel(id: ReturnType<typeof setTimeout> | null | undefined) { clearTimeout(id); timers.delete(id); },
    get destroyed() { return destroyed; },
    previewBackground(spaceId: string, value: SpaceBackground | null, { held }: { held: boolean }) {
      backgroundAhead = { spaceId, value, until: held ? null : Date.now() + PENDING_MS };
      followBackground();
      if (!held) expireLater();
    },
    panelChanged() { behaviors.hover?.dismiss(); onPanel?.(); },
    /** The model with space `id` shown in this window (one of vm.spaces), for a swipe drawing it beside the current
     *  one; null if it isn't one. */
    spaceView,
    blendSpace,
    playSpace: (run) => background.play(run),
    markSpace,
    slidePage,
    resizePage,
    blendsSpaces: () => themeBlends || background.active(),
    drawingUnder: (theme) => drawingUnder(theme, vm?.space),
  } satisfies Omit<Rt, 'behaviors'> as Rt;
  rt.behaviors = behaviors;
  Object.assign(behaviors, {
    selection: installTabSelection(rt, copyText),
    press: installPress(rt),
    palette: installPalette(rt),
    peek: installPeek(rt, peek),
    card: installCard(rt),
    resize: installResize(rt),
    hover: installHover(rt),
    hints: installHints(rt),
    folderCard: installFolderCard(rt),
    split: installSplit(rt),
    chrome: installChrome(rt),
    // (After the split: a split's panes' toolbars are laid over the panes it has just drawn.)
    toolbar: installToolbar(rt),
    menus: installMenus(rt),
    prompts: installPrompts(rt),
    rename: installRename(rt),
    editor: installEditor(rt),
    iconPicker: installIconPicker(rt),
    appIcon: installAppIcon(rt),
    ends: installEnds(rt),
    spaceOrder: installSpaceOrder(rt),
    librarySpaces: installLibrarySpaces(rt),
    downloads: installDownloads(rt),
    addOns: installAddOns(rt),
    activity: installActivity(rt),
    ask: installAsk(rt, redrawFocus?.ask),
    libraryPanels: installLibraryPanels(rt),
    boosts: installBoosts(rt),
    easels: installEasels(rt),
    drag: installDrag(rt),
    // (Before the scroll, which brings the row they land on into sight.)
    tabKeys: installTabKeys(rt),
    scroll: installScroll(rt),
    rowKeys: installRowKeys(rt),
    swipe: installSwipe(rt),
    empty: installEmpty(rt),
    undo: installUndo(rt),
    fit: installFit(rt),
    clock: installClock(rt),
    // A form moved intact restores its own field, selection and scroll after this render.
    settings: installSettings(rt, !settingsView && redrawFocus?.settings !== false),
    backgroundPicker: installBackgroundPicker(rt, { materials, feedback }),
    // Margin's theme store (margin://themes, Margin.app's own window: ui/theme-store/).
    start: installStart(rt),
    themeStore: installThemeStore(rt),
  });
  const list = Object.values(behaviors);

  // ⌘ held: the theme's root marked `m-command` (Arc's "Separate From Pinned Tab" over a drifted pin's icon in place of
  // "Back to Pinned URL"; a ⌘-click there separates it: themeClick); ⌥, `m-option` (a split's part offers to leave the
  // split in place of closing). From the keys while the window has them, and from each pointer move's own modifiers (a
  // sidebar over another app's window gets no keys).
  const holding = { 'm-command': false, 'm-option': false };
  const hold = (e: { metaKey: boolean, altKey: boolean }) => {
    for (const [name, on] of [['m-command', e.metaKey], ['m-option', e.altKey]] as const) {
      if (on === holding[name] || destroyed) continue;
      holding[name] = on;
      view.rootElement()?.toggleAttribute(name, on);
    }
  };
  // The window's size changed: the sidebar as wide as there's room for now, before the page's place is measured (the app's
  // own listener, host/overlay.ts).
  rt.listen(win, 'resize', () => { if (vm && !rt.busy() && JSON.stringify(drawnSettings(host.getState()) ?? null) !== savedKey) render(); }, true);
  for (const type of ['keydown', 'keyup']) rt.listen(win, type, hold, true);
  for (const type of ['pointerover', 'pointermove']) rt.listen(container, type, hold, true);
  rt.listen(win, 'blur', () => hold({ metaKey: false, altKey: false }));

  // Keystrokes in Margin's UI stay away from the page's own shortcuts.
  // An icon that couldn't be drawn (its image's `error`, which doesn't bubble): its letter in its place, once for all that
  // fail together.
  let iconsFailed = false;
  rt.listen(container, 'error', (e: Event) => {
    const img = e.target as Element | null;
    if (img?.localName !== 'img' || !iconFailed(img.getAttribute('src')) || iconsFailed) return;
    iconsFailed = true;
    rt.later(() => { iconsFailed = false; render(); }, 0);
  }, true);
  const stopKeys = (e: Event) => { if (view.owns(e.target)) e.stopPropagation(); };
  for (const type of ['keydown', 'keyup', 'keypress']) rt.listen(container, type, stopKeys);

  // (A switch the new state says is over ends first: its highlight goes with it, once.)
  const off = still ? () => {} : host.onState((_, only) => {
    if (only === 'palette') { renderPalette(); return; }
    switching.settle();
    render();
  });
  render();
  settingsView?.restore();
  settingsView = null;

  return {
    /** The view model last drawn. */
    get vm() { return vm; },
    needsIncoming,
    clearIncoming,
    showIncoming(next: LoadedTheme) {
      if (!vm || !needsIncoming(next.id) || pageTheme === next) return;
      clearIncoming();
      pageTheme = next;
      showForm();
      if (incoming && view.holdLauncher) render();
      else if (behaviors.toolbar.wantsBar?.(vm)) {
        followToolbar(vm);
        view.scheduleLayout();
      }
    },
    takeSettings(next: LoadedTheme) {
      if (!incoming || incoming.theme !== next || !needsSettings(next.id)) return null;
      const ready = incoming.take();
      incoming = null;
      return ready;
    },
    /** The UI's own state. */
    get ui() { return ui; },
    setUi,
    dispatch,
    render,
    /** Actions refused lately, newest last. */
    refused,
    view,
    /** The theme drawn: its id, name, settings and layout (theme.json). */
    themeInfo,
    /** Where `<m-page>` is now (ui/render.ts View.measure). */
    measure: () => view.measure(),
    /**
     * The pointer over the page, from a host whose page gets its events (the
     * in-page host: the document's mousemove; the app: its window's), in the
     * container's coordinates: a hidden sidebar's reveal edge (m-peek).
     * `held`: a button is down.
     * */
    pointer: (point: { x: number, y: number, held?: boolean }) => behaviors.peek.pagePointer(point),
    // The panel can paint CSS hover while another app has focus. Give dwell
    // handlers the same target changes, without synthesizing pointer events.
    hostHover(target: Element | null, refresh = false) {
      if (!destroyed) behaviors.hover.hostHover(target, refresh);
    },
    resetDrag: () => behaviors.drag.reset(),
    /** The pointer is out of the window (`x`, `y`: where; `held`: a button is down), or `gone`: nowhere over it (behaviors/peek.ts `pageLeft`). */
    pointerLeft: (point: { x: number; y: number; held?: boolean; gone?: boolean }) => behaviors.peek.pageLeft(point),
    /**
     * The sidebar out over the page by the host's word: `hover` (as the
     * pointer at the edge does), `toggle` (the show/hide key: it stays until
     * toggled again, Escape or a click on the page), `flash` (a moment, after
     * a space switch by key); `hide()` takes it back, `toggle()` is the key.
     */
    sidebar: {
      show: (why: 'hover' | 'toggle' | 'flash') => behaviors.peek.showFor(why),
      hide: () => behaviors.peek.hide(),
      toggle: () => behaviors.peek.toggle(),
      flash: (ms: number) => behaviors.peek.flash(ms),
      /** How it's out now: 'hover' | 'toggle' | 'flash' | null. */
      reason: () => behaviors.peek.reason(),
      /** A press on the page, or anywhere out of Margin: out over the page, it goes. */
      pressedAway: () => behaviors.peek.pressedAway(),
      /** How it's out, for the runtime drawn next in this one's place (`createRuntime` `peek`). */
      kept: () => behaviors.peek.kept(),
      /** Out over the page (not docked). */
      out: () => vm?.window.sidebar === 'peek',
    },
    /**
     * A switch made elsewhere in this window, highlighted as one asked for
     * here is, until `request` settles. (The copy's own 'switching' push that
     * used it went with its next/previous keys, step f: the theme tests drive
     * it.) A switch to the tab in front ends any under way, or goes on with a
     * chain on screen (shared/switching.ts toFront).
     * */
    switchTo(tabId: number | string, request: Promise<any>) {
      if (!(Number.isInteger(tabId) || typeof tabId === 'string')) return;
      if (tabId === frontTab()) switching.toFront(tabId, request);
      else switching.start(tabId, request);
    },
    /** The palette, opened by the host (its key, ⌘T's hand-off): `newTab`, to choose a new tab; `address`, at the
     *  address of what's in front (⌘L). */
    openPalette: ({ newTab = false, query = '', selectAll = false, address = false, split = false }: { newTab?: boolean, query?: string, selectAll?: boolean, address?: boolean, split?: boolean } = {}) =>
      (address ? openAddress() : local('palette.open', { newTab, query, selectAll, split }, null)),
    /** The next/previous-tab keys, as the app hands them on (behaviors/tab-keys.ts); `drop`: something else came between. */
    tabKeys: {
      press: (dir: 1 | -1, repeat: boolean) => behaviors.tabKeys.press(dir, repeat),
      drop: () => behaviors.tabKeys.acted(),
    },
    closePalette: () => { if (ui.palette.open) local('palette.close', undefined, null); },
    get paletteOpen() { return !!ui.palette.open; },
    /** A download as the app says it (host/overlay.ts `download`). */
    download: (item: unknown) => { if (!destroyed) behaviors.downloads.receive(item); },
    get selectingTabs() { return !!behaviors.selection.current(); },
    /** The palette's key's choice (a new tab or not: `openPaletteAsKey`'s), for the host's own key. */
    paletteKeyOptions,
    selectionCommand: (name: string): boolean => behaviors.selection.command(name),
    clearSelection: () => behaviors.selection.clear(),
    /** An empty point of the sidebar (ui/empty.ts `emptySpot`), in the container's coordinates; null: none. */
    emptySpot: () => emptySpot(view, container as unknown as { elementFromPoint(x: number, y: number): Element | null }, win.innerHeight),
    showToast,
    /** The preview card (behaviors/card.ts): the app's word on it (null: gone), Quick Tab opened by the app's key. */
    /** A split's panes by Margin.app's keys (docs/FLEX-SPLIT.md step 4): the pane beside the focused one toward a side
     *  focused, or the focused one moved there. Whether it did. */
    splitPanes: {
      focus: (dir: 'left' | 'right' | 'top' | 'bottom') => !!behaviors.split?.focusToward?.(dir),
      move: (dir: 'left' | 'right' | 'top' | 'bottom') => !!behaviors.split?.moveToward?.(dir),
    },
    /** A row dropped on the page (behaviors/drag.ts, split.ts keepDrop): its mark still kept, waiting for the page to
     *  show it; a press's switch still waiting (behaviors/press.ts). */
    dropping: {
      get kept() { return !!behaviors.split?.keepingDrop?.(); },
      get pressWaiting() { return !!behaviors.press?.waiting?.(); },
    },
    card: {
      show: (peek: unknown, opts?: { into?: boolean, gone?: boolean }) => behaviors.card.show(peek, opts),
      color: (url: unknown, color: unknown) => behaviors.card.color(url, color),
      openLittleArc: () => behaviors.card.openLittleArc(),
      get open() { return !!ui.peek && !ui.peek.closing; },
    },
    /** Where the theme's `<m-preview-page>` is now (ui/render.ts View.measurePeekPage): null when no card is drawn. */
    measurePeekPage: () => view.measurePeekPage(),
    /**
     * The space's background at a point of the window, as `rgb(r, g, b)` (ui/background.ts colorAt): what Margin.app
     * is told is around the page's corners (host-app.ts cornerFill's `ground`). Null while the theme's own ground shows.
     */
    backgroundAt: (x: number, y: number) => background.colorAt(x, y),
    /** Whether Margin draws the ground: the space's background, or the theme's own drawing in its place. */
    groundDrawn: () => background.active(),
    /** The space's picture still to be read, as a theme is drawn over it (ui/background.ts `pictureComing`); null: nothing to wait for. */
    pictureComing: () => background.pictureComing(),
    /** Whether it draws that of a space sliding in (`blendSpace`): whole, or under the theme's own, which is clear for it. */
    groundSlides: () => background.sliding(),
    /** What the windows outside the page are drawn in (ui/own-tokens.ts): the theme's own word on what Margin draws, in the
     *  space shown; null: it says nothing. An imported theme's: its colours and corners. */
    ownLook(): OwnLook | null {
      const root = destroyed ? null : view.rootElement();
      return root && readOwnLook(root, themeInfo.id, { plain: !theme.own, mode: shownScheme() });
    },
    /** Whether the toolbar is shown in this theme (the app's View menu says the other). */
    toolbarShown: () => toolbarNow().shown,
    /** What that look hangs on: read again as this changes. */
    ownLookKey: () => JSON.stringify([themeInfo.worn, shownScheme(), vm?.space?.color ?? null, host.getState()?.settings?.themes?.[themeInfo.worn] ?? null]),
    /**
     * The ground above the window (`above` points of it, and the window's first `below`, none where the page card starts
     * sooner): ui/top-ground.ts. The ground of the space shown, the one's sliding in over it as far as it's come.
     * An imported theme's: the one colour it draws round its page card. Null: none known. `last`: the key said before, for
     * the same nothing's done. `of`: whose it is (another space, or theme: faded to).
     */
    topGround(above: number, below: number, last: string | null): (TopGround & { key: string, of: string, below: number }) | null | 'same' {
      if (destroyed) return 'same'; // (another theme's runtime, being made, asks this one: gone, it has no ground)
      const { now, nowPicture, next, nextPicture, top } = background.looks(above, below);
      const space = (vm?.space ?? null) as GroundSpace | null;
      // (Something of the theme's own along the window's top, its root's `--m-own-top: 1`: a title bar, a panel; with the
      // sidebar hidden `--m-own-top-hidden: 1`: its frame's title. Nothing of the ground over it. Nor over the line round a
      // page card that starts within these points, just outside its box.)
      const root = view.rootElement();
      if (root && (ownTop?.id !== themeInfo.worn || (!next && !blending))) {
        const style = win.getComputedStyle(root), says = (name: string) => style.getPropertyValue(name).trim() === '1';
        ownTop = { id: themeInfo.worn, out: says('--m-own-top'), hidden: says('--m-own-top-hidden') };
      }
      const its = vm?.window?.sidebar === 'hidden' ? ownTop?.hidden : ownTop?.out || (ownTop?.hidden && vm?.window?.sidebar === 'peek');
      const under = its ? 0 : top === null || top >= below ? below : Math.max(0, Math.floor(top) - 1);
      if (!knowsGround(themeInfo.id)) around = groundAround(view.pageEl) ?? around;
      // (Landed on a space of another theme: that theme's ground, held till it's drawn, as the window shows it.)
      const coming = blending && (blending.id !== space?.id || background.groundSliding()) ? blending : null;
      const dark = darkIn(space?.id), darkTo = coming ? darkIn(coming.id) : dark, chosen = chosenOf(host.getState()?.settings, themeInfo), size = { w: win.innerWidth, h: win.innerHeight, above, below: under };
      const key = JSON.stringify([background.revision(), space?.id, space?.color, appearanceOf(backgroundShown(space ?? undefined), dark), themeInfo.id, chosen, dark, darkTo, size, coming?.id, coming ? blendedTo : 0, !!next, knowsGround(themeInfo.id) ? null : around]);
      if (key === last) return 'same';
      const own = (s: GroundSpace | null): Ground | null => {
        const ground = s ? themeGround(themeInfo.id, themeColor(s), appearanceOf(backgroundShown(s), s === space ? dark : darkTo), chosen) : null;
        return ground ? { ground } : around ? { ground: { color: around, under: null, vars: {} } } : null;
      };
      const from = now ? { look: now, picture: nowPicture } : own(space);
      if (!from) return null;
      const shown = coming?.space ? backgroundComing(coming.space) : null;
      const other = coming && !drawsBackdrop(shown) ? groundFor(coming, appearanceOf(shown, darkTo) === 'dark') : null;
      const to = !coming ? null : next ? { look: next, picture: nextPicture } : drawsBackdrop(shown) ? null : other ? { ground: other } : own(coming.space);
      return {
        ...topColors(from, to, blendedTo, size), textures: topTextures(doc, from, to, blendedTo),
        key, of: `${space?.id ?? ''} ${themeInfo.worn}`, below: under,
      };
    },
    /**
     * The colour the theme's loader draws in the page area while an item opens (`loaderColor`), as Margin.app takes it:
     * the ground it puts under the page area while it's `loading` (the frames before this page draws its loader). Null
     * where none is opaque enough to stand for it (the app keeps the frame's colour there).
     */
    pageLoaderColor: (): string | null => {
      const root = view.rootElement() as HTMLElement | null;
      const color = root ? loaderColor(root) : 'Canvas';
      return color === 'Canvas' ? null : color;
    },
    /** Margin.app's holes (its `groundHoles`): the space's background cut there in place of the page card (ui/background.ts `holes`). */
    groundHoles,
    groundBetween,
    ownPageUp,
    /** What waited for the next space's own theme to begin (`pageLingers`) goes. */
    pageGoes: () => { if (lingering) render(); },
    /** The background layer out of sight, or back (ui/background.ts conceal). */
    concealGround: (on: boolean) => background.conceal(on),
    moveGround,
    ownGround,
    /** What the background layer has drawn (ui/background.ts drawn), for the tests. */
    backgroundDrawn: () => background.drawn(),
    /** Open panels take the keys. Site controls live inside the theme and use its regular hit regions. */
    get panelOpen() { return !!behaviors.backgroundPicker?.openFor || !!behaviors.iconPicker?.shown || !!behaviors.appIcon?.shown || behaviors.toolbar.busy?.() || behaviors.activity.busy() || behaviors.boosts.busy() || behaviors.easels.busy(); },
    closeSiteControls: () => behaviors.toolbar.close?.(),
    panelRect: (): number[] | null => behaviors.activity.rect() ?? behaviors.boosts.rect() ?? behaviors.easels.rect() ?? behaviors.iconPicker?.rect() ?? behaviors.appIcon?.rect() ?? behaviors.backgroundPicker?.rect() ?? null,
    /** Ask's panel, open over the page beside what's in use there: where it takes the pointer. It holds no keys by being open. */
    askRect: (): number[] | null => behaviors.ask.rect(),
    askFocus: (): AskFocus => behaviors.ask.focusOnRedraw(),
    /** What's in it, for the tests (closed to the page). */
    askParts: (): ShadowRoot | null => behaviors.ask.parts(),
    /** The picker's parts, for the tests (its content is closed to them). */
    pickerParts: () => behaviors.backgroundPicker?.parts() ?? null,
    /** How many of the picker's ticks played a haptic or a click (for the tests). */
    pickerTicks: () => feedback.played,
    /** The theme store's own tree, for the tests (closed to the page); null while it isn't shown. */
    startParts: (): ShadowRoot | null => behaviors.start.parts(),
    themeStoreParts: (): ShadowRoot | null => behaviors.themeStore.parts(),
    /** The theme store's pictures in view decoded; at once where it isn't shown. */
    themeStoreDrawn: (): Promise<void> => behaviors.themeStore.drawn(),
    themeTryParts: (): ShadowRoot | null => behaviors.themeStore.tryParts(),
    /** The space the theme store is for: a theme added is used there (host/overlay.ts). */
    themeStoreSpace: (): string | null => behaviors.themeStore.space(),
    /** The new-tab launcher's field focused, by the host's word (its overlay shown over a new window: behaviors/palette.js). */
    focusLauncher: () => !!behaviors.palette?.focusLauncher(),
    /** The spaces beside the one shown made ahead, once nothing goes on (one's theme read since). */
    prepareAhead: () => behaviors.swipe?.prepareAhead?.(),
    /** The tab list's scroll: saved now (before a switch), or set (a page prepared for a show). */
    flushScroll: () => behaviors.scroll?.flush(),
    restoreScroll: () => behaviors.scroll?.restore(),
    setScroll: (px: number) => behaviors.scroll?.set(px),
    /** Something is under way in the UI (a drag, a menu, a name being edited). */
    busy: () => rt.busy(),
    /** Margin's pixels per page pixel (the page's zoom). */
    scale,
    destroy() {
      if (destroyed) return;
      clearIncoming();
      off();
      for (const b of list) b.destroy?.();
      destroyed = true;
      releaseResize();
      switching.destroy();
      intents.clear();
      motion.destroy();
      room.destroy();
      clearTimeout(expiryTimer);
      clearTimeout(newTabTimer);
      clearTimeout(toastTimer);
      defaultToast?.remove();
      defaultToast = null;
      for (const id of timers) clearTimeout(id);
      for (const fn of offs.splice(0)) fn();
      view.destroy();
      background.destroy();
      feedback.destroy();
    },
  };
}
