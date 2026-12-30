// The theme view model (app/shared/ui/view-model.ts): today's sidebar's
// sections and order (shared/view.ts sidebar), the fields PLAN.md §3 and §14
// list, and structural sharing: what didn't change is the same object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../extension/shared/view.ts';
import { buildViewModel, updatePalette, paletteItems, abbreviate, letGoWords, VM_VERSION, type FolderRow, type UiState, type ViewModel, type ViewModelInput } from '../app/shared/ui/view-model.ts';
import { smallState, icon, W } from './ui/fixtures.ts';
import { plainState } from './ui/plain-state.ts';
import type { ArchiveEntry, State } from '../types/margin.d.ts';
import { bigState, WINDOW, type MockStored } from './theme/view-model.ts';

const PLATFORM = { browser: 'safari', os: 'mac' };
const build = (state: ViewModelInput['state'], ui: UiState = {}, prev: ViewModel | null = null) => buildViewModel({ state, ui: { windowId: W, ...ui }, platform: PLATFORM }, prev);
const ids = (rows: { id: string | number }[]) => rows.map((r) => r.id);

test('sections and order: the pinned area (folders and loose pins by position), then the tabs newest first', () => {
  const vm = build(smallState());
  assert.equal(vm.version, VM_VERSION);
  assert.equal(vm.ready, true);
  assert.equal(vm.space.id, 'home');
  assert.deepEqual(vm.space.pinned.map((p) => `${p.kind}:${p.id}`), ['folder:f1', 'pin:pd', 'folder:f2']);
  assert.deepEqual(ids(vm.space.folders), ['f1', 'f2']);
  assert.deepEqual(ids(vm.space.pins), ['pd'], 'pins: the ones in no folder');
  const [reading, , projects] = vm.space.pinned as FolderRow[]; // the first and third: folders (just above)
  assert.deepEqual(ids(reading.pins), ['pa', 'pb']);
  assert.deepEqual(ids(reading.shown), ['pa', 'pb'], 'an open folder shows its pins');
  assert.equal(projects.open, false);
  assert.deepEqual(ids(projects.pins), ['pc']);
  assert.deepEqual(ids(projects.shown), ['pc'], 'a closed folder still shows the pin of the tab in front');
  assert.equal(projects.hasShown, true);
  assert.deepEqual(ids(vm.space.today), [15, 14, 12, 16], 'pinned tabs are their pins\' rows; the rest newest first, the other window\'s too (docs/BROWSER-WINDOWS.md §9)');
  assert.equal(vm.space.hasToday, true);
  assert.equal(vm.space.hasPinned, true);
  assert.equal(vm.space.newTab.active, false);
});

test('the same sections as shared/view.ts sidebar, on the 200-tab state too', () => {
  for (const [state, windowId] of [[smallState(), W], [bigState(), WINDOW]] as [MockStored, number][]) {
    for (const tabId of [null, Object.values(state.tabs).find((t) => t.windowId === windowId && !t.active)?.id]) {
      // A page's stored state (no kept tabs here, its settings in part): what sidebar reads of it.
      const view = V.sidebar(state as unknown as State, windowId, tabId);
      const vm = build(state, { windowId, tabId });
      assert.equal(vm.space.id, view.spaceId);
      assert.deepEqual(vm.space.pinned.map((p) => p.id), view.pinned.map((p) => p.id));
      assert.deepEqual(vm.space.today.map((t) => [t.id, t.active]), view.tabs.map((t) => [t.id, !!t.active]));
      assert.deepEqual(vm.space.folders.flatMap((f) => f.pins.map((p) => [p.id, p.tabId, p.active])), view.pinned.filter((p) => p.kind === 'folder').flatMap((f) => f.pins.map((p) => [p.id, p.tabId, p.active])));
    }
  }
});

test('rows: icons from the stored favicons, a letter and color without one, sleeping and playing, titles', () => {
  const state = smallState();
  const vm = build(state);
  // Rows and pins the fixture has.
  const row = (id: number) => vm.space.today.find((t) => t.id === id)!;
  const pin = (id: string) => [...vm.space.pins, ...vm.space.folders.flatMap((f) => f.pins)].find((p) => p.id === id)!;
  assert.equal(row(12).icon, state.favicons['https://mail.example'].data);
  assert.equal(row(12).audible, true);
  assert.equal(row(12).host, 'mail.example');
  assert.equal(row(14).icon, null, 'a site with no stored icon');
  assert.deepEqual([row(14).letter, row(14).color], [V.letterAvatar('nofav.example').letter, V.letterAvatar('nofav.example').color]);
  assert.equal(row(14).letter, 'N');
  assert.match(row(14).color, /^hsl\(\d+ 55% 48%\)$/);
  assert.equal(row(15).title, 'https://shop.example/', 'no title: its address (as Arcadia)');
  assert.deepEqual(Object.keys(row(12)).sort(), ['active', 'asleep', 'audible', 'away', 'behind', 'color', 'hasCustomTitle', 'host', 'icon', 'id', 'isApp', 'kind', 'letter', 'loading', 'muted', 'notOpen', 'open', 'pinned', 'sound', 'title', 'url']);
  assert.deepEqual([pin('pa').open, pin('pa').tabId, pin('pa').asleep, pin('pa').nested], [true, 11, true, true], 'a pin open in a sleeping tab');
  assert.deepEqual([pin('pb').open, pin('pb').tabId, pin('pb').active], [false, null, false], 'a pin not open');
  assert.deepEqual([pin('pc').active, pin('pc').folderId], [true, 'f2']);
  assert.equal(pin('pd').nested, false);
  assert.equal(pin('pd').title, 'Calendar');
  // A browser's icon given as data (Chrome can) counts; an address doesn't reach a theme.
  const withUrls = smallState();
  withUrls.tabs[14] = { ...withUrls.tabs[14], favIconUrl: 'https://nofav.example/icon.png' };
  withUrls.tabs[12] = { ...withUrls.tabs[12], favIconUrl: icon([1, 2, 3]).data };
  const vm2 = build(withUrls);
  assert.equal(vm2.space.today.find((t) => t.id === 14)!.icon, null, 'never a URL: only data: images reach m-icon');
  assert.equal(vm2.space.today.find((t) => t.id === 12)!.icon, withUrls.tabs[12].favIconUrl);
});

