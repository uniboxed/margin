// The window, Settings search, the command bar and the build's facts read this same list.
// Browser and shortcut choices come from the host. Their labels and ids don't depend on the current library.
import { DEFAULT_BROWSER } from '../platform.ts';
import { APP_ICON, APP_ICONS } from '../app-icons.ts';
import { SEARCH_WITH } from '../../../../extension/shared/search.ts';

export const PAGES = [
  { id: 'appearance', label: 'Appearance', help: 'How this space and the window look.' },
  { id: 'tabs', label: 'Tabs', help: 'What happens to tabs, and what pages do.' },
  { id: 'browsing', label: 'Browsers', help: 'Which browser pages open in, links, search and history.' },
  { id: 'keyboard', label: 'Keyboard', help: 'Click a shortcut, then press the new keys. Delete turns it off.' },
  { id: 'apps', label: 'Apps & Startup', help: 'Starting, quitting, and the Mac apps in Margin’s window.' },
  { id: 'brief', label: 'AI', beta: true, help: 'This part is new and can get things wrong. Choose who answers your questions.' },
] as const;
export type Page = typeof PAGES[number]['id'];
export type Condition = 'manyThemes' | 'ticks' | 'usesTabs' | 'usesWindows' | 'manyProfiles' | 'takesLinks' | 'manyPlaces' | 'aiOn' | 'localBrief';
export type Row = {
  id: string, at: Page, name: string, kind: 'toggle' | 'choice' | 'button' | 'list' | 'shortcut' | 'info',
  group?: string, note?: string, button?: string, comes?: boolean | string | number | null | string[],
  values?: readonly (readonly [string | number, string])[], often?: number, feature?: string, find?: string,
  when?: Condition, otherwise?: string, retired?: boolean, sets?: Record<string, Record<string, unknown>>,
};
export const ROWS: readonly Row[] = [
  { id: 'themeStore', at: 'appearance', name: 'Theme', kind: 'button', button: 'Change Theme…', often: 1,
    find: 'look looks design skin style appearance customize themes' },
  { id: 'spaceColor', at: 'appearance', name: 'Color and picture', kind: 'button', button: 'Space Color…', note: 'Behind this space.',
    find: 'colour background wallpaper gradient photo behind the sidebar image tint accent' },
  { id: 'themeEdit', at: 'appearance', name: 'Colors, letters and tabs', kind: 'button', button: 'Edit Theme…', feature: 'themeChanges', find: 'customize theme options' },
  { id: 'appIcon', at: 'appearance', name: 'App icon', kind: 'choice', comes: APP_ICON, feature: 'appDock', values: APP_ICONS.map((i) => [i.id, i.name] as const),
    find: 'logo dock icon margin sky change different picture' },
  { id: 'sidebarSide', at: 'appearance', group: 'Window', name: 'Sidebar', kind: 'choice', often: 5,
    comes: 'left', values: [['left', 'Left'], ['right', 'Right']], find: 'position side bar move other side vertical horizontal panel tabs on top move tabs to the right' },
  { id: 'pageToolbar', at: 'appearance', group: 'Window', name: 'Show toolbar', kind: 'toggle', feature: 'pageToolbar', comes: false,
    note: 'The address, Back, Forward and Reload above the page. Each theme keeps its own.', find: 'toolbar above pages hide toolbar address bar url web address back forward reload arrow button navigation location show url at the top hide address' },
  { id: 'frameWhenHidden', at: 'appearance', group: 'Window', name: 'Frame around the page', kind: 'toggle', comes: true,
    note: 'When the sidebar is hidden. Turn it off to fill the window.', find: 'border edge padding gap full width whole window website' },
  { id: 'spaceTransition', at: 'appearance', group: 'Motion', name: 'When the theme changes', kind: 'choice', feature: 'spaceTransitions', comes: 'fade',
    values: [['fade', 'Smooth blend'], ['off', 'None'], ['circle', 'Circle'], ['snap', 'Dust'], ['cloth', 'Cloth'], ['shatter', 'Shatter'], ['burn', 'Burn'], ['ripple', 'Ripple'], ['shuffle', 'A different one each time']],
    note: 'Between two spaces with different themes.', when: 'manyThemes', otherwise: 'All your spaces have the same theme, so nothing changes yet.',
    find: 'animation motion effect transition switch switching space spaces slide fade slow animation between spaces snap' },
  { id: 'trackpadTicks', at: 'appearance', group: 'Motion', name: 'Trackpad ticks', kind: 'toggle', comes: true, when: 'ticks',
    otherwise: 'This Mac has no trackpad that ticks.', note: 'A small tick when you change space or pick a color.',
    sets: { on: { swipeFeedback: 'subtle', pickerFeedback: 'auto' }, off: { swipeFeedback: 'off', pickerFeedback: 'off' } },
    find: 'haptic haptics vibration vibrate buzz click sound noise feedback feel swipe vibrating trackpad picker' },
  { id: 'instantHighlights', at: 'appearance', name: 'Instant highlights', kind: 'toggle', comes: false, retired: true, find: 'hover speed' },

  { id: 'archiveAfterHours', at: 'tabs', name: 'Close unused tabs', kind: 'choice', comes: 12, often: 3,
    values: [[12, 'After 12 hours'], [24, 'After 24 hours'], [168, 'After 7 days'], [720, 'After 30 days'], [0, 'Never']],
    note: 'They wait in the Archive. Pinned tabs and favorites always stay.',
    find: 'archive disappear vanish gone lost missing auto automatically old clean delete tidy keep forever where did my tab go close by themselves never close expire' },
  { id: 'nestTabs', at: 'tabs', name: 'Put a new tab under the one it came from', kind: 'toggle', comes: true, feature: 'nestedTabs',
    sets: { on: { nestAppTabs: true, nestWebTabs: true }, off: { nestAppTabs: false, nestWebTabs: false } },
    find: 'nest nested tabs nesting tree group child children indent underneath parent hierarchy' },
  { id: 'autoPeekPins', at: 'tabs', name: 'Preview links from pinned tabs', kind: 'toggle', comes: true,
    note: 'A link to another site opens over the page. The pinned tab stays.', find: 'peek popup pop up overlay card favorites' },
  { id: 'favoritesScope', at: 'tabs', name: 'Same favorites in every space', kind: 'toggle', comes: true,
    note: 'Turn it off for separate favorites in each browser profile.', when: 'manyProfiles', otherwise: 'Your spaces use one browser profile, so they share them already.',
    sets: { on: { favoritesScope: 'global' }, off: { favoritesScope: 'profile' } }, find: 'share bookmarks profile different everywhere' },
  { id: 'autoPip', at: 'tabs', group: 'Pages', name: 'Keep a playing video in a small window', kind: 'toggle', feature: 'pip', comes: true,
    note: 'When you go to another tab.', find: 'picture in picture pip mini player floating corner youtube' },
  { id: 'pullToRefresh', at: 'tabs', group: 'Pages', name: 'Pull down to reload', kind: 'toggle', feature: 'blockGestures', comes: true,
    when: 'usesTabs', otherwise: 'Only for pages in Safari. None of your spaces uses it.', note: 'At the top of a page, in Safari.', find: 'refresh swipe gesture gestures trackpad scroll scrolling' },
  { id: 'neverSleepSites', at: 'tabs', group: 'Pages', name: 'Sites that stay open', kind: 'list', comes: [],
    when: 'usesWindows', otherwise: 'Only for browsers that open each page in its own window.',
    find: 'keep tab sleep sleeping tabs awake never put mail inbox unload suspend discard memory ram reload loaded whitelist allow exception slow performance reloads every time loads again logs me out keep loaded spotify whatsapp slack' },
  { id: 'saveMemory', at: 'tabs', name: 'Use less memory for Margin’s own pages', kind: 'toggle', comes: true, retired: true, feature: 'saveMemory' },
  { id: 'blockGestures', at: 'tabs', name: 'Use Margin’s trackpad gestures', kind: 'toggle', comes: true, retired: true, feature: 'blockGestures' },
  { id: 'swipeNavigation', at: 'tabs', name: 'Swipe with two fingers to go back or forward', kind: 'toggle', comes: true, retired: true, feature: 'blockGestures' },

  { id: 'webBrowser', at: 'browsing', name: 'Open web pages in', kind: 'choice', comes: DEFAULT_BROWSER, feature: 'browserChoice', often: 2,
    find: 'default main browser change switch choose use which browser am i using' },
  { id: 'privateBrowser', at: 'browsing', name: 'Private windows in', kind: 'choice', comes: null, feature: 'privateWindows',
    note: 'Margin keeps nothing of them.', find: 'incognito inprivate secret browsing hidden mode hide browsing from others nobody sees shared computer' },
  { id: 'spaceBrowser', at: 'browsing', name: 'Another browser for one space', kind: 'button', button: 'Choose a Space…', feature: 'browserChoice',
    when: 'manyPlaces', otherwise: 'Add another space and set up a second browser or profile first.',
    find: 'different two google accounts second account work profile other login school own browser separate sign in' },
  { id: 'importBrowser', at: 'browsing', group: 'Import', name: 'Bring things from another browser', kind: 'button', button: 'Import…', feature: 'importing',
    note: 'Spaces, pinned tabs and bookmarks.', find: 'import bookmark bookmarks transfer move copy migrate' },
  { id: 'defaultBrowser', at: 'browsing', group: 'Links', name: 'Open links from other apps in Margin', kind: 'toggle', comes: false, feature: 'defaultBrowser', often: 4,
    note: 'Makes Margin your Mac’s default browser. macOS asks once.', find: 'default browser mail email gmail messages slack external links open wrong app' },
  { id: 'quickWindows', at: 'browsing', group: 'Links', name: 'Small window for links from other apps', kind: 'toggle', comes: true, feature: 'quickWindows',
    when: 'takesLinks', otherwise: 'Turn on “Open links from other apps in Margin” first.', note: 'Look first, keep it if you want to.', find: 'little quick window mini popup popping up' },
  { id: 'linkRulesOpen', at: 'browsing', group: 'Links', name: 'Link rules', kind: 'button', button: 'Link Rules…',
    note: 'Open a site’s links in one space, always.', find: 'route routing always open site link space air traffic control send github in work jira' },
  { id: 'searchWith', at: 'browsing', group: 'Search', name: 'Search with', kind: 'choice', comes: DEFAULT_BROWSER, feature: 'appSearch', often: 6,
    values: [[DEFAULT_BROWSER, 'Same as Safari'], ...SEARCH_WITH.map(e => [e.id, e.name] as const)], find: 'search engine duck duck go default google bing' },
  { id: 'searchSuggestions', at: 'browsing', group: 'Search', name: 'Suggestions while you type', kind: 'toggle', comes: true, feature: 'appSearch',
    find: 'search autocomplete prediction privacy send stop sending what i type command bar typing' },
  { id: 'forgetPalette', at: 'browsing', group: 'Search', name: 'What the command bar learned', kind: 'button', button: 'Clear What It Learned', feature: 'appSearch',
    note: 'The command bar remembers your picks on this computer only. Clearing them keeps your history.',
    find: 'clear forget delete reset learned command bar suggestions suggests wrong results privacy' },
  { id: 'keepHistory', at: 'browsing', group: 'History', name: 'Keep history', kind: 'toggle', comes: true, feature: 'history',
    note: 'For 90 days, on this Mac only.', find: 'remember visited pages track privacy record where i go what does margin know' },
  { id: 'clearHistory', at: 'browsing', group: 'History', name: 'Clear history', kind: 'button', button: 'Clear…', feature: 'history',
    note: 'Margin’s own. Your browsers keep theirs.', find: 'delete erase wipe browsing data visited privacy what i looked at this morning' },
  { id: 'newTabHint', at: 'browsing', name: 'Remind me about Safari’s new tabs', kind: 'toggle', comes: true, retired: true, feature: 'newTabHint' },

  { id: 'openAtSignIn', at: 'apps', name: 'Open Margin when you log in', kind: 'toggle', comes: false, feature: 'openAtSignIn',
    find: 'login open automatically start boot startup launch restart sign in' },
  { id: 'whenQuit', at: 'apps', name: 'When you quit Margin', kind: 'choice', feature: 'appDock', comes: 'ask',
    values: [['ask', 'Ask me'], ['quit', 'Quit its apps too'], ['keep', 'Leave its apps open']],
    sets: { ask: { askBeforeQuit: true }, quit: { askBeforeQuit: false, appsAtQuit: 'quit' }, keep: { askBeforeQuit: false, appsAtQuit: 'keep' } },
    note: 'Its apps are the ones it opened. Apps you opened yourself stay open.', find: 'close exit warn confirmation ask quitting music keeps playing running after closing' },
  { id: 'hideAppsFromDock', at: 'apps', name: 'Hide app icons in the Dock', kind: 'toggle', comes: true, feature: 'appDock',
    note: 'While an app is in Margin’s window. Some, like Music, always show theirs.', find: 'remove too many icons dock' },
  { id: 'smartAsk', at: 'brief', name: 'Ask in Margin', kind: 'toggle', feature: 'ask', comes: true, find: 'ai intelligence chat chatgpt connect provider assistant model usage' },
  // (What the Brief may use, each its own switch: the app reads the same keys, ShellBrief.swift `smartEnabled`.)
  { id: 'briefOpen', at: 'brief', name: 'Daily summary', kind: 'button', button: 'Open Brief…', feature: 'briefAi',
    when: 'aiOn', otherwise: 'Turn on what it may use first.',
    note: 'What you looked at, written on this Mac. Morning updates, apps and Calendar are in it.',
    find: 'brief recap summary summaries morning update calendar activity history today day smart intelligence' },
  { id: 'smartLocal', at: 'brief', group: 'In your Brief', name: 'Local Brief', kind: 'toggle', feature: 'briefAi', comes: true,
    note: 'Sums up the pages you opened in a space, on this Mac.', find: 'ai intelligence brief recap summarize pages' },
  { id: 'smartMorning', at: 'brief', group: 'In your Brief', name: 'Morning updates', kind: 'toggle', feature: 'briefAi', comes: true,
    when: 'localBrief', otherwise: 'Turn on “Local Brief” first.',
    note: 'Lets you choose one space whose Brief is ready in the morning.', find: 'ai brief automatic daily schedule background' },
  { id: 'smartApps', at: 'brief', group: 'In your Brief', name: 'App activity', kind: 'toggle', feature: 'briefAi', comes: true,
    note: 'Lets you list the apps shown in a space, and when. Never what’s in them.', find: 'ai brief apps used tracking privacy record recording watch' },
  { id: 'smartCalendar', at: 'brief', group: 'In your Brief', name: 'Calendar', kind: 'toggle', feature: 'briefAi', comes: true,
    note: 'Lets you show today’s and tomorrow’s events. They stay on this Mac.', find: 'ai brief events meetings schedule privacy' },
];

