// The theme view model (PLAN.md §3 "What a theme can read", with §14's
// additions): the one object a theme's bindings read, built from Margin's
// stored state (shared/stored.ts fromStorage, as pages read it) and the UI's
// own state (which window, the sidebar, the palette, menus). The same in
// every host.
//
// The sections and their order are today's sidebar's: shared/view.ts
// `sidebar` decides them (the window's space, its pinned area of folders and
// pins, "+ New Tab", its other tabs newest first, which row is active), and
// this only reshapes its answer for themes. Icons are `data:` images Margin
// stored (state.favicons, or one the browser gave as data), else a letter on
// a color (shared/view.ts letterAvatar, as Arcadia draws them).
//
// Immutable, with structural sharing: `buildViewModel(input, prev)` returns
// frozen objects, and every part that's the same as in `prev` (a row, a
// list, the space, the whole model) IS `prev`'s object. The renderer skips a
// row whose item is the same object (ui/render.ts), so this is what keeps an
// update down to the rows that changed. Pure: no browser APIs, runs in Node.
import { addOnCommands, addOnKey } from './add-ons.ts';
import { pageCard } from './page-card.ts';
import type { PageBrowser } from './platform.ts';
import { canonical, mapLeaves, storedTree, type SplitNode } from '../../../extension/shared/split-tree.ts';
import { maxPanes } from './picks.ts';
import { themeChoices, themeColor, spaceThemeId, spaceThemesOn } from './space-theme.ts';
import { roomRoundPage } from './theme-options.ts';
import type { SpaceBackground, State } from '../../../types/margin';
import * as V from '../../../extension/shared/view.ts';
import { NEW_TAB } from '../../../extension/shared/switching.ts';
import { hostOf } from '../../../extension/shared/dom.ts';
import { smartState } from './brief-settings.ts';
import { ACTIONS_SCOPE, rankPalette, searchQueryOf, type CommandPart, type PaletteCtx, SWITCH_TO_TAB } from '../../../extension/shared/search.ts';
import { matchOf } from '../../../extension/shared/ranking.ts';
import { commandIcon, commandKeysOf } from './command-view.ts';
import { contrast, hexToRgb, oklchOf } from './color.ts';
import { siteById, siteFor, siteInk, siteVerb } from '../../../extension/shared/site-search.ts';
import { checkIconUrl } from './sanitize.ts';
import { appAddress, appIcon, appOfItem, isBundleId } from '../../../extension/shared/apps.ts';
import { spaceKeyCaps } from '../../../extension/shared/app-keys.ts';
import type { InstalledApp } from '../../../extension/shared/apps.ts';
import { CONFIRM_LABEL, SPACE_COLORS, SPACE_COLOR_NAMES, menuItems, profilesOf } from './behaviors/menu-items.ts';
import { oneIcon } from './icon-text.ts';
import type { MenuTarget } from './behaviors/menu-items.ts';
import { spacePlaces } from './browsers/places.ts';
import { frontPage, searchable, results } from './settings/page.ts';
import { changesPage } from './settings/changes.ts';
import { newsPage } from './settings-form.ts';
import { updatesOf } from './updates.ts';
import { findSettings } from './settings/find.ts';
import { rowById } from './settings/table.ts';
import { SETTINGS_CATEGORIES, categoryNamed, fieldsIn, groupsOf, searchFields, settingsFields } from './settings-form.ts';
import { backgroundMedia, type MediaSource } from '../../../extension/shared/media.ts';
import { pickerView } from './picker/view.ts';
import type { PickerUi, PickerVm } from './picker/view.ts';
import type { LookMarks } from './look-marks.ts';
import { arcadiaBuilt } from './themes/packages.ts';
import { toolbarPlace, type ToolbarPlace } from './toolbar-shown.ts';
import { DEFAULT_BROWSER } from './platform.ts';
import { accessNotice, isPrivateWindow } from './private-window.ts';

/** The view model's version: a theme reads what this version documents. */
export const VM_VERSION = 1;

export type WindowMode = 'fullscreen' | 'windowed' | 'inpage';
export type SidebarState = 'open' | 'hidden' | 'peek';
export type UiState = {
  foldedPins?: string[],
  windowId?: number | null,
  sidebarSide?: 'left' | 'right',
  /** Whether the toolbar is shown in this theme, whether the theme has a bar of its own for it, and whether the app has one
   *  to lay over the page (ui/toolbar-shown.ts). */
  toolbar?: { shown: boolean, own: boolean, page: boolean },
  tabId?: number | null,
  mode?: WindowMode,
  focused?: boolean,
  /** Margin's own window, whose buttons a theme draws; and whether it can be a window as well as cover the display. */
  windowButtons?: boolean,
  windowLook?: boolean,
  /** The page alone to the display's edges, its sidebar and frame away (the third button, where Margin always covers the display). */
  fullPage?: boolean,
  sidebar?: SidebarState | null,
  palette?: { open?: boolean, query?: string, selected?: number, newTab?: boolean, selectAll?: boolean,
    /** The tab whose address is edited (⌘L, or a click on it): what's chosen goes there in it, not in a new tab. */
    inPlace?: number | string | null,
    /** What opened it, so its button pressed again closes it: `address`, or the action (a key's: its button's own). */
    by?: string,
    /** Opened to pick a split's new pane (⌃⇧= with nothing else to split with): what's taken opens beside the page in front. */
    split?: boolean,
    /** The rows down to the chosen one, as they were when it was chosen (shared/search.ts `keptRow`): they stay in their
     *  places, what comes late goes below them. None once something else is typed. */
    kept?: string[],
    /** No completion in the field until the next character typed (a Backspace took it, as Arc's). */
    noComplete?: boolean,
    /** Searching a site (shared/site-search.ts: its id; `actions`, shared/search.ts ACTIONS_SCOPE: Margin's commands
     *  only), and what was typed before Tab took it there (restored on leaving). */
    site?: string | null, before?: string },
  /** `action`: its one button's label (Undo), none without. */
  toast?: { id: string, text: string, action?: string } | null,
  /** What's being downloaded, for the Library button's mark (behaviors/downloads.ts): how much of it, 0 to 1 (null: not known). */
  downloads?: { part: number | null } | null,
  /** The background mini player's sources (Margin.app's `media` push: overlay.ts), or one. */
  media?: MediaSource[] | MediaSource | null,
  hiddenMedia?: { id: string, title: string }[],
  /** The player's sources as they're drawn, while the pointer or the keys are on them: they keep that order. */
  mediaOrder?: string[] | null,
  /** Supplied only by the host, never inferred from a web page or theme release. */
  updateAvailable?: boolean,
  // The preview card and Quick Tab (docs/PEEK-SPLIT.md §2, §3; Margin.app's `peek` push, ui/behaviors/card.ts; the
  // runtime's own names, `peek` and `littleArc`, kept): `loading` until its window is in place, `closing` as it goes,
  // `query` Quick Tab's field; `from` the clicked link's box in the page area (ui/card-motion.ts), `growing` while it
  // grows out of it, `intoLink` while it closes back into it. Themes see it as `preview` (PreviewView).
  peek?: { url: string, title?: string, spaceId?: string | null, littleArc?: boolean, choice?: number, loading?: boolean, closing?: boolean, canGoBack?: boolean | null, canGoForward?: boolean | null, query?: string, from?: { x: number, y: number, width: number, height: number } | null, growing?: boolean, intoLink?: boolean } | null,
  menu?: (MenuTarget & { x?: number, y?: number, above?: boolean, confirming?: string | null }) | null,
  // A closed folder's card (ui/behaviors/folder-card.ts): the folder pointed at, its field's text.
  folderCard?: { id: string, query: string } | null,
  // Edit Theme Color drawn by the theme (its `background-picker` part, M2.9 step 5b: ui/picker/part.ts); null with
  // Margin's own panel or none open. Themes see it as `picker` (ui/picker/view.ts PickerVm).
  picker?: PickerUi | null,
  editing?: { kind: 'space' | 'folder' | 'tab' | 'pin' | 'favorite', id: string | number } | null,
  // (`fresh`: a space just made, shown once it's saved, gone if it's cancelled: `before`, the one shown till then;
  // `ownColor`: its swatch when the editor opened; `colored`: a swatch pressed; `profile`: the one picked.)
  editor?: { spaceId?: string, name: string, emoji: string, color: string, ownColor?: string, colored?: boolean, theme?: string, profile?: string, fresh?: boolean, before?: string } | null,
  newTabPending?: boolean,
  opening?: { title: string, url: string, from: number | null } | null,
  notice?: { id: string, text: string, actions?: { id: string, label: string, primary?: boolean }[] } | null,
  /** A private window's line about Margin in private windows, answered or closed here (private-window.ts `accessNotice`). */
  privateAsked?: boolean,
  prompt?: { id: string, title?: string, text: string, actions?: { id: string, label: string, primary?: boolean, danger?: boolean }[] } | null,
  launcher?: { allArchived?: boolean } | null,
  /** Ask's panel over the page, and what it shows (ui/behaviors/ask.ts); none: closed. */
  askDot?: boolean,
  ask?: import('./ask/panel.ts').Face | null,
  settingsOpen?: boolean,
  settingsPage?: boolean,
  briefPage?: boolean,
  /** The theme store in the page area (Margin.app's margin://themes: ui/theme-store/, drawn over the empty launcher). */
  themesPage?: boolean,
  startPage?: boolean,
  briefSession?: import('./brief-settings.ts').BriefPage | null,
  /** Margin.app's own window (ui/host-app.ts): its Settings is a tab of its own (margin://settings), not in the launcher. */
  appWindow?: boolean,
  /** The theme draws the Settings page's categories (it reads `settingsTab`): one category's fields at a time. */
  settingsNav?: boolean,
  /** The Settings page's category shown (ui/settings-form.ts SETTINGS_CATEGORIES); none: the first. */
  settingsCategory?: string | null,
  /** Settings › Browsers: a browser whose steps were asked for while pages open in another. */
  settingsBrowser?: string | null,
  settingsMoveFrom?: string,
  settingsProfileHelp?: boolean,
  /** What's typed in the Settings page's search field; while there's something, what it finds is shown for a category. */
  settingsSearch?: string,
  settingsTarget?: string | null,
  settingsLast?: string | null,
  settingsMore?: boolean,
  settingsChanges?: import('./settings/changes.ts').Change[],
  reducedMotionSettings?: boolean,
  /** What Settings can put back while its page is open (ui/settings-form.ts). */
  settingsUndo?: import('./settings-form.ts').SettingsUndo | null,
  recording?: string | null,
  briefPreview?: import('./brief-settings.ts').BriefPreview | null,
  settingsConflict?: import('./settings-form.ts').KeyConflict | null,
  settingsStatus?: import('./settings-form.ts').SettingsStatus,
  switchingTo?: number | string | null,
  /**
   * What's in front ahead of the state (ui/intents.ts): a row's tab after a close (`tab`, drawn as a switch's), a pin
   * with no tab being opened (`pin`), a favorite (`favorite`). A switch under way (`switchingTo`) comes first.
   * */
  front?: { tab: number | string | null, pin: string | null, favorite?: string | null } | null,
  justShown?: boolean,
  inNewTab?: boolean,
  launcherPage?: boolean,
  /**
   * Margin.app's own window: an item is being opened in the page area (its name, as the app says it): the page card's
   * loader; `bundleId`: the app whose icon it shows (the app's own, the browser's for a web item), from the state's `apps`.
   * */
  pageOpening?: { name: string, bundleId?: string | null, starting?: boolean, elsewhere?: boolean, minimized?: boolean, restorable?: boolean, outside?: boolean, failed?: boolean, browser?: PageBrowser | null, why?: string | null, activates?: boolean } | null,
  /**
   * Margin.app's own window: the keys an app reads as it starts still held as it's to be started (their symbols, the
   * app's name): the loader says to let go of them (`letGoWords`).
   * */
  keysHeld?: { keys: string[], app: string | null } | null,
  /** Margin.app's own window hosting another app's window beside it: no page area here (ui/host-app.ts pageOutside). */
  pageOutside?: boolean,
  /** The host keeps the sidebar docked (Margin.app's window hosting: a tile beside it, or an app's window in its page area). */
  sidebarDocked?: boolean,
  pageLoading?: boolean,
  gesture?: { kind: 'pull' | 'swipe', state: 'pulling' | 'armed' | 'done' | 'leaving', progress?: number, direction?: number } | null,
  theme?: { id: string, name: string, settings: Record<string, any>, layout?: Record<string, any>, marks?: LookMarks | null } | null,
  /**
   * Another space shown than the theme drawn is for, its own theme on its way (a space switch's, drawn once it's read:
   * ui/runtime.ts). Build the destination form only in its own theme. The renderer can keep an already
   * visible Settings page in place until the switch.
   * */
  themeComing?: boolean,
  /**
   * Arc's Library (docs/ARC-SIDEBAR.md "The ends of the spaces"): a swipe past the first space or the sidebar's box
   * button opens it; `section` the rail's one shown (LIBRARY_SECTIONS), `query` its search field's text.
   * */
  library?: { open?: boolean, section?: string, query?: string, range?: string, filtering?: boolean, peek?: boolean, leaving?: boolean } | null,
  /**
   * Arc's Create a Space (a pull past the last space): what's typed so far; the space is made only by its Create
   * Space. `color` the colour it'll get (its page drawn in it), `profile` the browser profile's id.
   * */
  newSpace?: { name: string, emoji: string, color: string, profile: string | null } | null,
};
export type ViewModelInput = {
  // As read from storage (usable() takes what's there): its settings may be only some of them.
  state: Omit<Partial<State>, 'settings'> & { settings?: Partial<State['settings']> } & Record<string, any> | null,
  now?: number,
  ui?: UiState,
  platform?: { browser?: string, os?: string, app?: boolean, features?: Record<string, any>, browsers?: readonly import('./platform.ts').PageBrowser[] },
  settings?: Record<string, string | number | boolean>,
};
/**
 * A row's face. `isApp`: an installed app's own icon is shown (an app item with its app's icon): macOS app icons carry
 * transparent room inside their image, so a theme draws them bigger than a site's icon in the same place (`.app`),
 * in their own shape, with no tile or frame.
 * */
/** What stands for an app's address, or a page of Margin's own, in a toolbar; '' a web page's. */
const localTitles: Record<string, string> = {
  'margin://start': 'Set Up', 'margin://brief': 'Brief', 'margin://themes': 'Themes',
  'margin://settings': 'Settings', 'margin://newtab': 'New Tab', 'margin://newspace': 'New Space',
};
export const localTitleOf = (address: string) => localTitles[address] ?? '';
export const localAddressOf = (apps: InstalledApp[] | undefined, bundle: string | null | undefined, url: string | undefined) => bundle ? appAddress(apps, bundle)
  : /^margin:\/\/(settings|brief|themes|start)\/?$/i.exec(url ?? '')?.[0].toLowerCase().replace(/\/$/, '') ?? '';
export type Face = { title: string, url: string, host: string, icon: string | null, letter: string, color: string, isApp: boolean };
/** What a row's speaker does, its name and tooltip; '' for a row with none. A muted tab keeps its speaker, crossed out, when it
 *  falls silent: browsers differ in whether a muted tab still counts as playing, and it's the way to its sound. */