test('spaces, the active tab, the window, the archive', () => {
  const vm = build(smallState());
  assert.deepEqual(vm.spaces.map((s) => [s.id, s.abbr, s.active, s.tabCount, s.index, s.number]), [['home', 'HO', true, 6, 0, 1], ['work', 'DW', false, 1, 1, 2], ['side', 'SI', false, 0, 2, 3]], 'number: the place counted from 1 (Pixel\'s "WORLD 2-1")');
  assert.deepEqual([vm.space.name, vm.space.emoji, vm.space.color, vm.space.abbr, vm.space.tabCount, vm.space.number], ['Home', '🏠', '#6c5ce7', 'HO', 6, 1], 'every window\'s, as its list');
  assert.equal(build({ ...smallState(), activeSpaceByWindow: { [W]: 'work' } }).space.number, 2, 'the space in front\'s own place');
  assert.equal(buildViewModel({ state: null, ui: {}, platform: PLATFORM, settings: {} }).space.number, 1, 'before the state: 1, never 0');
  // The window has a tab in front.
  assert.deepEqual([vm.tab!.id, vm.tab!.host, vm.tab!.pinned, vm.tab!.asleep, vm.tab!.newTab], [13, 'docs.example', true, false, false], 'the window\'s active tab');
  assert.deepEqual(vm.window, { id: W, mode: 'inpage', focused: true, sidebar: 'hidden', sidebarOpen: false, peek: false, pinnedOpen: false, pageOutside: false, frameWhenHidden: true, side: 'left', reloadLabel: 'Reload', buttons: false, full: false, closeLabel: 'Close Window', minimizeLabel: 'Minimize', fullLabel: 'Enter Full Screen', isPrivate: false });
  const loading = smallState();
  (loading.tabs as Record<string, any>)[13].status = 'loading';
  assert.equal(build(loading).window.reloadLabel, 'Stop', 'while its page loads, Reload\'s button stops it');
  assert.deepEqual(ids(vm.archive), ['ar1', 'ar2'], 'newest first, as stored');
  assert.equal(vm.archive[1].title, 'https://news.example/b');
  assert.equal(vm.archive[0].icon, smallState().favicons['https://gone.example'].data);
  assert.equal(vm.hasArchive, true);
  assert.deepEqual(vm.platform, PLATFORM);
  assert.equal(vm.palette.open, false);
  assert.deepEqual(vm.palette.rows, []);
  // In a page: its own tab is the one in front, whatever the records say yet.
  const inPage = build(smallState(), { tabId: 14 });
  assert.equal(inPage.tab!.id, 14);
  assert.deepEqual(inPage.space.today.filter((t) => t.active).map((t) => t.id), [14]);
  assert.equal(inPage.space.folders[1].hasShown, false, 'the closed folder\'s tab isn\'t in front now: it shows nothing');
  // The sidebar: the setting, unless the UI says (peek).
  assert.equal(build({ ...smallState(), settings: { sidebarPinnedOpen: true } }).window.sidebar, 'open');
  assert.deepEqual(build(smallState(), { sidebar: 'peek', mode: 'fullscreen' }).window, { id: W, mode: 'fullscreen', focused: true, sidebar: 'peek', sidebarOpen: false, peek: true, pinnedOpen: false, pageOutside: false, frameWhenHidden: true, side: 'left', reloadLabel: 'Reload', buttons: false, full: true, closeLabel: 'Close Window', minimizeLabel: 'Minimize', fullLabel: 'Exit Full Screen', isPrivate: false });
});

test('the address as a path of parts: the site, then the page\'s folders, a long one\'s middle left out', () => {
  const crumbs = (url: string) => {
    const state = structuredClone(smallState());
    const tab = Object.values(state.tabs).find((t) => t.active && t.windowId === W)!;
    tab.url = url;
    return build(state).address.crumbs;
  };
  assert.deepEqual(crumbs('https://lantern.example/culture/film-camera?from=home#top'), [{ id: 0, label: 'lantern.example', last: false }, { id: 1, label: 'culture', last: false }, { id: 2, label: 'film-camera', last: true }]);
  const said = (url: string) => crumbs(url).map((c) => c.label);
  assert.deepEqual(said('https://lantern.example/'), ['lantern.example']);
  assert.deepEqual(said('https://lantern.example/a/b/c/d/e'), ['lantern.example', 'a', '…', 'd', 'e']);
  assert.deepEqual(said('https://lantern.example/caf%C3%A9%20list/100%'), ['lantern.example', 'café list', '100%']);
  assert.deepEqual(said('https://lantern.example/%E2%80%AEgpj.exe'), ['lantern.example', '%E2%80%AEgpj.exe'], 'nothing that turns text round');
  assert.deepEqual(crumbs('about:blank'), [], 'no site, no parts');
});

test('the window\'s buttons: there in Margin\'s own window alone, the third by its mode, or the page alone where Margin always covers the display', () => {
  const kept = { ...smallState(), settings: { sidebarPinnedOpen: true } };
  const look = (ui: UiState) => { const w = build(kept, { windowButtons: true, ...ui }).window; return [w.buttons, w.full, w.fullLabel]; };
  assert.deepEqual(look({ mode: 'windowed', windowLook: true }), [true, false, 'Enter Full Screen']);
  assert.deepEqual(look({ mode: 'fullscreen', windowLook: true }), [true, true, 'Exit Full Screen']);
  assert.deepEqual(look({ mode: 'fullscreen', windowLook: false }), [true, false, 'Enter Full Page']);
  assert.deepEqual(look({ mode: 'fullscreen', windowLook: false, fullPage: true }), [true, true, 'Exit Full Page']);
  assert.deepEqual(look({ mode: 'fullscreen', windowLook: false, smallWindow: true }), [true, false, 'Enter Full Screen'], 'a new one, smaller than the display: made large');
  assert.equal(build(kept).window.buttons, false, 'over a browser\'s page: its own');
  assert.equal(build(kept, { focused: false }).window.focused, false);
  // The page alone: no sidebar beside it and no frame, whatever is kept; out over it from the edge as ever.
  const alone = (ui: UiState = {}) => { const w = build(kept, { windowLook: false, fullPage: true, ...ui }).window; return [w.sidebar, w.pinnedOpen, w.frameWhenHidden]; };
  assert.deepEqual(alone(), ['hidden', false, false]);
  assert.deepEqual(alone({ sidebarDocked: true }), ['hidden', false, false]);
  assert.deepEqual(alone({ sidebar: 'peek' }), ['peek', false, false]);
  assert.deepEqual(alone({ pageOutside: true }), ['open', true, true], 'the sidebar\'s own tile: nothing else is in it to leave');
  assert.deepEqual(alone({ fullPage: false }), ['open', true, true], 'and back');
});

test('palette-only refreshes match a full model, keeping every unrelated branch intact', () => {
  const state = smallState();
  const opened = { windowId: W, palette: { open: true, query: '', newTab: true } };
  let vm = build(state, opened);
  const start = vm;
  for (const query of ['g', 'gi', 'git', 'github', 'docs', 'app://', '']) {
    const ui = { ...opened, palette: { ...opened.palette, query } };
    vm = updatePalette(vm, state, ui, PLATFORM);
    assert.deepEqual(vm.palette, build(state, ui).palette);
    assert.equal(updatePalette(vm, state, ui, PLATFORM), vm, 'identical answers are free of redraws');
    assert.ok(Object.isFrozen(vm) && Object.isFrozen(vm.palette.rows));
    for (const k of Object.keys(start) as (keyof ViewModel)[]) {
      if (k !== 'palette') assert.equal(vm[k], start[k], k);
    }
  }
});

