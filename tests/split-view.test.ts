// Split View (docs/PEEK-SPLIT.md §4), the parts with no window: the UI's actions (split.resize, split.addPane,
// split.remove, the layouts and moves) and a pane's menu; the view model's split; the panes' sizes as a divider moves
// (ui/behaviors/split.ts: each pane's floor, its minimum); ⌃⇧='s pick; the copy's side (background/hosted.ts): a pane
// window keeps a tab, a tab moved in replaces its blank first page. Splits made, shown, changed and closed are
// margin-core's library's (tests/fixtures/library, its Rust tests): the states here are plain data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { appKeyOf, dragRatios, floorsWithin, dropPlace, equalRatios, expandSizes, floorCss, openFloors, STRIP, maskClip, nextSplitPane, nodeDividers, paneEdges, paneToward, topPanes, treeMin, placedIn, PAGE_BAR, SAFARI_TOOLBAR, developerSite, pageBarHeight, SNAP, SNAP_HAPTIC_SPEED } from '../app/shared/ui/behaviors/split.ts';
import { createHostedTabs } from '../extension/background/hosted.ts';
import type { SplitNode } from '../extension/shared/split-tree.ts';
import type { SplitGroup, State } from '../types/margin';
import { plainState, type PlainTab } from './ui/plain-state.ts';

const NOW = 1_000_000;
// ---- the UI ----

// Tab `id` of window 1 in Personal (its Margin id `t-<id>`), at `https://<a…>.example/`, used at NOW + id; 1 in front.
const row = (id: number, extra: Partial<PlainTab> = {}): PlainTab => ({
  id, index: id, order: id - 1, url: `https://${'abcdefgh'[id - 1]}.example/`, title: `t${id}`, active: id === 1, lastActive: NOW + id, ...extra,
});
// Tabs 1, 2, 3 in Personal (window 1's space), the split `sp` of 1 and 2 side by side.
function splitState(split: Partial<SplitGroup> = {}, extra: PlainTab[] = []): State {
  return plainState({
    windows: { 1: 'personal' },
    tabs: [row(1), row(2), row(3), ...extra],
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-1', 't-2'], ratios: [0.5, 0.5], ...split }],
  });
}

test('split view, UI: split.resize, split.addPane, split.remove are checked and sent', () => {
  const s = splitState();
  const ctx = contextFromState(s);
  // The split's own actions and a pane's Break Out.
  for (const name of ['split.open', 'split.swap', 'split.toggleAxis']) assert.equal(checkAction(name, 'sp', ctx).ok, true, name);
  assert.equal(checkAction('split.breakOut', 1, ctx).ok, true);
  assert.equal(checkAction('split.separate', 1, ctx).ok, true);
  assert.equal(checkAction('split.separate', 'sp', ctx).ok, false, 'a pane named, not the split');
  // (The whole split separated, that pane shown: breakOutSplit's own message, `all`.)
  assert.deepEqual(requestFor('split.separate', 2, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'breakOutSplit', payload: { tabId: 2, all: true, windowId: 1 } });
  assert.deepEqual(requestFor('split.swap', 'sp', { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'swapSplit', payload: { splitId: 'sp', windowId: 1 } });
  // (A node's ratios by its path from the root, docs/FLEX-SPLIT.md step 3: [] the root.)
  assert.equal(checkAction('split.resize', { split: 'sp', ratios: [0.3, 0.7], path: [] }, ctx).ok, true);
  assert.equal(checkAction('split.resize', { split: 'sp', ratios: [0.3, 0.7], path: [1, 0] }, ctx).ok, true);
  assert.equal(checkAction('split.resize', { split: 'sp', ratios: [0.3, 0.7] }, ctx).ok, false, 'its path named');
  for (const bad of [[0.3], [0, 1], Array(17).fill(1 / 17), ['a', 'b'], [2, 1]]) assert.equal(checkAction('split.resize', { split: 'sp', ratios: bad, path: [] }, ctx).ok, false, JSON.stringify(bad));
  assert.equal(checkAction('split.resize', { split: 'sp', ratios: [0.2, 0.2, 0.2, 0.2, 0.2], path: [] }, ctx).ok, true, 'five: up to 16 now');
  for (const path of [[-1], [0.5], ['0'], null]) assert.equal(checkAction('split.resize', { split: 'sp', ratios: [0.5, 0.5], path }, ctx).ok, false, JSON.stringify(path));
  assert.equal(checkAction('split.resize', { split: 'nope', ratios: [0.5, 0.5], path: [] }, ctx).ok, false);
  assert.deepEqual(requestFor('split.resize', { split: 'sp', ratios: [0.3, 0.7], path: [] }, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'resizeSplit', payload: { splitId: 'sp', ratios: [0.3, 0.7], windowId: 1 } });
  assert.deepEqual(requestFor('split.resize', { split: 'sp', ratios: [0.3, 0.7], path: [1] }, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'resizeSplit', payload: { splitId: 'sp', ratios: [0.3, 0.7], path: [1], windowId: 1 } });
  assert.deepEqual(requestFor('split.addPane', 3, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'addToSplit', payload: { tabId: 3, windowId: 1 } });
  // A part's × (split.closePane, split.remove the same): the page out of the split, its tab stays. In a split that isn't
  // the one in front nothing is shown for it.
  for (const name of ['split.remove', 'split.closePane'] as const) {
    const sent = (tabId?: number | string | null) => requestFor(name, 2, { state: s, ui: { windowId: 1, ...(tabId === undefined ? {} : { tabId }) } });
    for (const front of [undefined, 1, 2, 't-1']) assert.deepEqual(sent(front), { kind: 'send', type: 'removeFromSplit', payload: { tabId: 2, windowId: 1 } }, `${name} ${front}`);
    for (const front of [3, 't-3', null]) assert.deepEqual(sent(front), { kind: 'send', type: 'removeFromSplit', payload: { tabId: 2, windowId: 1, behind: true } }, `${name} ${front}`);
  }
});

test('split view, UI: a pane\'s menu has Separate, Swap, Stacked, and Separate All from three panes; another row Add to Split View', () => {
  const s = splitState();
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } });
  const pane = menuItems({ kind: 'tab', id: 2 }, { state: s, space: vm.space }).map((i) => [i.label, i.action]);
  for (const want of [['Separate from Split View', 'split.breakOut'], ['Swap Panes', 'split.swap'], ['Stacked', 'split.toggleAxis']]) {
    assert.ok(pane.some(([l, a]) => l === want[0] && a === want[1]), `${want[0]}: ${JSON.stringify(pane)}`);
  }
  for (const none of ['split.add', 'split.separate']) assert.equal(pane.some(([, a]) => a === none), false, `${none}: two panes, one way apart`);
  const three = splitState({ panes: ['t-1', 't-2', 't-3'], ratios: [0.4, 0.3, 0.3] });
  assert.ok(menuItems({ kind: 'tab', id: 2 }, { state: three, space: buildViewModel({ state: three, ui: { windowId: 1, tabId: 1 } }).space })
    .some((i) => i.label === 'Separate All Tabs' && i.action === 'split.separate' && i.arg === 2));
  const other = menuItems({ kind: 'tab', id: 3 }, { state: s, space: vm.space }).map((i) => [i.label, i.action]);
  assert.ok(other.some(([l, a]) => l === 'Add to Split View' && a === 'split.add'));
  const stacked = splitState({ axis: 'vertical' });
  assert.ok(menuItems({ kind: 'tab', id: 2 }, { state: stacked, space: vm.space }).some((i) => i.label === 'Side by Side'));
});

