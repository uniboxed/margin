// Margin's tabs (Margin 2, PLAN.md §6 "Margin's tabs"): each tab has an id of Margin's own and a place in the list; a
// tab with no browser tab stays, not open, in its space (keptTabs). Here: what's stored from before, read as storage
// is (state/model.ts normalizeState), and how the sidebar, the view model, the actions, the menus and the palette show
// and take tabs that aren't open. The rules that keep, archive, match and place them (a tab closing, a relaunch, the
// kept tabs' cap) are margin-core's library's, spec'd by tests/fixtures/library/cases (its Rust tests): the states here
// are plain data (tests/ui/plain-state.ts). Pure: the background's side is in tests/kept-tabs.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../extension/state/model.ts';
import * as V from '../extension/shared/view.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { rankPalette } from '../extension/shared/search.ts';
import { PERSONAL, keptTab, plainState, pressTab } from './ui/plain-state.ts';
import type { PlainTab } from './ui/plain-state.ts';
import type { KeptTab, Space, State } from '../types/margin.d.ts';

const NOW = 1_000_000;
const WORK: Space = { id: 'work', name: 'Work', emoji: '💼', color: '#0984e3' };
const tab = (id: number, url: string, extra: Partial<PlainTab> = {}): PlainTab => ({ id, url, title: `t${id}`, lastActive: NOW, ...extra });
// Window 1: a (0), b (1), c (2) in Work, a in front; window 2: d (0) in Personal.
const a = tab(1, 'https://a.test/', { index: 0, active: true, space: 'work' });
const b = tab(2, 'https://b.test/', { index: 1, space: 'work' });
const c = tab(3, 'https://c.test/', { index: 2, space: 'work' });
const d = tab(4, 'https://d.test/', { windowId: 2, index: 0, order: 3, active: true, space: 'personal' });
const windows = { 1: 'work', 2: 'personal' };
// b lost with window 1 (which had three pages): kept, not open, in Work, in its place between a and c.
const KEPT = 't-kb';
const keptB = (extra: Partial<KeptTab> = {}) => keptTab({ id: KEPT, url: 'https://b.test/', title: 't2', spaceId: 'work', order: 1, lastActive: NOW, keptAt: NOW, why: 'window', wasActive: false, from: { key: `${NOW}:1`, at: NOW, size: 3, windowId: 1, index: 1 }, ...extra });
const bKept = (extra: Record<string, unknown> = {}) => plainState({ spaces: [PERSONAL, WORK], tabs: [a, c, d], kept: [keptB()], windows, ...extra });
const keptList = (s: State) => Object.values(s.keptTabs).sort((x, y) => x.order - y.order);

// ---- ids and places -------------------------------------------------------------

test('places: Safari tab-strip movement does not change Margin row order', () => {
  // c dragged to the front of the window (Safari's tab bar): the indexes changed, Margin's places (order) not.
  const s = plainState({ spaces: [PERSONAL, WORK], tabs: [{ ...a, index: 1, order: 0 }, { ...b, index: 2, order: 1 }, { ...c, index: 0, order: 2 }, d], windows });
  const shown = V.sidebar(s, 1, 1).tabs.map((t) => t.id);
  assert.deepEqual(shown, [3, 2, 1], 'Margin places win over Safari indexes');
});

// ---- what's stored from before ------------------------------------------------------