export type RowSound = '' | 'Mute Tab' | 'Unmute Tab';
const soundOf = (tab: { audible?: unknown, muted?: unknown } | null | undefined): RowSound => (tab?.muted ? 'Unmute Tab' : tab?.audible ? 'Mute Tab' : '');
export type TabRow = Face & {
  /** Only ordinary adjacent rows can nest. The root's visible id is used to move a child out. */
  depth?: number, nested?: boolean, parentTab?: string | number, rootTab?: string | number,
  /** The row above it in the list as drawn is a tab of the same site (Transit draws such a run as one). */
  sameSite?: boolean,
  kind: 'tab', id: number | string, active: boolean, behind: boolean, away: boolean,
  audible: boolean, muted: boolean, sound: RowSound, asleep: boolean, loading: boolean, pinned: false,
  open: boolean, notOpen: boolean, hasCustomTitle: boolean,
};
export type PinRow = Face & {
  kind: 'pin', isFolder: false, id: string, folderId: string | null, nested: boolean, depth: number,
  tabId: number | null, open: boolean, active: boolean, behind: boolean, away: boolean,
  drifted: boolean, rootUrl: string, hasCustomTitle: boolean,
  audible: boolean, muted: boolean, sound: RowSound, asleep: boolean, loading: boolean, pinned: true,
};
export type FavoriteRow = Face & {
  kind: 'favorite', id: string, scope: string,
  tabId: number | null, open: boolean, active: boolean, behind: boolean, away: boolean,
  drifted: boolean, rootUrl: string, hasCustomTitle: boolean,
  audible: boolean, muted: boolean, sound: RowSound, asleep: boolean, loading: boolean,
};
/** `columns`: how many tiles side by side, as Arc balances them; `few`: in a sidebar too narrow for that many. */
export type FavoritesView = { items: FavoriteRow[], hasItems: boolean, columns: number, few: number };
export type FolderRow = {
  kind: 'folder', isFolder: true, id: string, name: string, emoji?: string, open: boolean,
  parentFolderId: string | null, depth: number,
  count: number, pins: PinRow[], shown: PinRow[], shownFlat: (FolderRow | PinRow)[], hasShown: boolean,
};
/** A closed folder's card (its `folder-card` part): the tabs in it that its field's text finds. `note`: when the tab was
 *  last in front ("9 months ago"), else its site ('' for an app). */
export type FolderCardView = {
  id: string, name: string, rows: (PinRow & { note: string })[], hasRows: boolean, labels: { search: string, none: string },
};
/**
 * A browser's private window, or one of a browser's own that nobody asked for here, as a row (margin-core
 * session/private.rs): nothing of its pages, only what it is and in which browser. `isPrivate` false: the second kind,
 * its browser's icon in place of the mark.
 */
export type PrivateRow = Face & {
  kind: 'private', id: string, browser: string, active: boolean, isPrivate: boolean,
  /** Its tooltip. */
  hint: string,
  /** What its × does. */
  close: string,
};
export type SplitPaneView = Face & {
  id: string, tabId: number | string, index: number, active: boolean, ratio: number, percent: number,
  /** As a tab's row. */
  audible: boolean, muted: boolean, sound: RowSound, asleep: boolean,
  /** A tab of the list's (not a pin's or favorite's page, which Clear leaves open). */
  loose: boolean,
};
export type SplitRow = {
  kind: 'split', isSplit: true, id: string, axis: 'horizontal' | 'vertical',
  active: boolean, panes: SplitPaneView[], ratios: number[], count: number, title: string,
  /** How its panes are laid out (docs/FLEX-SPLIT.md step 3): nodes of pane ids (each a pane's `id`), rows inside columns
   *  inside rows; a flat split one node of its panes. */
  tree: SplitNode,
};
export type ActiveSplitView = {
  id: string, axis: 'horizontal' | 'vertical', isHorizontal: boolean, isVertical: boolean,
  panes: SplitPaneView[], dividers: { index: number, percent: number }[], canAddPane: boolean,
  /** As the split row's `tree`. */
  tree: SplitNode,
  labels: { swap: string, breakOut: string, closePane: string, toggleAxis: string },
};
export type SpaceChip = {
  id: string, name: string, emoji: string, color: string, abbr: string,
  index: number, number: number, active: boolean, tabCount: number,
  label: string,
  /** No icon (its emoji removed, M2.10): Arc draws such a space as a dot. */
  iconless: boolean,
  /** Its key (Margin.app's ⌃1–9: its first nine spaces), a cap each (`⌃`, `2`), for Arc's tooltip; none elsewhere. */
  keys: { id: string, label: string }[],
  hasKeys: boolean,
  /** Its profile's name, for Arc's tooltip (Margin.app: the profiles' names it tells, M2.10); '' unknown. */
  profile: string,
  hasProfile: boolean,
};
export type SpaceView = SpaceChip & {
  /** What it's known by, its chip's in `spaces`. (`color` is the one its theme is drawn in: '', the theme's own, where that one
   *  was picked for a background it isn't shown with any more.) */
  chipColor: string,
  /** The pinned area open, or folded by its arrow; `pinsShown`: drawn at all (open, or folded with a pin in front: `pinnedFlat` is that one then). */
  pinsExpanded: boolean, pinsShown: boolean,
  pinned: (FolderRow | PinRow)[], pinnedFlat: (FolderRow | PinRow)[], folders: FolderRow[], pins: PinRow[],
  splits: SplitRow[], hasSplits: boolean,
  today: TabRow[], hasToday: boolean, hasPinned: boolean,
  /** The tab list as drawn: `today` with each of `splits` one row in its newest pane's place (shared/view.ts withSplits). */
  rows: (TabRow | SplitRow)[], hasRows: boolean,
  /** The space's private windows (`private.*` actions), drawn above `rows`: kept nowhere, gone with their windows. */
  privates: PrivateRow[], hasPrivates: boolean,
  /** Clear closes something: a tab's row, or a split with a tab of the list's in it. */
  canClear: boolean,
  /** How full the list is, 0 to 3: past 16, 23 and 30 rows, or 13, 19 and 27 pins (Transit's rows are thinner by it). */
  crowd: number,
  newTab: { active: boolean },
  /** Its background as stored (extension/state/model.ts backgroundOf), null for none: Margin draws it under the theme (ui/background.ts). */
  background: SpaceBackground | null,
};
export type ActiveTab = Face & {
  id: number, loading: boolean, audible: boolean, muted: boolean, asleep: boolean, pinned: boolean, newTab: boolean,
};
/** One part of an address drawn as a path: its site, then its page's folders (`last`: the page itself). */
export type Crumb = { id: number, label: string, last: boolean };
export type ArchiveRow = Face & { id: string, spaceId: string, closedAt: number, ago: string };
/** An archived tab as the Library lists it: its address as Arc writes it (no scheme, no www). */
export type LibraryRow = ArchiveRow & { address: string };
/**
 * The Library's list as one run (LibraryView.items): each day's heading, then that day's rows, as `groups` holds them.
 * A theme draws it with one windowed `<m-for … window>` (themes README), so only the rows near the view are made.
 */
export type LibraryItem = { kind: 'day', id: string, day: true, label: string } | (LibraryRow & { kind: 'archived', day: false });
/** The Library's rail, in order. Each section exposes its own flag for conditional drawing. */
export const LIBRARY_SECTIONS = Object.freeze(['routing', 'media', 'downloads', 'easels', 'spaces', 'boosts', 'archive'] as const);
export type LibraryView = {
  open: boolean,
  /** Drawn: open, or a swipe toward it shows it (its rows only then). */
  shown: boolean,
  /** The section shown, and its name. */
  section: string, label: string,
  sections: ({ id: string, label: string, active: boolean, extra: boolean }
    & Record<(typeof LIBRARY_SECTIONS)[number], boolean>)[],
  /** Its search field (none for Spaces, as Arc's): the placeholder ("Search Archive…") and the text. */
  search: boolean, searchLabel: string, query: string,
  /** The archive filter is local to the open Library. */
  filter: boolean, filtering: boolean, filtered: boolean, ranges: { id: string, label: string, active: boolean }[],
  /** Archived Tabs: the rows found, by day as Arc heads them ("Today", "Yesterday", "3 days ago"…). */
  archive: boolean, groups: { label: string, rows: LibraryRow[] }[], hasGroups: boolean,
  /** The same, as one list: a day's heading (`day`, `label`) before its rows (`kind` 'archived'). */
  items: LibraryItem[],
  /**
   * Nothing to list: the section's words, Arc's own (its title, if it has one, and its line; `x`: Arc's archive button
   * drawn between `text` and `after`, as its "press the ✕ to archive it").
   * */
  boosts: boolean,
  empty: { title: string, text: string, x: boolean, after: string, /** Nothing found: the command bar can look further. */ search: boolean } | null,
  /** Said under the archive's last row once it's full: what it keeps ('': nothing to say). */
  note: string,
  /** A space edited on its card (its `editing`): the sidebar, out of sight, draws no editor of its own meanwhile. */
  editing: boolean,
  /** Spaces: Arc's space manager across the window (`wide`), a card per space (`spaces`) as its sidebar shows it. */
  wide: boolean,
  spaces: LibrarySpaceCard[],
  /** How many cards Spaces has, shown or not: how wide it is, before they're drawn and as they go. */
  count: number,
};
/** A space as the Library's Spaces cards draw it: its name, icon, colour, profile, and its sidebar's rows. */
export type LibrarySpaceCard = {
  id: string, name: string, emoji: string, iconless: boolean, color: string, active: boolean,
  profile: string, hasProfile: boolean,
  /** Its ground: a gradient of its background's colours (a space with one), else none (the theme's of its colour). */
  ground: string,
  pinned: (FolderRow | PinRow)[], today: TabRow[], hasPinned: boolean, hasToday: boolean,
  /** This card's space is the one in the space editor. */
  editing: boolean,
};
/** Arc's Create a Space while it's open (NewSpaceView). */
export type NewSpaceView = {
  name: string, emoji: string, color: string, /** The colours it can have (`newSpace.color` with an id). */ colors: Swatch[],
  /** Margin.app's profiles of the space's browser (their names), the one chosen; none outside it. */
  placeName: string, hasProfiles: boolean, profile: string, profileId: string, /** "Profile: Work", its chip's label. */ profileLabel: string,
  /** A name typed: Create Space can make it (`cannotCreate`, its opposite, for aria-disabled). */
  canCreate: boolean, cannotCreate: boolean,
};
export type PaletteRow = {
  id: string, kind: string, title: string, subtitle: string, badge: string, spaceColor: string,
  emoji: string, isSearch: boolean, isOpen: boolean, icon: string | null, letter: string, color: string,
  selected: boolean, goes: boolean, section: string, sectionStart: boolean,
  /** Suffix the field shows if this row is selected. */
  completion: string,
  /** an installed app (Margin.app, hosting on): its icon is the app's own shape, drawn without a tile */
  isApp: boolean,
  /**
   * One of Margin's commands (the core's, margin-core library/commands.rs), as Arc's: its icon (`icon`, a line drawing
   * to put in a rounded box; `glyph`, its name, for a theme's own), its title in `parts` (words and capsules: a space's
   * name with its icon and colour, a folder's name), its key caps on the right (`keys`), greyed when it can't run now
   * (`disabled`).
   */
  isCommand: boolean, glyph: string, parts: CommandPartRow[], keys: string, hasKeys: boolean, disabled: boolean,
  /** The command's icon in white lines (`icon`'s are black): for a dark ground, drawn without a CSS filter. */
  iconLight: string | null,
  /** `keys` as Arc draws them, a cap each: every modifier, then the key ("⌘", "D"). */
  keyCaps: { id: string, label: string }[],
  /**
   * A page of Margin's own history (margin-core library/history.rs; its `badge` "History"): `deletable`, a theme draws
   * a ✕ in it with `palette.forget` and the row's id (Arc's "Delete Suggestion").
   */
  isHistory: boolean, deletable: boolean,
};
/** A part of a command's title: words (`isText`), or a capsule: a space's (`isSpace`: its `emoji`, its `color`) or a
 *  folder's (`isFolder`). */
export type CommandPartRow = { id: string, text: string, isText: boolean, isSpace: boolean, isFolder: boolean, emoji: string, color: string };
export type MenuRow = { id: string, label: string, separator: boolean, danger: boolean, confirming: boolean,
  /** Drawn, doing nothing (Arc's Boost), `hint` saying so; its key (`⌘T`); its glyph's name. */
  inert: boolean, hint: string, keys: string, hasKeys: boolean, icon: string,
  /** A folder's or a space's own icon, '' for one with none; null for any other row (ui/behaviors/menu-items.ts). */
  mark: string | null };
type Swatch = { id: string, color: string, /** Its name, for a screen reader. */ label: string, selected: boolean };
export type EditorView = {
  id: string, name: string, emoji: string, color: string,
  colors: Swatch[],
  /** The themes the space can have (ui/space-theme.ts), the chosen one selected (none where each space's theme isn't
   * drawn: `hasThemes` false); `theme`: its id; `themeLabel`: the button to the theme store's words (`themes.open`
   * with the space's id: what's typed here is kept first). */
  themes: { id: string, name: string, selected: boolean }[], hasThemes: boolean, theme: string, themeLabel: string,
  /** The browser profiles its new tabs can open in, where there are several (Margin.app's): the one chosen, its chip's label. */
  hasProfiles: boolean, profile: string, profileId: string, profileLabel: string,
  canDelete: boolean, cannotDelete: boolean, confirmDelete: boolean, deleteLabel: string, deleteTitle: string,
  labels: { title: string, name: string, emoji: string, /** In the icon's field while there's none. */ addIcon: string, colors: string, theme: string, profile: string, save: string, cancel: string },
};
export type NoticeAction = { id: string, label: string, primary: boolean, danger: boolean };
export type NoticeView = { id: string, text: string, actions: NoticeAction[], hasActions: boolean, closeLabel: string };
export type PromptView = NoticeView & { title: string };
/** `action`: its one button's label (`toast.run` presses it), '' with none. */
export type ToastView = { id: string, text: string, action: string, hasAction: boolean };
export type MediaView = {
  id: string, source: 'tab' | 'app', tabId: number | string | null,
  title: string, subtitle: string, artwork: string | null, icon: string | null,
  letter: string, color: string, playing: boolean, paused: boolean, muted: boolean,
  /** Its speaker's name and tooltip. */
  sound: 'Mute' | 'Unmute' | 'Mute Tab' | 'Unmute Tab',
  canPrev: boolean, canNext: boolean,
};
type QuickSuggestion = Face & { id: string, selected: boolean, source: string };

