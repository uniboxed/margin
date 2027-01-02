// What the page reads of Margin's core's picks (app/shared/ui/picks.ts, the state's `picks` and `splitLimits`:
// margin-core library/picks.rs): the row a space's switch shows, the row after a close, the item a split is made with,
// a pane's least size and a split's most panes, each the core's, never the page's own guess; none said: none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterClearRow, afterCloseRow, itemOfRow, maxPanes, ownPageOf, paneLeast, rowOfItem, spaceFrontRow, spaceShowsSplit, splitWith } from '../app/shared/ui/picks.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import type { ViewModelInput } from '../app/shared/ui/view-model.ts';

const W = 1;
// Margin.app's window state: two items open in window 1 (rows 11 and 12), one kept (not open), a split of two.
function state(picks: any = null, limits: any = null): any {
  return {
    spaces: [{ id: 's1', name: 'One', emoji: '', color: '' }, { id: 's2', name: 'Two', emoji: '', color: '' }],
    activeSpaceByWindow: { [W]: 's1' },
    tabs: {
      11: { id: 11, windowId: W, index: 0, url: 'https://a.test/', title: 'A', active: true, lastActive: 5, mid: 't-a' },
      12: { id: 12, windowId: W, index: 1, url: 'https://b.test/', title: 'B', active: false, lastActive: 9, mid: 't-b' },
    },
    tabSpace: { 11: 's1', 12: 's1' },
    keptTabs: { 't-k': { id: 't-k', url: 'https://k.test/', title: 'K', spaceId: 's2', order: 9, lastActive: 99 } },
    splits: [{ id: 'sp', spaceId: 's1', axis: 'horizontal', panes: ['t-a', 't-b'], ratios: [0.5, 0.5] }],
    pins: [], folders: [], archive: [], favicons: {}, settings: {},
    ...(picks ? { picks } : {}),
    ...(limits ? { splitLimits: limits } : {}),
  };
}

test('rows and items: an open row by its number, a kept row by its item\'s id', () => {
  const s = state();
  assert.equal(itemOfRow(s, 11), 't-a');
  assert.equal(itemOfRow(s, 't-k'), 't-k');
  assert.equal(itemOfRow(s, 99), null, 'no such row');
  assert.equal(rowOfItem(s, 't-b', W), 12);
  assert.equal(rowOfItem(s, 't-b', 2), 't-b', 'open in another window: its item');
  assert.equal(rowOfItem(s, 't-k', W), 't-k');
});

test('one of Margin\'s own pages by its row: open, not open since a restart, a pin, a favorite', () => {
  const s = state();
  s.tabs[11].url = 'margin://settings';
  s.keptTabs['t-k'].url = 'margin://themes/';
  s.pins = [{ id: 'p-b', spaceId: 's1', url: 'margin://brief', title: 'Brief', pos: 0 }];
  s.favorites = [{ id: 'fav-b', scope: 'global', url: 'https://b.test/', title: 'B', pos: 0 }];
  assert.deepEqual([11, 12, 't-k', 'p-b', 'fav-b', 'none', null].map((row) => ownPageOf(s, row)), ['settings', null, 'themes', 'brief', null, null, null]);
});

test('Clear closes a split\'s tabs too, never a pin\'s or favorite\'s page in it; what comes next is the core\'s', () => {
  const s = state({ afterClear: { s1: 't-b' } });
  assert.deepEqual([afterClearRow(s, 's1', W), afterClearRow(s, 's2', W), afterClearRow(state(), 's1', W)], [12, null, null]);
  const view = (over: Record<string, unknown> = {}) => buildViewModel({ state: { ...s, ...over }, ui: { windowId: W } }).space;
  const only = view();
  assert.deepEqual([only.hasToday, only.canClear], [false, true], 'a split and nothing else: Clear is there');
  assert.deepEqual(only.splits[0].panes.map((p) => p.loose), [true, true]);
  const pins = [{ id: 'p-a', spaceId: 's1', url: 'https://a.test/', title: 'A', pos: 0 }];
  const favorites = [{ id: 'fav-b', scope: 'global', url: 'https://b.test/', title: 'B', pos: 0 }];
  assert.deepEqual(view({ pins }).splits[0].panes.map((p) => p.loose), [false, true], 'at a pin\'s address: drawn as that pin');
  assert.equal(view({ pins, favorites }).canClear, false, 'nothing of the list\'s in it: no Clear that does nothing');
});