test('the palette: shared/search.ts ranks its rows; ids, the selection, no actions in the model', () => {
  const state = smallState();
  const ui = { windowId: W, palette: { open: true, query: 'docs', selected: 0 } };
  const vm = build(state, ui);
  const items = paletteItems(state, ui, PLATFORM);
  assert.deepEqual(ids(vm.palette.rows), ids(items));
  assert.ok(vm.palette.rows.length > 1);
  assert.equal(vm.palette.rows[0].selected, true);
  assert.equal(vm.palette.selected, items[0].id);
  assert.equal(vm.palette.rows.filter((r) => r.selected).length, 1);
  assert.ok(vm.palette.rows.every((r) => !('action' in r)), 'what a row does stays in Margin');
  assert.equal(vm.palette.rows.find((r) => r.id === 'go')!.title, 'docs', 'the search: what\'s typed, as Arc\'s');
  const last = build(state, { ...ui, palette: { ...ui.palette, selected: 99 } });
  assert.equal(last.palette.rows.at(-1)!.selected, true, 'the selection stays on a row');
  // Opened for a new tab: "+ New Tab" is the row highlighted.
  const fresh = build(state, { windowId: W, palette: { open: true, query: '', newTab: true } });
  assert.equal(fresh.space.newTab.active, true);
  assert.equal(fresh.space.folders[1].pins[0].active, false);
});

test('no state yet (a background that hasn\'t written it): an empty model, not ready', () => {
  for (const state of [null, {}, { spaces: [] }]) {
    const vm = build(state);
    assert.equal(vm.ready, false);
    assert.deepEqual(vm.spaces, []);
    assert.deepEqual(vm.space.today, []);
    assert.equal(vm.tab, null);
  }
  // Keys missing from what was read: filled in.
  const vm = build({ spaces: [{ id: 's', name: 'Solo', emoji: '', color: '#000' }] });
  assert.equal(vm.ready, true);
  assert.equal(vm.space.name, 'Solo');
});

test('space abbreviations', () => {
  assert.equal(abbreviate('Personal'), 'PE');
  assert.equal(abbreviate('Deep Work'), 'DW');
  assert.equal(abbreviate('  side   project  x '), 'SP');
  assert.equal(abbreviate('é'), 'É');
  assert.equal(abbreviate('🎨 Art'), '🎨A');
  assert.equal(abbreviate(''), '');
});

// --- Structural sharing --------------------------------------------------------

const allObjects = (value: unknown, out: object[] = []) => {
  if (value && typeof value === 'object') { out.push(value); for (const v of Object.values(value)) allObjects(v, out); }
  return out;
};

test('immutable: every object and list in the model is frozen', () => {
  const vm = build(smallState(), { palette: { open: true, query: '' } });
  for (const o of allObjects(vm)) assert.ok(Object.isFrozen(o));
});

test('sharing: the same state builds the same model, and a pin is one object wherever it\'s listed', () => {
  const state = smallState();
  const a = build(state);
  assert.equal(build(state, {}, a), a, 'nothing changed: the very same model');
  assert.equal(build(smallState(), {}, a), a, 'an equal state read again: the same model');
  assert.equal(a.space.pinned[1], a.space.pins[0]);
  assert.equal(a.space.pinned[0], a.space.folders[0]);
  assert.equal(a.space.folders[0].shown, a.space.folders[0].pins, 'open: shown is its list');
});

test('a page of search results: its row named by what was searched for (as Arc), a name of its own still first', () => {
  const state = smallState();
  const google = 'https://www.google.com/search?client=safari&rls=en&q=margin+browser&ie=UTF-8&oe=UTF-8';
  state.tabs[14] = { ...state.tabs[14], url: google, title: 'margin browser - Google Search' };
  state.tabs[12] = { ...state.tabs[12], url: google, title: 'margin browser - Google Search', customTitle: 'Research' };
  const row = (id: number) => build(state).space.today.find((t) => t.id === id)!;
  assert.equal(row(14).title, 'margin browser');
  assert.equal(row(14).url, google, 'its address as it is');
  assert.equal(row(12).title, 'Research', 'renamed: its own name');
  // Loading, no title yet: the words at once.
  state.tabs[14] = { ...state.tabs[14], title: '' };
  assert.equal(row(14).title, 'margin browser');
  // Another page: its title.
  state.tabs[14] = { ...state.tabs[14], url: 'https://www.google.com/maps?q=paris', title: 'Google Maps' };
  assert.equal(row(14).title, 'Google Maps');
});

test('the tab list as drawn: each split one row in its newest pane\'s place, so a tab opened after a split is above it (Arc)', () => {
  // Tabs 1–6 (6 the newest); 2 and 3 a split, 4 and 1 another (Tirth's, 2026-12-06: new tabs drawn under his splits).
  const state = plainState({
    tabs: [1, 2, 3, 4, 5, 6].map((id) => ({ id, url: `https://t${id}.com`, title: `t${id}`, index: id, order: id - 1, active: id === 6 })),
    splits: [
      { id: 'sp-a', spaceId: 'personal', axis: 'horizontal', panes: ['t-2', 't-3'], ratios: [0.5, 0.5] },
      { id: 'sp-b', spaceId: 'personal', axis: 'horizontal', panes: ['t-4', 't-1'], ratios: [0.5, 0.5] },
    ],
  });
  const vm = build(state);
  assert.deepEqual(vm.space.rows.map((r) => (r.kind === 'split' ? r.id : r.id)), [6, 5, 'sp-b', 'sp-a']);
  assert.deepEqual(vm.space.today.map((t) => t.id), [6, 5], 'today: the tabs in no split, as before');
  assert.deepEqual(vm.space.splits.map((sp) => sp.id), ['sp-a', 'sp-b'], 'splits: as stored, as before');
  assert.equal(vm.space.rows[2], vm.space.splits[1], 'the same objects as in its lists');
  assert.equal(vm.space.hasRows, true);
});

test('sharing: one tab retitled changes its row and what holds it, nothing else', () => {
  const state = smallState();
  const a = build(state);
  const b = build({ ...state, tabs: { ...state.tabs, 14: { ...state.tabs[14], title: 'Renamed' } } }, {}, a);
  assert.notEqual(b, a);
  assert.notEqual(b.space, a.space);
  assert.notEqual(b.space.today, a.space.today);
  const [r15, r14, r12] = b.space.today;
  assert.equal(r14.title, 'Renamed');
  assert.notEqual(r14, a.space.today[1]);
  assert.equal(r15, a.space.today[0]);
  assert.equal(r12, a.space.today[2]);
  for (const key of ['window', 'spaces', 'tab', 'archive', 'palette', 'settings', 'platform'] as const) assert.equal(b[key], a[key], key);
  for (const key of ['pinned', 'folders', 'pins', 'newTab'] as const) assert.equal(b.space[key], a.space[key], `space.${key}`);
});