// A local shortlist for Quick Tab: the five that match best, by the command bar's rule (every word typed, in any order;
// as good: as the sidebar has them). Enter takes the field unchanged until a row is explicitly chosen.
function quickSuggestions(rows: (PinRow | FavoriteRow | TabRow)[], query: string, choice = -1): QuickSuggestion[] {
  if (!query.trim()) return [];
  const found = new Map<string, Omit<QuickSuggestion, 'id' | 'selected'> & { score: number }>();
  for (const row of rows) {
    const url = row.kind === 'tab' ? row.url : row.rootUrl || row.url;
    if (!/^https?:\/\//i.test(url) || found.has(url)) continue;
    let host;
    try {
      const parsed = new URL(url);
      if (parsed.username || parsed.password) continue;
      host = parsed.hostname;
    } catch { continue; }
    const score = matchOf({ key: url, kind: row.kind === 'tab' ? 'tab' : 'pin', title: row.title, address: url, host: host.replace(/^www\./, '') }, query);
    if (score === -Infinity) continue;
    found.set(url, { ...row, url, host, score, source: row.kind === 'favorite' ? 'Favorite' : row.kind === 'pin' ? 'Pinned' : 'Tab' });
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, 5)
    .map(({ score: _score, ...row }, i) => ({ ...row, id: String(i), selected: choice === i }));
}

export type PreviewView = {
  url: string, host: string, title: string, spaceId: string, spaceName: string, spaceEmoji: string,
  /** Quick Tab: its address field first, no page yet (`isQuickTab`: the same, the name themes read). */
  quickTab: boolean, isQuickTab: boolean,
  suggestions: QuickSuggestion[], hasSuggestions: boolean,
  /** Its window not in place yet (its page area covered, a loader there); `ready`: in place, its page showing through. */
  loading: boolean, ready: boolean,
  /** Going away (the reverse of its open, then gone). */
  closing: boolean,
  /** On its way out of the clicked link or back into it (its window not in place: the whole page area dimmed). */
  morphing: boolean,
  canGoBack: boolean, canGoForward: boolean,
  /** No bar over its page: the app draws over its window's own title bar (`features.bareCards`; Quick Tab has its field's). */
  bare: boolean,
  query: string,
  labels: { suggestions: string, more: string, split: string, expand: string, copyUrl: string, close: string, back: string, forward: string, search: string },
};
export type GestureView = { pull: boolean, swipe: boolean, back: boolean, forward: boolean, armed: boolean, done: boolean, leaving: boolean, progress: number, percent: number };
export type LauncherView = {
  brief?: { title: string, space: string },
  /** The theme store is in the page area: Margin's own page (ui/theme-store/), nothing here for a theme to draw. */
  themes?: boolean,
  start?: boolean,
  pins: PinRow[], hasPins: boolean, archive: ArchiveRow[], hasArchive: boolean, emptyArchive: boolean,
  more: boolean, moreLabel: string, settingsOpen: boolean, settingsPage: boolean, canSearch: boolean,
  /** Settings under the search field (its button): not in Margin.app's window, where Settings is its own tab. */
  hasSettings: boolean,
};
/**
 * Margin's Settings form: `groups`, its fields under their headings (a card each), and `fields`, the same in one list
 * with each heading a field of its own (`isGroup`).
 */
export type SettingsFormView = { fields: import('./settings-form.ts').SettingsField[], groups: import('./settings-form.ts').SettingsGroup[], hasFields: boolean };
/**
 * Settings as its own page (Margin.app's Settings tab, the new-tab page's #settings), as macOS's System Settings: its
 * categories for a sidebar (`is…`: which one, for a theme's icon), the one shown (`current`) beside them, its fields
 * in `settingsForm`. `search`: its search field (`m-input="settings-search"`); while something's typed there
 * (`searching`), no category is chosen, `current` says what was found, and `settingsForm` has that. Every word is Margin's.
 */
export type SettingsCategoryView = { id: string, label: string, help: string, selected: boolean, isAppearance: boolean, isTabs: boolean, isBrowsing: boolean, isApps: boolean, isBrowser: boolean, isBrief: boolean, isKeyboard: boolean };
export type SettingsTabView = { title: string, categories: SettingsCategoryView[], current: SettingsCategoryView, canSearch: boolean, searchLabel: string, query: string, searching: boolean };
export type ViewModel = {
  ask?: { label: string, open: boolean, dot: boolean },
  version: number,
  ready: boolean,
  window: {
    id: number | null, mode: WindowMode, focused: boolean, sidebar: SidebarState,
    sidebarOpen: boolean, peek: boolean, pinnedOpen: boolean, pageOutside: boolean, frameWhenHidden: boolean, side: 'left' | 'right', toolbar: ToolbarPlace,
    /** What `nav.reloadOrStop` does now, said on its button. */
    reloadLabel: 'Reload' | 'Stop',
    /** The window's buttons are the theme's to draw (Margin's own window: none over a browser or in its new tab page). */
    buttons: boolean,
    /** The third button's state: as large as it goes (full screen; or the page alone where Margin always covers the display). */
    full: boolean,
    /** The three buttons' names, for VoiceOver and a tooltip; the third says what a press does now. */
    closeLabel: string, minimizeLabel: string, fullLabel: string,
    /** A private window (⇧⌘N, private-window.ts): its one space is called Private, its pages are kept nowhere. */
    isPrivate: boolean,
  },
  space: SpaceView,
  spaces: SpaceChip[],
  /** Which of them is `active`, its place from 0: from half way on the one sliding in, as there (a knob that turns to it). */
  spaceAt: number,
  favorites: FavoritesView,
  tab: ActiveTab | null,
  /** Display and copy address for the local page, independent of the stored item URL. */
  localAddress: string,
  /** What the address shows: the page of the preview card while one is up (`preview`: Back, Forward, Reload and Copy URL
   *  are its then too), else the tab in front's. */
  address: { url: string, host: string, preview: boolean, crumbs: Crumb[] },
  archive: ArchiveRow[],
  hasArchive: boolean,
  palette: {
    open: boolean, query: string, newTab: boolean, rows: PaletteRow[], hasRows: boolean, selected: string | null,
    /**
     * As Arc's command bar (docs/ARC-COMMAND-BAR.md): the rest of the selected row's completion after what's typed (a
     * site's domain, a suggestion's words), the field showing it selected after the typed text; '' for none (a row
     * whose text doesn't start with what's typed, a search, just after a Backspace). `fieldIcon`: the selected row's
     * picture for the field's icon (a site's), null for the magnifier.
     */
    completion: string, fieldIcon: string | null, darkInk: boolean,
    /** The site searched (Arc's pill: its name, its brand colour, the text on it, "Search" or "Ask"), null: none. */
    site: { name: string, color: string, ink: string, verb: string } | null,
    /** "Search <site>" ("Ask ChatGPT") with Tab, while what's typed names a site and none is searched yet; null: none. */
    siteHint: { name: string, verb: string } | null,
    /** "No matches": open, nothing found, and not a site search waiting for what to search (Arc's: an empty bar). */
    noMatches: boolean,
  },
  menu: { kind: string, id: string | number | null, x: number, y: number, label: string, items: MenuRow[], panels: { id: string, label: string, items: MenuRow[], child: boolean }[], hasItems: boolean, /** The theme's creation menu. */ arc: boolean } | null,
  folderCard: FolderCardView | null,
  picker: PickerVm | null,
  editing: { kind: 'space' | 'folder' | 'tab' | 'pin' | 'favorite', id: string | number } | null,
  editor: EditorView | null,
  notice: NoticeView | null,
  prompt: PromptView | null,
  toast: ToastView | null,
  /** Something is being downloaded, and how much of it has come (0 to 1; 0 while that isn't known, `unsure`): no names. */
  downloading: { part: number, unsure: boolean } | null,
  media: MediaView | null, mediaDeck: MediaView[], updateAvailable: boolean,
  preview: PreviewView | null,
  split: ActiveSplitView | null,
  gesture: GestureView | null,
  launcher: LauncherView | null,
  /** The page card's loader (the `page-loader` part), while an item opens in the page area: Margin's words for it. */
  pageLoader: { name: string, label: string, icon: string | null, minimized?: boolean, restorable?: boolean } | null,
  settingsForm: SettingsFormView | null,
  settingsTab: SettingsTabView | null,
  settings: Record<string, string | number | boolean>,
  platform: { browser: string, os: string },
  library: LibraryView,
  newSpace: NewSpaceView | null,
};

// ---------------------------------------------------------------------------
// The state as pages read it can miss keys (a background that hasn't written
// them yet): what the view needs, filled in.

function usable(raw: any): State | null {
  if (!raw || !Array.isArray(raw.spaces) || !raw.spaces.length) return null;
  return ({
    ...raw,
    pins: Array.isArray(raw.pins) ? raw.pins : [],
    folders: Array.isArray(raw.folders) ? raw.folders : [],
    archive: Array.isArray(raw.archive) ? raw.archive : [],
    tabs: raw.tabs && typeof raw.tabs === 'object' ? raw.tabs : {},
    keptTabs: raw.keptTabs && typeof raw.keptTabs === 'object' ? raw.keptTabs : {},
    tabSpace: raw.tabSpace && typeof raw.tabSpace === 'object' ? raw.tabSpace : {},
    activeSpaceByWindow: raw.activeSpaceByWindow && typeof raw.activeSpaceByWindow === 'object' ? raw.activeSpaceByWindow : {},
    favicons: raw.favicons && typeof raw.favicons === 'object' ? raw.favicons : {},
    settings: raw.settings && typeof raw.settings === 'object' ? raw.settings : {},
  } as State);
}

// ---------------------------------------------------------------------------
// Rows.

/** A space's short name for a chip: two letters, from its first two words or its first word. */
/**
 * The loader's words while keys an app reads as it starts are held (Margin.app's `keysHeld`, margin-core host/keys.rs:
 * ⌥ ⌘ held open Music in safe mode): "Let go of ⌥ ⌘ to open Music"; null: none held. `name`: what's opening, when
 * the app's name isn't known.
 */
export function letGoWords(held: { keys: string[], app: string | null } | null | undefined, name: string): string | null {
  if (!held || !Array.isArray(held.keys) || !held.keys.length) return null;
  const what = (held.app || name || '').slice(0, 120);
  return `Let go of ${held.keys.join(' ')} to open ${what || 'it'}`;
}

export function abbreviate(name: string) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const letters = words.length > 1 ? [...words[0]].slice(0, 1).concat([...words[1]].slice(0, 1)) : [...words[0]].slice(0, 2);
  return letters.join('').toUpperCase();
}

function face(state: State, item: { url?: string, title?: string, favIconUrl?: string, target?: unknown }, title: string): Face {
  const url = item.url ?? '';
  const app = appOfItem(item);
  // Margin's own pages (the new-tab page, the start page) have the extension's id for a host: never shown. An app item:
  // its name, as its row says it (its address app://<bundle id> isn't a site: "com.apple.Maps" was drawn, 2026-11-20).
  const host = app ? title : /^[a-z-]*-extension:/i.test(url) ? '' : hostOf(url);
  // (An app item: the installed app's icon, V.iconFor; with none, its name's letter, not its bundle id's.)
  const icon = V.iconFor(state, item);
  const { letter, color } = V.letterAvatar((app ? '' : host) || title || '?');
  const shown = checkIconUrl(icon) ? icon : null;
  return { title, url, host, icon: shown, letter, color, isApp: !!app && shown != null };
}

const isLoading = (t: { status?: string, loading?: boolean } | null | undefined) => t?.status === 'loading' || t?.loading === true;

// A tab's row: an open one by its browser tab's id, a Margin tab that isn't
// open (shared/view.ts `kept`) by its own id (a string), `open` false and
// `notOpen` true: a theme draws it as not open (Arcadia dims
// it), and a click opens it (tab.activate) where it was clicked.
function tabRow(state: State, t: any): TabRow {
  const open = !t.kept;
  const custom = typeof t.customTitle === 'string' && t.customTitle.trim() ? t.customTitle.trim() : '';
  return {
    kind: 'tab',
    id: t.id,
    // (A page of search results: named by what was searched for, as Arc names it, not by its page's title.)
    ...face(state, t, custom || searchQueryOf(t.url) || t.title || t.url || 'New Tab'),
    active: !!t.active,
    behind: open && !!t.behind,
    // Chosen here, but live in another window of the profile (docs/BROWSER-WINDOWS.md §9): drawn faded.
    away: open && !!t.away,
    audible: open && !!t.audible,
    muted: open && !!t.muted,
    sound: open ? soundOf(t) : '',
    asleep: open && !!t.sleeping,
    loading: open && isLoading(t),
    pinned: false,
    open,
    notOpen: !open,
    hasCustomTitle: !!custom,
  };
}

/** The space's private windows, as the core tells them (nothing else is known of one). */
function privateRows(state: State, spaceId: string): PrivateRow[] {
  return V.privateWindows(state, spaceId).map((p) => {
    const title = String(p.name ?? ''), browser = String(p.browser ?? ''), isPrivate = p.private === true;
    const look = isPrivate ? null : face(state, { target: { kind: 'app', bundleId: p.app } }, title);
    return {
      ...(look ?? { url: '', host: '', icon: null, letter: '', color: '', isApp: false }),
      kind: 'private', id: p.id, title, browser, active: p.active === true, isPrivate,
      hint: isPrivate ? `${title} in ${browser}. Margin keeps nothing of it.` : `A window ${browser} opened. Margin keeps nothing of it.`,
      close: isPrivate ? 'Close Private Window' : 'Close Window',
    };
  });
}

/** @param p a pin as shared/view.ts sidebar shows it */
function pinRow(state: State, p: any, nested: boolean, depth: number = nested ? 1 : 0): PinRow {
  const tab = ((p.tabId != null ? state.tabs[p.tabId] : null) as any);
  const custom = typeof p.customTitle === 'string' && p.customTitle.trim() ? p.customTitle.trim() : '';
  const liveTitle = tab?.customTitle || tab?.title;
  return {
    kind: 'pin',
    isFolder: false,
    id: p.id,
    ...face(state, tab ?? p, custom || searchQueryOf((tab ?? p).url) || (p.drifted && liveTitle ? liveTitle : p.title) || p.url || ''),
    folderId: p.folderId ?? null,
    nested,
    depth,
    tabId: p.tabId ?? null,
    open: p.tabId != null,
    active: !!p.active,
    behind: !!p.behind,
    away: !!p.away,
    drifted: !!p.drifted,
    rootUrl: p.rootUrl ?? p.url ?? '',
    hasCustomTitle: !!custom,
    audible: !!tab?.audible,
    muted: !!tab?.muted,
    sound: soundOf(tab),
    asleep: !!tab?.sleeping,
    loading: isLoading(tab),
    pinned: true,
  };
}

function favoriteRow(state: State, f: any): FavoriteRow {
  const live = ((f.tabId != null ? state.tabs[f.tabId] : null) as any);
  const custom = typeof f.customTitle === 'string' && f.customTitle.trim() ? f.customTitle.trim() : '';
  return {
    kind: 'favorite',
    id: f.id,
    scope: f.scope ?? 'global',
    ...face(state, live ?? f, custom || searchQueryOf((live ?? f).url) || f.title || live?.title || f.rootUrl || f.url),
    tabId: f.tabId ?? null,
    open: f.tabId != null,
    active: !!f.active,
    behind: !!f.behind,
    away: !!f.away,
    drifted: !!f.drifted,
    rootUrl: f.rootUrl ?? f.url ?? '',
    hasCustomTitle: !!custom,
    audible: !!live?.audible,
    muted: !!live?.muted,
    sound: soundOf(live),
    asleep: !!live?.sleeping,
    loading: isLoading(live),
  };
}

// How many favorites side by side, as Arc balances them: `columns` where the sidebar has the room, `few` where it doesn't
// (four go two by two).
const favoriteFew = (count: number) => (count === 4 ? 2 : Math.min(favoriteColumns(count), 3));
function favoriteColumns(count: number): number {
  if (count <= 0) return 3;
  if (count <= 3) return count;
  if (count === 4) return 4;
  if (count <= 6) return 3;
  return 4;
}