test('split view, UI: from three panes a pane\'s menu moves that pane, only the ways there is one beside it; each line its own icon, the layout in use marked', () => {
  const menu = (id: number, split: Partial<SplitGroup> & { tree?: SplitNode }, kind: 'tab' | 'pane' = 'pane') => {
    const s = splitState(split, [row(4)]);
    return menuItems({ kind, id }, { state: s, space: buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } }).space }).filter((i) => String(i.action).startsWith('split.'));
  };
  const moves = (list: ReturnType<typeof menu>) => list.filter((i) => i.action === 'split.swapPanes').map((i) => [i.label, i.arg.a, i.arg.b]);
  const marked = (list: ReturnType<typeof menu>) => list.filter((i) => i.keys === '✓').map((i) => i.label);
  const three = { panes: ['t-1', 't-2', 't-3'], ratios: [0.3333, 0.3333, 0.3333] };
  assert.deepEqual(moves(menu(3, three)), [['Move Left', 2, 1]], 'the last pane\'s own menu: never the first two');
  assert.deepEqual(moves(menu(2, three, 'tab')), [['Move Left', 1, 0], ['Move Right', 1, 2]]);
  assert.deepEqual(moves(menu(1, { ...three, axis: 'vertical' })), [['Move Down', 0, 1]]);
  assert.equal(menu(3, three).some((i) => i.action === 'split.swap'), false);
  // (As they lie: the main pane beside two stacked ones, two rows of two.)
  const beside = (first: string, rest: string[]): SplitNode => ({ axis: 'horizontal', kids: [first, { axis: 'vertical', kids: rest, ratios: [0.5, 0.5] }], ratios: [0.6, 0.4] });
  const main = { ...three, tree: beside('t-1', ['t-2', 't-3']) };
  assert.deepEqual(moves(menu(3, main)), [['Move Left', 2, 0], ['Move Up', 2, 1]]);
  const line = (...kids: string[]): SplitNode => ({ axis: 'horizontal', kids, ratios: [0.5, 0.5] });
  const grid = { axis: 'vertical' as const, panes: ['t-1', 't-2', 't-3', 't-4'], ratios: [0.25, 0.25, 0.25, 0.25], tree: { axis: 'vertical', kids: [line('t-1', 't-2'), line('t-3', 't-4')], ratios: [0.7, 0.3] } as SplitNode };
  assert.deepEqual(moves(menu(4, grid)), [['Move Left', 3, 2], ['Move Up', 3, 1]]);
  for (const list of [menu(2, three), menu(3, main), menu(4, grid)]) {
    const icons = list.map((i) => i.icon ?? i.action);
    assert.equal(new Set(icons).size, icons.length, icons.join());
  }
  assert.deepEqual(marked(menu(1, three)), ['Arrange in Columns']);
  assert.deepEqual(marked(menu(1, { ...three, axis: 'vertical' })), ['Arrange in Rows']);
  assert.deepEqual(marked(menu(1, grid)), ['Arrange in a Grid']);
  assert.deepEqual(marked(menu(1, main)), ['Make This the Main Pane']);
  assert.deepEqual(marked(menu(2, main)), [], 'another pane is the main one');
  assert.deepEqual(marked(menu(1, splitOfTwo)), []);
  // (None of the four: nothing said.)
  assert.deepEqual(marked(menu(1, { ...grid, tree: { axis: 'vertical', kids: ['t-1', { axis: 'horizontal', kids: ['t-2', 't-3', 't-4'], ratios: [0.3, 0.3, 0.4] }], ratios: [0.5, 0.5] } })), []);
});
const splitOfTwo: Partial<SplitGroup> = {};