test('sharing: a new tab, a folder opened, an icon learned, a space switched, the palette opened', () => {
  const state = smallState();
  const a = build(state);
  // A new tab: its row at the top, every other row the same object.
  const added = build({ ...state, tabs: { ...state.tabs, 30: { id: 30, windowId: W, index: 9, url: 'https://new.example/', title: 'New', favIconUrl: '', active: false, lastActive: 9 } }, tabSpace: { ...state.tabSpace, 30: 'home' } }, {}, a);
  assert.deepEqual(ids(added.space.today), [30, 15, 14, 12, 16]);
  added.space.today.slice(1).forEach((row, i) => assert.equal(row, a.space.today[i]));
  assert.equal(added.space.pinned, a.space.pinned);
  assert.notEqual(added.spaces, a.spaces, 'the space\'s tab count');
  assert.equal(added.spaces[1], a.spaces[1]);
  // A folder opened: that folder, its list; the other folder, the loose pin and the tabs stay.
  const opened = build({ ...state, folders: state.folders.map((f) => (f.id === 'f2' ? { ...f, open: true } : f)) }, {}, a);
  assert.notEqual(opened.space.folders[1], a.space.folders[1]);
  assert.equal(opened.space.folders[1].pins, a.space.folders[1].pins, 'its pins are the same rows');
  assert.equal(opened.space.folders[0], a.space.folders[0]);
  assert.equal(opened.space.pinned[1], a.space.pinned[1]);
  assert.equal(opened.space.today, a.space.today);
  // An icon learned for one site: that row only.
  const learned = build({ ...state, favicons: { ...state.favicons, 'https://nofav.example': icon([5, 5, 5]) } }, {}, a);
  assert.notEqual(learned.space.today[1], a.space.today[1]);
  assert.ok(learned.space.today[1].icon);
  assert.equal(learned.space.today[0], a.space.today[0]);
  assert.equal(learned.space.today[2], a.space.today[2]);
  assert.equal(learned.space.pinned, a.space.pinned);
  // Another space: the two chips that changed, the third the same.
  const switched = build({ ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [W]: 'work' } }, {}, a);
  assert.equal(switched.space.id, 'work');
  assert.notEqual(switched.spaces[0], a.spaces[0]);
  assert.notEqual(switched.spaces[1], a.spaces[1]);
  assert.equal(switched.spaces[2], a.spaces[2]);
  assert.equal(switched.archive, a.archive);
  // Back again: equal to the first model, row for row (rows from a model two steps back aren't kept, but match).
  const back = build(state, {}, switched);
  assert.deepEqual(back, a);
  // The palette: only it changes (not opened for a new tab).
  const palette = build(state, { palette: { open: true, query: 'mail' } }, a);
  assert.notEqual(palette.palette, a.palette);
  assert.equal(palette.space, a.space);
  assert.equal(palette.spaces, a.spaces);
  // Typing more: rows that stay are the same objects.
  const more = build(state, { palette: { open: true, query: 'mail' } }, palette);
  assert.equal(more, palette);
  const p2 = build(state, { palette: { open: true, query: 'mail', selected: 1 } }, palette);
  assert.notEqual(p2.palette.rows[0], palette.palette.rows[0], 'selection left it');
  assert.equal(p2.palette.rows.slice(2).every((r, i) => r === palette.palette.rows[i + 2]), true, 'rows the selection didn\'t touch');
});

test('sharing at 200 tabs: one title changes one row of 200', () => {
  const state = bigState();
  const a = buildViewModel({ state, ui: { windowId: WINDOW } });
  const id = a.space.today[50].id; // an open tab's: a number
  const b = buildViewModel({ state: { ...state, tabs: { ...state.tabs, [id]: { ...state.tabs[id as number], title: 'x' } } }, ui: { windowId: WINDOW } }, a);
  const changed = b.space.today.filter((row, i) => row !== a.space.today[i]);
  assert.deepEqual(changed.map((r) => r.id), [id]);
  assert.equal(b.space.pinned, a.space.pinned);
  assert.equal(b.spaces, a.spaces);
});

test('a space\'s color picked for a background it isn\'t shown with any more: it\'s known by it, its theme drawn in its own', () => {
  const state = smallState();
  const [home, ...others] = state.spaces;
  const at = (more: object, ui: UiState = {}) => { const vm = build({ ...state, spaces: [{ ...home, color: '#ff8800', ...more }, ...others] }, ui); return [vm.space.color, vm.space.chipColor, vm.spaces[0].color]; };
  assert.deepEqual(at({}), ['#ff8800', '#ff8800', '#ff8800']);
  assert.deepEqual(at({ painted: true }), ['', '#ff8800', '#ff8800']);
  const editor = { spaceId: 'home', name: 'Home', emoji: '', color: '#00a3a3', colored: true };
  assert.deepEqual(at({ painted: true }, { editor }), ['#00a3a3', '#00a3a3', '#00a3a3'], 'one pressed in the space editor: seen at once');
});

test('Edit Space keeps its own color among the choices while another color is still drawn ahead', () => {
  const state = smallState();
  const editor = { spaceId: 'home', name: 'Home', emoji: '', color: '#0a7d6c', ownColor: '#0a7d6c' };
  const colors = (color: string) => build(state, { editor: { ...editor, color } }).editor!.colors;
  const own = colors(editor.color);
  assert.deepEqual(own.filter((c) => c.selected).map((c) => c.label), ['Its own color']);
  const other = own.find((c) => !c.selected)!;
  assert.deepEqual(colors(other.color).filter((c) => c.selected).map((c) => c.color), [other.color]);
  assert.deepEqual(colors(other.color).map((c) => c.color), own.map((c) => c.color));
});

test('Margin\'s own words: the menu\'s and the editor\'s labels, a notice\'s and a prompt\'s text and buttons (themes bind them)', () => {
  const state = smallState();
  const vm = build(state, { menu: { kind: 'tab', id: 12, x: 4, y: 5 }, editor: { spaceId: 'home', name: 'Home', emoji: '🏠', color: '#6c5ce7' },
    notice: { id: 'fs', text: 'Margin works in full screen.', actions: [{ id: 'go', label: 'Full screen', primary: true }, { id: 'no', label: 'Not now' }] },
    prompt: { id: 'app', title: 'Install Margin.app', text: 'Margin needs its app on the Mac.', actions: [{ id: 'ok', label: 'Install', primary: true }] } });
  // Each asked for in the UI: there.
  assert.equal(vm.menu!.label, 'Tab');
  assert.deepEqual(vm.editor!.labels, { title: 'Edit space', name: 'Space name', emoji: 'Space icon', addIcon: '+', colors: 'Space color', theme: 'Space theme', profile: 'Profile', save: 'Save', cancel: 'Cancel' });
  assert.deepEqual(vm.notice, { id: 'fs', text: 'Margin works in full screen.', closeLabel: 'Close', hasActions: true, actions: [{ id: 'go', label: 'Full screen', primary: true, danger: false }, { id: 'no', label: 'Not now', primary: false, danger: false }] });
  assert.deepEqual([vm.prompt!.title, vm.prompt!.text, vm.prompt!.actions.map((a) => a.label)], ['Install Margin.app', 'Margin needs its app on the Mac.', ['Install']]);
  const plain = build(state, { notice: { id: 'n', text: 'Hi' } });
  assert.deepEqual(plain.notice, { id: 'n', text: 'Hi', actions: [], hasActions: false, closeLabel: 'Close' });
  assert.equal(plain.prompt, null);
});

