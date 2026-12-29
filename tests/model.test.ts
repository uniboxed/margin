// The stored state as pages read it (state/model.ts: defaultState, normalizeState, normalizeUrl, backgroundOf, the
// navigation shortcuts' defaults) and what the sidebar draws from it (shared/view.ts: sidebar, guessWindow,
// revealZone, cycleTab, cycleSpace, pickIconHref, iconFor). The library's rules that make such a state (a tab
// assigned, moved, activated, archived, a space created or deleted, a sync after a restart, …) are margin-core's,
// spec'd by tests/fixtures/library/cases (its Rust tests): the states here are plain data (tests/ui/plain-state.ts).
import { checkIconUrl } from '../app/shared/ui/sanitize.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as model from '../extension/state/model.ts';
import { CAPABILITIES } from '../extension/shared/any-engine-capabilities.ts';
import * as shortcuts from '../extension/shared/shortcuts.ts';
import * as view from '../extension/shared/view.ts';
import { PERSONAL, plainState, pressTab } from './ui/plain-state.ts';
import type { PlainTab } from './ui/plain-state.ts';
import type { Settings, Space, State } from '../types/margin.d.ts';

const M = model;
// A sidebar row read for `behind` (an open tab's; a kept tab's row has none).
type Behind = { behind?: boolean };
// An open tab (window 1 unless given), titled `t<id>`.
const tab = (id: number, url: string, extra: Partial<PlainTab> = {}): PlainTab => ({ id, url, title: `t${id}`, ...extra });
const WORK: Space = { id: 'work', name: 'Work', emoji: '💼', color: '#0984e3' };
const twoSpaces = [PERSONAL, WORK];

test('default state has one Personal space and default settings', () => {
  const s = M.defaultState();
  assert.equal(s.spaces.length, 1);
  assert.equal(s.spaces[0].name, 'Personal');
  assert.deepEqual(s.settings, M.DEFAULT_SETTINGS);
  assert.equal(s.settings.swipeFeedback, 'subtle');
});

test('normalizeState fills missing keys and keeps stored ones', () => {
  const s = M.normalizeState({ settings: { archiveAfterHours: 3 }, pins: [{ id: 'p' }] });
  assert.equal(s.settings.archiveAfterHours, 3);
  assert.equal(s.settings.swipeFeedback, 'subtle');
  for (const swipeFeedback of ['off', 'subtle', 'enhanced'] as const) {
    assert.equal(M.normalizeState({ settings: { swipeFeedback } }).settings.swipeFeedback, swipeFeedback);
  }
  // `paletteShortcut`: gone from Settings too.
  assert.equal((s.settings as Settings & { paletteShortcut?: unknown }).paletteShortcut, undefined, '⌥K is gone: ⌘T opens the palette');
  assert.equal((M.normalizeState({ spaces: [], settings: { paletteShortcut: 'Alt+KeyK' } }).settings as Settings & { paletteShortcut?: unknown }).paletteShortcut, undefined, 'a saved one is dropped');
  assert.equal(s.pins.length, 1);
  assert.equal(s.spaces.length, 1);
  assert.deepEqual(s.tabSpace, {});
});

test('normalizeUrl ignores fragment and bare trailing slash, and matches view.ts', () => {
  const cases = ['https://a.com/', 'https://a.com', 'https://a.com/x#y', 'https://a.com/x?q=1', 'not a url', ''];
  assert.equal(M.normalizeUrl('https://a.com/'), M.normalizeUrl('https://a.com'));
  assert.equal(M.normalizeUrl('https://a.com/x#y'), 'https://a.com/x');
  for (const c of cases) assert.equal(view.normalizeUrl(c), M.normalizeUrl(c), c);
});