// Shared with the page shown during a Space switch. It needs no tab rows, menus or archive.
export function settingsContent(state: Pick<State, 'settings' | 'spaces' | 'airTraffic'>, spaceId: string, ui: UiState, platform: ViewModelInput['platform'], settingsPage: boolean, briefPage = false) {
  // Settings as its own page: its categories, the one shown.
  let settingsTab: ViewModel['settingsTab'] = null;
  // (Apps only in Margin.app's window:
  // `features.appDock` on the Mac; Smart Intelligence only in Margin.app's window on the Mac: `features.briefAi`.)
  const offered = settingsCategoriesOffered(platform?.features);
  const named = briefPage ? 'brief' : categoryNamed(ui.settingsCategory);
  const category = offered.some((c) => c.id === named) ? named : offered[0].id;
  // Its Settings form, open (ui/settings-form.ts): on the Settings page of a theme that draws its categories, the
  // category shown's fields only.
  // (Its Theme: the space this window shows, its own; ui/space-theme.ts.)
  const shownSpace = state.spaces.find((s) => s.id === spaceId) ?? null;
  const spaceTheme = shownSpace && spaceThemesOn(platform?.features) ? spaceThemeId(shownSpace, state.settings, platform?.features) : null;
  const session = briefPage ? (ui.briefSession?.space === spaceId ? ui.briefSession : { space: spaceId, request: 0 }) : null;
  const preview = ui.briefPreview?.space === spaceId && ui.briefPreview.page === session?.request ? ui.briefPreview : null;
  const all = settingsFields(state.settings, platform?.features ?? {}, { os: platform?.os, toolbar: ui.toolbar?.shown, includeInactive: !!ui.settingsSearch?.trim() || !!ui.settingsTarget, reducedMotion: ui.reducedMotionSettings, moveFrom: ui.settingsMoveFrom, profileHelp: ui.settingsProfileHelp, conflict: ui.settingsConflict, briefSession: session, briefPreview: preview, recording: ui.recording ?? null, status: ui.settingsStatus ?? {}, browser: ui.settingsBrowser ?? null, undo: ui.settingsUndo ?? null, browsers: platform?.browsers, theme: ui.theme ?? null, spaceTheme, airTraffic: { rules: state.airTraffic ?? [], spaces: state.spaces } });
  const query = settingsPage && ui.settingsNav && !briefPage ? (ui.settingsSearch ?? '') : '', searching = !!query.trim();
  const window = !!(platform?.features?.appSearch && settingsPage && ui.settingsNav && !briefPage);
  const front = window && !searching && !ui.settingsCategory;
  const changes = window && (!searching && ui.settingsCategory === 'changes' || /^(?:undo|what changed|reset everything|restore default settings|all changes)$/i.test(query.trim()));
  const recent = ui.settingsChanges ?? [];
  const news = window && !searching && ui.settingsCategory === 'news' && !!platform?.features?.updates;
  const search = window && searching && !changes ? results(searchable(all, state.settings, platform?.features, (shownSpace as any)?.browser, state.airTraffic ?? [], state.spaces), query, !!ui.settingsMore, !!platform?.features?.ask && askEnabled(state.settings)) : null;
  const fields = front ? frontPage(all, state.settings, state.spaces, recent, platform?.features?.briefAi) : changes ? changesPage(recent) : news ? newsPage(state.settings)
    : search?.fields ?? (searching ? searchFields(all, query, offered) : settingsPage && ui.settingsNav ? fieldsIn(all, category) : all);
  if (settingsPage) {
    const row = (c: { id: string, label: string, help: string }, selected: boolean) => ({
      id: c.id, label: c.label, help: c.help, selected,
      isAppearance: c.id === 'appearance', isTabs: c.id === 'tabs', isBrowsing: c.id === 'browsing', isApps: c.id === 'apps', isBrowser: false, isBrief: c.id === 'brief', isKeyboard: c.id === 'keyboard',
    });
    const categories = offered.map((c) => row(c, !front && !changes && !news && !searching && c.id === category));
    const found = fields.filter((f) => !f.isGroup && !f.joined).length;
    const current = front ? row({ id: 'front', label: 'Find a Setting', help: 'Type what you want, in your own words.' }, true)
      : changes ? row({ id: 'changes', label: 'Changes', help: recent.length + ' in the last 30 days.' }, true)
      : news ? row({ id: 'news', label: 'What’s New', help: `In Margin ${updatesOf(state.settings)?.version ?? ''}.` }, true)
      : search ? row({ id: 'search', label: 'Search for “' + query.trim().slice(0, 60) + '”', help: search.help }, true)
      : searching ? row({ id: 'search', label: 'Search', help: found ? `${found} setting${found === 1 ? '' : 's'} found.` : `No settings match “${query.trim().slice(0, 60)}”.` }, true) : categories.find((c) => c.selected)!;
    settingsTab = { title: briefPage ? 'Brief' : 'Settings', categories: briefPage ? [] : categories, current, canSearch: !briefPage && !!ui.settingsNav, searchLabel: 'Search Settings', query, searching };
  }
  const settingsForm = { fields, groups: groupsOf(fields), hasFields: fields.length > 0 };
  return { settingsTab, settingsForm };
}

// ---------------------------------------------------------------------------
// The model, fresh (every object new), then shared with the last one.

function askEnabled(settings: unknown) {
  const smart = smartState(settings);
  return smart.on && smart.ask;
}

/** The sidebar as it is, or will be once the Library over it has gone. */
export function sidebarUnder(ui: UiState, state: { settings?: Partial<State['settings']> } | null | undefined): SidebarState {
  const pageAlone = ui.fullPage === true && !ui.pageOutside;
  if (ui.pageOutside || ui.sidebarDocked && !pageAlone) return 'open';
  if (ui.sidebar === 'open' || ui.sidebar === 'hidden' || ui.sidebar === 'peek') return ui.sidebar;
  return !pageAlone && state?.settings?.sidebarPinnedOpen || (ui.launcherPage && !state) ? 'open' : 'hidden';
}