test('split view, UI: from three panes in one row or column the menu says once which way they lie; a bar too narrow for it has Site Controls in the pane\'s menu', () => {
  const menu = (split: Partial<SplitGroup> & { tree?: SplitNode }, target = {}) => {
    const s = splitState(split, [row(4)]);
    return menuItems({ kind: 'pane', id: 1, ...target }, { state: s, space: buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } }).space });
  };
  const words = (list: ReturnType<typeof menu>) => list.map((i) => i.label);
  const three = { panes: ['t-1', 't-2', 't-3'], ratios: [0.3333, 0.3333, 0.3333] };
  for (const axis of ['horizontal', 'vertical'] as const) {
    const said = words(menu({ ...three, axis }));
    assert.equal(said.some((l) => l === 'Stacked' || l === 'Side by Side'), false, said.join());
    assert.ok(said.includes('Arrange in Columns') && said.includes('Arrange in Rows'));
  }
  const main = { ...three, tree: { axis: 'horizontal', kids: ['t-1', { axis: 'vertical', kids: ['t-2', 't-3'], ratios: [0.5, 0.5] }], ratios: [0.6, 0.4] } as SplitNode };
  assert.ok(words(menu(main)).includes('Stacked'), 'any other way they lie: turned as it is');
  assert.ok(words(menu({})).includes('Stacked'), 'two panes');
  assert.equal(words(menu({})).includes('Site Controls'), false);
  const narrow = menu({}, { controls: true });
  assert.deepEqual([narrow[0].label, narrow[0].action, narrow[0].arg], ['Site Controls', 'site.controls', 1]);
});

test('split view, UI: the least size of a pane is its floor, or its share of a page area without room for them all', () => {
  assert.equal(floorCss([220, 220], 0, 12), 'min(220px, (100% - 12px) * 0.5)');
  assert.equal(floorCss([440, 220, 220], 0, 24), 'min(440px, (100% - 24px) * 0.5)', 'one with two in it: two shares');
  assert.equal(floorCss([0, 220], 0, 12), '0px');
  // (Never more than there is: each rounded down.)
  const shares = [220, 220, 300].map((_, i, all) => Number(/\* ([\d.]+)\)$/.exec(floorCss(all, i, 0))![1]));
  assert.ok(shares.reduce((a, b) => a + b, 0) <= 1, shares.join());
});

test('split view, UI: layouts and moves (docs/FLEX-SPLIT.md step 4): a split of three\'s menu arranges it; swapPanes and arrange are checked and sent', () => {
  const two = splitState();
  const vm2 = buildViewModel({ state: two, ui: { windowId: 1, tabId: 1 } });
  assert.equal(menuItems({ kind: 'tab', id: 2 }, { state: two, space: vm2.space }).some((i) => i.action === 'split.arrange'), false, 'two panes: no layouts');
  const s = splitState({ panes: ['t-1', 't-2', 't-3'], ratios: [0.3333, 0.3333, 0.3333] });
  const vm =buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } });
  const items = menuItems({ kind: 'tab', id: 2 }, { state: s, space: vm.space }).filter((i) => i.action === 'split.arrange').map((i) => [i.label, i.arg]);
  assert.deepEqual(items, [
    ['Arrange in Columns', { split: 'sp', preset: 'columns', main: null }],
    ['Arrange in Rows', { split: 'sp', preset: 'rows', main: null }],
    ['Arrange in a Grid', { split: 'sp', preset: 'grid', main: null }],
    ['Make This the Main Pane', { split: 'sp', preset: 'main', main: 2 }],
  ]);
  const ctx = contextFromState(s);
  for (const [, arg] of items) assert.equal(checkAction('split.arrange', arg, ctx).ok, true, JSON.stringify(arg));
  assert.equal(checkAction('split.arrange', { split: 'sp', preset: 'diagonal', main: null }, ctx).ok, false);
  const mid = s.tabs[2].mid;
  assert.deepEqual(requestFor('split.arrange', { split: 'sp', preset: 'main', main: 2 }, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'arrangeSplit', payload: { splitId: 'sp', preset: 'main', main: mid, windowId: 1 } });
  assert.deepEqual(requestFor('split.arrange', { split: 'sp', preset: 'grid', main: null }, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'arrangeSplit', payload: { splitId: 'sp', preset: 'grid', windowId: 1 } });
  assert.equal(checkAction('split.swapPanes', { split: 'sp', a: 0, b: 2 }, ctx).ok, true);
  for (const bad of [{ split: 'sp', a: -1, b: 0 }, { split: 'sp', a: 0, b: 16 }, { split: 'sp', a: 0.5, b: 1 }, { split: 'nope', a: 0, b: 1 }]) assert.equal(checkAction('split.swapPanes', bad, ctx).ok, false, JSON.stringify(bad));
  assert.deepEqual(requestFor('split.swapPanes', { split: 'sp', a: 0, b: 2 }, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'swapSplit', payload: { splitId: 'sp', a: 0, b: 2, windowId: 1 } });
});