test('a space\'s background (M2.9): backgroundOf reads it', () => {
  assert.deepEqual(
    M.backgroundOf({ colors: ['#F7C7D3', 'nope', '#cfe8f7', '#111111', '#222222'], wheel: 'triadic', intensity: 0.373, texture: 'sand', amount: 0.47, appearance: 'dark', extra: 1 }),
    { colors: ['#f7c7d3', '#cfe8f7', '#111111'], wheel: 'analogous', intensity: 0.37, texture: 'sand', amount: 0.45, appearance: 'dark' },
    'colours lowercased, the first three #rrggbb; a value not its own: the default; numbers rounded; unknown keys dropped',
  );
  assert.deepEqual(M.backgroundOf({ colors: ['#ABCDEF'] }), { colors: ['#abcdef'], wheel: 'analogous', intensity: 0.5, texture: 'grain', amount: 0, appearance: 'auto' }, 'a colour alone: the defaults for the rest');
  assert.equal(M.backgroundOf({ colors: [] }), null, 'no colour, no picture: none');
  assert.equal(M.backgroundOf({ colors: [], appearance: 'auto' }), null, 'no colour, no picture, automatic: none');
  assert.deepEqual(M.backgroundOf({ colors: [], appearance: 'dark' }), { colors: [], wheel: 'analogous', intensity: 0.5, texture: 'grain', amount: 0, appearance: 'dark' },
    'a light or dark alone (Edit Theme Color\'s Light or Dark before a colour): kept, the space\'s own appearance');
  assert.equal(M.backgroundOf({ appearance: 'light' })?.appearance, 'light', 'no colours at all');
  assert.equal(M.backgroundOf({ colors: [], appearance: 'Dark' }), null, 'an odd appearance: automatic, none');
  assert.equal(M.backgroundOf({ colors: ['x'] }), null, 'no colour of its own: none');
  assert.equal(M.backgroundOf([{ colors: ['#111111'] }]), null, 'not an object');
  assert.deepEqual(M.backgroundOf({ image: { id: 'a'.repeat(64), focus: [2, -0] } })?.image, { id: 'a'.repeat(64), fit: 'cover', focus: [1, 0] }, 'a picture alone; -0 reads as 0');
  assert.equal(M.backgroundOf({ image: { id: 'A'.repeat(64) } }), null, 'a picture\'s id: lowercase SHA-256 only');
});

// Window 1: mail.com (Personal, in front, a pin's), b.com (Work), c.com (Personal); window 2: d.com (Personal).
const sidebarTabs = [
  tab(1, 'https://mail.com/', { index: 0, order: -1, active: true }),
  tab(2, 'https://b.com', { index: 1, order: -0.5, space: 'work' }),
  tab(3, 'https://c.com', { index: 2, order: 0 }),
  tab(4, 'https://d.com', { windowId: 2, index: 4, order: 1 }),
];
const mailPin = { id: 'p1', spaceId: 'personal', url: 'https://mail.com', title: 'Mail', pos: 0 };

test('view.sidebar: shows the window\'s active space, pins separately, newest tabs first', () => {
  const s = plainState({ spaces: twoSpaces, tabs: sidebarTabs, windows: { 2: 'personal' }, pins: [mailPin] });
  const v = view.sidebar(s, 1);
  assert.equal(v.spaceId, 'personal');
  assert.deepEqual(v.tabs.map((t) => t.id), [4, 3], 'the space\'s tabs in every window of the profile (docs/BROWSER-WINDOWS.md §9)');
  assert.equal(v.tabs[0].active, false, 'another window\'s tab in front there isn\'t chosen here');
  assert.equal(v.pins[0].tabId, 1);
  assert.equal(v.pins[0].active, true);
  assert.deepEqual(view.sidebar(plainState({ spaces: twoSpaces, tabs: sidebarTabs, windows: { 1: 'work', 2: 'personal' }, pins: [mailPin] }), 1).tabs.map((t) => t.id), [2]);
  const twice = plainState({ spaces: twoSpaces, tabs: [...sidebarTabs, tab(7, 'https://mail.com/', { index: 9, order: 2 })], windows: { 2: 'personal' }, pins: [mailPin] });
  assert.equal(view.sidebar(twice, 1).pins[0].tabId, 1, 'a pin binds to the oldest tab with its URL (as openPin), not the newest');
  const more = plainState({ spaces: twoSpaces, tabs: [...sidebarTabs, tab(5, 'https://e.com', { index: 5, order: 2 }), tab(6, 'https://f.com', { index: 4, order: 1 })], windows: { 2: 'personal' }, pins: [mailPin] });
  assert.deepEqual(view.sidebar(more, 1).tabs.map((t) => t.id), [5, 6, 4, 3], 'the browser\'s order reversed: the newest at the top (4, window 2\'s, opened before 5 and 6)');
});

