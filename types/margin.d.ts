// Margin's message protocol, derived from the background's handlers
// (extension/background/handlers.ts `handlers`): a page's `send(type, payload)` is
// checked against the handler of that name, and gets its result type.
// Used by `npm run typecheck` only.

type Handlers = typeof import('../extension/background/handlers.ts').handlers;

export type MessageType = keyof Handlers;
export type Request<K extends MessageType> = Parameters<Handlers[K]>[0];
export type Result<K extends MessageType> = Awaited<ReturnType<Handlers[K]>>;

// What pages call (content/sidebar.js, newtab/newtab.ts, shared/ui.js).
export type Send = <K extends MessageType>(type: K, payload?: Request<K>) => Promise<Result<K>>;

// ---- stored state (storage.local; state/model.ts) ---------------------------

export interface Space {
  id: string; name: string; emoji: string; color: string;
  /** Margin.app's: the browser and profile its web items open in (margin-core's library; null: the browser's default) */
  browser?: string; profile?: string | null; ownBrowser?: boolean;
  /** its theme's id (state/model.ts spaceTheme); none: the profile's settings.theme (spaces from before 2026-11-20) */
  theme?: string;
  /** its background (Edit Theme Color, M2.9: docs/SPACE-BACKGROUNDS.md), as state/model.ts backgroundOf reads it;
   *  none: the theme's own */
  background?: SpaceBackground;
  /** its color is one picked for a background it isn't shown with any more: its theme is drawn in its own color
   *  (app/shared/ui/space-theme.ts themeColor; margin-core: library/state.rs) */
  painted?: boolean;
}
/** A space's background, read by state/model.ts backgroundOf (margin-core: library/state.rs background_of). */
export interface SpaceBackground {
  /** 0–3 lowercase `#rrggbb`, the first the key colour (none: a picture alone, or a light or dark alone: nothing drawn) */
  colors: string[];
  wheel: 'complementary' | 'analogous';
  /** 0–1, to 2 decimals */
  intensity: number;
  texture: 'grain' | 'sand' | 'denim' | 'tweed' | 'dots' | 'grid';
  /** 0–1 in steps of 0.05; 0: no texture */
  amount: number;
  appearance: 'auto' | 'light' | 'dark';
  /** a stored picture: its SHA-256 (64 lowercase hex), how it fits, the point kept in view (each 0–1, to 3 decimals) */
  image?: { id: string; fit: 'cover' | 'contain' | 'tile'; focus: [number, number] };
}
export interface Pin {
  id: string; spaceId: string; url: string; title: string;
  /** user-given custom title (inline rename); absent: use live/saved title */
  customTitle?: string;
  /** a folder of its space (state/model.ts); none or unknown: at the top level */
  folderId?: string;
  /** order within its level (folder, or the space's top level); missing: its place in the list */
  pos?: number;
}
export interface Favorite {
  id: string;
  /** 'global' (default across Spaces) or a browser profile id when favoritesScope === 'profile' */
  scope: string;
  url: string;
  title: string;
  customTitle?: string;
  pos?: number;
  target?: { kind: 'web', browser: string, profile: string | null } | { kind: 'app', bundleId: string, name: string } | { kind: 'margin', page: string };
}
export interface AirTrafficRule {
  id: string;
  pattern: string;
  spaceId: string;
  enabled?: boolean;
  order?: number;
}
export interface SplitGroup {
  id: string;
  spaceId: string;
  axis: 'horizontal' | 'vertical';
  /** 2–4 Margin tab ids (`t-…`: an open tab's `mid`, a kept tab's or library item's id; never a browser tab id: state/model.ts "split view") */
  panes: string[];
  /** Relative size ratios summing to 1.0 (length === panes.length) */
  ratios: number[];
  pinned?: boolean;
  folderId?: string;
  pos?: number;
}
export interface Folder {
  emoji?: string;
  id: string; spaceId: string; name: string; open: boolean; pos?: number;
  /** parent folder in the same space (nested folders, max depth 4); absent: top level */
  parentId?: string;
}
// Snapshot of an open tab (state/model.ts tabRecord).
export interface TabRecord {
  id: number; windowId: number; index: number; title: string; url: string;
  favIconUrl: string; active: boolean; lastActive: number;
  /** playing sound now (the browser's `audible`): the row's playing mark */
  audible?: boolean;
  /** muted now (the browser's `mutedInfo.muted`): the row's muted mark */
  muted?: boolean;
  /** its Margin tab's own id, lasting (state/model.ts "Margin's tabs") */
  mid?: string;
  openerId?: string;
  /** its place in the list (higher: newer, shown higher), as its Margin tab's */
  order?: number;
  /** as shared/view.ts sidebar shows it only: this window's choice, live in another window (docs/BROWSER-WINDOWS.md §9) */
  away?: boolean;
  /** view.sidebar only: its page is on screen under the palette while a new tab is chosen */
  behind?: boolean;
  /** view.sidebar only: never on an open tab's record (a kept tab's row has it) */
  kept?: boolean;
  /** its space and record came from before its id changed (state/model.ts syncTabs, reclaimWindows) */
  restored?: boolean;
  /** the old window it came back from (restored), as of that renumbering */
  restoredFrom?: string;
  /** put in its space on purpose (the user, or Margin opening it there) */
  placed?: boolean;
  /** Margin put it to sleep (background/sleep.ts), at `at`; its url and title are its page's (state/model.ts seenTab) */
  sleeping?: { at: number; how: 'page' | 'discarded' };
  /** when it last woke from that sleep */
  wokeAt?: number;
  /** where its page is scrolled (px), as it last said, for this address (state/model.ts noteScroll) */
  scroll?: number;
  /** a scroll its page takes once as it loads: its Margin tab opened again (state/model.ts linkKept, takeScroll) */
  restoreScroll?: { y: number; url: string };
  /** a page Margin sent it to, shown at once while the browser's tab still says the page before (state/model.ts goingTo) */
  going?: { url: string; title: string; from: string; at: number };
  /** sticky pin binding: pin id this live tab belongs to (survives sub-navigation) */
  pinnedBy?: string;
  /** sticky favorite binding: favorite id this live tab belongs to (survives sub-navigation) */
  favoriteId?: string;
  /** user-given custom title (inline rename) */
  customTitle?: string;
}
/** A tab from before ids changed that no open tab matched yet (an earlier build's lostTabs: moved into keptTabs as read). */
export interface LostTab { url: string; spaceId: string; lastActive: number; windowId: number; index: number }
/** A Margin tab with no browser tab: not open, in its space (state/model.ts keepTab). */
export interface KeptTab {
  openerId?: string;
  id: string; url: string; title: string; favIconUrl: string; spaceId: string;
  order: number; lastActive: number; wokeAt?: number;
  /** Selected before it stopped being open: breaks equal lastActive times on restore. */
  wasActive?: boolean;
  /** when it stopped being open, and why ('window', 'sleep', 'not restored', 'gone', 'app') */
  keptAt: number; why: string;
  /** the window it was lost with: a window that comes back within a day takes it back (reclaimTabs) */
  from?: { key: string; at: number; size: number; index: number; windowId?: number | string };
  /** the browser's id it had, this session (a sync found it gone before its close was heard) */
  wasTab?: number;
  /** where its page was scrolled as it closed, and the address that's for (the scroll record) */
  scroll?: { y: number; url: string };
  /** sticky pin binding: pin id this item belongs to */
  pinnedBy?: string;
  /** sticky favorite binding: favorite id this item belongs to */
  favoriteId?: string;
  /** user-given custom title (inline rename) */
  customTitle?: string;
  /** view.sidebar only: not open */
  kept?: true;
}
export interface ArchiveEntry {
  id: string; url: string; title: string; spaceId: string; favIconUrl: string; closedAt: number;
}
export interface Favicon { data: string; href: string; at: number }
export interface Shortcuts { nextTab: string; prevTab: string; nextSpace: string; prevSpace: string }
export interface Settings {
  searchSuggestions?: boolean;
  searchWith?: string;
  keepHistory?: boolean;
  nestWebTabs?: boolean;
  nestAppTabs?: boolean;
  sidebarPinnedOpen: boolean;
  frameWhenHidden?: boolean;
  archiveAfterHours: number;
  /** tabs unused this long are put to sleep (background/sleep.ts); 0: never */
  sleepAfterHours: number;
  /** hostnames whose tabs never sleep (each with its subdomains: shared/sleep.ts) */
  neverSleepSites: string[];
  siteBoosts?: string[];
  sidebarShortcut: string;
  newTabHint: boolean;
  blockGestures: boolean;
  pullToRefresh: boolean;
  swipeNavigation: boolean;
  shortcuts: Shortcuts;
  /** Margin.app's own keys by Settings field (shared/app-keys.ts): a combination, '' off; absent: the default */
  appKeys?: Record<string, string>;
  shortcutDefaults: string;
  /** Favorites bar scope: 'global' across all Spaces (default) or 'profile' scoped per browser profile */
  favoritesScope?: 'global' | 'profile';
  /** Auto-open external-domain links from Pinned tabs and Favorites in Peek (default true) */
  autoPeekPins?: boolean;
  /** A tab left with a video playing goes on in a small window of its own (default true; core session/pip.rs) */
  autoPip?: boolean;
  swipeFeedback?: 'off' | 'subtle' | 'enhanced';
  instantHighlights?: boolean;
  /** Edit Theme Color's ticks (M2.9 step 6): haptics on a trackpad (Margin.app), a click, or nothing. */
  pickerFeedback?: 'auto' | 'haptics' | 'sound' | 'off';
  /** Which side Margin's sidebar is on, where the theme draws it there (app/shared/ui/sidebar-side.ts; default left). */
  sidebarSide?: 'left' | 'right';
  /** The toolbar shown in every theme with no choice of its own (one switch until 2026-12-30; now `themes[id].marginToolbar`:
   *  app/shared/ui/toolbar-shown.ts). */
  pageToolbar?: boolean;
  developerSites?: string[];
  toolbarPins?: string[];
  /** A theme's own sidebar side over `sidebarSide` (its id → 'left' or 'right'). */
  sidebarSides?: Record<string, 'left' | 'right'>;
  spaceTransition?: 'fade' | 'circle' | 'off' | 'snap' | 'cloth' | 'shatter' | 'burn' | 'ripple' | 'shuffle';
  theme: string; // app/shared/ui/themes/index.ts
  themes: Record<string, Record<string, unknown>>; // each theme's own settings
}
export interface State {
  spaces: Space[];
  activeSpaceByWindow: Record<number, string>;
  /** The tab each window has chosen while it's live in another window (docs/BROWSER-WINDOWS.md §9). */
  awayByWindow?: Record<number, number>;
  tabSpace: Record<number, string>;
  pins: Pin[];
  favorites?: Favorite[];
  airTraffic?: AirTrafficRule[];
  splits?: SplitGroup[];
  folders: Folder[];
  archive: ArchiveEntry[];
  settings: Settings;
  tabs: Record<number, TabRecord>;
  keptTabs: Record<string, KeptTab>;
  favicons: Record<string, Favicon>;
  lostTabs: { windows: { key: string; at: number; size: number; tabs: LostTab[] }[] } | null;
}