test('migration: open tabs from before Margin\'s ids get one and a place (their index); an earlier build\'s lost tabs become kept tabs in their spaces', () => {
  const raw = {
    spaces: [PERSONAL, WORK],
    tabs: { 7: { id: 7, windowId: 1, index: 3, url: 'https://x.test/', title: 'X', lastActive: 5, active: true } },
    tabSpace: { 7: 'work' },
    lostTabs: { windows: [{ key: '50:9', at: NOW - 1000, size: 2, tabs: [{ url: 'https://l1.test/', spaceId: 'work', lastActive: 40, windowId: 9, index: 0 }, { url: 'https://l2.test/', spaceId: 'personal', lastActive: 41, windowId: 9, index: 1 }] }] },
  };
  const s = M.normalizeState(raw);
  assert.ok(M.isTabId(s.tabs[7].mid));
  assert.equal(s.tabs[7].order, 3);
  assert.equal(s.lostTabs, null, 'moved: never read again');
  assert.deepEqual(keptList(s).map((k) => [k.url, k.spaceId, k.from!.key, k.from!.size]), // lost with a window: its `from`
    [['https://l1.test/', 'work', '50:9', 2], ['https://l2.test/', 'personal', '50:9', 2]]);
  const again = M.normalizeState({ ...raw, tabs: s.tabs, keptTabs: s.keptTabs, lostTabs: null });
  assert.equal(again.tabs[7], s.tabs[7], 'kept as stored');
  assert.deepEqual(again.keptTabs, s.keptTabs);
});

// ---- what pages draw ---------------------------------------------------------------

test('the sidebar: tabs lost with their window are shown, not open, in every window showing their space, by place', () => {
  const kept = [
    keptTab({ id: 't-ka', url: 'https://a.test/', title: 't1', spaceId: 'work', order: 0, lastActive: NOW, keptAt: NOW + 1, wasActive: true }),
    keptTab({ id: 't-kb', url: 'https://b.test/', title: 't2', spaceId: 'work', order: 1, lastActive: NOW, keptAt: NOW + 2 }),
    keptTab({ id: 't-kc', url: 'https://c.test/', title: 't3', spaceId: 'work', order: 2, lastActive: NOW, keptAt: NOW + 3 }),
  ];
  // Window 2, once it shows Work.
  const s = plainState({ spaces: [PERSONAL, WORK], tabs: [d], kept, windows: { 1: 'work', 2: 'work' } });
  assert.deepEqual(V.sidebar(s, 2, 4).tabs.map((t) => [t.id, !!t.kept]), [['t-kc', true], ['t-kb', true], ['t-ka', true]]);
});

test('the sidebar: a space\'s kept tabs among its open ones by place, not open; never a pin\'s tab, included in ⌘⌥↓/↑\'s cycle', () => {
  const s = bKept();
  const kept = Object.values(s.keptTabs)[0];
  const rows = V.sidebar(s, 1, 1).tabs;
  assert.deepEqual(rows.map((t) => t.id), [3, kept.id, 1]);
  assert.equal(rows[1].kept, true);
  assert.equal(rows[1].active, false);
  assert.equal(pressTab(s, 1, 3, 1), kept.id, 'the next visible row even when not open');
  assert.equal(pressTab(s, 1, kept.id, 1), 1);
  assert.equal(V.sidebar(s, 1, 3, { switchingTo: kept.id }).tabs.find((t) => t.id === kept.id)?.active, true);
  const pending = buildViewModel({ state: s, ui: { windowId: 1, tabId: 3, switchingTo: kept.id } }).space.today.find((t) => t.id === kept.id);
  assert.equal(pending?.active, true);
  assert.equal(pending?.notOpen, true);
  const pinned = bKept({ pins: [{ id: 'p', spaceId: 'work', url: 'https://b.test/', title: 'B', pos: 0 }] });
  const view = V.sidebar(pinned, 1, 1);
  assert.deepEqual(view.tabs.map((t) => t.id), [3, 1], 'its pin shows it');
  assert.equal(view.pins[0].tabId, null, 'the pin isn\'t open');
  assert.equal(pressTab(pinned, 1, 1, 1), kept.id, 'a saved pinned page participates too');
  assert.equal(V.sidebar(pinned, 1, 1, { switchingTo: kept.id }).pins[0].active, true);
});