test('view.sidebar: a page shows its own tab\'s space until the state records that it\'s in front, and a tab being switched to from another space shows that one at once', () => {
  const s = plainState({ spaces: twoSpaces, tabs: [tab(1, 'https://a.com', { index: 0, active: true }), tab(2, 'https://b.com', { index: 1, space: 'work' })] });
  assert.equal(view.sidebar(s, 1, 1).spaceId, 'personal');
  // Tab 2 was just brought to the front: its page draws before the background has written it.
  const shown = view.sidebar(s, 1, 2, { justShown: true });
  assert.equal(shown.spaceId, 'work', 'its own space, not the one the page before showed');
  assert.equal(view.sidebar(s, 1, 2).spaceId, 'personal', 'only just after it was shown (a sidebar showing a space of its own choosing keeps it)');
  assert.equal(shown.tabs.find((t) => t.id === 2)?.active, true);
  // Recorded: tab 2 in front, the window following it to Work.
  const recorded = plainState({ spaces: twoSpaces, tabs: [tab(1, 'https://a.com', { index: 0, lastActive: 1 }), tab(2, 'https://b.com', { index: 1, active: true, lastActive: 1, space: 'work' })], windows: { 1: 'work' } });
  assert.equal(view.sidebar(recorded, 1, 2, { justShown: true }).spaceId, 'work');
  // Only the sidebar shows another space (held space keys): the window's.
  assert.equal(view.sidebar({ ...s, activeSpaceByWindow: { 1: 'work' } }, 1, 1).spaceId, 'work');
  // Choosing tab 2 in the palette from tab 1's page: its space at once.
  const going = view.sidebar(s, 1, 1, { switchingTo: 2 });
  assert.equal(going.spaceId, 'work');
  assert.equal(going.tabs.find((t) => t.id === 2)?.active, true);
});

test('view.sidebar: the new-tab page being shown is the "+ New Tab" row, not a tab', () => {
  const s = plainState({
    spaces: twoSpaces,
    tabs: [tab(1, 'https://a.com', { index: 0 }), tab(2, 'chrome://newtab/', { index: 1, active: true }), tab(3, 'safari-web-extension://abc/newtab/newtab.html', { index: 2 })],
  });
  let v = view.sidebar(s, 1, 2);
  assert.equal(v.newTab.active, true);
  assert.deepEqual(v.tabs.map((t) => t.id), [1], 'inactive new-tab anchors are hidden too');
  v = view.sidebar(s, 1, 1);
  assert.equal(v.newTab.active, false, 'a web page shown: the row isn\'t highlighted');
  assert.deepEqual(v.tabs.map((t) => t.id), [1], 'anchors stay hidden when a web page is active');
  v = view.sidebar(s, 1, 1, { newTabPending: true });
  assert.equal(v.newTab.active, true, 'choosing a new tab (⌘T, the row): "+ New Tab" highlighted');
  assert.deepEqual(v.tabs.filter((t) => t.active), [], '…no tab fully');
  assert.deepEqual(v.tabs.filter((t) => (t as Behind).behind).map((t) => t.id), [1], '…the tab still on screen only softly');
  assert.deepEqual(view.sidebar(s, 1, 1).tabs.filter((t) => (t as Behind).behind), [], 'chosen or not, back to normal after');
  assert.equal(view.isNewTabPage('chrome-extension://abc/newtab/newtab.html'), true);
  assert.equal(view.isNewTabPage('safari-web-extension://abc/newtab/newtab.html#launcher'), false, 'Margin\'s start page opened on purpose');
  assert.equal(view.isNewTabPage('https://example.com/newtab/newtab.html'), false);
});

