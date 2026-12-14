// The copy's stored state as it reads it (storage.local): its defaults, and what's stored read with them filled in
// (normalizeState). Pure: no browser APIs. The rules that changed it (spaces, pins, folders, favorites, splits, link
// rules, Margin's tabs, the archive) are margin-core's library's, spec'd by tests/fixtures/library; their TS copy went
// in the TS copy's retirement (DECISIONS.md 2026-12-02, step f). What the copy stored is read here for its pages (their
// settings), the import of its set (shared/data-set.ts importSetFrom) and the data set's converter.
import { capabilities } from '../shared/capabilities.ts';
import { NAVIGATION_DEFAULTS } from '../shared/navigation-defaults.ts';
import { THEMES, DEFAULT_THEME } from '../../app/shared/ui/themes/index.ts';
import { PACKAGE_THEMES, USER_THEME_ID } from '../../app/shared/ui/themes/packages.ts';
import { siteList } from '../shared/sleep.ts';
export { BG_APPEARANCES, BG_FITS, BG_TEXTURES, BG_WHEELS, backgroundOf } from '../shared/space-background.ts';
import type { State } from '../../types/margin';

// The defaults before per-browser builds; settings saved then have no
// `shortcutDefaults`. Same as the Chrome profile's.
const LEGACY_SHORTCUTS = Object.freeze({
  nextTab: 'Ctrl+Meta+ArrowDown',
  prevTab: 'Ctrl+Meta+ArrowUp',
  nextSpace: 'Ctrl+Meta+ArrowRight',
  prevSpace: 'Ctrl+Meta+ArrowLeft',
});

const DEFAULT_SETTINGS = Object.freeze({
  sidebarPinnedOpen: false,
  frameWhenHidden: true, // the sidebar hidden: Margin's frame around the page, the page inside it at its sides
  // Which side the sidebar is on (Settings › Appearance), where the theme draws it there (app/shared/ui/sidebar-side.ts).
  sidebarSide: 'left' as 'left' | 'right',
  archiveAfterHours: 12,
  // Tabs not used for this many hours are put to sleep to free their memory
  // (background/sleep.ts; 0: never), except on these sites (hostnames, each
  // with its subdomains: shared/sleep.ts neverSleeps).
  sleepAfterHours: 4,
  neverSleepSites: Object.freeze([]),
  blockGestures: true, // Safari: no swipe back/forward, pinch for all tabs, or page bounce (shared/gestures.ts)
  pullToRefresh: true, // Safari: Margin's pull down at the top to reload (shared/pull.ts)
  swipeNavigation: true, // Safari: Margin's two-finger swipe back/forward (shared/pull.ts)
  sidebarShortcut: 'Alt+KeyS', // show/hide the sidebar (Margin.app's key: background/link.ts keys)
  // Safari: a note when ⌘T seems to open Safari's homepage instead of Margin
  // (extension/engines/webkit/safari/newtab-hint.ts); turned off from the note.
  newTabHint: true,
  // Chrome: whenever a window goes full screen, Margin full screen instead
  // (no toolbar; extension/engines/chromium/fullscreen.ts).
  marginFullscreenAuto: true,
  // Chrome: Margin only in full screen; in a window that isn't, it stays out
  // of the way and offers full screen when reached for (content/core.ts).
  fullscreenOnly: true,
  // Defaults from the build's capabilities (shared/capabilities.ts; loaded
  // before this file in the background). Editable in Settings. Fallback:
  // the Chrome profile's ⌃⌘ + arrows (e.g. in node tests).
  shortcuts: Object.freeze({ ...(capabilities?.navigation ?? LEGACY_SHORTCUTS) }),
  // Which profile's defaults `shortcuts` started from (see normalizeShortcuts).
  shortcutDefaults: capabilities?.navigationId ?? capabilities?.name ?? 'chrome',
  // Favorites bar scope: 'global' across Spaces (default) or 'profile' per browser profile.
  favoritesScope: 'global' as 'global' | 'profile',
  // Auto-open external-domain links from Pinned tabs and Favorites in Peek (OAuth/SSO excluded).
  autoPeekPins: true,
  swipeFeedback: 'subtle' as 'off' | 'subtle' | 'enhanced',
  instantHighlights: false,
  // Edit Theme Color's ticks (M2.9 step 6, app/shared/ui/picker/feedback.ts): 'auto' (haptics on a trackpad that
  // plays them in Margin.app, else a click), 'haptics', 'sound' or 'off'. Read where it's used (anything else: auto).
  pickerFeedback: 'auto' as 'auto' | 'haptics' | 'sound' | 'off',
  // How the old theme goes on a switch to a space with another theme (Settings › Appearance; ui/space-transitions.ts).
  spaceTransition: 'circle' as 'circle' | 'snap' | 'cloth' | 'shatter' | 'burn' | 'melt' | 'genie' | 'curl' | 'pixels' | 'ripple' | 'shuffle',
  // What Margin looks like (themes/index.ts), and each theme's own settings
  // ({ [themeId]: {...} }; Arcadia: sidebarWidth).
  theme: DEFAULT_THEME,
  themes: Object.freeze(Object.fromEntries(Object.values(THEMES).map((t) => [t.id, t.defaults]))),
});