test('the bar says "No matches" only for something typed: just opened with nothing to offer, it says nothing', () => {
  const bare = { ...smallState(), tabs: {}, pins: [], favorites: [], archive: [] } as unknown as State;
  const said = (query: string) => build(bare, { palette: { open: true, query, site: null } }).palette;
  assert.deepEqual([said('').rows.length, said('').noMatches, said('  ').noMatches], [0, false, false]);
  assert.equal(said('app://nothing').noMatches, true);
});

test('a search\'s card says the words searched for till its address comes; Quick Tab\'s field nothing', () => {
  const host = (peek: object) => build(smallState(), { peek } as never).preview!.host;
  assert.equal(host({ url: '', title: 'film camera repair', loading: true }), 'film camera repair');
  assert.equal(host({ url: 'https://www.google.com/search?q=film', title: 'film camera repair', loading: false }), 'google.com');
  assert.equal(host({ url: '', title: '', littleArc: true }), '');
});

test('the window\'s frame when hidden, and the new-tab launcher: the space\'s pins as tiles, the latest archived tabs', () => {
  const state = smallState();
  assert.equal(build(state).window.frameWhenHidden, true);
  assert.equal(build({ ...state, settings: { frameWhenHidden: false } }).window.frameWhenHidden, false);
  assert.equal(build({ ...state, settings: { themes: { arcadia: { marginGap: 0 } } } }, { theme: { id: 'arcadia', name: 'Arcadia', settings: {} } }).window.frameWhenHidden, false, 'no room round the page: no frame');
  assert.equal(build(state).launcher, null, 'only in Margin\'s new-tab page');
  const now = Date.now();
  // Entries without an icon field (as the test needs them).
  const many = { ...state, archive: Array.from({ length: 14 }, (_, i) => ({ id: `a${i}`, spaceId: 'home', url: `https://old.example/${i}`, title: `Old ${i}`, closedAt: now - (i + 1) * 3600_000 }) as ArchiveEntry) };
  const vm = buildViewModel({ state: many, ui: { windowId: W, inNewTab: true }, platform: PLATFORM, now });
  // Margin's new-tab page: its launcher.
  assert.deepEqual(ids(vm.launcher!.pins), vm.space.pinned.flatMap((p) => (p.isFolder ? p.pins : [p])).map((p) => p.id), 'every pin, folders\' too, in the order shown');
  assert.equal(vm.launcher!.archive.length, 12);
  assert.deepEqual([vm.launcher!.more, vm.launcher!.moreLabel, vm.launcher!.archive[0].ago], [true, 'Show all 14', '1h ago']);
  const all = buildViewModel({ state: many, ui: { windowId: W, inNewTab: true, launcher: { allArchived: true } }, platform: PLATFORM, now });
  assert.deepEqual([all.launcher!.archive.length, all.launcher!.moreLabel], [14, 'Show fewer']);
  assert.equal(all.archive.at(-1)!.ago, '14h ago');
});

test('Margin\'s own pages show no host: never the extension\'s id, and a letter from the title', () => {
  const state = smallState();
  const t = state.tabs[14];
  for (const url of ['safari-web-extension://4F1E2D3C-AAAA-BBBB-CCCC-123456789ABC/newtab/newtab.html#settings', 'chrome-extension://abcdefghijklmnop/newtab/newtab.html#settings']) {
    state.tabs[14] = { ...t, url, title: 'Settings' };
    const vm = build(state);
    const r = vm.space.today.find((x) => x.id === 14)!; // listed
    assert.equal(r.host, '', url);
    assert.equal(r.letter, 'S', 'the letter comes from the title');
  }
});

test('a tab playing sound: its row marked, and unmarked when it stops', () => {
  // Its record as stored: `audible` while it plays, no field once it stops (the record's rule is margin-core's).
  const tab = (audible?: true) => plainState({ tabs: [{ id: 31, windowId: W, url: 'https://radio.test/', title: 'Radio', ...(audible ? { audible } : {}) }] });
  const row = (state: ViewModelInput['state']) => build(state).space.today.find((r) => r.id === 31);
  assert.equal(row(tab(true))?.audible, true, 'its row marked');
  assert.equal(row(tab())?.audible, false);
});

test('a row\'s speaker says what it does: Mute Tab while it plays, Unmute Tab for a muted one, silent or not; in a split\'s row and the player too', () => {
  const tab = (id: number, extra = {}) => ({ id, windowId: W, url: `https://t${id}.test/`, title: `t${id}`, active: id === 1, ...extra });
  const vm = build(plainState({
    tabs: [tab(1), tab(2, { audible: true }), tab(3, { audible: true, muted: true }), tab(4, { muted: true }), tab(5, { audible: true }), tab(6, { muted: true }), tab(7, { audible: true, pinnedBy: 'p' })],
    pins: [{ id: 'p', spaceId: 'personal', url: 'https://t7.test/', title: 'Pinned', pos: 0 }],
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-5', 't-6'], ratios: [0.5, 0.5] }],
  }), { media: [{ id: 'tab:3', source: 'tab', tabId: 3, title: 'A song', subtitle: '', artwork: null, playing: true, muted: true, canPrev: false, canNext: false, updatedAt: Date.now() + 1000, pausedAt: null }] as UiState['media'] });
  assert.deepEqual(Object.fromEntries(vm.space.today.map((t) => [t.id, t.sound])), { 1: '', 2: 'Mute Tab', 3: 'Unmute Tab', 4: 'Unmute Tab' });
  assert.equal(vm.space.pins[0].sound, 'Mute Tab');
  assert.deepEqual(vm.space.splits[0].panes.map((p) => [p.audible, p.muted, p.sound]), [[true, false, 'Mute Tab'], [false, true, 'Unmute Tab']]);
  assert.deepEqual([vm.media?.tabId, vm.media?.sound], [3, 'Unmute Tab']);
});

test('the pins folded: the one in front stays, at the list\'s edge, and the list is shown for it; none in front, none', () => {
  const state = (front: number) => plainState({
    folders: [{ id: 'f', name: 'F', spaceId: 'personal', open: true, pos: 0 }],
    pins: [{ id: 'p', spaceId: 'personal', url: 'https://t7.test/', title: 'Seven', folderId: 'f', pos: 0 }, { id: 'q', spaceId: 'personal', url: 'https://q.test/', title: 'Q', pos: 1 }],
    tabs: [{ id: 7, windowId: W, url: 'https://t7.test/', title: 'Seven', active: front === 7, pinnedBy: 'p' }, { id: 8, windowId: W, url: 'https://t8.test/', title: 'Eight', active: front === 8 }],
  });
  const folded = (front: number) => { const { space } = build(state(front), { foldedPins: ['personal'] }); return [space.pinsExpanded, space.pinsShown, space.pinnedFlat.map((r) => [r.id, r.depth])]; };
  assert.deepEqual(folded(7), [false, true, [['p', 0]]]);
  assert.deepEqual(folded(8), [false, false, []]);
});