test('view.sidebar: a tab being switched to is highlighted already, the shown one plain (Arc)', () => {
  const tabs = [
    tab(1, 'https://mail.com/', { index: 0 }),
    tab(2, 'https://a.com', { index: 1, active: true }),
    tab(3, 'https://b.com', { index: 2 }),
    tab(4, 'https://other-window.com', { windowId: 2, index: 0, order: 3, active: true }),
  ];
  const pins = [{ id: 'p', url: 'https://mail.com/', title: 'Mail', spaceId: 'personal', pos: 0 }];
  const s = plainState({ spaces: twoSpaces, tabs, windows: { 2: 'personal' }, pins });
  let v = view.sidebar(s, 1, 2, { switchingTo: 3 });
  assert.deepEqual(v.tabs.filter((t) => t.active).map((t) => t.id), [3]);
  assert.deepEqual(v.tabs.filter((t) => (t as Behind).behind), []);
  v = view.sidebar(s, 1, 2, { switchingTo: 1 });
  assert.equal(v.pins[0].active, true, 'a pin\'s tab: the pin');
  assert.deepEqual(v.tabs.filter((t) => t.active), []);
  v = view.sidebar(s, 1, 2, { switchingTo: 3, newTabPending: true });
  assert.equal(v.newTab.active, false, 'chosen in the palette opened for a new tab: the chosen tab wins');
  assert.deepEqual(v.tabs.filter((t) => t.active).map((t) => t.id), [3]);
  v = view.sidebar(s, 1, 2, { switchingTo: 4 });
  assert.deepEqual(v.tabs.filter((t) => t.active).map((t) => t.id), [4], 'the space\'s tab in another window: it\'s coming here (§9)');
  for (const other of [2, 99]) {
    v = view.sidebar(s, 1, 2, { switchingTo: other });
    assert.deepEqual(v.tabs.filter((t) => t.active).map((t) => t.id), [2], `nothing changes for ${other} (shown, gone)`);
    assert.deepEqual(v.tabs.filter((t) => (t as Behind).behind), []);
  }
  // The new-tab page in front of window 1.
  const fromNewTab = plainState({ spaces: twoSpaces, tabs: [...tabs.map((t) => (t.id === 2 ? { ...t, active: false } : t)), tab(5, 'chrome://newtab/', { index: 3, order: 4, active: true })], windows: { 2: 'personal' }, pins });
  v = view.sidebar(fromNewTab, 1, 5, { switchingTo: 3 });
  assert.equal(v.newTab.active, false);
  assert.equal(v.newTab.behind, false, 'from the new-tab page: its row plain');
  assert.equal(view.pinTabId(fromNewTab, 'p', 1), 1);
  assert.equal(view.pinTabId(fromNewTab, 'missing', 1), null);
});

test('view.sidebar: a pin open in two tabs shows the one shown or being switched to; switching to a new-tab page is its row', () => {
  const tabs = [
    tab(9, 'https://mail.com/', { index: 0, order: 0 }),
    tab(3, 'https://a.com', { index: 1, order: 0.5, active: true }),
    tab(5, 'https://mail.com/', { index: 2, order: 1 }),
  ];
  const pins = [{ id: 'p', url: 'https://mail.com/', title: 'Mail', spaceId: 'personal', pos: 0 }];
  const s = plainState({ spaces: twoSpaces, tabs, pins });
  assert.equal(view.sidebar(s, 1, 3).pins[0].tabId, 9, 'the oldest by default');
  let v = view.sidebar(s, 1, 3, { switchingTo: 5 });
  assert.equal(v.pins[0].tabId, 5);
  assert.equal(v.pins[0].active, true, 'the pin highlights whichever of its tabs it goes to');
  assert.equal(view.sidebar(s, 1, 5).pins[0].active, true, 'and once it\'s shown');
  const withNewTab = plainState({ spaces: twoSpaces, tabs: [...tabs, tab(6, 'chrome://newtab/', { index: 3, order: 2 })], pins });
  v = view.sidebar(withNewTab, 1, 3, { switchingTo: 6 });
  assert.equal(v.newTab.active, true);
  assert.ok(!v.tabs.some((t) => t.id === 6), 'not a tab row of its own');
});