const DEFAULT_SPACE = Object.freeze({
  id: 'personal',
  name: 'Personal',
  emoji: '🏠',
  color: '#6c5ce7',
});

// `lostTabs` is the old name of the kept tabs' reclaimable part (Margin 2,
// Phase 2): read once, moved into `keptTabs`, and written as null so it's
// never moved again.
const STATE_KEYS = ['spaces', 'activeSpaceByWindow', 'awayByWindow', 'tabSpace', 'pins', 'favorites', 'airTraffic', 'splits', 'folders', 'archive', 'settings', 'tabs', 'keptTabs', 'favicons', 'lostTabs'];

function defaultState(): State {
  return {
    spaces: [{ ...DEFAULT_SPACE }],
    activeSpaceByWindow: {},
    // The tab each window has chosen while it's live in another window of the profile (the tab follows the
    // window in front, docs/BROWSER-WINDOWS.md §9): { [windowId]: tabId }. That window shows it away (faded), with the
    // stand-in page in front. A window not in it has its own active tab chosen, as ever.
    awayByWindow: {},
    tabSpace: {},
    pins: [],
    favorites: [],
    airTraffic: [],
    splits: [],
    // Folders of pins, per space (Arc): { id, spaceId, name, open, pos }.
    folders: [],
    archive: [],
    settings: {
      ...DEFAULT_SETTINGS,
      neverSleepSites: [],
      shortcuts: { ...DEFAULT_SETTINGS.shortcuts },
      themes: Object.fromEntries(Object.entries(DEFAULT_SETTINGS.themes).map(([id, own]) => [id, { ...own }])),
    },
    // Open tabs, as an earlier build's copy wrote them (it tracks none now: the TS copy's retirement, step f).
    tabs: {},
    // Site icons Margin fetched itself (Safari gives none): { [origin]: { data, href, at } }.
    favicons: {},
    // Margin's tabs with no browser tab (not open): { [Margin tab id]: KeptTab }.
    keptTabs: {},
    // Before Margin 2's kept tabs: tabs from before ids changed that no open
    // tab matched yet. Moved into keptTabs as it's read (normalizeState).
    lostTabs: null,
  };
}

// Fill in anything missing from what storage.local returned.
function normalizeState(raw: any = {}): State {
  const base = defaultState();
  const spaces = Array.isArray(raw.spaces) && raw.spaces.length ? raw.spaces : base.spaces;
  return {
    spaces,
    activeSpaceByWindow: { ...raw.activeSpaceByWindow },
    awayByWindow: Object.fromEntries(Object.entries(raw.awayByWindow ?? {}).filter(([w, t]) => /^\d+$/.test(w) && Number.isInteger(t))) as Record<number, number>, // (whole numbers: filtered)
    tabSpace: { ...raw.tabSpace },
    pins: Array.isArray(raw.pins) ? raw.pins : [],
    favorites: Array.isArray(raw.favorites) ? raw.favorites.filter((f: any) => f && typeof f.id === 'string' && typeof f.url === 'string') : [],
    airTraffic: Array.isArray(raw.airTraffic) ? raw.airTraffic.filter((r: any) => r && typeof r.id === 'string' && typeof r.pattern === 'string' && typeof r.spaceId === 'string') : [],
    splits: Array.isArray(raw.splits) ? raw.splits.filter((g: any) => g && typeof g.id === 'string' && typeof g.spaceId === 'string' && Array.isArray(g.panes) && g.panes.length >= 2) : [],
    folders: Array.isArray(raw.folders) ? raw.folders.filter((f: any) => f && typeof f.id === 'string' && typeof f.spaceId === 'string') : [],
    archive: Array.isArray(raw.archive) ? raw.archive : [],
    settings: {
      ...base.settings,
      ...withoutKeys(raw.settings, REMOVED_SETTINGS),
      neverSleepSites: siteList(raw.settings?.neverSleepSites ?? []),
      shortcuts: normalizeShortcuts(raw.settings, base.settings),
      shortcutDefaults: base.settings.shortcutDefaults,
      theme: themeId(raw.settings?.theme),
      themes: normalizeThemes(raw.settings),
    },
    ...withTabIds(raw.tabs, raw.keptTabs, raw.lostTabs),
    favicons: { ...raw.favicons },
    lostTabs: null,
  };
}