test('split view, UI: the view model\'s split: its tabs one capsule row, out of Today; stacked, its dividers; room for more', () => {
  // Four of five tabs in a split, stacked, 2 over 1 over 3 over 4 (as Margin's tab ids); tab 1 in front.
  const s = plainState({
    windows: { 1: 'personal' },
    tabs: [[1, 'https://docs.example/', 'Docs'], [2, 'https://github.com/', 'GitHub'], [3, 'https://linear.app/', 'Linear'], [4, 'https://figma.com/', 'Figma'], [5, 'https://extra.example/', 'Extra']]
      .map(([id, url, title]) => ({ id: id as number, index: (id as number) - 1, url: url as string, title: title as string, active: id === 1, lastActive: 100 + (id as number) })),
    splits: [{ id: 'sp-1', spaceId: 'personal', axis: 'vertical', panes: ['t-2', 't-1', 't-3', 't-4'], ratios: [0.4, 0.2, 0.2, 0.2] }],
  });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } });
  assert.equal(vm.space.hasSplits, true);
  assert.equal(vm.space.splits.length, 1);
  assert.equal(vm.space.splits[0].panes.length, 4);
  assert.equal(vm.space.splits[0].active, true);
  assert.deepEqual(vm.space.today.map((t) => t.id), [5], 'its tabs out of Today\'s list');
  assert.ok(vm.split, 'the split in front');
  assert.equal(vm.split.isVertical, true);
  assert.equal(vm.split.dividers.length, 3);
  assert.equal(vm.split.canAddPane, true, 'four of MAX_SPLIT_PANES (16): room for more');
  assert.equal(menuItems({ kind: 'tab', id: 1 }, { state: s, space: vm.space }).some((i) => i.action === 'split.breakOut'), true);
});

test('split view, UI: the pane beside a pane toward a side, by their boxes (a key\'s, docs/FLEX-SPLIT.md step 4)', () => {
  // a | b over c: from a, right is b (the nearer of the two overlapping it the most: both at 404, b first); from c, up
  // is b, left is a; from b, down is c; none past the edges.
  const boxes = [{ left: 0, top: 0, width: 400, height: 808 }, { left: 408, top: 0, width: 400, height: 400 }, { left: 408, top: 408, width: 400, height: 400 }];
  assert.equal(paneToward(boxes, 0, 'right'), 1);
  assert.equal(paneToward(boxes, 2, 'top'), 1);
  assert.equal(paneToward(boxes, 2, 'left'), 0);
  assert.equal(paneToward(boxes, 1, 'bottom'), 2);
  assert.equal(paneToward(boxes, 0, 'left'), -1);
  assert.equal(paneToward(boxes, 1, 'top'), -1);
  assert.equal(paneToward(boxes, 5, 'top'), -1);
  // (The one overlapping most when two are as near: a's right half lower than b's.)
  const tall = [{ left: 0, top: 300, width: 400, height: 508 }, ...boxes.slice(1)];
  assert.equal(paneToward(tall, 0, 'right'), 2);
});

test('split view, UI: a divider moves the two panes beside it, each stopping at its floor (220), snapping even within 14', () => {
  // Each kid's floor as given (a pane's least: Margin's core's, the state's `splitLimits`, ui/picks.ts; 220), whatever
  // the pane's window needs: a window wider than its pane is shown cut (docs/PEEK-SPLIT.md §4b).
  assert.equal(appKeyOf('app://com.apple.Notes'), 'com.apple.Notes');
  assert.equal(appKeyOf('https://a.example/x'), 'web');
  const r = dragRatios([600, 600], [220, 220], 0, -100);
  assert.deepEqual(r.map((v) => Math.round(v * 1200)), [500, 700]);
  assert.deepEqual(dragRatios([600, 600], [500, 220], 0, -400).map((v) => Math.round(v * 1200)), [500, 700], 'stops at the left one\'s floor');
  assert.deepEqual(dragRatios([600, 600], [220, 450], 0, 400).map((v) => Math.round(v * 1200)), [750, 450], 'stops at the right one\'s');
  assert.deepEqual(dragRatios([400, 400, 400], [220, 220, 220], 1, 100).map((v) => Math.round(v * 1200)), [400, 500, 300], 'only the two beside it');
  assert.deepEqual(dragRatios([800, 400], [800, 220], 0, -400, SNAP).map((v) => Math.round(v * 1200)), [800, 400], 'a floor past the middle holds too (it slid to it, over its own window)');
  assert.deepEqual(dragRatios([600, 600], [900, 700], 0, -400).map((v) => Math.round(v * 1200)), [600, 600], 'no room for both: neither past the middle');
  // The snap (14 pt): within it of an even split of the two beside the divider, even; past it, where the pointer is.
  assert.equal(SNAP, 14);
  assert.equal(SNAP_HAPTIC_SPEED, 120);
  assert.deepEqual(dragRatios([500, 700], [220, 220], 0, 90, SNAP).map((v) => Math.round(v * 1200)), [600, 600], '590 is within 14 of 600: even');
  assert.deepEqual(dragRatios([500, 700], [220, 220], 0, 86, SNAP).map((v) => Math.round(v * 1200)), [600, 600], '586: exactly 14 off, even');
  assert.deepEqual(dragRatios([500, 700], [220, 220], 0, 85, SNAP).map((v) => Math.round(v * 1200)), [585, 615], '585: 15 off, not snapped');
  assert.deepEqual(dragRatios([400, 400, 400], [220, 220, 220], 1, 5, SNAP).map((v) => Math.round(v * 1200)), [400, 400, 400], 'even of the two beside it, the others as they are');
  assert.deepEqual(dragRatios([500, 700], [220, 220], 0, 90).map((v) => Math.round(v * 1200)), [590, 610], 'no snap asked (keys, Home/End): where it moved');
  assert.deepEqual(equalRatios(3).map((v) => Math.round(v * 300)), [100, 100, 100]);
});