function fresh(input: ViewModelInput): ViewModel {
  const ui = input.ui ?? {};
  const state = usable(input.state);
  const isPrivate = isPrivateWindow(state);
  const platform = { browser: input.platform?.browser ?? 'unknown', os: input.platform?.os ?? 'unknown' };
  const settings = input.settings ?? {};
  // (The page alone: as with Keep open off, for as long; what the person keeps is still there after.)
  const pageAlone = ui.fullPage === true && !ui.pageOutside;
  const pinnedOpen = !pageAlone && !!state?.settings?.sidebarPinnedOpen;
  // Every page leaves the sidebar as the person keeps it (Keep open), Margin's own (the launcher, Settings) too
  // (Tirth, 2026-11-25: every tab has the sidebar's button and can hide it; until then the launcher always showed it
  // beside it). With no page area of its own (Margin.app's window hosting another app's window beside it:
  // `pageOutside`), the sidebar is all there is: always docked (`sidebarDocked`, the host's). An app's window in the
  // page area leaves it as the person keeps it: Margin's window is in front of that window, so a hidden sidebar comes
  // out over it (2026-11-20; docked until then: 2026-11-15, the hosted window above Margin's, FaceTime covered where
  // the sidebar was).
  // (Before the first data, Keep open isn't known yet: the launcher keeps the sidebar beside it, its skeleton the start's
  // look, as it always has.)
  // (The Library takes the sidebar's place and more of the window: with a hidden sidebar it's docked for as long, and for as
  // long as it's sliding in or out: `peek`.)
  // (`leaving`: on its way off a sidebar that's out over the page, which is there again already.)
  const sidebar = ui.library?.open || ui.library?.peek && !ui.library.leaving ? 'open' : sidebarUnder(ui, state);
  const windowId = ui.windowId ?? null;
  const mode = ui.mode ?? 'inpage';
  const full = ui.windowLook === false ? pageAlone : mode === 'fullscreen';
  const win = {
    id: windowId,
    mode,
    focused: ui.focused !== false,
    sidebar,
    sidebarOpen: sidebar === 'open',
    peek: sidebar === 'peek',
    pinnedOpen,
    // The page area is another window's, beside this one (Margin.app hosting): a theme may style the sidebar alone.
    pageOutside: !!ui.pageOutside,
    // The sidebar hidden: Margin's frame stays around the page (a setting; and none where the theme has no room round it).
    frameWhenHidden: !pageAlone && state?.settings?.frameWhenHidden !== false && roomRoundPage(ui.theme, state?.settings),
    // Which side the sidebar is on (the runtime's: the person's choice where the theme draws it there; ui/sidebar-side.ts).
    side: ui.sidebarSide === 'right' ? 'right' as const : 'left' as const,
    // Where the address, Back, Forward and Reload are: Margin's bar over the page, the theme's own, or the sidebar (Hide Toolbar).
    // (The page alone to the display's edges: none in place of a theme's own, which goes with the sidebar there.)
    toolbar: ui.toolbar ? toolbarPlace({ ...ui.toolbar, page: ui.toolbar.page && !(pageAlone && ui.toolbar.own) }, sidebar === 'open') : 'sidebar' as const,
    reloadLabel: 'Reload' as const,
    buttons: ui.windowButtons === true,
    full,
    closeLabel: 'Close Window',
    minimizeLabel: 'Minimize',
    fullLabel: ui.windowLook === false ? (full ? 'Exit Full Page' : 'Enter Full Page') : full ? 'Exit Full Screen' : 'Enter Full Screen',
    isPrivate,
  };
  const paletteUi = ui.palette ?? {};
  const editing = ui.editing ? { kind: ui.editing.kind, id: ui.editing.id } : null;
  const asks = ui.privateAsked ? null : accessNotice(state);
  const notice = ui.notice || asks ? noticeView(ui.notice ?? asks) : null;
  const prompt = ui.prompt ? { ...noticeView(ui.prompt), title: String(ui.prompt.title ?? '') } : null;
  const toast = ui.toast && typeof ui.toast.text === 'string' && ui.toast.text ? { id: String(ui.toast.id ?? 'toast'), text: ui.toast.text.slice(0, 140), action: String(ui.toast.action ?? '').slice(0, 24), hasAction: !!ui.toast.action } : null;
  const downloading = ui.downloads ? { part: ui.downloads.part ?? 0, unsure: ui.downloads.part == null } : null;
  const gesture = ui.gesture ? gestureView(ui.gesture) : null;
  // (Margin's own words: the name is the app's or the item's, as Margin.app says it.)
  const loadingName = ui.pageOpening ? String(ui.pageOpening.name ?? '').slice(0, 120) : '';
  // Its icon: the installed app's, by the bundle id the app named (never bytes of the app's message), checked as a row's.
  const loadingApp = ui.pageOpening && isBundleId(ui.pageOpening.bundleId) ? ui.pageOpening.bundleId : null;
  const loadingIcon = loadingApp ? appIcon((state as { apps?: InstalledApp[] | null } | null)?.apps, loadingApp) : null;
  // (Margin's start, its default browser first: its own words, never "Opening Getting you started…".)
  // (Its item in another Margin window: its card, faded, saying where it is; brought in front or clicked, this window
  // takes it back.)
  // (Its app has only minimized windows (Tirth, 2026-12-03): saying so, with Show it here when its window can be brought
  // back, else that it can't be shown here.)
  // (Its app open outside Margin, a window of the person's (Tirth, 2026-12-07); or it couldn't be shown: page-card.ts.)
  const minimized = ui.pageOpening?.minimized === true;
  const restorable = minimized && ui.pageOpening?.restorable === true;
  const outside = ui.pageOpening?.outside === true;
  const { browser: cardBrowser = null, why: cardWhy = null, activates = false } = ui.pageOpening ?? {};
  const card = minimized || outside || ui.pageOpening?.failed === true
    ? pageCard({ state: minimized ? 'minimized' : outside ? 'outside' : 'failed', name: loadingName, browser: cardBrowser, why: cardWhy, restorable, activates }) : null;
  const loadingLabel = card ? card.label
    : ui.pageOpening?.elsewhere === true ? `${loadingName || 'This tab'} is in another window. Click to show it here.`
    : ui.pageOpening?.starting === true ? 'Getting you started…' : loadingName ? `Opening ${loadingName}…` : 'Opening…';
  // (The keys an app reads as it starts held: its loader says to let go of them, its start waits for them.)
  // (Margin's start too: its default browser waits for them as any app; its name, never "Getting you started".)
  const held = ui.pageOpening && ui.pageOpening.elsewhere !== true && !card ? letGoWords(ui.keysHeld, ui.pageOpening.starting === true ? '' : loadingName) : null;
  const pageLoader = ui.pageOpening ? { name: loadingName, label: held ?? loadingLabel, icon: checkIconUrl(loadingIcon) ? loadingIcon : null, ...(minimized ? { minimized, restorable } : {}) } : null;
  if (!state) {
    return {
      version: VM_VERSION, ready: false, window: win,
      space: { id: '', name: '', emoji: '', color: '', chipColor: '', abbr: '', index: 0, number: 1, active: true, tabCount: 0, label: '', iconless: true, keys: [], hasKeys: false, profile: '', hasProfile: false, pinsExpanded: true, pinsShown: true, pinned: [], pinnedFlat: [], folders: [], pins: [], splits: [], hasSplits: false, today: [], hasToday: false, rows: [], hasRows: false, privates: [], hasPrivates: false, canClear: false, crowd: 0, hasPinned: false, newTab: { active: false }, background: null },
      spaces: [], spaceAt: 0, favorites: { items: [], hasItems: false, columns: 3, few: 3 }, tab: null, localAddress: '', address: { url: '', host: '', preview: false, crumbs: [] }, archive: [], hasArchive: false,
      palette: { open: !!paletteUi.open, query: paletteUi.query ?? '', newTab: !!paletteUi.newTab, rows: [], hasRows: false, selected: null, completion: '', fieldIcon: null, darkInk: false, site: null, siteHint: null, noMatches: false },
      menu: null, folderCard: null, picker: null, editing, editor: null, notice, prompt, toast, downloading, media: null, mediaDeck: [], updateAvailable: false, preview: null, split: null, gesture, launcher: null, pageLoader, settingsForm: null, settingsTab: null, settings, platform,
      library: libraryView(ui.library, [], Date.now(), [], arcadiaBuilt(ui.theme?.id)), newSpace: null,
    };
  }

  const currentTabId = ui.tabId ?? null;
  const view = V.sidebar(state, windowId, currentTabId, {
    newTabPending: !!(paletteUi.open && paletteUi.newTab) || !!ui.newTabPending,
    switchingTo: ui.switchingTo ?? ui.front?.tab ?? null,
    pinning: ui.switchingTo == null ? ui.front?.pin ?? null : null,
    favoring: ui.switchingTo == null ? ui.front?.favorite ?? null : null,
    justShown: !!ui.justShown,
    opening: ui.switchingTo === NEW_TAB ? ui.opening ?? null : null,
  });

  // The pinned area, in the order shown: folders (with their pins) and the
  // pins in none. A closed folder shows only the pin of the tab in front
  // (`shown`: view.peek), so the highlight stays in sight.
  const pins: PinRow[] = [];
  const folders: FolderRow[] = [];
  const folderById = new Map<string, FolderRow>();
  const pinById = new Map<string, PinRow>();
  const toFlatRow = (entry: any): FolderRow | PinRow => {
    if (entry.kind !== 'folder') {
      const depth = entry.depth ?? 0, row = pinById.get(entry.id) ?? pinRow(state, entry, depth > 0, depth);
      // (The one in front of a closed folder: a step in from that folder, not from its own.)
      return row.depth === depth ? row : { ...row, depth };
    }
    const existing = folderById.get(entry.id);
    if (existing) return existing;
    const inside = (entry.pins ?? []).map((p: any) => pinById.get(p.id) ?? pinRow(state, p, true, (entry.depth ?? 0) + 1));
    const shown = entry.open ? inside : (entry.peek ?? []).map((p: any) => pinById.get(p.id)!).filter(Boolean);
    const folder: FolderRow = {
      kind: 'folder', isFolder: true, id: entry.id, name: entry.name, emoji: entry.emoji, open: entry.open,
      parentFolderId: entry.parentFolderId ?? null, depth: entry.depth ?? 0,
      count: inside.length, pins: inside, shown, shownFlat: [], hasShown: shown.length > 0,
    };
    folderById.set(folder.id, folder);
    folders.push(folder);
    return folder;
  };
  const pinned = view.pinned.map((item: any) => {
    if (item.kind !== 'folder') {
      const row = pinRow(state, item, false, 0);
      pins.push(row);
      pinById.set(row.id, row);
      return row;
    }
    const inside = item.pins.map((p: any) => {
      const r = pinRow(state, p, true, p.depth ?? 1);
      pinById.set(r.id, r);
      return r;
    });
    const byId = new Map(inside.map((p: PinRow) => [p.id, p]));
    const shown = item.open ? inside : item.peek.map((p: any) => byId.get(p.id)!); // (peek: some of its pins)
    const shownFlat = (item.shownFlat ?? shown).map((entry: any) => (entry.kind === 'folder' || entry.kind === 'pin' ? toFlatRow(entry) : entry));
    const folder: FolderRow = {
      kind: 'folder', isFolder: true, id: item.id, name: item.name, emoji: item.emoji, open: item.open,
      parentFolderId: item.parentFolderId ?? null, depth: item.depth ?? 0,
      count: inside.length, pins: inside, shown, shownFlat, hasShown: shownFlat.length > 0,
    };
    folderById.set(folder.id, folder);
    folders.push(folder);
    return folder;
  });
  const pinnedFlat: (FolderRow | PinRow)[] = (view.pinnedFlat ?? []).map(toFlatRow);
  const rawToday = view.tabs.map((t) => tabRow(state, t));
  // Combined Split View rows (Arc's single capsule row in the sidebar for 2–4 panes):
  const splitMemberIds = new Set<string>();
  const splits: SplitRow[] = [];
  const listed = new Set(rawToday.map((t) => String(t.id)));
  // Each split's panes by both their ids (the pane's, its tab's), for its place in the list (`rows`).
  const membersOf = new Map<string, string[]>();
  // The panes in front as the state has them, by their split: the page's own layout is drawn from them (`split`, below).
  // The rows here are lit as every row is, ahead of the state (`view.front`).
  const inFront = new Set<string>();
  // Open tabs by their Margin tab's id (a pane named so), indexed once a split asks (the first with an id, as find).
  let byMid: Map<string, any> | null = null;
  const liveByMid = (mid: string) => {
    if (!byMid) { byMid = new Map(); for (const t of Object.values(state.tabs) as any[]) if (t?.mid && !byMid.has(t.mid)) byMid.set(t.mid, t); }
    return byMid.get(mid);
  };
  for (const g of (state.splits ?? [])) {
    if (g.spaceId !== view.spaceId || !Array.isArray(g.panes) || g.panes.length < 2) continue;
    const panes: SplitPaneView[] = [];
    const rawRatios = Array.isArray(g.ratios) && g.ratios.length === g.panes.length ? g.ratios : g.panes.map(() => 1 / g.panes.length);
    const ratioSum = rawRatios.reduce((acc, v) => acc + (Number.isFinite(v) && v > 0 ? v : 1), 0) || g.panes.length;
    g.panes.forEach((pid, index) => {
      const asNum = /^\d+$/.test(pid) ? Number(pid) : null;
      const live: any = asNum != null ? state.tabs[asNum] : liveByMid(pid);
      const kept: any = !live ? state.keptTabs?.[pid] : null;
      const item = live ?? kept;
      if (!item) return;
      const tabId: number | string = live ? live.id : item.id;
      const ratio = (Number.isFinite(rawRatios[index]) && rawRatios[index] > 0 ? rawRatios[index] : 1) / ratioSum;
      const title = (item.customTitle || item.title || item.url || 'Pane').trim();
      if (live ? live.id === currentTabId || (currentTabId == null && live.windowId === windowId && live.active) : kept.id === ui.switchingTo) inFront.add(`${g.id} ${pid}`);
      panes.push({
        id: pid,
        tabId,
        index,
        ...face(state, item, title),
        active: view.front != null && tabId === view.front,
        ratio,
        percent: Math.round(ratio * 1000) / 10,
        audible: !!live?.audible,
        muted: !!live?.muted,
        sound: soundOf(live),
        asleep: !!live?.sleeping,
        loose: listed.has(String(tabId)),
      });
    });
    if (panes.length < 2) continue;
    const members = panes.flatMap((p) => [String(p.id), String(p.tabId)]);
    for (const m of members) splitMemberIds.add(m);
    membersOf.set(g.id, members);
    // (Its tree with the panes drawn only: one whose item is gone out of it, as out of `panes`.)
    const drawn = new Set(panes.map((p) => String(p.id)));
    const nested = storedTree((g as { tree?: unknown }).tree, g.panes);
    const tree: SplitNode = nested
      ? (canonical(mapLeaves(nested, (l) => (drawn.has(l) ? l : null))) as SplitNode | string | null) as SplitNode
      : { axis: g.axis === 'vertical' ? 'vertical' : 'horizontal', kids: panes.map((p) => String(p.id)), ratios: panes.map((p) => p.ratio) };
    splits.push({
      kind: 'split',
      isSplit: true,
      id: g.id,
      axis: g.axis === 'vertical' ? 'vertical' : 'horizontal',
      active: panes.some((p) => p.active),
      panes,
      ratios: panes.map((p) => p.ratio),
      count: panes.length,
      title: panes.map((p) => p.title).join(' · '),
      tree: tree && typeof tree === 'object' ? tree : { axis: g.axis === 'vertical' ? 'vertical' : 'horizontal', kids: panes.map((p) => String(p.id)), ratios: panes.map((p) => p.ratio) },
    });
  }
  // The stored order remains the keyboard order. Only draw a branch while its parent is
  // still on the path above it. Missing, pinned, split or reordered parents break the path.
  if (input.platform?.features?.nestedTabs) {
    const path = new Map<string, number>();
    const stack: { key: string, id: string | number }[] = [];
    for (const [i, t] of view.tabs.entries()) {
      const row = rawToday[i];
      const key = String(('mid' in t && t.mid) || t.id);
      const depth = t.openerId && path.has(t.openerId) ? path.get(t.openerId)! + 1 : 0;
      while (stack.length > depth) path.delete(stack.pop()!.key);
      if (splitMemberIds.has(String(t.id))) { path.clear(); stack.length = 0; continue; }
      if (depth) {
        row.nested = true;
        row.depth = Math.min(depth, 4);
        row.parentTab = stack[depth - 1].id;
        row.rootTab = stack[0].id;
      }
      path.set(key, depth);
      stack.push({ key, id: row.id });
    }
  }
  const today = rawToday.filter((t) => !splitMemberIds.has(String(t.id)));
  // The list as drawn (Arc's): today's tabs newest first with each split one row in its newest pane's place, so a tab
  // opened after a split is above it (shared/view.ts withSplits: the order ⌘⌥↓ goes in too).
  const listRows: (TabRow | SplitRow)[] = V.withSplits(rawToday, (t) => String(t.id), splits, (sp) => membersOf.get(sp.id) ?? []);
  for (const [i, row] of listRows.entries()) {
    const above = listRows[i - 1];
    if (row.kind === 'tab' && above?.kind === 'tab' && row.host && row.host === above.host) row.sameSite = true;
  }
  const past = (n: number, ...steps: number[]) => steps.filter((s) => n > s).length;
  const favItems = (view.favorites ?? []).map((f: any) => favoriteRow(state, f));
  // (Its page in the split shown: the split's row is the one lit, once.)
  const lit = splits.find((s) => s.active)?.panes.map((p) => p.tabId) ?? [];
  for (const f of favItems) if (f.tabId != null && lit.includes(f.tabId)) f.active = false;
  const favorites: FavoritesView = { items: favItems, hasItems: favItems.length > 0, columns: favoriteColumns(favItems.length), few: favoriteFew(favItems.length) };

  // A space's tab count: its tabs open in any window of the profile (pinned or not: a space's list is the
  // space's, docs/BROWSER-WINDOWS.md §9), and its tabs that aren't open (shown in every window).
  const counts = new Map();
  for (const t of Object.values(state.tabs)) {
    const s = state.tabSpace[t.id];
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  for (const k of Object.values(state.keptTabs ?? {})) counts.set(k.spaceId, (counts.get(k.spaceId) ?? 0) + 1);
  // (Margin.app's keys for the first nine spaces, as Settings has them: Arc's tooltip shows each space's.)
  const keyCaps = input.platform?.app ? spaceKeyCaps(state.settings) : null;
  const keysOf = (index: number) => (keyCaps && index < 9 ? [...keyCaps, String(index + 1)].map((label, i) => ({ id: `k${i}`, label })) : []);
  // (Its profile's name, as Margin.app names its profiles: the one a space with none of its own opens in for null.)
  const known = input.platform?.features?.profileNames as { names?: Record<string, Record<string, unknown>>, fallback?: Record<string, unknown> } | undefined;
  const profileOf = (sp: { browser?: string, profile?: string | null }) => {
    const browser = typeof sp.browser === 'string' && sp.browser ? sp.browser : DEFAULT_BROWSER;
    const id = typeof sp.profile === 'string' && sp.profile ? sp.profile : known?.fallback?.[browser];
    const name = typeof id === 'string' ? known?.names?.[browser]?.[id] : null;
    return typeof name === 'string' ? name.slice(0, 40) : '';
  };
  const spaces = state.spaces.map((s, index) => ({
    id: s.id,
    name: s.name ?? '',
    emoji: s.emoji ?? '',
    color: s.color ?? '',
    abbr: abbreviate(s.name),
    index,
    // Its place counted from 1, for themes that show it (Pixel's "WORLD 2-1").
    number: index + 1,
    active: s.id === view.spaceId,
    // (A private window's: with the browser's own whole window, a row there as its pages are.)
    tabCount: (counts.get(s.id) ?? 0) + (isPrivate ? V.privateWindows(state, s.id).length : 0),
    label: s.name ?? '',
    iconless: !(s.emoji ?? '').trim(),
    keys: keysOf(index),
    hasKeys: !!keyCaps && index < 9,
    profile: profileOf(s),
    hasProfile: !!profileOf(s),
  }));
  const chip = spaces.find((s) => s.active) ?? spaces[0];
  // The pins folded: the one in front stays in sight, as in a closed folder.
  const folded = !!ui.foldedPins?.includes(chip.id);
  const keptInSight = folded ? [...pinById.values()].filter((p) => p.active || p.behind).map((p) => ({ ...p, nested: false, depth: 0 })) : [];
  const privates = privateRows(state, chip.id);
  const space: SpaceView = {
    ...chip,
    color: chip ? themeColor(state.spaces[chip.index]) : '',
    chipColor: chip?.color ?? '',
    pinsExpanded: !folded,
    pinsShown: !folded || keptInSight.length > 0,
    pinned,
    pinnedFlat: folded ? keptInSight : pinnedFlat,
    folders,
    pins,
    splits,
    hasSplits: splits.length > 0,
    today,
    hasToday: today.length > 0,
    rows: listRows,
    hasRows: listRows.length > 0,
    privates,
    hasPrivates: privates.length > 0,
    canClear: !isPrivate && (today.length > 0 || splits.some((s) => s.panes.some((p) => p.loose))),
    crowd: Math.max(past(listRows.length, 16, 23, 30), past(pinnedFlat.length, 13, 19, 27)),
    hasPinned: pinned.length > 0,
    // (A private window in front has no tab of the browser's to be known by.)
    newTab: { active: !!view.newTab.active && !privates.some((p) => p.active) },
    background: (chip ? state.spaces[chip.index]?.background : null) ?? null,
  };

  // Arc's Create a Space while it's open: its page drawn in the colour the new space will get (the sidebar's ground is
  // the space's colour), and the switcher's chips none of them in front (the theme draws the one being made after them,
  // in front, as Arc's dock does). Its profiles: Margin.app's for the browser the new space opens in (the window's
  // space's, as the core's createSpace takes it), the one chosen else the space's own else the browser's default.
  let newSpace: NewSpaceView | null = null;
  const ns = ui.newSpace;
  if (ns && typeof ns === 'object' && typeof ns.color === 'string' && HEX_COLOR.test(ns.color)) {
    const profiles = profileView(state.spaces[chip?.index ?? -1], input.platform?.features, ns.profile, (state.settings as any).browserSetup, true);
    const name = String(ns.name ?? '').slice(0, 40);
    newSpace = {
      name, emoji: oneIcon(ns.emoji), color: ns.color, colors: swatches(ns.color), ...profiles, hasProfiles: profiles.count > 0,
      canCreate: name.trim() !== '', cannotCreate: name.trim() === '',
    };
    space.color = space.chipColor = ns.color;
    for (const sp of spaces) sp.active = false;
  }

  // The tab in front: this page's own (in pages), else the window's active one.
  const current: any = (currentTabId != null ? state.tabs[currentTabId] : null)
    ?? Object.values(state.tabs).find((t) => t.windowId === windowId && t.active) ?? null;
  const pinnedUrls = new Set(state.pins.filter((p) => p.spaceId === state.tabSpace[current?.id]).map((p) => V.normalizeUrl(p.url)));
  const tab = current ? {
    id: current.id,
    ...face(state, current, current.customTitle || current.title || current.url || 'New Tab'),
    // Loading: as the background records it, or this page's own load (the
    // in-page host: content/loader.js, the pill's timing).
    loading: isLoading(current) || (!!ui.pageLoading && current.id === currentTabId),
    audible: !!current.audible,
    muted: !!current.muted,
    asleep: !!current.sleeping,
    pinned: !!current.pinnedBy || pinnedUrls.has(V.normalizeUrl(current.url)),
    newTab: V.isNewTabPage(current.url),
  } : null;

  const now = Number.isFinite(input.now) ? (input.now as number) : Date.now();
  const archive = state.archive.map((a) => ({
    id: a.id,
    ...face(state, a, a.title || a.url || ''),
    spaceId: a.spaceId ?? '',
    closedAt: Number(a.closedAt) || 0,
    ago: ago(Number(a.closedAt) || 0, now),
  }));

  // A context menu (ui/behaviors/menus.ts): its rows, from what it's for.
  let menu: ViewModel['menu'] = null;
  if (ui.menu) {
    const items = menuItems((ui.menu as any), { state, space, favorites, features: input.platform?.features ?? null });
    if (items.length) {
      const label = ui.menu.kind === 'profile' && (state.settings as any).browserSetup ? 'Pages open in' : ui.menu.selection ? ui.menu.selection.picks.length + ' Selected Tabs' : MENU_LABELS[ui.menu.kind] ?? 'Menu';
      const rows = items.map((i) => {
        const confirming = !!i.confirm && ui.menu?.confirming === i.id;
        const built = arcadiaBuilt(ui.theme?.id);
        const icon = built ? (i.group ? i.id : i.icon ?? i.action) : i.icon;
        // (Where Margin draws the rows' icons, a folder's or a space's own is one of them, and out of its words.)
        const own = built && i.plain !== undefined ? { label: i.plain, hint: i.hint && i.plain, keys: i.keys } : i;
        return { id: i.id, label: confirming ? CONFIRM_LABEL : own.label, separator: i.separator, danger: i.danger, confirming, inert: !!i.inert, hint: own.hint ?? '', keys: own.keys ?? '', hasKeys: !!own.keys, icon: icon ?? '', mark: i.mark ?? null };
      });
      const split = ui.menu.group ? rows.findIndex(row => row.id === 'return') : -1;
      const parent = split < 0 ? rows : rows.slice(0, split);
      const panels: NonNullable<ViewModel['menu']>['panels'] = [{ id: 'main', label, items: parent, child: false }];
      if (split >= 0) {
        panels.push({ id: 'child', label: rows[split].label, items: rows.slice(split), child: true });
        rows[split].label = rows[split].hint;
      }
      menu = {
        kind: String(ui.menu.kind), id: ui.menu.id ?? null, x: Number(ui.menu.x) || 0, y: Number(ui.menu.y) || 0,
        label, items: parent, panels,
        hasItems: true,
        arc: ui.menu.look === 'arc',
      };
    }
  }

  let folderCard: FolderCardView | null = null;
  const pointed = ui.folderCard ? folders.find((f) => f.id === ui.folderCard!.id) : null;
  if (pointed && !pointed.open && pointed.count) {
    const words = ui.folderCard!.query.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = pointed.pins.filter((p) => words.every((w) => `${p.title} ${p.isApp ? '' : p.host}`.toLowerCase().includes(w)))
      .map((p) => {
        const used = p.tabId != null && !p.active ? Number(state.tabs[p.tabId]?.lastActive) || 0 : 0;
        return { ...p, note: used ? agoInWords(used, now) : p.host === p.title ? '' : p.host };
      });
    folderCard = {
      id: pointed.id, name: pointed.name, rows, hasRows: rows.length > 0,
      labels: { search: `Search ${pointed.name}…`, none: 'No Tabs Found' },
    };
  }

  // The space editor (ui/behaviors/editor.ts), while a space is edited.
  let editor: ViewModel['editor'] = null;
  const edited = ui.editor?.spaceId != null ? state.spaces.find((s) => s.id === ui.editor?.spaceId) : null;
  if (ui.editor && edited) {
    const only = state.spaces.length < 2;
    // (The one picked in the editor, if it's there; else the theme the space is drawn with.)
    const choices = spaceThemesOn(input.platform?.features) ? themeChoices(input.platform?.features) : [];
    const editorTheme = choices.some((c) => c.id === ui.editor?.theme) ? ui.editor.theme! : spaceThemeId(edited, state.settings, input.platform?.features, choices);
    const profiles = profileView(edited, input.platform?.features, ui.editor.profile, (state.settings as any).browserSetup);
    // (A swatch pressed: the space drawn in it at once, saved or not.)
    if (ui.editor.colored && HEX_COLOR.test(ui.editor.color)) {
      if (space.id === edited.id) space.color = space.chipColor = ui.editor.color;
      for (const sp of spaces) if (sp.id === edited.id) sp.color = ui.editor.color;
    }
    editor = {
      id: edited.id,
      name: String(ui.editor.name ?? ''),
      emoji: String(ui.editor.emoji ?? ''),
      color: String(ui.editor.color ?? ''),
      colors: swatches(ui.editor.color, ui.editor.ownColor ?? edited.color), ...profiles, hasProfiles: profiles.count > 1,
      themes: choices.map((c) => ({ ...c, selected: c.id === editorTheme })),
      hasThemes: choices.length > 0,
      theme: editorTheme,
      themeLabel: `Theme: ${choices.find((c) => c.id === editorTheme)?.name ?? editorTheme}…`,
      canDelete: !only,
      cannotDelete: only,
      confirmDelete: false, // (nothing to confirm: Undo brings it back)
      deleteLabel: 'Delete',
      deleteTitle: only ? 'The last space can’t be deleted' : `Its tabs and pins move to ${state.spaces.find((s) => s.id !== edited.id)?.name || 'the first space'}. You can undo it.`,
      labels: { ...EDITOR_LABELS, profile: profiles.placeName },
    };
  }

  // The new-tab page's launcher (Arcadia's newtab.ts renderLauncher): the
  // space's pins, folders' too, and the latest archived tabs. In Margin.app's own window it's the page area's card
  // with nothing in it (2026-11-27, Tirth: no new-tab page, Arc's palette over the page): no field, pins or archive,
  // only its Settings page.
  let launcher: ViewModel['launcher'] = null;
  const themeComing = !!ui.themeComing;
  const briefPage = !!ui.briefPage && !!input.platform?.features?.briefAi && !themeComing;
  const settingsPage = (!!ui.settingsPage || briefPage) && !themeComing;
  const settingsOpen = !!ui.settingsOpen && !themeComing;
  const themesPage = !!ui.themesPage && !!ui.appWindow && !settingsPage;
  const bare = !!ui.appWindow && !settingsPage;
  // Leave the destination launcher out until its theme arrives. The renderer may still be showing
  // the previous Settings page above the destination background (ui/runtime.ts groundWhole).
  if ((ui.inNewTab || ui.launcherPage) && !(themeComing && ui.appWindow)) {
    const tiles = pinned.flatMap((p) => (p.isFolder ? p.pins : [p as PinRow]));
    const all = ui.launcher?.allArchived;
    const shown = all ? archive : archive.slice(0, LAUNCHER_ARCHIVE);
    launcher = {
      ...(briefPage ? { brief: { title: 'Brief', space: space.name } } : {}),
      ...(themesPage ? { themes: true } : {}),
      ...(ui.appWindow && ui.startPage ? { start: true } : {}),
      pins: bare ? [] : tiles,
      hasPins: !bare && !settingsPage && tiles.length > 0,
      archive: bare ? [] : shown,
      hasArchive: !bare && !settingsPage && archive.length > 0,
      emptyArchive: archive.length === 0,
      more: archive.length > LAUNCHER_ARCHIVE,
      moreLabel: all ? 'Show fewer' : `Show all ${archive.length}`,
      settingsOpen: settingsOpen || settingsPage,
      settingsPage, canSearch: !bare && !settingsPage,
      hasSettings: !ui.appWindow,
    };
  }
  const { settingsTab, settingsForm } = launcher && (settingsOpen || settingsPage)
    ? settingsContent(state, space.id, ui, input.platform, settingsPage, briefPage)
    : { settingsTab: null, settingsForm: null };

  // The background mini player (M2.4, shared/media.ts): only what plays in the background (or paused, within its
  // 30 s grace), never the tab or app in front of this window. Its sources: Margin.app's `media` push (ui.media),
  // and a tab the state says is audible that none of them is.
  const activeBundleId = current ? appOfItem(current) : null;
  // (A page's loader names the browser it opens in, for its icon: its address stays the page's own.)
  const bundle = /^https?:/i.test(current?.url ?? '') ? null : loadingApp ?? activeBundleId;
  const localAddress = !ui.appWindow ? '' : newSpace ? 'margin://newspace'
    : ui.startPage && launcher ? 'margin://start' : briefPage ? 'margin://brief' : ui.settingsPage && ui.launcherPage ? 'margin://settings' : themesPage && launcher ? 'margin://themes' : launcher ? 'margin://newtab'
    : localAddressOf((state as { apps?: InstalledApp[] }).apps, bundle, tab?.url);
  const mediaSources: MediaSource[] = (Array.isArray(ui.media) ? ui.media : ui.media ? [ui.media] : []).filter((m) => !!m && typeof m === 'object');
  const reported = new Set(mediaSources.filter((m) => m.source === 'tab').map((m) => m.tabId));
  for (const t of isPrivate ? [] : Object.values(state.tabs)) {
    if (!t.audible) continue;
    if (reported.has(t.id)) continue;
    mediaSources.push({
      id: `tab:${t.id}`,
      source: 'tab',
      tabId: t.id,
      title: t.customTitle || t.title || hostOf(t.url) || 'Playing audio',
      subtitle: hostOf(t.url) || '',
      url: t.url,
      playing: true,
      muted: !!t.muted,
      canPrev: false,
      canNext: false,
      updatedAt: Number(t.lastActive) || now,
      pausedAt: null,
    });
  }
  // (Every pane of the split on screen is in sight, not just the one with the focus.)
  const activeSplitRow = splits.find((s) => s.panes.some((p) => inFront.has(`${s.id} ${p.id}`))) ?? null;
  const inSight = [current?.id, ...(activeSplitRow?.panes.map((p) => p.tabId) ?? [])].filter((id) => id != null);
  const eligible = backgroundMedia(mediaSources, { activeTabIds: inSight, activeBundleId, now });
  // (Under the pointer they keep their places: one paused there is played again at the same spot.)
  if (ui.mediaOrder?.length) {
    const place = (m: MediaSource) => { const at = ui.mediaOrder!.indexOf(m.id); return at < 0 ? ui.mediaOrder!.length : at; };
    eligible.sort((a, b) => place(a) - place(b));
  }
  const mediaDeck: MediaView[] = [];
  const limit = arcadiaBuilt(ui.theme?.id) ? 4 : 1;
  for (const pickedMedia of eligible) {
    const title = String(pickedMedia.title || 'Media').slice(0, 140);
    if (ui.hiddenMedia?.some(m => m.id === pickedMedia.id && m.title === title)) continue;
    const liveTab = pickedMedia.source === 'tab' && Number.isInteger(pickedMedia.tabId) ? state.tabs[pickedMedia.tabId as number] : null;
    const rawIcon = pickedMedia.icon ?? (liveTab ? V.iconFor(state, liveTab) : pickedMedia.bundleId ? appIcon((state as any).apps, pickedMedia.bundleId) : null);
    const validArt = checkIconUrl(pickedMedia.artwork) ? pickedMedia.artwork : null;
    const validIcon = checkIconUrl(rawIcon) ? rawIcon : null;
    const { letter, color } = V.letterAvatar(pickedMedia.subtitle || pickedMedia.title || 'M');
    mediaDeck.push({
      id: pickedMedia.id,
      source: pickedMedia.source,
      tabId: pickedMedia.tabId ?? null,
      title,
      subtitle: String(pickedMedia.subtitle || '').slice(0, 100),
      artwork: validArt,
      icon: validIcon,
      letter,
      color,
      playing: !!pickedMedia.playing,
      paused: !pickedMedia.playing,
      muted: !!pickedMedia.muted,
      sound: `${pickedMedia.muted ? 'Unmute' : 'Mute'}${pickedMedia.source === 'tab' ? ' Tab' : ''}`,
      canPrev: !!pickedMedia.canPrev,
      canNext: !!pickedMedia.canNext,
    });
    if (mediaDeck.length === limit) break;
  }

  let preview: PreviewView | null = null;
  if (ui.peek && typeof ui.peek.url === 'string' && (ui.peek.url || ui.peek.littleArc || ui.peek.loading)) {
    const targetSpace = spaces.find((s) => s.id === ui.peek?.spaceId) ?? chip;
    const url = ui.peek.url.slice(0, 2048);
    const quickTab = !!ui.peek.littleArc;
    const suggestions = quickTab && targetSpace.id === chip.id
      ? quickSuggestions([...favItems, ...pinById.values(), ...rawToday], ui.peek.query ?? '', ui.peek.choice) : [];
    const loading = !quickTab && ui.peek.loading !== false;
    preview = {
      url,
      // (A search on its way: its words, till the results' address comes.)
      host: url ? hostOf(url) || url : quickTab ? '' : String(ui.peek.title || '').slice(0, 140),
      title: String(ui.peek.title || (url ? hostOf(url) || url : '')).slice(0, 140),
      spaceId: targetSpace?.id ?? '',
      spaceName: targetSpace?.name ?? '',
      spaceEmoji: targetSpace?.emoji ?? '',
      quickTab,
      isQuickTab: quickTab,
      suggestions, hasSuggestions: suggestions.length > 0,
      loading,
      ready: !quickTab && !loading && !ui.peek.closing && !ui.peek.growing,
      closing: !!ui.peek.closing,
      morphing: !quickTab && (!!ui.peek.growing || (!!ui.peek.closing && !!ui.peek.intoLink)),
      canGoBack: ui.peek.canGoBack !== false,
      canGoForward: ui.peek.canGoForward !== false,
      bare: !quickTab && (input.platform?.features as Record<string, unknown> | undefined)?.bareCards === true,
      query: String(ui.peek.query ?? '').slice(0, 2048),
      labels: { suggestions: 'Suggestions', more: 'Open in Split View or another space', split: 'Open in Split View', expand: 'Open in Space', copyUrl: 'Copy URL', close: 'Close', back: 'Back', forward: 'Forward', search: 'Search or enter address' },
    };
  }

  let split: ActiveSplitView | null = null;
  if (activeSplitRow) {
    let acc = 0;
    const dividers: { index: number, percent: number }[] = [];
    // (Between the root's kids: a flat split's panes; a nested one's rows or columns.)
    const root = activeSplitRow.tree;
    const nestedRoot = root.kids.some((k) => typeof k !== 'string');
    const shares = nestedRoot ? root.ratios.map((r) => Math.round(r * 1000) / 10) : activeSplitRow.panes.map((p) => p.percent);
    for (let i = 0; i < shares.length - 1; i++) {
      acc += shares[i];
      dividers.push({ index: i, percent: Math.round(acc * 10) / 10 });
    }
    split = {
      id: activeSplitRow.id,
      axis: activeSplitRow.axis,
      isHorizontal: activeSplitRow.axis === 'horizontal',
      isVertical: activeSplitRow.axis === 'vertical',
      panes: activeSplitRow.panes.map((p) => { const active = inFront.has(`${activeSplitRow.id} ${p.id}`); return p.active === active ? p : { ...p, active }; }),
      dividers,
      // (Margin's core's most panes, the state's `splitLimits`; none said: the core's answer refuses.)
      canAddPane: activeSplitRow.panes.length < (maxPanes(state) ?? Infinity),
      tree: activeSplitRow.tree,
      labels: { swap: 'Swap Panes', breakOut: 'Break Out', closePane: 'Close Pane', toggleAxis: activeSplitRow.axis === 'horizontal' ? 'Stack Vertically' : 'Place Side by Side' },
    };
  }

  return {
    version: VM_VERSION,
    ready: true,
    ...(input.platform?.features?.ask && askEnabled(state.settings) && {
      ask: { label: ui.askDot ? 'Ask, answer ready' : 'Ask', open: !!ui.ask && !ui.askDot, dot: !!ui.askDot },
    }),
    window: tab?.loading ? { ...win, reloadLabel: 'Stop' } : win,
    space,
    // (A private window has the one, with nothing to switch to: its name stands at the top, the strip of them isn't drawn.)
    spaces: isPrivate ? [] : spaces,
    spaceAt: Math.max(0, spaces.findIndex((s) => s.active)),
    favorites,
    tab,
    localAddress,
    address: preview && !preview.quickTab && !preview.closing && preview.host ? { url: preview.url, host: preview.host, preview: true, crumbs: crumbsOf(preview.url, preview.host) }
      : localTitleOf(localAddress) ? { url: '', host: localTitleOf(localAddress), preview: false, crumbs: [] }
      : { url: tab?.url ?? '', host: tab?.host ?? '', preview: false, crumbs: crumbsOf(tab?.url ?? '', tab?.host ?? '') },
    archive,
    hasArchive: !ui.settingsPage && archive.length > 0,
    palette: paletteView(state, ui, input.platform, space.color),
    menu,
    folderCard,
    picker: ui.picker ? pickerView(ui.picker) : null,
    editing,
    editor,
    notice,
    prompt,
    toast,
    downloading,
    media: mediaDeck[0] ?? null, mediaDeck, updateAvailable: ui.updateAvailable === true || !isPrivate && !!input.platform?.features?.updates && ['ready', 'restarting'].includes(updatesOf(state?.settings)?.state ?? ''),
    preview,
    split,
    gesture,
    launcher,
    pageLoader,
    settingsForm,
    settingsTab,
    settings,
    platform,
    library: libraryView(ui.library, archive, now, ui.library?.section === 'spaces' && (ui.library?.open || ui.library?.peek) ? libraryCards(state, windowId, currentTabId, spaces, editor?.id) : [], arcadiaBuilt(ui.theme?.id), spaces.length),
    newSpace,
  };
}

/** A notice or prompt's view: its words and buttons, as text. */
function noticeView(n: any): NoticeView {
  const actions = (Array.isArray(n.actions) ? n.actions : []).slice(0, 4).map((a: { id?: unknown, label?: unknown, primary?: unknown, danger?: unknown } | null, i: number) => ({ // (the host's: anything)
    id: String(a?.id ?? `a${i}`), label: String(a?.label ?? ''), primary: !!a?.primary, danger: !!a?.danger,
  }));
  return { id: String(n.id), text: String(n.text ?? ''), actions, hasActions: actions.length > 0, closeLabel: 'Close' };
}

/** A gesture's view (GestureView). */
function gestureView(g: any): GestureView | null {
  const kind = g?.kind === 'pull' || g?.kind === 'swipe' ? g.kind : null;
  if (!kind) return null;
  const done = g.state === 'done';
  const leaving = g.state === 'leaving';
  const progress = done ? 1 : leaving ? 0 : Math.round(Math.max(0, Math.min(1, Number(g.progress) || 0)) * 20) / 20;
  return {
    pull: kind === 'pull', swipe: kind === 'swipe',
    back: kind === 'swipe' && Number(g.direction) <= 0, forward: kind === 'swipe' && Number(g.direction) > 0,
    armed: done || g.state === 'armed', done, leaving, progress, percent: Math.round(progress * 100),
  };
}

const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

// The Library (Arc's, docs/ARC-SIDEBAR.md "The ends of the spaces"): its rail's words, each section's search
// placeholder (as Arc's), and the words of a section Margin has nothing for yet.
const LIBRARY_LABELS: Record<string, string> = { easels: 'Easels', routing: 'Link Rules', media: 'Media', downloads: 'Downloads', spaces: 'Spaces', boosts: 'Boosts', archive: 'Archived Tabs' };
const LIBRARY_SEARCH: Record<string, string> = { easels: 'Search Easels…', routing: 'Find or add a site…', media: 'Search Media…', downloads: 'Search Downloads…', boosts: 'Search Boosts…', archive: 'Search Archive…' };
/** Nothing found for what's typed, said alike in every section. */
export const noResults = (typed: string) => `No results found for \u201c${typed.trim().slice(0, 60)}\u201d`;
// (Arc's own words, read from its app: docs/ARC-SIDEBAR.md "The Library's sections". Media's names no app.)
const LIBRARY_EMPTY: Record<string, { title: string, text: string, x?: boolean, after?: string }> = {
  media: { title: '', text: 'Save media to your Documents, Desktop, and Download Folders to see them here, alongside your Captures.' },
  downloads: { title: 'Nothing here yet!', text: 'Come back after you\u2019ve found some cool stuff to save.' },
  boosts: { title: 'Site Boosts', text: 'Adjust the look and motion of individual sites on this device.' },
  archive: { title: 'Nothing here yet!', text: 'Hover your mouse over a tab and press the ', x: true, after: ' to archive it.' },
};

// The archive keeps this many (margin-core library/model/kept.rs ARCHIVE_CAP).
const ARCHIVE_KEEPS = 200;

/** The Library as the theme draws it (LibraryView): its rail, the section shown, its archived tabs by day. */
export function libraryView(ui: UiState['library'], archive: ArchiveRow[], now: number, cards: LibrarySpaceCard[] = [], expanded = false, count = cards.length): LibraryView {
  const section = typeof ui?.section === 'string' && (LIBRARY_SECTIONS as readonly string[]).includes(ui.section) ? ui.section : 'archive';
  const query = typeof ui?.query === 'string' ? ui.query.slice(0, 200) : '';
  const isArchive = section === 'archive';
  const range = ui?.range ?? 'all';
  const filtered = isArchive && range !== 'all';
  const ranges = [['all', 'All time'], ['today', 'Today'], ['week', '7 days'], ['month', '30 days']]
    .map(([id, label]) => ({ id, label, active: range === id }));
  const groups: { label: string, rows: LibraryRow[] }[] = [];
  const items: LibraryItem[] = [];
  if (isArchive && (ui?.open || ui?.peek)) {
    const q = query.trim().toLowerCase();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (range === 'week' ? 6 : range === 'month' ? 29 : 0));
    const since = filtered ? start.getTime() : -Infinity;
    const found = archive.filter((a) => a.closedAt >= since && (!q || a.title.toLowerCase().includes(q) || a.url.toLowerCase().includes(q)))
      .slice().sort((a, b) => b.closedAt - a.closedAt);
    for (const a of found) {
      const label = dayLabel(a.closedAt, now);
      const row = { ...a, address: addressOf(a.url) };
      if (groups.at(-1)?.label === label) groups.at(-1)!.rows.push(row);
      else { groups.push({ label, rows: [row] }); items.push({ kind: 'day', id: `\u0000day:${label}`, day: true, label }); }
      items.push({ ...row, kind: 'archived', day: false });
    }
  }
  const words = (w: { title: string, text: string, x?: boolean, after?: string, search?: boolean }) => ({ title: w.title, text: w.text, x: !!w.x, after: w.after ?? '', search: !!w.search });
  const empty = !LIBRARY_EMPTY[section] || (expanded && !isArchive) ? null
    : isArchive && groups.length ? null
    : isArchive && query.trim() ? words({ title: '', text: noResults(query), search: true })
    : filtered ? words({ title: '', text: 'No archived tabs in this date range.' })
    : words(LIBRARY_EMPTY[section]);
  return {
    open: !!ui?.open,
    shown: !!ui?.open || !!ui?.peek,
    section, label: LIBRARY_LABELS[section],
    sections: LIBRARY_SECTIONS.map(id => ({ id, label: LIBRARY_LABELS[id], active: id === section,
      extra: id === 'routing' || id === 'easels', routing: id === 'routing', easels: id === 'easels',
      media: id === 'media', downloads: id === 'downloads', spaces: id === 'spaces', boosts: id === 'boosts',
      archive: id === 'archive' })).filter(s => expanded || !s.extra),
    boosts: section === 'boosts',
    // (Margin's own sections have the theme's field too: the search is in one place whichever is shown. Not Spaces.)
    search: expanded ? section !== 'spaces' : !!LIBRARY_SEARCH[section] && section !== 'boosts', searchLabel: LIBRARY_SEARCH[section] ?? '', query,
    filter: isArchive, filtering: isArchive && !!ui?.filtering, filtered, ranges,
    archive: isArchive, groups, hasGroups: groups.length > 0, items,
    empty,
    note: isArchive && archive.length >= ARCHIVE_KEEPS && !filtered && !query.trim() ? `Margin keeps your last ${ARCHIVE_KEEPS} archived tabs.` : '',
    editing: !!ui?.open && cards.some((c) => c.editing),
    wide: section === 'spaces',
    spaces: cards, count,
  };
}