// ---- Margin's tabs, as the copy stored them ------------------------------------
// Each tab has an id of Margin's own (`mid` on an open tab's record, `id` on a
// kept one) and a place in the list (`order`: a number, the list sorted by it,
// newest highest). An open tab's record is in `tabs`, keyed by the browser's
// tab id, its space in `tabSpace`; a Margin tab with no browser tab (not open)
// is in `keptTabs`, keyed by its own id, with its space.

// A new Margin tab id: 't-' and ten letters or digits (ui/actions.ts takes it
// as an id). Tests can make them predictable (setTabIdMaker).
let makeTabId = () => `t-${(globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(16).slice(2)}${Date.now().toString(16)}`).replace(/-/g, '').slice(0, 10)}`;
function setTabIdMaker(maker: () => string) {
  makeTabId = maker;
}
const newTabId = () => makeTabId();
const isTabId = (id: unknown): id is string => typeof id === 'string' && /^t-[A-Za-z0-9]{1,30}$/.test(id);

// Open records with their Margin ids and places (records from before Margin 2
// have neither: each gets an id, and its place in its window, `index`), the
// kept tabs as stored, and an earlier build's lostTabs (tabs from before the
// ids changed that no open tab matched yet) as kept tabs: shown, not open, in
// their spaces.
// (`raw…`: as stored, checked here.)
function withTabIds(rawTabs: any, rawKept: any, rawLost: any) {
  const tabs: Record<string, any> = {};
  for (const [id, r] of Object.entries((rawTabs ?? {}) as Record<string, any>)) {
    if (!r || typeof r !== 'object') continue;
    const mid = isTabId(r.mid) ? r.mid : newTabId();
    const order = Number.isFinite(r.order) ? r.order : Number(r.index) || 0;
    tabs[id] = r.mid === mid && r.order === order ? r : { ...r, mid, order };
  }
  const keptTabs: Record<string, any> = {};
  for (const [id, k] of Object.entries((rawKept && typeof rawKept === 'object' ? rawKept : {}) as Record<string, any>)) {
    if (isTabId(id) && k && typeof k === 'object' && typeof k.url === 'string' && typeof k.spaceId === 'string') keptTabs[id] = k.id === id ? k : { ...k, id };
  }
  for (const w of Array.isArray(rawLost?.windows) ? rawLost.windows : []) {
    for (const t of Array.isArray(w?.tabs) ? w.tabs : []) {
      if (!t || typeof t.url !== 'string' || typeof t.spaceId !== 'string') continue;
      const id = newTabId();
      const at = Number(w.at) || 0;
      keptTabs[id] = {
        id, url: t.url, title: '', favIconUrl: '', spaceId: t.spaceId,
        order: Number(t.index) || 0, lastActive: Number(t.lastActive) || at, keptAt: at, why: 'not restored',
        from: { key: typeof w.key === 'string' ? w.key : groupKey(at, t.windowId), at, size: Number(w.size) || w.tabs.length, index: Number(t.index) || 0, windowId: t.windowId },
      };
    }
  }
  return { tabs, keptTabs };
}

// Settings that no longer exist: `searchEngine` (Margin's own engine
// choice, replaced by the browser's); `sidebarWidth` (now Arcadia's own,
// settings.themes.arcadia; normalizeThemes moves a saved one there);
// `paletteShortcut` (⌥K: ⌘T opens the same palette); `safariSearch` (the
// engine an older Margin guessed from Safari's search addresses: Margin.app
// reads the one chosen in Safari's Settings from macOS, core/session/suggest.rs).
// Not `keepTabsReadyMinutes`, `keepLeftTabReadyMinutes` or `warmUpTabs`
// (keep-ready and the warm-up, gone in Margin 2 Phase 2 step 8): unread here,
// but kept as saved, so a build from before (main, a branch being checked)
// still finds the 0 set there, and doesn't turn the old keep-ready back
// on with its default of 30.
const REMOVED_SETTINGS = ['searchEngine', 'sidebarWidth', 'paletteShortcut', 'safariSearch'];
const withoutKeys = (obj: Record<string, unknown> | null | undefined, keys: string[]) => Object.fromEntries(Object.entries(obj ?? {}).filter(([k]) => !keys.includes(k)));

// Each theme's settings, filled in by the theme (which also takes over what
// it used to keep among the top-level settings). Themes this build doesn't
// have keep what's saved.
// Arcadia's package was `arcadia-2` while the old theme still ran pages
// (Margin 2, Phase 1): what it saved joins Arcadia's own, Arcadia's
// sidebarWidth first, then the package's, then a top-level one from before
// themes (theme.ts settingsOf snaps it to 10 px, 160–500).
const OLD_NAMES = Object.freeze({ arcadia: ['arcadium', 'arcadia-2'], neubrutalism: ['neo-brutalism'] }); // (Neo-brutalism until 2026-11-10)
// The active theme's id as saved: a built-in's (an earlier name of one: that
// one), or any id an imported theme may have. The index of those (storage.local
// userThemes) isn't read here, and what draws the theme (Margin.app, the
// overlay, Settings) falls back to Arcadia for one that isn't listed.
function themeId(id: unknown) {
  if (typeof id !== 'string') return DEFAULT_THEME;
  const renamed = Object.entries(OLD_NAMES).find(([, names]) => names.includes(id))?.[0];
  if (renamed) return renamed;
  return Object.hasOwn(THEMES, id) || PACKAGE_THEMES.includes(id) || USER_THEME_ID.test(id) ? id : DEFAULT_THEME;
}
const objectOr = (v: unknown): Record<string, any> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : null);
function normalizeThemes(rawSettings: any) {
  const saved = objectOr(rawSettings?.themes) ?? {};
  const themes = { ...saved };
  for (const theme of Object.values(THEMES)) {
    if (typeof theme.settingsOf !== 'function') continue; // a package theme: its settings as saved
    const earlier = (OLD_NAMES[theme.id] ?? []).map((name) => objectOr(saved[name])).filter(Boolean);
    const own = objectOr(saved[theme.id]);
    const merged = earlier.length ? Object.assign({}, ...[...earlier].reverse(), own ?? {}) : own;
    themes[theme.id] = theme.settingsOf({ ...rawSettings, themes: { ...saved, [theme.id]: merged ?? undefined } });
    for (const name of OLD_NAMES[theme.id] ?? []) delete themes[name]; // taken over just now
  }
  // A package theme renamed (Neo-brutalism → Neubrutalism): its settings as saved, under its earlier name if there are
  // none under this one, and the earlier entry gone.
  for (const [id, names] of Object.entries(OLD_NAMES)) {
    if (Object.hasOwn(THEMES, id)) continue; // (a theme whose settings the background knows: above)
    const earlier = names.map((name) => objectOr(saved[name])).find(Boolean);
    if (earlier && !objectOr(saved[id])) themes[id] = earlier;
    for (const name of names) delete themes[name];
  }
  return themes;
}

// Saved shortcuts include the defaults of the build that saved them. When
// the defaults change (another build, e.g. Safari's ⌥⌘↓/↑ for tabs after
// ⌃⌘↓/↑), a saved value that is still the old default moves to the new
// default; anything the user changed in Settings stays.
function normalizeShortcuts(rawSettings: any, baseSettings: any) {
  const saved = { ...rawSettings?.shortcuts };
  const from = rawSettings?.shortcutDefaults;
  if (from !== baseSettings.shortcutDefaults) {
    // (A build's defaults by the id it saved, today's or a past one: shared/navigation-defaults.ts.)
    const old = (from && (NAVIGATION_DEFAULTS as Record<string, any>)[from]) || LEGACY_SHORTCUTS;
    for (const [name, value] of Object.entries(saved)) if (value === old[name]) delete saved[name];
  }
  return { ...baseSettings.shortcuts, ...saved };
}

// Pins and tabs are matched by URL, ignoring the fragment and a bare
// trailing slash. Keep in sync with shared/view.ts (a test checks parity).
function normalizeUrl(url: string | null | undefined) {
  try {
    const u = new URL(url as string); // (none: it throws, and that's caught)
    const path = u.pathname === '/' ? '' : u.pathname;
    return `${u.protocol}//${u.host}${path}${u.search}`;
  } catch {
    return url ?? '';
  }
}

// An earlier build's lost tabs' window (withTabIds `from`): its key, as of the renumbering that lost them.
const groupKey = (at: number, windowId: number) => `${at}:${windowId}`;

// A space's theme (2026-11-20, Tirth: a theme per space, chosen as it's made, the one it was made from by default):
// a theme's id (built in or imported: ui/space-theme.ts says which are there), or none, the profile's settings.theme.
export const THEME_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const themeIdOk = (v: unknown): v is string => typeof v === 'string' && THEME_ID.test(v);

export {
  DEFAULT_SETTINGS,
  DEFAULT_SPACE,
  STATE_KEYS,
  defaultState,
  normalizeState,
  normalizeShortcuts,
  normalizeThemes,
  normalizeUrl,
  setTabIdMaker,
  newTabId,
  isTabId,
};