test('a favorite whose page is in the split shown: the split\'s row is the one lit', () => {
  const vm = build(plainState({
    favorites: [{ id: 'fa', url: 'https://t5.test/', title: 'Five', scope: 'global' }],
    tabs: [{ id: 5, windowId: W, url: 'https://t5.test/', title: 'Five', active: true, favoriteId: 'fa' }, { id: 6, windowId: W, url: 'https://t6.test/', title: 'Six' }],
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-5', 't-6'], ratios: [0.5, 0.5] }],
  }));
  assert.deepEqual([vm.space.splits[0].active, vm.favorites.items.map((f) => [f.active, f.open])], [true, [[false, true]]]);
});

test('dedicated Settings shows its controls without start-page sections in every theme', () => {
  const state = smallState();
  const vm = buildViewModel({ state, ui: { windowId: 1, launcherPage: true, settingsPage: true }, platform: {}, settings: {} } as Parameters<typeof buildViewModel>[0]);
  assert.equal(vm.launcher?.settingsPage, true);
  assert.equal(vm.launcher?.canSearch, false);
  assert.equal(vm.launcher?.hasArchive, false);
  assert.equal(vm.launcher?.hasPins, false);
  assert.equal(vm.launcher?.settingsOpen, true);
  assert.ok(vm.settingsForm?.fields.length);
});

// A space switch to a space with another theme (2026-12-10, Tirth): its Settings waits for that theme (`themeComing`,
// ui/runtime.ts), never drawn first in the theme before, nor that theme's card with nothing in it (the ground of the theme
// to come is drawn there meanwhile: ui/runtime.ts groundWhole).
test('Settings in a space switched to waits for that space\'s theme, never drawn in the theme before', () => {
  const settingsOf = (ui: UiState) => buildViewModel({ state: smallState(), ui: { windowId: W, appWindow: true, launcherPage: true, settingsPage: true, settingsNav: true, ...ui },
    platform: PLATFORM, settings: {} } as Parameters<typeof buildViewModel>[0]);
  const waiting = settingsOf({ themeComing: true });
  assert.equal(waiting.launcher, null, 'no card of the theme before');
  assert.equal(waiting.settingsTab, null);
  assert.equal(waiting.settingsForm, null);
  const drawn = settingsOf({});
  assert.equal(drawn.launcher?.settingsPage, true, 'its theme drawn: as ever');
  assert.ok(drawn.settingsTab && drawn.settingsForm?.fields.length);
});

// Margin.app's app items (app/shared/library/library.ts: `target: { kind: 'app', bundleId }`, address app://<bundle id>):
// each row's icon the installed app's, from the app's list (the state's `apps`, ui/host-app.ts), by bundle id.
test('app items: the installed app\'s icon wherever a row or tile shows one; no icon: its name\'s letter; web items as before', () => {
  const notes = icon([250, 200, 40]).data, calc = icon([60, 60, 60]).data, safari = icon([20, 120, 240]).data;
  const state = smallState();
  const app = (bundleId: string, name: string) => ({ url: `app://${bundleId}`, title: name, target: { kind: 'app', bundleId, name } });
  Object.assign(state.tabs, {
    31: { ...state.tabs[14], id: 31, index: 6, ...app('com.apple.Notes', 'Notes'), favIconUrl: '' },
    32: { ...state.tabs[14], id: 32, index: 7, ...app('com.example.Gone', 'Gone App'), favIconUrl: '' },
    33: { ...state.tabs[14], id: 33, index: 8, ...app('com.apple.Maps', 'Maps'), favIconUrl: '' },
    // (No target: the address alone says it's an app item; a bundle id's case as macOS takes it.)
    34: { ...state.tabs[14], id: 34, index: 9, url: 'app://com.apple.notes', title: 'Notes again', favIconUrl: '' },
  });
  Object.assign(state.tabSpace, { 31: 'home', 32: 'home', 33: 'home', 34: 'home' });
  state.pins = [...state.pins, { id: 'pcalc', spaceId: 'home', pos: 3, ...app('com.apple.calculator', 'Calculator') } as any];
  const withApps = { ...state, apps: [
    { bundleId: 'com.apple.Notes', name: 'Notes', icon: notes },
    { bundleId: 'com.apple.calculator', name: 'Calculator', icon: calc },
    { bundleId: 'com.apple.Maps', name: 'Maps', icon: null },
    { bundleId: 'com.apple.Safari', name: 'Safari', icon: safari },
  ] };
  const vm = build(withApps);
  const row = (id: number) => vm.space.today.find((t) => t.id === id)!;
  assert.deepEqual([row(31).icon, row(34).icon], [notes, notes], 'an app tab: the installed app\'s icon (by its target, or its address alone)');
  const pin = vm.space.pins.find((p) => p.id === 'pcalc')!;
  assert.equal(pin.icon, calc, 'an app pin: its app\'s icon');
  assert.deepEqual([row(32).icon, row(32).letter], [null, 'G'], 'an app not installed: its name\'s letter (not its bundle id\'s "C")');
  assert.deepEqual([row(33).icon, row(33).letter], [null, 'M'], 'an installed app with no icon: the letter');
  assert.equal(row(12).icon, state.favicons['https://mail.example'].data, 'a web item: its site\'s icon, as before');
  assert.equal(row(14).icon, null, 'a web item with none: as before');
  const before = build(state).space.today;
  assert.deepEqual([31, 32, 33, 34].map((id) => before.find((t) => t.id === id)).map((t) => [t?.icon, t?.letter]), [[null, 'N'], [null, 'G'], [null, 'M'], [null, 'N']], 'no apps listed (before the first scan): letters');
  // The tab in front, the launcher's tiles, the palette's open-tab rows.
  const front = build({ ...withApps, tabs: { ...withApps.tabs, 13: { ...withApps.tabs[13], active: false }, 31: { ...(withApps.tabs as Record<number, any>)[31], active: true } } });
  assert.equal(front.tab?.icon, notes, 'the tab in front');
  assert.deepEqual([front.tab?.host, row(33).host, row(12).host], ['Notes', 'Maps', 'mail.example'], 'the address pill: an app item\'s name (never its bundle id); a web item\'s site as before');
  assert.equal(buildViewModel({ state: withApps, ui: { windowId: W, inNewTab: true }, platform: PLATFORM }).launcher!.pins.find((p) => p.id === 'pcalc')!.icon, calc, 'the launcher\'s tile');
  const palette = build(withApps, { palette: { open: true, query: 'notes', selected: 0 } });
  const open = palette.palette.rows.filter((r) => r.title === 'Notes' && r.kind !== 'app');
  assert.ok(open.length >= 1 && open.every((r) => r.icon === notes), `the palette's open-tab row (${JSON.stringify(palette.palette.rows.map((r) => [r.kind, r.title, !!r.icon]))})`);
  assert.ok(open.every((r) => r.isApp), 'an app item\'s palette row: drawn as an app\'s icon too');
  // Drawn as an app's icon (bigger, its own shape: the themes' `.app`) only where the app's own icon is shown.
  assert.deepEqual([31, 32, 33, 34, 12].map((id) => row(id).isApp), [true, false, false, true, false], 'apps with their icon; not installed, no icon, a web item: not');
  assert.equal(pin.isApp, true, 'an app pin');
  // A bad icon in the list never reaches a theme.
  const bad = build({ ...withApps, apps: [{ bundleId: 'com.apple.Notes', name: 'Notes', icon: 'https://evil.example/x.png' }] });
  assert.equal(bad.space.today.find((t) => t.id === 31)!.icon, null, 'only data: images, as every row icon');
});