// The Library's Spaces cards (Arc's space manager): each space's sidebar as it'd show in this window (its folders and
// pins, its today's tabs), from the sidebar's own rules (shared/view.ts sidebar), only while the section is shown.
function libraryCards(state: State, windowId: number | null, tabId: number | null, chips: { id: string, name: string, emoji: string, iconless: boolean, color: string, active: boolean, profile: string, hasProfile: boolean }[], edited?: string): LibrarySpaceCard[] {
  return chips.map((chip) => {
    const shown = { ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [windowId as number]: chip.id } } as State;
    const v = V.sidebar(shown, windowId, tabId, {});
    const pinned: (FolderRow | PinRow)[] = [];
    const walk = (item: any, depth: number) => {
      if (item.kind !== 'folder') { pinned.push(pinRow(state, item, depth > 0, depth)); return; }
      const inside = (item.pins ?? []).map((p: any) => pinRow(state, p, true, depth + 1));
      pinned.push({ kind: 'folder', isFolder: true, id: item.id, name: item.name, emoji: item.emoji, open: item.open, parentFolderId: item.parentFolderId ?? null, depth, count: inside.length, pins: inside, shown: [], shownFlat: [], hasShown: false });
      if (item.open) for (const p of inside) pinned.push(p);
    };
    for (const item of v.pinned ?? []) walk(item, 0);
    const today = (v.tabs ?? []).map((t: any) => tabRow(state, t));
    const bg = state.spaces.find((s) => s.id === chip.id)?.background as { colors?: unknown } | null | undefined;
    const colors = Array.isArray(bg?.colors) ? (bg!.colors as unknown[]).filter((c): c is string => typeof c === 'string' && HEX_COLOR.test(c)).slice(0, 4) : [];
    return {
      id: chip.id, name: chip.name, emoji: chip.emoji, iconless: chip.iconless, color: HEX_COLOR.test(chip.color) ? chip.color : '#888888', active: chip.active,
      profile: chip.profile, hasProfile: chip.hasProfile,
      ground: colors.length > 1 ? `linear-gradient(180deg, ${colors.join(', ')})` : colors.length ? colors[0] : '',
      pinned, today, hasPinned: pinned.length > 0, hasToday: today.length > 0,
      editing: chip.id === edited,
    };
  });
}