test('split view, UI: the panes\' own floors, as many as fit: what\'s missing off the last one, never all given up', () => {
  const least = { width: 220, height: 220 }, room = { width: 1442, height: 1025 };
  const flat = (...kids: string[]) => ({ axis: 'horizontal' as const, kids, ratios: kids.map(() => 1 / kids.length) });
  const at = (tree: Parameters<typeof floorsWithin>[0], own: Record<string, [number, number]>, r = room) => { const f = floorsWithin(tree, (id) => own[id] ?? null, least, r); return (id: string) => f(id) ?? null; };
  // HostsMachine (1012) beside an app with no smallest size, then beside one that takes no less than 600 (2026-12-24).
  assert.deepEqual(at(flat('hosts', 'warp'), { hosts: [1012, 0] })('hosts'), [1012, 0]);
  const both = at(flat('hosts', 'wide'), { hosts: [1012, 0], wide: [600, 300] });
  assert.deepEqual([both('hosts'), both('wide')], [[1012, 0], [422, 300]], 'the second as wide as there\'s left');
  // The other way round: the last one's again, its window past the page's end.
  const turned = at(flat('wide', 'hosts'), { hosts: [1012, 0], wide: [600, 300] });
  assert.deepEqual([turned('wide'), turned('hosts')], [[600, 300], [834, 0]]);
  // Too much for that alone: the last at its least, the one before it takes the rest.
  const much = at(flat('a', 'b'), { a: [1400, 0], b: [500, 0] });
  assert.deepEqual([much('a'), much('b')], [[1214, 0], [220, 0]]);
  // Down a column its own height, and one whose floor isn't what's too wide keeps it.
  const nested = at({ axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'c'], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] }, { a: [700, 0], b: [800, 600], c: [300, 500] });
  assert.deepEqual([nested('a'), nested('b'), nested('c')], [[700, 0], [734, 600], [300, 417]]);
});

test('split view, UI: a pane opened to fit its app (docs/FLEX-SPLIT.md step 1): its minimum, the others just narrower, none below its floor', () => {
  const round = (v: number[]) => v.map((x) => Math.round(x));
  // Two panes of 500 (1000 of room), the left one's app needing 700: it gets 700, the other the 300 left.
  assert.deepEqual(round(expandSizes([500, 500], [700, 400], 0, 220)), [700, 300]);
  // Its need more than the room less the other's floor (220 each here, the core's least): as much as that leaves.
  assert.deepEqual(round(expandSizes([500, 500], [900, 400], 0, 220)), [780, 220]);
  // Three panes: the others share what's left by their sizes (300 : 500 of 1100 - 500 = 600 → 225 : 375).
  assert.deepEqual(round(expandSizes([300, 300, 500], [400, 500, 300], 1, 220)), [225, 500, 375]);
  // One of them pushed below its floor: held there, the rest from the others (1500 - 900 - 220 = 380 to the third).
  assert.deepEqual(round(expandSizes([250, 300, 950], [400, 900, 300], 1, 220)), [220, 900, 380]);
  // A floor each (a node's kid: its own panes' floors and gaps): each held at its own.
  assert.deepEqual(round(expandSizes([600, 300, 300], [1000, 0, 0], 0, [220, 300, 220])), [680, 300, 220]);
  // Four panes, the last opened, the others each held at the floor: what's left.
  assert.deepEqual(round(expandSizes([300, 300, 300, 300], [500, 500, 500, 1300], 3, 220)), [220, 220, 220, 540]);
  // Already as big as its app needs, or the others at their floors already: nothing changes.
  assert.deepEqual(expandSizes([600, 400], [500, 700], 0, 220), [600, 400]);
  assert.deepEqual(expandSizes([780, 220], [900, 0], 0, 220), [780, 220]);
  // In a small window, where the floors don't all fit: nearly all of it, the others a strip each, and any of those as wide in its turn.
  const small = (sizes: number[], i: number) => round(expandSizes(sizes, [500, 500, 500], i, openFloors([220, 220, 220], 424)));
  assert.deepEqual(small([141, 141, 142], 1), [STRIP, 424 - 2 * STRIP, STRIP]);
  assert.deepEqual(small([STRIP, 424 - 2 * STRIP, STRIP], 2), [STRIP, STRIP, 424 - 2 * STRIP]);
  assert.deepEqual(openFloors([220, 220], 440), [220, 220], 'room for both: as they are');
  // Its need not known, an index past the panes, a single pane, no room: nothing changes.
  assert.deepEqual(expandSizes([500, 500], [null, 400], 0, 220), [500, 500]);
  assert.deepEqual(expandSizes([500, 500], [800, 400], 2, 220), [500, 500]);
  assert.deepEqual(expandSizes([500], [800], 0, 220), [500]);
  assert.deepEqual(expandSizes([0, 0], [800, 400], 0, 220), [0, 0]);
  // The room is kept: the sizes add up to what they were, none below its floor.
  for (const [s, n, i] of [[[300, 300, 500], [400, 500, 300], 1], [[250, 300, 950], [400, 900, 300], 1], [[300, 300, 300, 300], [900, 0, 0, 0], 0]] as [number[], number[], number][]) {
    const out = expandSizes(s, n, i, 220);
    assert.ok(Math.abs(out.reduce((a, b) => a + b, 0) - s.reduce((a, b) => a + b, 0)) < 1e-6, `${s} keeps its room`);
    assert.ok(out.every((x, j) => j === i || x >= 220 - 1e-6), `${s}: none below the floor`);
  }
});