export const rowById = new Map(ROWS.map(r => [r.id, r]));
export const OFTEN = ROWS.filter(r => r.often).sort((a,b) => a.often! - b.often!);

// The keyboard shortcuts' fields: the setting each records.
export const SHORTCUT_FIELDS = Object.freeze({
  sidebarShortcut: 'Show or hide the sidebar',
  nextTab: 'Next tab',
  prevTab: 'Previous tab',
  nextSpace: 'Next space',
  prevSpace: 'Previous space',
});
// Margin.app's own keys (shared/app-keys.ts: Settings' `appKeys`), under their own heading; each can be turned off.
// The numbered ones: a combination with a digit, its modifiers for 1 to 9.
export const APP_SHORTCUT_FIELDS = Object.freeze({
  focusAddress: 'Edit the address',
  copyUrl: 'Copy the address',
  togglePin: 'Pin or unpin the tab',
  reopenArchived: 'Reopen the last closed tab',
  littleArc: 'Open a Quick Tab', // (the stored key keeps its first name: settings.appKeys.littleArc)
  privateWindow: 'Open a private window',
  toggleToolbar: 'Show or hide the toolbar',
  addSplit: 'Add a split view',
  askIntelligence: 'Ask Smart Intelligence',
  editTheme: 'Edit the theme',
  themeChanges: 'Show the theme’s changes',
  spaceDigits: 'Go to space 1–9',
  itemDigits: 'Go to favorite, pin or tab 1–9',
  paneFocus: 'Go to the pane beside, in a split view',
  paneMove: 'Move the pane, in a split view',
});
export const SHORTCUT_NAMES = Object.freeze({ newTab: 'New tab (the command bar)', ...SHORTCUT_FIELDS, ...APP_SHORTCUT_FIELDS });