// An address as Arc's Library writes it: no http(s):// and no www. (other schemes, file: and the like, kept).
function addressOf(url: string) {
  return String(url ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
}

// An address as a path of parts (KDE Plasma's address): the site, then each part of the page's path as it reads, a long one's
// middle left out. A part with characters that hide or turn text stays as it's written in the address.
function crumbsOf(url: string, host: string): Crumb[] {
  if (!host) return [];
  let path: string[] = [];
  try { path = new URL(url).pathname.split('/').filter(Boolean); } catch { /* (no address: the site alone) */ }
  path = path.map((part) => {
    try { const read = decodeURIComponent(part); return /[\p{C}\p{Z}]/u.test(read.replaceAll(' ', '')) ? part : read; } catch { return part; }
  });
  const all = [host, ...(path.length > 4 ? [path[0], '…', ...path.slice(-2)] : path)];
  return all.map((label, id) => ({ id, label, last: id === all.length - 1 }));
}

/** How many days ago, by the calendar: 0 today, 1 yesterday. */
export function daysAgo(ts: number, now: number) {
  const startOf = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  return Math.round((startOf(now) - startOf(ts)) / 86_400_000);
}
// The day an archived tab is filed under, as Arc's Library heads them: today, yesterday (the calendar's), then the
// whole days since ("1 day ago" for one two calendar days back but under 48 hours old, as Arc), weeks, months, years.
export function dayLabel(ts: number, now: number) {
  if (!Number.isFinite(ts) || ts <= 0) return 'Earlier';
  const calendar = daysAgo(ts, now);
  if (calendar <= 0) return 'Today';
  if (calendar === 1) return 'Yesterday';
  // (By the calendar, as Yesterday is: the evening before that is two days ago, however few hours it's been.)
  const days = calendar, plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (days < 7) return plural(days, 'day');
  if (days < 30) return plural(Math.floor(days / 7), 'week');
  if (days < 365) return plural(Math.floor(days / 30), 'month');
  return plural(Math.floor(days / 365), 'year');
}

// How long ago, as the launcher's archive says it (Arcadia's newtab.ts ago).
function ago(ts: number, now: number) {
  const minutes = Math.round((now - ts) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

function agoInWords(ts: number, now: number) {
  const minutes = Math.round((now - ts) / 60000);
  if (minutes < 1) return 'just now';
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.round(minutes / 60), 'hour']
    : minutes < 43200 ? [Math.round(minutes / 1440), 'day'] : minutes < 525600 ? [Math.round(minutes / 43200), 'month'] : [Math.round(minutes / 525600), 'year'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

/** Margin's eight space colours, the one chosen marked. A space that has another one (`own`: Edit Theme Color's) shows it in
 *  the place of the one it's nearest to: themes lay out eight. */
function swatches(chosen: string, own?: string): Swatch[] {
  const list = SPACE_COLORS.map((color, i) => ({ id: `c${i}`, color, label: SPACE_COLOR_NAMES[i] }));
  const rgb = own && !SPACE_COLORS.includes(own) ? hexToRgb(own) : null;
  if (rgb) {
    // (OKLab's own distance: near is what looks near.)
    const lab = (c: typeof rgb) => { const [l, chroma, h] = oklchOf(c), a = (h * Math.PI) / 180; return [l, chroma * Math.cos(a), chroma * Math.sin(a)]; };
    const its = lab(rgb), far = SPACE_COLORS.map((c) => Math.hypot(...lab(hexToRgb(c)!).map((v, i) => v - its[i])));
    Object.assign(list[far.indexOf(Math.min(...far))], { color: own, label: 'Its own color' });
  }
  return list.map((c) => ({ ...c, selected: c.color === chosen }));
}
/** A space's browser profile, by name, as its chip says it. */
function profileView(space: any, features: Record<string, any> | null | undefined, picked: unknown, setup: unknown, fresh = false) {
  const places = features?.browserChoice && spacePlaces(setup, fresh ? null : space, picked);
  if (places) return { count: places.available ? places.list.length : 0, profile: places.name, profileId: places.id,
    placeName: 'Pages open in', profileLabel: 'Pages open in ' + places.name };
  const { list, id } = profilesOf(space, features, picked);
  const profile = list.find((p) => p.id === id)?.name ?? '';
  return { count: list.length, placeName: 'Profile', profile, profileId: id, profileLabel: profile ? `Profile: ${profile}` : 'Profile' };
}

const LAUNCHER_ARCHIVE = 12;
// The words of Margin's own parts (the menu's and the editor's), which a
// theme binds rather than writes (ui/sanitize.ts GUARDED_PARTS).
const MENU_LABELS = Object.freeze({ addOn: 'Add-on', tab: 'Tab', pin: 'Pin', favorite: 'Favorite', folder: 'Folder', preview: 'Open in space', space: 'Space', add: 'New', profile: 'Profile', pane: 'Split View', archived: 'Archived tab', private: 'Private window' });
const EDITOR_LABELS = Object.freeze({ title: 'Edit space', name: 'Space name', emoji: 'Space icon', addIcon: '+', colors: 'Space color', theme: 'Space theme', profile: 'Profile', save: 'Save', cancel: 'Cancel' });

// Rows that go somewhere (Arcadia's arrow button).
// The rows with Arc's arrow box on the right: those that switch to something (a tab, a pin, an app); none on a past
// page, a search or a suggestion (Arc's).
const GOES = new Set(['tab', 'pin', 'app']);

// The Actions scope's pill (shared/search.ts ACTIONS_SCOPE: Arc's "Actions"), in the space's colour (a grey with none).
const ACTIONS_GREY = '#6e6e73';
function darkInkOn(color: string) {
  const rgb = hexToRgb(color);
  return !!rgb && contrast(rgb, { r: 17 / 255, g: 17 / 255, b: 17 / 255 }) > contrast(rgb, { r: 1, g: 1, b: 1 });
}

// The site searched and the "Search <site>" hint (shared/site-search.ts), for the palette's view; the Actions scope
// as a site's pill (`spaceColor`: its colour).
function siteOf(p: NonNullable<UiState['palette']>, spaceColor = '', sites = true) {
  if (p.site === ACTIONS_SCOPE) {
    const color = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(spaceColor) ? spaceColor : ACTIONS_GREY;
    // (Its words white, or dark on a light colour: whichever reads better on it.)
    const ink = darkInkOn(color) ? '#111111' : '#ffffff';
    return { site: { name: 'Actions', color, ink, verb: 'Search' }, siteHint: null };
  }
  const site = siteById(p.site);
  if (site) return { site: { name: site.name, color: site.color, ink: siteInk(site), verb: siteVerb(site) }, siteHint: null };
  const named = p.open && sites ? siteFor(p.query ?? '') : null;
  // (Nothing typed: what Tab does there, Margin's commands.)
  if (p.open && !(p.query ?? '').trim()) return { site: null, siteHint: { name: 'Actions', verb: '' } };
  return { site: null, siteHint: named ? { name: named.name, verb: siteVerb(named) } : null };
}

/** The Settings categories this platform's Settings draws (Apps with its Dock setting, Browser with its browser
 *  choice), in their order. */
export function settingsCategoriesOffered(features: Record<string, any> | null | undefined) {
  return SETTINGS_CATEGORIES.filter(c => (c.id !== 'apps' || features?.appDock || features?.openAtSignIn) &&
    (c.id !== 'brief' || features?.briefAi || features?.ask)).map(c => c.id === 'apps' && !features?.appDock
      ? { ...c, label: 'Startup', help: 'When Margin opens on this PC.' } : c);
}

/**
 * What shared/search.ts ranks the palette for: this window and tab, the site (or the Actions scope) searched, and for
 * the core's commands: their key caps (Margin's shortcut settings over the core's defaults), the Settings categories
 * drawn here, and a switch drawn ahead of the core's word.
 * */
export function paletteContext(ui: UiState, platform: ViewModelInput['platform'], state?: { settings?: unknown } | null): PaletteCtx {
  const features = platform?.features ?? null;
  const keyFor = commandKeysOf(state?.settings, features?.shortcuts ?? null);
  return {
    personal: platform?.app ? addOnCommands(state, features) : undefined,
    windowId: ui.windowId ?? null, tabId: ui.tabId ?? null, inNewTab: !!ui.inNewTab, site: ui.palette?.site ?? null,
    inPlace: ui.palette?.inPlace ?? null, kept: ui.palette?.kept,
    keyFor: key => /^personal-[A-Z]$/.test(key) ? addOnKey(key.slice(-1), platform?.os) : keyFor(key),
    importing: !!features?.importing, firstStart: !!features?.firstStart, toolbar: ui.toolbar?.page ? ui.toolbar.shown : null,
    categories: settingsCategoriesOffered(features).map((c) => c.id),
    switching: ui.switchingTo === NEW_TAB ? null : ui.switchingTo ?? null,
  };
}

/**
 * The palette's items as ranked for the UI state (their actions included),
 * the same list the view model's rows come from.
 */
export function paletteItems(rawState: any, ui: UiState, platform: ViewModelInput['platform']) {
  const state = usable(rawState);
  if (!state || !ui.palette?.open) return [];
  return ranked(state, ui, platform);
}

const PRIVATE_ROWS = new Set(['go', 'go-open', 'go-search', 'browser-page']);

// A last choice, never the first or an automatic completion. Only picking it puts the words in Ask's field.
function ranked(state: State, ui: UiState, platform: ViewModelInput['platform']) {
  const query = ui.palette?.query ?? '';
  const items = rankPalette(state, query, paletteContext(ui, platform, state));
  // (A private window's: what's typed, its own open pages and its few commands, private-window.ts. No page it only knows of.)
  if (isPrivateWindow(state)) return items.filter((i) => PRIVATE_ROWS.has(i.id) || i.kind === 'tab' || i.kind === 'command');
  const text = query.trim();
  if (platform?.features?.appSearch && text.length >= 3 && !ui.palette?.site && !ui.palette?.split && !/[:/]/.test(text)) {
    const rows = settingsFields(state.settings, platform.features, { os: platform.os, browsers: platform.browsers, airTraffic: { spaces: state.spaces } });
    const found = findSettings(rows.filter(f => !f.disabled && (rowById.has(f.id) || f.isShortcut)), text);
    for (const f of found.hits.slice(0, 3)) {
      const title = f.title || f.label;
      const page = settingsCategoriesOffered(platform.features).find(p => p.id === f.page);
      if (page) items.push({ id: 'setting:' + f.id, kind: 'command', icon: 'settings', title, subtitle: '', detail: 'Settings › ' + page.label, parts: [{ text: title }],
        action: { run: [{ name: 'settings.show', arg: { id: f.id } }] } });
    }
  }
  if (platform?.features?.ask && askEnabled(state.settings)
      && text && text.length <= 20_000 && items.length && !ui.palette?.site && !ui.palette?.split) {
    const title = 'Ask “' + text + '”';
    items.push({ id: 'ask:typed', kind: 'command', icon: 'ask', title, subtitle: '', parts: [{ text: title }],
      action: { run: [{ name: 'ask.typed', arg: text }] } });
  }
  return items;
}

const EMPTY_PARTS: CommandPartRow[] = Object.freeze([]) as unknown as CommandPartRow[];
const EMPTY_CAPS: { id: string, label: string }[] = Object.freeze([]) as unknown as { id: string, label: string }[];
const MODIFIER_CAPS = new Set(['⌃', '⌥', '⇧', '⌘']);
/** Key caps ("⌥⌘N" → ⌥, ⌘, N): each modifier its own, the rest one. */
function capsOf(keys: string) {
  const chars = [...keys];
  let i = 0;
  while (i < chars.length - 1 && MODIFIER_CAPS.has(chars[i])) i++;
  return [...chars.slice(0, i), chars.slice(i).join('')].map((label, n) => ({ id: `k${n}`, label }));
}
const PART_COLOR = /^#[0-9a-fA-F]{3,8}$/;
/** A command's title as the theme draws it: words, a space's capsule (its name, icon, colour), a folder's. */
function commandParts(parts: unknown): CommandPartRow[] {
  if (!Array.isArray(parts)) return EMPTY_PARTS;
  return (parts as CommandPart[]).flatMap((p: any, i): CommandPartRow[] => {
    const id = `p${i}`;
    if (typeof p?.text === 'string') return [{ id, text: p.text, isText: true, isSpace: false, isFolder: false, emoji: '', color: '' }];
    if (p?.space && typeof p.space.name === 'string') {
      const color = typeof p.space.color === 'string' && PART_COLOR.test(p.space.color) ? p.space.color : '';
      return [{ id, text: p.space.name, isText: false, isSpace: true, isFolder: false, emoji: typeof p.space.emoji === 'string' ? p.space.emoji.slice(0, 16) : '', color }];
    }
    if (p?.folder && typeof p.folder.name === 'string') return [{ id, text: p.folder.name, isText: false, isSpace: false, isFolder: true, emoji: '', color: '' }];
    return [];
  });
}

// ---------------------------------------------------------------------------
// Structural sharing.

const EMPTY = Object.freeze([]);
// A list item's key: rows by kind and id (a folder and a pin never collide),
// else by id; anything else by place.
const keyOf = (item: unknown) => (item && typeof item === 'object' && 'id' in item ? (typeof (item as { kind?: unknown }).kind === 'string' ? `${(item as { kind?: unknown }).kind}:${item.id}` : item.id) : undefined);

/**
 * `next` with every part that equals `prev`'s replaced by `prev`'s object,
 * frozen. Lists match their items by key (so a row moved, or one inserted
 * before it, is still the same object), objects by field. `memo`: an object
 * of `next` that appears twice (a pin in `space.pinned` and `space.pins`)
 * comes out as one object.
 * */
function share<T>(next: T, prev: any, memo: Map<any, any>): T {
  if (next === prev || next === null || typeof next !== 'object') return next;
  const done = memo.get(next);
  if (done) return done;
  let out;
  if (Array.isArray(next)) {
    const old = Array.isArray(prev) ? prev : EMPTY;
    let byKey: Map<any, any> | null = null;
    let same = old.length === next.length;
    const items = new Array(next.length);
    for (let i = 0; i < next.length; i++) {
      const item = next[i];
      const key = keyOf(item);
      let match = old[i];
      if (key !== undefined && keyOf(match) !== key) {
        if (!byKey) { byKey = new Map(); for (const o of old) { const k = keyOf(o); if (k !== undefined && !byKey.has(k)) byKey.set(k, o); } }
        match = byKey.get(key);
      }
      items[i] = item === null || typeof item !== 'object' ? item : share(item, match, memo);
      if (items[i] !== old[i]) same = false;
    }
    out = same ? old : Object.freeze(items);
  } else {
    const old = prev !== null && typeof prev === 'object' && !Array.isArray(prev) ? prev : null;
    const keys = Object.keys(next);
    // (The new object made only once a field differs, those before it then the old one's, equal: a row that's the same
    // as last time, nearly all of them on a tab switch, allocates nothing; a plain value compared here, not passed down.
    // 2026-12-08: each update walked every row's every field, its own call each, a third of a switch's work with the
    // JIT off.)
    let obj: Record<string, unknown> | null = old !== null && Object.keys(old).length === keys.length ? null : {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const had = old !== null && Object.prototype.hasOwnProperty.call(old, k);
      const nv = (next as Record<string, unknown>)[k];
      const v = nv === null || typeof nv !== 'object' ? nv : share(nv, had ? old[k] : undefined, memo);
      if (obj === null) {
        if (had && old[k] === v) continue;
        obj = {};
        for (let j = 0; j < i; j++) obj[keys[j]] = old[keys[j]];
      }
      obj[k] = v;
    }
    out = obj === null ? old : Object.freeze(obj);
  }
  memo.set(next, out);
  return out;
}

/**
 * The theme view model for the state and the UI's own state. Pass the model
 * this returned last time as `prev`: whatever hasn't changed comes back as
 * the same object (and the whole model, if nothing has).
 * */
export function buildViewModel(input: ViewModelInput, prev: ViewModel | null = null): ViewModel {
  return share(fresh(input), prev, new Map());
}

// The only part of the model that changes as a query is edited or answered.
function paletteView(state: State, ui: UiState, platform: ViewModelInput['platform'], spaceColor: string): ViewModel['palette'] {
  const paletteUi = ui.palette ?? {};
  let rows: PaletteRow[] = [];
  let selected: string | null = null;
  let completion = '';
  let fieldIcon: string | null = null;
  if (paletteUi.open) {
    const compact = arcadiaBuilt(ui.theme?.id);
    const items = ranked(state, ui, platform);
    const choose = items[0]?.requiresChoice && paletteUi.selected == null;
    const at = items.length && !choose ? Math.min(Math.max(0, paletteUi.selected ?? 0), items.length - 1) : -1;
    const typed = paletteUi.noComplete ? '' : paletteUi.query ?? '';
    const prefix = typed.toLowerCase();
    rows = items.map((item, i) => {
      const whole = typeof item.completion === 'string' ? item.completion : '';
      const isCommand = item.kind === 'command';
      const { letter, color } = V.letterAvatar((appOfItem(item) ? '' : hostOf(item.url)) || item.title || '?');
      const glyph = isCommand ? String(item.icon ?? '') : '';
      const icon = isCommand ? commandIcon(glyph, false, compact, ui.theme?.marks) : item.favIconUrl;
      const keys = isCommand && typeof item.keys === 'string' ? item.keys : '';
      return {
        id: item.id,
        kind: item.kind,
        title: item.title ?? '',
        subtitle: item.detail ?? item.subtitle ?? '',
        badge: (paletteUi.split && item.badge === SWITCH_TO_TAB ? 'Open in Split View' : item.badge) ?? '',
        // The badge's space's color ('' for Archived, Search…): a tag can match that space's chip.
        spaceColor: item.spaceColor ?? '',
        emoji: item.emoji ?? '',
        // The typed text as a search, or as an address to open (a theme may draw its own icon).
        isSearch: (item.kind === 'go' || item.kind === 'suggestion') && item.search === true,
        isOpen: item.kind === 'go' && item.search === false,
        // (An app picked from the installed ones, or an item of the space that's an app.)
        isApp: item.kind === 'app' || !!appOfItem(item),
        icon: checkIconUrl(icon) ? icon : null,
        letter,
        color,
        selected: i === at,
        completion: typed && whole.length > typed.length && whole.toLowerCase().startsWith(prefix) ? whole.slice(typed.length) : '',
        goes: GOES.has(item.kind),
        section: item.section ?? '',
        sectionStart: !!item.sectionStart,
        isCommand, glyph, parts: isCommand ? commandParts(item.parts) : EMPTY_PARTS,
        iconLight: isCommand ? commandIcon(glyph, true, compact, ui.theme?.marks) : null,
        keys, hasKeys: !!keys, keyCaps: keys ? capsOf(keys) : EMPTY_CAPS, disabled: item.disabled === true,
        isHistory: item.kind === 'history', deletable: item.kind === 'history' && typeof item.forget === 'string',
      };
    });
    if (at >= 0) ({ selected, completion, fieldIcon } = paletteField(rows[at], !!paletteUi.newTab && !paletteUi.query));
  }
  const scope = siteOf(paletteUi, spaceColor, !isPrivateWindow(state));
  return {
    open: !!paletteUi.open, query: paletteUi.query ?? '', newTab: !!paletteUi.newTab, rows,
    hasRows: rows.length > 0, selected, completion, fieldIcon, ...scope,
    darkInk: !!paletteUi.open && darkInkOn(scope.site?.color ?? spaceColor),
    noMatches: !!paletteUi.open && rows.length === 0 && !!(paletteUi.query ?? '').trim() && !siteById(paletteUi.site),
  };
}

/** Keep the rest of the immutable model and all unrelated row identities. */
export function updatePalette(vm: ViewModel, raw: ViewModelInput['state'], ui: UiState, platform: ViewModelInput['platform']): ViewModel {
  const state = usable(raw);
  if (!state || !vm.ready || !vm.palette.open || !ui.palette?.open) return vm;
  const palette = share(paletteView(state, ui, platform, vm.space.color), vm.palette, new Map());
  return palette === vm.palette ? vm : Object.freeze({ ...vm, palette });
}

/** (`fresh`: a new tab's bar with nothing typed, which keeps the magnifier, as Arc's.) */
function paletteField(row: PaletteRow, fresh: boolean) {
  const fieldIcon = fresh || row.isCommand || row.isOpen || row.isSearch ? null : row.icon;
  return { selected: row.id, completion: row.completion, fieldIcon };
}

// Moving within the displayed results changes only the two highlights and the
// field. Keep the same immutable model contract as a full render. A new query
// or host update still ranks afresh, as does checking an action before it runs.
export function selectPaletteRow(vm: ViewModel, index: number): ViewModel {
  const { palette } = vm;
  const pick = palette.rows[index];
  if (!palette.open || !pick || pick.selected) return vm;
  const rows = palette.rows.map((r) => r === pick || r.selected ? { ...r, selected: r === pick } : r);
  return Object.freeze({ ...vm, palette: share({ ...palette, rows, ...paletteField(pick, palette.newTab && !palette.query) }, palette, new Map()) });
}