test('split view, UI: a window in each pane (`placedIn`): one each, holding it (cut) or inside it (window mode); a card never', () => {
  const box = (left: number, right: number, top = 0, bottom = 900) => ({ left, top, right, bottom });
  const panes = [box(270, 883), box(891, 1504)];
  const w = (b: ReturnType<typeof box>, role = 'pane') => ({ role, box: b });
  assert.equal(placedIn(panes, [w(box(270, 883)), w(box(891, 1504))]), true, 'one at each');
  assert.equal(placedIn(panes, [w(box(891, 1504)), w(box(270, 883))]), true, 'in any order');
  assert.equal(placedIn(panes, [w(box(-30, 883)), w(box(891, 1504))]), true, 'a cut pane\'s window, wider');
  assert.equal(placedIn(panes, [w(box(401, 752, 100, 800)), w(box(891, 1504))]), true, 'a window-mode window centred in its pane');
  assert.equal(placedIn(panes, [w(box(270, 700)), w(box(891, 1504))]), false, 'one inside it but not centred: another split\'s');
  assert.equal(placedIn(panes, [w(box(270, 1504), 'main')]), false, 'one window over both (a tab shown alone before): never two panes');
  assert.equal(placedIn(panes, [w(box(270, 700)), w(box(708, 1504))]), false, 'the windows of a split of other sizes');
  assert.equal(placedIn(panes, [w(box(270, 883)), w(box(891, 1504), 'card')]), false, 'a card\'s window never a pane\'s');
  assert.equal(placedIn(panes, [w(box(271, 882)), w(box(892, 1503))]), true, 'within 2 px');
  assert.equal(placedIn(panes, []), false, 'none');
});

test('split view, UI: where a row dropped on the page goes (docs/FLEX-SPLIT.md steps 2, 3): a page\'s nearest edge, a pane\'s four edges and middle, a gap', () => {
  const page = { left: 100, top: 50, width: 800, height: 600 };
  // One page: its nearest edge, the half the new pane takes.
  assert.deepEqual(dropPlace([page], true, 150, 350), { kind: 'side', pane: 0, side: 'left', rect: { left: 100, top: 50, width: 400, height: 600 } });
  assert.deepEqual(dropPlace([page], true, 880, 300), { kind: 'side', pane: 0, side: 'right', rect: { left: 500, top: 50, width: 400, height: 600 } });
  assert.deepEqual(dropPlace([page], true, 500, 60), { kind: 'side', pane: 0, side: 'top', rect: { left: 100, top: 50, width: 800, height: 300 } });
  assert.deepEqual(dropPlace([page], true, 500, 640), { kind: 'side', pane: 0, side: 'bottom', rect: { left: 100, top: 350, width: 800, height: 300 } });
  assert.equal(dropPlace([page], true, 99, 300), null, 'outside the page');
  assert.equal(dropPlace([], true, 150, 300), null);
  // Two panes side by side, 8 apart: a pane's nearest edge (a quarter each way) beside it, any side, its middle in its place.
  const two = [{ left: 100, top: 50, width: 396, height: 600 }, { left: 504, top: 50, width: 396, height: 600 }];
  assert.deepEqual(dropPlace(two, false, 480, 300), { kind: 'beside', pane: 0, side: 'right', rect: { left: 298, top: 50, width: 198, height: 600 } });
  assert.deepEqual(dropPlace(two, false, 700, 600), { kind: 'beside', pane: 1, side: 'bottom', rect: { left: 504, top: 350, width: 396, height: 300 } }, 'across the split: below the pane');
  assert.deepEqual(dropPlace(two, false, 700, 80), { kind: 'beside', pane: 1, side: 'top', rect: { left: 504, top: 50, width: 396, height: 300 } });
  assert.deepEqual(dropPlace(two, false, 300, 300), { kind: 'replace', pane: 0, side: 'middle', rect: two[0] });
  // The gap: beside the nearer pane, on its side facing the point.
  assert.deepEqual(dropPlace(two, false, 499, 300), { kind: 'beside', pane: 0, side: 'right', rect: { left: 298, top: 50, width: 198, height: 600 } });
  assert.deepEqual(dropPlace(two, false, 502, 300), { kind: 'beside', pane: 1, side: 'left', rect: { left: 504, top: 50, width: 198, height: 600 } });
  assert.equal(dropPlace(two, false, 300, 660), null, 'below the panes');
  // Full (no pane can be added): every place in a pane is its place, the gap none.
  assert.deepEqual(dropPlace(two, false, 120, 300, false), { kind: 'replace', pane: 0, side: 'middle', rect: two[0] });
  assert.equal(dropPlace(two, false, 500, 300, false), null);
});