test('the page card\'s loader: the opening item\'s icon (the app\'s, Safari\'s for a web item) from the installed apps, by the bundle id the app names', () => {
  const notes = icon([250, 200, 40]).data, safari = icon([20, 120, 240]).data;
  const state = { ...smallState(), apps: [{ bundleId: 'com.apple.Notes', name: 'Notes', icon: notes }, { bundleId: 'com.apple.Safari', name: 'Safari', icon: safari }, { bundleId: 'com.apple.Maps', name: 'Maps', icon: null }] };
  const loader = (pageOpening: UiState['pageOpening'], s: ViewModelInput['state'] = state) => build(s, { pageOpening }).pageLoader;
  assert.deepEqual(loader({ name: 'Notes', bundleId: 'com.apple.Notes' }), { name: 'Notes', label: 'Opening Notes…', icon: notes }, 'an app: its icon');
  assert.deepEqual(loader({ name: 'Example', bundleId: 'com.apple.Safari' }), { name: 'Example', label: 'Opening Example…', icon: safari }, 'a web item: Safari\'s');
  assert.equal(loader({ name: 'Maps', bundleId: 'com.apple.Maps' })?.icon, null, 'an app with no icon: none');
  assert.equal(loader({ name: 'Gone', bundleId: 'com.example.Gone' })?.icon, null, 'an app not installed: none');
  assert.equal(loader({ name: 'Notes', bundleId: '../x' })?.icon, null, 'not a bundle id: none');
  assert.equal(loader({ name: 'Notes' })?.icon, null, 'no bundle id said: none');
  assert.equal(loader({ name: 'Notes', bundleId: 'com.apple.Notes' }, smallState())?.icon, null, 'no apps listed: none');
  assert.equal(loader(null), null, 'not loading: no loader');
  assert.deepEqual(loader({ name: 'Getting you started', bundleId: 'com.apple.Safari', starting: true }), { name: 'Getting you started', label: 'Getting you started…', icon: safari },
    'Margin\'s start (its default browser first): its own words, the browser\'s icon');
  assert.deepEqual(loader({ name: 'Notes', bundleId: 'com.apple.Notes', elsewhere: true }), { name: 'Notes', label: 'Notes is in another window. Click to show it here.', icon: notes },
    'its item in another Margin window: its card\'s words, the app\'s icon');
  assert.equal(loader({ name: 'Notes', bundleId: 'com.apple.Notes' }, { ...state, apps: [{ bundleId: 'com.apple.Notes', name: 'Notes', icon: 'data:text/html;base64,PHA+' }] })?.icon, null, 'never anything but a data: image');
  // Its app has only minimized windows (Tirth, 2026-12-03): the card says so, with Show it here when its window can be
  // brought back, else that it can't be shown here; the keys an app reads as it starts never asked of it.
  assert.deepEqual(loader({ name: 'Notes', bundleId: 'com.apple.Notes', minimized: true, restorable: true }),
    { name: 'Notes', label: 'Notes is minimized.', icon: notes, minimized: true, restorable: true }, 'minimized, its window can be brought back');
  assert.deepEqual(loader({ name: 'Notes', bundleId: 'com.apple.Notes', minimized: true }),
    { name: 'Notes', label: 'Notes is minimized and can’t be shown here.', icon: notes, minimized: true, restorable: false }, 'minimized, it can\'t be brought back');
  assert.equal(loader({ name: '', minimized: true, restorable: true })?.label, 'This app is minimized.', 'no name said: "This app"');
  assert.equal(loader({ name: 'Notes', restorable: true })?.restorable, undefined, 'restorable alone, not minimized: nothing of it');
  // The keys an app reads as it starts still held (Margin.app's `keysHeld`, margin-core host/keys.rs): to let go of them.
  const held = (pageOpening: UiState['pageOpening'], keysHeld: UiState['keysHeld']) => build(state, { pageOpening, keysHeld }).pageLoader;
  assert.deepEqual(held({ name: 'Music', bundleId: 'com.apple.Notes' }, { keys: ['⌥', '⌘'], app: 'Music' }), { name: 'Music', label: 'Let go of ⌥ ⌘ to open Music', icon: notes }, 'keys held: to let go of them, its icon kept');
  assert.equal(held({ name: 'Notes' }, { keys: ['⇧'], app: null })?.label, 'Let go of ⇧ to open Notes', "the app's name unknown: the item's");
  assert.equal(held({ name: 'Notes' }, { keys: [], app: 'Notes' })?.label, 'Opening Notes…', 'none held: its usual words');
  assert.equal(held({ name: 'Notes' }, null)?.label, 'Opening Notes…');
  assert.equal(held(null, { keys: ['⌘'], app: 'Music' }), null, 'not loading: no loader');
  assert.equal(held({ name: 'Notes', elsewhere: true }, { keys: ['⌘'], app: 'Notes' })?.label, 'Notes is in another window. Click to show it here.', "another window's card: its own words");
  assert.equal(held({ name: 'Notes', minimized: true, restorable: true }, { keys: ['⌘'], app: 'Notes' })?.label, 'Notes is minimized.', "the minimized card: its own words");
  assert.equal(held({ name: 'Getting you started', starting: true }, { keys: ['⌘'], app: 'Safari' })?.label, 'Let go of ⌘ to open Safari', "Margin's start: its browser waits for them too");
  assert.equal(held({ name: 'Getting you started', starting: true }, null)?.label, 'Getting you started…', "...else its own words");
  assert.equal(letGoWords({ keys: ['⌃', '⌥'], app: 'Photos' }, ''), 'Let go of ⌃ ⌥ to open Photos');
  assert.equal(letGoWords({ keys: ['⌘'], app: null }, ''), 'Let go of ⌘ to open it');
});

// A space with its icon removed (M2.10: `emoji` ''; Arc draws it as a dot): `iconless`, on its chip and as the space.
test('view model: a space without an icon is iconless', () => {
  const s = smallState();
  const bare = { ...s, spaces: s.spaces.map((sp, i) => (i === 1 ? { ...sp, emoji: '' } : i === 2 ? { ...sp, emoji: '  ' } : sp)) };
  const model = buildViewModel({ state: bare, ui: { windowId: W } });
  assert.deepEqual(model.spaces.map((c) => c.iconless), model.spaces.map((_, i) => i === 1 || i === 2));
  assert.equal(model.space.iconless, model.spaces.find((c) => c.active)!.iconless);
});