test('a split\'s row says which of its pages plays, is muted or sleeps', () => {
  const s = state();
  Object.assign(s.tabs[12], { audible: true, muted: true, sleeping: true });
  const panes = buildViewModel({ state: s, ui: { windowId: W } }).space.splits[0].panes;
  assert.deepEqual(panes.map((p) => [p.audible, p.muted, p.asleep]), [[false, false, false], [true, true, true]]);
});

test('the core\'s picks, as rows of this window; none said: none', () => {
  const s = state({ spaces: { s1: 't-b', s2: 't-k' }, afterClose: { 't-a': 't-b', 't-b': 't-a' }, splitWith: { 't-a': 't-b', 't-k': 't-a' } });
  assert.equal(spaceFrontRow(s, 's1', W), 12, 'open: its row');
  assert.equal(spaceFrontRow(s, 's2', W), 't-k', 'a closed item the core shows: its kept row (the page\'s old guess looked only at open tabs)');
  assert.equal(afterCloseRow(s, 11, W), 12);
  assert.equal(afterCloseRow(s, 't-a', W), 12, 'by its item');
  assert.equal(splitWith(s, 't-k'), 't-a');
  assert.equal(splitWith(s, 't-b'), null);
  for (const none of [state(), state({ spaces: null, afterClose: 'x', splitWith: [] })]) {
    assert.equal(spaceFrontRow(none, 's1', W), null);
    assert.equal(afterCloseRow(none, 11, W), null);
    assert.equal(splitWith(none, 't-a'), null);
  }
});

test('a pane\'s least and a split\'s most panes: the core\'s, never a copy; none said: none', () => {
  const s = state(null, { paneLeast: { width: 300, height: 180 }, maxPanes: 3 });
  assert.deepEqual(paneLeast(s), { width: 300, height: 180 });
  assert.equal(maxPanes(s), 3);
  assert.equal(paneLeast(state()), null);
  assert.equal(maxPanes(state()), null);
  assert.equal(paneLeast(state(null, { paneLeast: { width: -1, height: 2 } })), null, 'not a size');
  // The split's menu offers another pane by the core's most panes.
  const vm = (st: any) => buildViewModel({ state: st as ViewModelInput['state'], ui: { windowId: W } });
  assert.equal(vm(s).split?.canAddPane, true, 'two of three');
  assert.equal(vm(state(null, { paneLeast: { width: 220, height: 220 }, maxPanes: 2 })).split?.canAddPane, false, 'two of two');
  assert.equal(vm(state()).split?.canAddPane, true, 'none said: offered, the core refuses past its most');
});

test('a switch to a space lays out a split when what it shows is one of its panes, open or kept', () => {
  const picks = (item: string) => ({ spaces: { s1: item, s2: 't-k' }, afterClose: {}, splitWith: {} });
  assert.equal(spaceShowsSplit(state(picks('t-a')), 's1'), true);
  assert.equal(spaceShowsSplit(state(picks('t-b')), 's1'), true);
  assert.equal(spaceShowsSplit(state(picks('t-a')), 's2'), false, 'a kept row in no split');
  assert.equal(spaceShowsSplit(state(picks('t-x')), 's1'), false);
  assert.equal(spaceShowsSplit(state(), 's1'), false, 'nothing said');
  // (The panes by their open rows' numbers, as an older state has them.)
  assert.equal(spaceShowsSplit({ ...state(picks('t-a')), splits: [{ id: 'sp', spaceId: 's1', panes: ['11', '12'] }] }, 's1'), true);
});