test('split view, UI: a tree\'s least size, its bands, each pane\'s edges and mask (docs/FLEX-SPLIT.md step 3)', () => {
  const safari = (id: string) => id.startsWith('s');
  const least = { width: 220, height: 220 };
  const flat: SplitNode = { axis: 'horizontal', kids: ['a', 'b', 'c'], ratios: [1, 1, 1] };
  assert.equal(treeMin(flat, 'horizontal', least), 3 * 220 + 2 * 8);
  assert.equal(treeMin(flat, 'vertical', least), 220);
  assert.equal(treeMin(flat, 'horizontal', { width: 300, height: 100 }), 3 * 300 + 2 * 8, 'the least given: the core\'s, never a copy');
  assert.equal(treeMin(flat, 'vertical', { width: 300, height: 100 }), 100);
  const nested: SplitNode = { axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'sc'], ratios: [1, 1] }], ratios: [1, 1] };
  assert.equal(treeMin(nested, 'horizontal', least, safari), 2 * 220 + 8);
  assert.equal(treeMin(nested, 'vertical', least, safari), 2 * 220 + 52, 'the band above the Safari pane below');
  assert.deepEqual(nodeDividers(nested.kids[1] as SplitNode, safari), [52]);
  assert.equal(treeMin(nested, 'vertical', least, safari, 8, 70), 2 * 220 + 70, 'Chrome\'s or Edge\'s band where Margin.app says it (`hostBand`)');
  // A pane's own floor (docs/PEEK-SPLIT.md §4c: a window-mode window that can't be made smaller, VoiceOver Utility's 857×553).
  const own = (id: string) => (id === 'b' ? [857, 553] as const : null);
  assert.equal(treeMin(flat, 'horizontal', least, undefined, 8, 52, own), 220 + 857 + 220 + 2 * 8, 'its floor where it\'s more than the least');
  assert.equal(treeMin(flat, 'vertical', least, undefined, 8, 52, own), 553, 'across: the tallest');
  assert.equal(treeMin(flat, 'horizontal', { width: 900, height: 220 }, undefined, 8, 52, own), 3 * 900 + 2 * 8, 'the least where it\'s more');
  assert.equal(treeMin(nested, 'vertical', least, safari, 8, 52, (id) => (id === 'b' ? [100, 600] : null)), 600 + 220 + 52, 'in a column');
  assert.deepEqual(topPanes({ axis: 'vertical', kids: [{ axis: 'horizontal', kids: ['a', 'b'], ratios: [1, 1] }, 'c'], ratios: [1, 1] }), ['a', 'b']);
  const edges = paneEdges(nested);
  assert.deepEqual(edges.get('a'), { top: true, right: false, bottom: true, left: true });
  assert.deepEqual(edges.get('b'), { top: true, right: true, bottom: false, left: false });
  assert.deepEqual(edges.get('sc'), { top: false, right: true, bottom: true, left: false });
  // The masks: as a flat split's halves (tests/theme/pane-mask-seam), an L for a corner pane, all four inside.
  assert.equal(maskClip(edges.get('a')!), 'inset(0 0 0 round(up,50%,1px))');
  assert.equal(maskClip({ top: true, right: true, bottom: true, left: false }), 'inset(0 round(up,50%,1px) 0 0)', 'the right pane: its left half');
  assert.match(maskClip(edges.get('b')!), /^polygon\(/, 'top right: all but its own corner');
  assert.equal(maskClip({ top: false, right: false, bottom: false, left: false }), 'inset(0)');
});

test('split view, UI: a stacked pane\'s own bar is as tall as the page toolbar (render.ts `--m-bar-height`)', () => {
  const css = readFileSync(new URL('../app/shared/ui/render.ts', import.meta.url), 'utf8');
  assert.ok(css.includes(`[m-page-toolbar]{--m-bar-height:${PAGE_BAR.full}px}`), 'the full bar');
  assert.ok(css.includes(`[m-page-toolbar=compact]{--m-bar-height:${PAGE_BAR.compact}px}`), 'the compact bar');
});