// A space's key for Arc's tooltip (M2.10): Margin.app's ⌃1–9 as Settings has them, a cap each, for its first nine
// spaces; none past nine, with the keys off, or outside Margin.app (a browser's extension has no such keys).
test('view model: each space\'s key as caps, in Margin.app', () => {
  const s = smallState();
  const many = { ...s, spaces: Array.from({ length: 11 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, emoji: '😀', color: '#000000' })) };
  const caps = (state: any, platform: any) => buildViewModel({ state, ui: { windowId: W }, platform }).spaces.map((c) => c.keys.map((k) => k.label).join(' '));
  const app = caps(many, { browser: 'safari', os: 'mac', app: true });
  assert.deepEqual(app.slice(0, 3), ['⌃ 1', '⌃ 2', '⌃ 3']);
  assert.deepEqual(app.slice(8), ['⌃ 9', '', ''], 'the first nine');
  assert.deepEqual(caps(many, { browser: 'safari', os: 'mac' }).every((k) => k === ''), true, 'not Margin.app: none');
  const off = { ...many, settings: { ...many.settings, appKeys: { spaceDigits: '' } } };
  assert.deepEqual(caps(off, { browser: 'safari', os: 'mac', app: true }).every((k) => k === ''), true, 'turned off: none');
  const moved = { ...many, settings: { ...many.settings, appKeys: { spaceDigits: 'Alt+Meta+Digit1' } } };
  assert.equal(caps(moved, { browser: 'safari', os: 'mac', app: true })[1], '⌥ ⌘ 2', 'as Settings has them');
});

// A space's profile for Arc's tooltip (M2.10): named as Margin.app names its profiles (`profileNames`, told by the app);
// a space with none of its own: the one it opens in (`fallback`); unknown, nothing.
test('view model: each space\'s profile named, as Margin.app tells them', () => {
  const s = smallState();
  const state = { ...s, spaces: [{ id: 'a', name: 'A', emoji: '😀', color: '#000000', browser: 'safari', profile: 's-work' }, { id: 'b', name: 'B', emoji: '😀', color: '#000000', browser: 'safari', profile: null }, { id: 'c', name: 'C', emoji: '😀', color: '#000000', browser: 'safari', profile: 's-gone' }] };
  const named = (features: any) => buildViewModel({ state: state as any, ui: { windowId: W }, platform: { browser: 'safari', os: 'mac', app: true, features } }).spaces.map((c) => [c.profile, c.hasProfile]);
  assert.deepEqual(named({ profileNames: { names: { safari: { 's-work': 'Work', 's-default': 'Personal' } }, fallback: { safari: 's-default' } } }), [['Work', true], ['Personal', true], ['', false]]);
  assert.deepEqual(named({}), [['', false], ['', false], ['', false]], 'none told: none');
});


test('the Library\'s archive says what it keeps once it\'s full, and a search that finds nothing offers the history', async () => {
  const { libraryView } = await import('../app/shared/ui/view-model.ts');
  const now = new Date(2026, 10, 25, 12).getTime();
  const row = (i: number) => ({ id: `a${i}`, url: `https://x.example/${i}`, title: `T${i}`, closedAt: now - i, spaceId: 'home', icon: null, letter: 'T', color: '#888', isApp: false, ago: '' }) as never;
  const full = Array.from({ length: 200 }, (_, i) => row(i)), archive = (over: object, list = full) => libraryView({ open: true, section: 'archive', ...over } as never, list, now);
  assert.equal(archive({}).note, 'Margin keeps your last 200 archived tabs.');
  assert.equal(archive({}, full.slice(1)).note, '', 'not full: nothing to say');
  assert.equal(archive({ query: 'T1' }).note, '', 'a search isn\'t the whole list');
  assert.deepEqual([archive({ query: 'nowhere' }).empty?.search, archive({}, []).empty?.search], [true, false]);
});

test('the Library\'s archived tabs as one list (items): each day\'s heading before its rows, as its groups hold them', async () => {
  const { libraryView } = await import('../app/shared/ui/view-model.ts');
  const now = new Date(2026, 11, 6, 18).getTime();
  const row = (id: string, closedAt: number) => ({ id, spaceId: 's1', closedAt, ago: '', title: id, url: `https://${id}.example/`, host: `${id}.example`, icon: null, letter: id[0], color: '', isApp: false });
  const lib = libraryView({ open: true, section: 'archive' } as never, [row('b', now - 26 * 3_600_000), row('a', now - 60_000), row('c', now - 27 * 3_600_000)], now);
  assert.deepEqual(lib.groups.map((g) => [g.label, g.rows.map((r) => r.id)]), [['Today', ['a']], ['Yesterday', ['b', 'c']]]);
  assert.deepEqual(lib.items.map((i) => (i.day ? `# ${i.label}` : i.id)), ['# Today', 'a', '# Yesterday', 'b', 'c'], 'the same order, flat');
  assert.deepEqual(lib.items.map((i) => i.kind), ['day', 'archived', 'day', 'archived', 'archived'], 'their kinds: a windowed list\'s estimates');
  assert.equal(new Set(lib.items.map((i) => i.id)).size, 5, 'every key its own: a heading\'s never an archived tab\'s');
  assert.deepEqual(libraryView({ open: false, section: 'archive' } as never, [row('a', now)], now).items, [], 'nothing while it isn\'t shown');
});

test('the Library\'s one search field: in every section but Spaces, each in its own words, and nothing found said alike', async () => {
  const { libraryView, noResults } = await import('../app/shared/ui/view-model.ts');
  const of = (section: string) => libraryView({ open: true, section } as never, [], Date.now(), undefined as never, true);
  assert.deepEqual(['archive', 'media', 'downloads', 'easels', 'routing', 'boosts', 'spaces'].map((s) => [of(s).search, of(s).searchLabel]),
    [[true, 'Search Archive…'], [true, 'Search Media…'], [true, 'Search Downloads…'], [true, 'Search Easels…'], [true, 'Find or add a site…'], [true, 'Search Boosts…'], [false, '']]);
  assert.equal(libraryView({ open: true, section: 'archive', query: ' nowhere ' } as never, [], Date.now()).empty?.text, noResults('nowhere'));
});

test('days ago go by the calendar: over a week with a changed clock, and early in the morning', async () => {
  const { daysAgo } = await import('../app/shared/ui/view-model.ts');
  const at = (...d: [number, number, number, number, number]) => new Date(...d).getTime();
  assert.equal(daysAgo(at(2026, 11, 28, 23, 59), at(2026, 11, 29, 0, 1)), 1);
  assert.equal(daysAgo(at(2026, 11, 22, 23, 0), at(2026, 11, 29, 1, 0)), 7);
  assert.equal(daysAgo(at(2026, 9, 28, 12, 0), at(2026, 10, 4, 12, 0)), 7, 'the clock put back on the way');
  assert.equal(daysAgo(at(2026, 2, 5, 12, 0), at(2026, 2, 12, 12, 0)), 7, 'and forward');
});

test('the day of an archived tab goes by the calendar, as Yesterday does', async () => {
  const { dayLabel } = await import('../app/shared/ui/view-model.ts');
  const now = new Date(2026, 11, 6, 9).getTime(), at = (day: number, hour: number) => dayLabel(new Date(2026, 11, day, hour).getTime(), now);
  assert.deepEqual([at(6, 0), at(5, 1), at(4, 22), at(3, 8), at(3, 23)], ['Today', 'Yesterday', '2 days ago', '3 days ago', '3 days ago'], 'the evening before yesterday is two days ago, 35 hours on');
});