test('view.guessWindow: picks the window before the background answers', () => {
  assert.equal(view.guessWindow(M.defaultState(), 'https://a.com/'), null);
  const one = [tab(1, 'https://a.com/', { windowId: 5, index: 1, order: 0 }), tab(2, 'https://b.com/', { windowId: 5, index: 2, order: 1 })];
  assert.equal(view.guessWindow(plainState({ tabs: one }), 'https://zzz.com/'), 5, 'single window');
  const s = plainState({
    tabs: [...one, tab(3, 'https://b.com/', { windowId: 9, index: 3, order: 2, active: true, lastActive: 10 }), tab(4, 'https://c.com/', { windowId: 7, index: 4, order: 3, active: true, lastActive: 20 })],
    windows: { 7: 'personal', 9: 'personal' },
  });
  assert.equal(view.guessWindow(s, 'https://b.com/'), 9, 'URL match, active wins');
  assert.equal(view.guessWindow(s, 'https://nowhere.com/'), 7, 'most recently active window');
});

test('view.sidebar: the tab the sidebar is drawn in is the highlighted one', () => {
  const s = plainState({ tabs: [tab(1, 'https://a.com', { index: 1, order: 0, active: true }), tab(2, 'https://b.com', { index: 2, order: 1 })] });
  // Stale snapshot: background still thinks 1 is active, but we're on 2.
  const active = (v: ReturnType<typeof view.sidebar>) => v.tabs.filter((t) => t.active).map((t) => t.id);
  assert.deepEqual(active(view.sidebar(s, 1, 2)), [2]);
  assert.deepEqual(active(view.sidebar(s, 1)), [1], 'without a current tab, the snapshot decides');
  assert.deepEqual(active(view.sidebar(s, 1, 99)), [1], 'unknown current tab: snapshot decides');
});

test('view.revealZone: wider in a full-screen window, where Safari reveals its own sidebar at the edge', () => {
  const screen = { screenWidth: 1512, screenHeight: 982 };
  assert.equal(view.revealZone({ outerWidth: 1512, outerHeight: 982, ...screen }), 24, 'full screen');
  assert.equal(view.revealZone({ outerWidth: 1512, outerHeight: 949, ...screen }), 10, 'Window → Fill (menu bar visible)');
  assert.equal(view.revealZone({ outerWidth: 1200, outerHeight: 800, ...screen }), 10, 'normal window');
});

test('the tab keys: sidebar order (pins, then tabs), wrapping', () => {
  const pins = [
    { id: 'p', spaceId: 'personal', url: 'https://pin.com', title: 'Pin', pos: 0 },
    { id: 'closed', spaceId: 'personal', url: 'https://closed.com', title: 'Closed pin', pos: 1 },
  ];
  const a = tab(1, 'https://a.com', { index: 1, order: 0 });
  const pinned = tab(2, 'https://pin.com', { index: 2, order: 1 });
  const c = tab(3, 'https://c.com', { index: 3, order: 2 });
  const work = (active: boolean) => tab(4, 'https://work.com', { index: 0, order: -1, active, space: 'work' });
  const s = plainState({ spaces: twoSpaces, tabs: [a, pinned, c, work(false)], pins });
  // Order: pin tab 2, the pin that isn't open, then tabs 3, 1 (newest first; tab 4 is in another space).
  assert.equal(pressTab(s, 1, 2, 1), 'pin:closed', 'a pin that isn\'t open is a stop too');
  assert.equal(pressTab(s, 1, 3, -1), 'pin:closed', 'and on the way back');
  assert.equal(pressTab(s, 1, 3, 1), 1);
  assert.equal(pressTab(s, 1, 1, 1), 2, 'wraps to the top');
  assert.equal(pressTab(s, 1, 2, -1), 1, 'wraps to the bottom');
  // Tab 4 in front while the sidebar shows another space (held space keys).
  const shownElsewhere = plainState({ spaces: twoSpaces, tabs: [a, pinned, c, work(true)], pins });
  assert.equal(pressTab(shownElsewhere, 1, 4, 1), 2, 'from outside the list: first');
  assert.equal(pressTab(shownElsewhere, 1, 4, -1), 1, 'from outside the list: last');
  const lone = plainState({ spaces: twoSpaces, tabs: [pinned, work(false)], pins: [pins[0]] });
  assert.equal(pressTab(lone, 1, 2, 1), null, 'only one tab: stay');
});