test('split view, UI: a stacked pane\'s bar by the rule the top bars follow (the root\'s mark, else Arcadia\'s compact unless a developer site)', () => {
  assert.equal(pageBarHeight('compact', 'my-theme', false), PAGE_BAR.compact, 'the root\'s mark: the theme coming in\'s');
  assert.equal(pageBarHeight('', 'arcadia', false), PAGE_BAR.full, 'the root\'s mark: full (a developer site in front, Arcadia)');
  assert.equal(pageBarHeight(null, 'arcadia', false), PAGE_BAR.compact, 'no mark: Arcadia\'s compact');
  assert.equal(pageBarHeight(null, 'material', false), PAGE_BAR.compact, 'and every look on its window');
  assert.equal(pageBarHeight(null, 'arcadia', true), PAGE_BAR.full, 'no mark: a developer site, full');
  assert.equal(pageBarHeight(null, 'my-theme', false), PAGE_BAR.full, 'a theme with a layout of its own: full');
  assert.equal(developerSite('https://dev.example.com/a', ['dev.example.com']), true);
  assert.equal(developerSite('https://example.com/', ['dev.example.com']), false);
  assert.equal(developerSite('not a url', ['x']), false);
  assert.equal(developerSite('https://x.com/', undefined), false);
});

test('split view, UI: ⌃⇧= adds the item used last that isn\'t in front or a pane; none: null (the palette then)', () => {
  const s = splitState({}, [row(4, { lastActive: NOW + 50 })]);
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 } });
  const pick = nextSplitPane(s, vm);
  assert.ok(pick === 4 || pick === 3, `a row not in front, not a pane: ${pick}`);
  assert.notEqual(pick, 1);
  assert.notEqual(pick, 2);
  const alone = plainState({ windows: { 1: 'personal' }, tabs: [row(1, { lastActive: NOW })] });
  assert.equal(nextSplitPane(alone, buildViewModel({ state: alone, ui: { windowId: 1, tabId: 1 } })), null);
});

// ---- the copy's side ----

function fakeTabs(list: { id: number, windowId: number, url: string, active: boolean }[]) {
  const tabs = new Map(list.map((t) => [t.id, { ...t }]));
  let next = 100;
  const calls: string[] = [];
  const api = {
    async get(id: number) { const t = tabs.get(id); if (!t) throw new Error('none'); return { ...t }; },
    async query({ windowId }: { windowId?: number }) { return [...tabs.values()].filter((t) => windowId == null || t.windowId === windowId).map((t) => ({ ...t })); },
    async create({ windowId, url, active }: { windowId: number, url: string, active: boolean }) { const t = { id: next++, windowId, url, active }; tabs.set(t.id, t); calls.push(`create ${windowId} ${url}`); return { ...t }; },
    async update(id: number, { url, active }: { url?: string, active?: boolean }) { const t = tabs.get(id)!; if (url) t.url = url; if (active) t.active = true; calls.push(`update ${id}${url ? ` ${url}` : ''}${active ? ' active' : ''}`); return { ...t }; },
    async move(id: number, { windowId }: { windowId: number, index: number }) { const t = tabs.get(id)!; t.windowId = windowId; calls.push(`move ${id} ${windowId}`); return { ...t }; },
    async remove(id: number) { tabs.delete(id); calls.push(`remove ${id}`); },
  };
  return { api, tabs, calls };
}

test('split view, copy: a tab moved into a pane window replaces its blank first page; a pane\'s last tab closed leaves the window a blank one', async () => {
  // Window 9: the profile's main window; 7: a pane window Margin made (its first page blank), shown in once.
  const f = fakeTabs([{ id: 1, windowId: 9, url: 'about:blank', active: true }, { id: 2, windowId: 7, url: 'about:blank', active: true }]);
  const h = createHostedTabs(() => f.api);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (100 in 9, its blank page closed)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (101 beside it)
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false, moved: true });
  assert.deepEqual(f.calls, ['move 100 7', 'remove 2', 'update 100 active'], 'moved in, the blank first page closed, never left behind');
  assert.deepEqual([...f.tabs.values()].filter((t) => t.windowId === 7).map((t) => t.id), [100]);
  // Its tab closed (⌘W on the pane): the window keeps a blank page (it's Margin's: the app parks or reuses it).
  f.calls.length = 0;
  assert.deepEqual(await h.close({ itemId: 't-aaaa' }), { closed: true });
  assert.deepEqual(f.calls, ['create 7 about:blank', 'remove 100']);
  assert.deepEqual([...f.tabs.values()].filter((t) => t.windowId === 7).map((t) => t.url), ['about:blank']);
  // A tab in a window the app never showed in (dragged into the person's): closed as before, nothing left for it.
  const g = fakeTabs([{ id: 5, windowId: 3, url: 'https://keep.example/', active: true }]);
  const k = createHostedTabs(() => g.api);
  await k.show({ windowId: 4, itemId: 't-dddd', url: 'https://d.example/' }); // (100 made in window 4)
  g.tabs.get(100)!.windowId = 3;
  g.calls.length = 0;
  await k.close({ itemId: 't-dddd' });
  assert.deepEqual(g.calls, ['remove 100']);
});