test('the view model: a kept tab\'s row says it isn\'t open (open false, notOpen true), its id Margin\'s; the space counts it', () => {
  const s = bKept();
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } });
  const row = vm.space.today.find((t) => typeof t.id === 'string')!;
  assert.deepEqual([row.open, row.notOpen, row.active, row.asleep, row.loading, row.title], [false, true, false, false, false, 't2']);
  const open = vm.space.today.find((t) => t.id === 3)!;
  assert.deepEqual([open.open, open.notOpen], [true, false]);
  assert.equal(vm.space.tabCount, 3, 'a, c and the one not open');
});

test('actions: a kept tab\'s id is a tab\'s; activating it asks the background to open it in this window', () => {
  const s = bKept();
  const id = Object.keys(s.keptTabs)[0];
  const ctx = contextFromState(s);
  for (const name of ['tab.activate', 'tab.close', 'tab.pin', 'folder.newWithTab']) assert.deepEqual(checkAction(name, id, ctx), { ok: true }, name);
  assert.equal(checkAction('tab.activate', 't-nope', ctx).ok, false);
  assert.deepEqual(checkAction('tab.moveToSpace', { tab: id, space: 'personal' }, ctx), { ok: true });
  assert.deepEqual(requestFor('tab.activate', id, { state: s, ui: { windowId: 1, sidebar: 'open' } }), { kind: 'send', type: 'activateTab', payload: { tabId: id, windowId: 1 } });
  assert.deepEqual(requestFor('tab.activate', 3, { state: s, ui: { windowId: 1, sidebar: 'open' } }), { kind: 'send', type: 'activateTab', payload: { tabId: 3 } }, 'an open one as before');
  assert.deepEqual((requestFor('tab.close', id, { state: s, ui: { windowId: 1 } }) as { payload?: unknown }).payload, { tabId: id }); // a send's
});

test('menus: a kept tab\'s menu is a tab\'s (pin, folders, move to a space, close)', () => {
  const s = bKept();
  const id = Object.keys(s.keptTabs)[0];
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } });
  const items = menuItems({ kind: 'tab', id }, { state: s, space: vm.space });
  assert.deepEqual(items.filter((i) => !i.separator).map((i) => [i.label, i.action]), [['Pin Tab', 'tab.pin'], ['Add to Favorites', 'favorite.add'], ['Add to Split View', 'split.add'], ['New Folder with Tab', 'folder.newWithTab'], ['Rename Tab', 'tab.rename'], ['Copy URL', 'tab.copyUrl'], ['Copy as Markdown', 'tab.markdown'], ['Preview Tab', 'tab.preview'], ['New Easel from Tab', 'tab.easel'], ['Duplicate Tab', 'tab.duplicate'], ['Always Open b.test in This Space', 'linkRules.addHost'], ['Move to 🏠 Personal', 'tab.moveToSpace'], ['Close Tab', 'tab.close']]);
  assert.deepEqual(menuItems({ kind: 'tab', id: 't-gone' }, { state: s, space: vm.space }), []);
});

test('the palette finds a kept tab, and choosing it opens it in this window', () => {
  const s = bKept();
  const id = Object.keys(s.keptTabs)[0];
  // The palette's context: what's left out is off.
  const row = rankPalette(s, 'b.test', { windowId: 1, tabId: 1 } as Parameters<typeof rankPalette>[2]).find((r) => r.id === `tab:${id}`);
  assert.ok(row, 'listed');
  assert.deepEqual(row.action, { type: 'activateTab', tabId: id, windowId: 1 });
});

test('internal anchors never appear as tab rows; Settings is a named real row', () => {
  const anchors = ([[10, ''], [11, '#launcher'], [12, '#settings']] as const).map(([id, hash], i) => tab(id, `safari-web-extension://test/newtab/newtab.html${hash}`, { index: id, order: 4 + i, title: 'New Tab', space: 'work' }));
  const s = plainState({ spaces: [PERSONAL, WORK], tabs: [a, b, c, d, ...anchors], windows });
  const rows = V.sidebar(s, 1).tabs;
  assert.ok(!rows.some((t) => t.id === 10 || t.id === 11));
  assert.equal(rows.find((t) => t.id === 12)?.title, 'Settings');
});