test('the tab keys: a split is one row in its newest pane\'s place (its panes are never stops of their own), landing on its pane used last', () => {
  // Tabs 1–4 of window 1 (4 the newest), 2 and 3 a split; `active` in front, each tab's last use as given.
  const split = (active: number, lastActive: Record<number, number>, ids = [1, 2, 3, 4]) => plainState({
    tabs: ids.map((id) => tab(id, `https://t${id}.com`, { index: id, order: id - 1, active: id === active, lastActive: lastActive[id] ?? 0 })),
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-2', 't-3'], ratios: [0.5, 0.5] }],
  });
  const s = split(2, { 2: 20, 3: 20 }); // (2 used last, in front)
  // (The sidebar's rows, newest first: 4, the split (in 3's place, its newest pane), 1.)
  assert.deepEqual(view.sidebar(s, 1, 2).tabs.map((t) => t.id), [4, 3, 2, 1]);
  assert.equal(pressTab(split(4, { 2: 30, 3: 20, 4: 30 }), 1, 4, 1), 2, 'from the row above it: onto its pane used last');
  assert.equal(pressTab(s, 1, 2, 1), 1, 'from a pane: the row after the split, never its other pane');
  assert.equal(pressTab(s, 1, 3, 1), 1, 'from its other pane: the same');
  assert.equal(pressTab(s, 1, 2, -1), 4, 'back from it: the row before it, the tab opened after it');
  assert.equal(pressTab(s, 1, 1, -1), 2, 'onto the split from below: its pane used last');
  assert.equal(pressTab(s, 1, 1, 1), 4, 'from the last row: the first (wrapping)');
  const other = split(4, { 2: 40, 3: 50, 4: 50 });
  assert.equal(pressTab(other, 1, 4, 1), 3, 'its other pane used last: that one');
  // A split of the two newest: first.
  const newest = plainState({
    tabs: [1, 2, 3, 4].map((id) => tab(id, `https://t${id}.com`, { index: id, order: id - 1, active: id === 1 })),
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-3', 't-4'], ratios: [0.5, 0.5] }],
  });
  assert.equal(pressTab(newest, 1, 1, 1), 3, 'from the last row onto the split, first (wrapping): its first pane, neither used');
  assert.equal(pressTab(newest, 1, 4, 1), 2, 'from it: the row after it');
  // Only the split in the space: nowhere else to go.
  const alone = split(2, { 2: 20, 3: 20 }, [2, 3]);
  assert.equal(pressTab(alone, 1, 2, 1), null, 'the split alone: stay');
  // One of its panes also a pin's tab (a pinned tab put in a split): from the split, on past both, never back onto it.
  const pinnedPane = plainState({
    tabs: [1, 2, 3, 4].map((id) => tab(id, `https://t${id}.com`, { index: id, order: id - 1, active: id === 2, lastActive: id === 2 ? 20 : 0 })),
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-2', 't-3'], ratios: [0.5, 0.5] }],
    pins: [{ id: 'p', spaceId: 'personal', url: 'https://t2.com', title: 'Pin', pos: 0 }],
  });
  // (Rows: the pin (tab 2), then 4, the split (2, 3), 1.)
  assert.equal(pressTab(pinnedPane, 1, 2, 1), 1, 'a pinned pane, next: the row after the split');
  assert.equal(pressTab(pinnedPane, 1, 2, -1), 4, 'a pinned pane, previous: the row before the split');
  assert.equal(pressTab(pinnedPane, 1, 3, -1), 4, 'its other pane, previous: the same');
  assert.equal(pressTab(pinnedPane, 1, 1, 1), 2, 'from the last row (wrapping): onto the pin, the split\'s pane');
  assert.equal(pressTab(pinnedPane, 1, 4, -1), 2, 'up from 4: onto the pin, the split\'s pane');
});

test('view.withSplits: each split one row in its newest member\'s place; one with no member in the list first', () => {
  const rows = view.withSplits(['a', 'b', 'c', 'd', 'e'], (t) => t, [{ id: 'x', m: ['d', 'b'] }, { id: 'y', m: ['zz'] }, { id: 'w', m: ['e', 'a'] }], (sp) => sp.m);
  assert.deepEqual(rows.map((r) => (typeof r === 'string' ? r : r.id)), ['y', 'w', 'x', 'c']);
  assert.deepEqual(view.withSplits(['a', 'b'], (t) => t, [], () => []), ['a', 'b']);
});

test('view.cycleSpace: next/previous space per window, wrapping', () => {
  assert.equal(view.cycleSpace(M.defaultState(), 1, 1), null, 'one space');
  const spaces = [PERSONAL, WORK, { id: 'fun', name: 'Fun', emoji: '✨', color: '#00b894' }];
  let s = plainState({ spaces });
  assert.equal(view.cycleSpace(s, 1, 1), 'work');
  assert.equal(view.cycleSpace(s, 1, -1), 'fun', 'wraps');
  s = plainState({ spaces, windows: { 1: 'fun' } });
  assert.equal(view.cycleSpace(s, 1, 1), 'personal', 'wraps');
  assert.equal(view.cycleSpace(s, 2, 1), 'work', 'other window keeps its own space');
});

test('favicons: pick the best icon link, else /favicon.ico', () => {
  const page = 'https://example.com/a/b';
  const L = (rel: string, href: string, extra: { sizes?: string, type?: string } = {}) => ({ rel, href, ...extra });
  assert.equal(view.pickIconHref([], page), 'https://example.com/favicon.ico');
  assert.equal(view.pickIconHref([], 'about:blank'), null, 'non-web page');
  assert.equal(view.pickIconHref([
    L('apple-touch-icon', 'https://example.com/apple.png'),
    L('icon', 'https://example.com/big.png', { sizes: '192x192' }),
    L('icon', 'https://example.com/32.png', { sizes: '32x32' }),
  ], page), 'https://example.com/32.png');
  assert.equal(view.pickIconHref([
    L('icon', 'https://example.com/32.png', { sizes: '32x32' }),
    L('icon', 'https://cdn.example.com/i.svg', { type: 'image/svg+xml' }),
  ], page), 'https://cdn.example.com/i.svg', 'scalable wins');
  assert.equal(view.pickIconHref([L('shortcut icon', 'https://example.com/f.ico')], page), 'https://example.com/f.ico');
  assert.equal(view.pickIconHref([L('apple-touch-icon', 'https://example.com/apple.png')], page), 'https://example.com/apple.png');
  assert.equal(view.pickIconHref([L('icon', 'javascript:alert(1)'), L('stylesheet', 'https://example.com/s.css')], page), 'https://example.com/favicon.ico');
  assert.equal(view.pickIconHref([L('icon', 'data:image/png;base64,AAAA')], page), 'data:image/png;base64,AAAA');
});

test('favicons: browser icon first, else the stored one for that site', () => {
  const s: State = plainState({ favicons: { 'https://a.com': { data: 'data:image/png;base64,AA', href: 'https://a.com/favicon.ico', at: 1 } } });
  assert.equal(view.iconFor(s, { url: 'https://a.com/page', favIconUrl: '' }), 'data:image/png;base64,AA', 'Safari: empty favIconUrl');
  assert.equal(view.iconFor(s, { url: 'https://a.com/page', favIconUrl: 'https://a.com/x.png' }), 'https://a.com/x.png', 'browser icon wins');
  assert.equal(view.iconFor(s, { url: 'https://b.com/', favIconUrl: '' }), '', 'unknown site: letter avatar');
  assert.equal(view.iconFor(s, { url: 'chrome://settings' }), '');
  // Margin's own Settings page (Margin.app's Settings tab): a gear, a data URL a row's icon check takes.
  const gear = view.iconFor(s, { url: 'margin://settings', favIconUrl: '' });
  assert.match(gear, /^data:image\/svg\+xml;base64,/);
  assert.ok(checkIconUrl(gear), 'drawn as a row\'s icon');
  assert.equal(view.iconFor(s, { url: 'margin://settingsx' }), '', 'only that page');
});

test('navigation shortcut defaults match shared/shortcuts.ts; stored values merge with defaults', async () => {
  await import('../extension/shared/shortcuts.ts');
  assert.deepEqual(M.DEFAULT_SETTINGS.shortcuts, shortcuts.NAVIGATION);
  const s = M.normalizeState({ settings: { shortcuts: { nextSpace: 'Alt+Shift+KeyL' } } });
  assert.equal(s.settings.shortcuts.nextSpace, 'Alt+Shift+KeyL');
  assert.equal(s.settings.shortcuts.nextTab, 'Ctrl+Meta+ArrowDown');
  const d = M.defaultState();
  d.settings.shortcuts.nextTab = 'x';
  assert.equal(M.DEFAULT_SETTINGS.shortcuts.nextTab, 'Ctrl+Meta+ArrowDown', 'defaults are not shared/mutated');
});

test('saved default shortcuts follow the build; customized ones stay', () => {
  const P = CAPABILITIES;
  const safari = { shortcuts: { ...P.safari.navigation }, shortcutDefaults: 'safari-2' };
  // Saved by a version before per-browser builds (no marker): all ⌃⌘ defaults, one customized.
  const legacy = { shortcuts: { nextTab: 'Ctrl+Meta+ArrowDown', prevTab: 'Ctrl+Meta+ArrowUp', nextSpace: 'Alt+Shift+KeyL', prevSpace: 'Ctrl+Meta+ArrowLeft' } };
  assert.deepEqual(M.normalizeShortcuts(legacy, safari), {
    nextTab: 'Alt+Meta+ArrowDown', prevTab: 'Alt+Meta+ArrowUp', nextSpace: 'Alt+Shift+KeyL', prevSpace: 'Alt+Meta+ArrowLeft',
  });
  // Saved with Safari's defaults before 2026-11-08 (spaces on ⌃⌘→/←): to ⌥⌘→/← now; a customized one stays.
  const before = { shortcuts: { nextTab: 'Alt+Meta+ArrowDown', prevTab: 'Alt+Meta+ArrowUp', nextSpace: 'Ctrl+Meta+ArrowRight', prevSpace: 'Alt+KeyJ' }, shortcutDefaults: 'safari' };
  assert.deepEqual(M.normalizeShortcuts(before, safari), { nextTab: 'Alt+Meta+ArrowDown', prevTab: 'Alt+Meta+ArrowUp', nextSpace: 'Alt+Meta+ArrowRight', prevSpace: 'Alt+KeyJ' });
  assert.equal(P.safari.navigation.nextSpace, 'Alt+Meta+ArrowRight');
  // Already on Safari's defaults: a deliberate ⌃⌘↓ is kept.
  const chosen = { shortcuts: { ...P.safari.navigation, nextTab: 'Ctrl+Meta+ArrowDown' }, shortcutDefaults: 'safari-2' };
  assert.equal(M.normalizeShortcuts(chosen, safari).nextTab, 'Ctrl+Meta+ArrowDown');
  // Safari's defaults loaded into the Chrome build: back to ⌃⌘.
  const chrome = { shortcuts: { ...P.chrome.navigation }, shortcutDefaults: 'chrome' };
  assert.deepEqual(M.normalizeShortcuts({ shortcuts: { ...P.safari.navigation }, shortcutDefaults: 'safari-2' }, chrome), P.chrome.navigation);
  // normalizeState records which defaults apply now.
  const s = M.normalizeState({ settings: legacy });
  assert.equal(s.settings.shortcutDefaults, 'chrome');
  assert.equal(s.settings.shortcuts.nextSpace, 'Alt+Shift+KeyL');
});
