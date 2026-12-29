// The next/previous-tab keys' line (shared/view.ts tabLine, stopAt, stepLine): every row the sidebar has for the space,
// top to bottom, what each opens, and where a press goes from any of them. The keys themselves (a run of presses, what
// they open and when): ui/behaviors/tab-keys.ts, tests/theme/tab-keys.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../extension/shared/view.ts';
import { keptTab, PERSONAL, plainState, pressTab, type PlainTab } from './ui/plain-state.ts';
import type { Folder, Pin, State } from '../types/margin.d.ts';

const t = (id: number, order: number, extra: Partial<PlainTab> = {}): PlainTab =>
  ({ id, windowId: 1, index: id, order, url: `https://t${id}.example/`, active: false, ...extra });
const pin = (id: string, pos: number, folderId?: string): Pin => ({ id, spaceId: 'personal', url: `https://${id}.example/`, title: id, pos, ...(folderId ? { folderId } : {}) });
const folder = (id: string, pos: number, open: boolean, parentId?: string): Folder => ({ id, spaceId: 'personal', name: id, open, pos, ...(parentId ? { parentId } : {}) });
const favorite = (id: string, pos: number, scope?: string) => ({ id, url: `https://${id}.example/`, title: id, pos, ...(scope ? { scope } : {}) });
const keys = (s: State, from: number | string | null = null, options = {}) => V.tabLine(s, 1, from, options).map((r) => r.key);

// Everything a sidebar can have. Favorites g, h (h open: tab 20); pins a (open: 21), folder F open (b, its folder G open
// (c), d), folder C closed (e, its folder H (f)), z; tabs 1 (oldest), 2 kept, 3.
const all = (front: number | null = 1) => plainState({
  tabs: [t(1, 0, { active: front === 1 }), t(3, 2, { active: front === 3 }), t(20, 3, { url: 'https://h.example/', favoriteId: 'h', active: front === 20 }), t(21, 4, { url: 'https://a.example/', pinnedBy: 'a', active: front === 21 })],
  kept: [keptTab({ id: 't-2', url: 'https://t2.example/', spaceId: 'personal', order: 1 })],
  favorites: [favorite('h', 1), favorite('g', 0)],
  folders: [folder('F', 1, true), folder('G', 1, true, 'F'), folder('C', 2, false), folder('H', 1, true, 'C')],
  pins: [pin('a', 0), pin('b', 0, 'F'), pin('c', 0, 'G'), pin('d', 2, 'F'), pin('e', 0, 'C'), pin('f', 0, 'H'), pin('z', 3)],
});
const LINE = ['favorite:g', 'favorite:h', 'pin:a', 'pin:b', 'pin:c', 'pin:d', 'pin:e', 'pin:f', 'pin:z', 'tab:t-3', 'tab:t-2', 'tab:t-1'];

test('one line, top to bottom: favorites, pins and folders as drawn (a closed one\'s tabs too), then the tabs', () => {
  assert.deepEqual(keys(all()), LINE);
  assert.deepEqual(keys(all(), 1), LINE, 'the same wherever it is walked from');
  assert.deepEqual(V.tabLine(all(), 1, 1).filter((r) => r.open).map((r) => r.key), ['favorite:h', 'pin:a', 'tab:t-3', 'tab:t-1'], 'what is only switched to; the rest is opened');
});

test('down the whole line and over its end, and up the same way back', () => {
  const line = V.tabLine(all(), 1, 1), at = (key: string) => line.findIndex((r) => r.key === key);
  const walk = (from: string, dir: number) => { const seen: string[] = []; for (let k = from, i = 0; i < line.length; i++) seen.push(k = V.stepLine(line, at(k), dir)!.key); return seen; };
  assert.deepEqual(walk('tab:t-1', 1), LINE);
  assert.deepEqual(walk('favorite:g', -1), [...LINE].reverse());
  assert.equal(V.stepLine(line, at('pin:b'), 3)!.key, 'pin:e', 'several presses in one frame: where they end');
  assert.equal(V.stepLine(line, at('favorite:g'), -2)!.key, 'tab:t-2', '...over an end too');
});

test('each stop opens as its row does: a favorite and a pin by their own id, a tab by its page', () => {
  const by = new Map(V.tabLine(all(), 1, 1).map((r) => [r.key, r]));
  assert.deepEqual([by.get('favorite:g')!.kind, by.get('favorite:g')!.id], ['favorite', 'g']);
  assert.deepEqual([by.get('pin:e')!.kind, by.get('pin:e')!.id], ['pin', 'e']);
  assert.deepEqual([by.get('tab:t-3')!.kind, by.get('tab:t-3')!.id], ['tab', 3]);
  assert.deepEqual([by.get('tab:t-2')!.kind, by.get('tab:t-2')!.id], ['tab', 't-2']);
});

test('a page with a row of its own isn\'t a stop twice: a favorite\'s and a pin\'s open tab, a pin\'s page that went elsewhere', () => {
  const s = plainState({
    tabs: [t(1, 0), t(2, 1, { url: 'https://elsewhere.example/deep', pinnedBy: 'a' }), t(3, 2, { url: 'https://g.example/' })],
    favorites: [favorite('g', 0)], pins: [pin('a', 0)],
  });
  assert.deepEqual(keys(s), ['favorite:g', 'pin:a', 'tab:t-1']);
  assert.equal(pressTab(s, 1, 3, 1), 2);
  assert.equal(pressTab(s, 1, 2, 1), 1);
  assert.equal(pressTab(s, 1, 2, -1), 3, 'from the favorite\'s page: its favorite is where it stands');
});

test('the favorites of the space\'s browser profile only, as the sidebar shows them', () => {
  const s = plainState({
    spaces: [{ ...PERSONAL, profile: 'Work' } as typeof PERSONAL],
    settings: { profileFavorites: true }, tabs: [t(1, 0, { active: true })],
    favorites: [favorite('mine', 0, 'Work'), favorite('other', 1, 'Home')],
  });
  const shown = V.sidebar(s, 1, 1).favorites.map((f) => `favorite:${f.id}`);
  assert.deepEqual(keys(s).filter((k) => k.startsWith('favorite:')), shown);
});

test('from a page with no row (Settings, New Tab, another space\'s): down to the first, up to the last', () => {
  const s = all(null), line = V.tabLine(s, 1, null);
  assert.equal(V.stopAt(line, null), -1);
  assert.equal(V.stopAt(line, 99), -1);
  assert.equal(V.stepLine(line, -1, 1)!.key, 'favorite:g');
  assert.equal(V.stepLine(line, -1, -1)!.key, 'tab:t-1');
  assert.equal(V.stepLine([], -1, 1), null, 'an empty sidebar');
});

test('the pinned area folded away: its rows are gone past, and one of them still has its place', () => {
  const line = V.tabLine(all(), 1, 1, { pinsFolded: true }), at = (key: string) => line.findIndex((r) => r.key === key);
  assert.equal(V.stepLine(line, at('favorite:h'), 1)!.key, 'tab:t-3');
  assert.equal(V.stepLine(line, at('tab:t-3'), -1)!.key, 'favorite:h');
  assert.equal(V.stepLine(line, at('pin:a'), 1)!.key, 'tab:t-3', 'from a pin\'s page on: what comes after the pins');
  assert.equal(V.stepLine(line, at('pin:a'), -1)!.key, 'favorite:h');
});

test('a split with a favorite\'s and a pin\'s page: one stop in its own place, landing on the pane used last; never landed back on', () => {
  // Rows: the favorite (tab 1), the pin (tab 2), 5, the split (1, 2, 3), 4.
  const s = plainState({
    tabs: [t(1, 3, { url: 'https://g.example/', favoriteId: 'g', lastActive: 10 }), t(2, 1, { url: 'https://a.example/', pinnedBy: 'a', lastActive: 30, active: true }), t(3, 2, { lastActive: 20 }), t(4, 0), t(5, 4)],
    favorites: [favorite('g', 0)], pins: [pin('a', 0)],
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-1', 't-2', 't-3'], ratios: [1 / 3, 1 / 3, 1 / 3] }],
  });
  const line = V.tabLine(s, 1, 2), at = (key: string) => line.findIndex((r) => r.key === key);
  assert.deepEqual(line.map((r) => r.key), ['favorite:g', 'pin:a', 'tab:t-5', 'split:sp', 'tab:t-4']);
  assert.equal(line[3].id, 2, 'the pane in front');
  assert.equal(V.stopAt(line, 1), 3, 'a page both a favorite\'s and a pane: the split\'s row, what\'s shown');
  assert.equal(V.stepLine(line, 3, 1)!.key, 'tab:t-4');
  assert.equal(V.stepLine(line, 3, -1)!.key, 'tab:t-5');
  assert.equal(V.stepLine(line, at('tab:t-4'), 1)!.key, 'favorite:g', 'the favorite is a stop of its own');
  assert.equal(V.stepLine(line, at('favorite:g'), 1)!.key, 'pin:a', '...and so is the pin, another pane of it');
  assert.equal(V.stepLine(line, at('pin:a'), 1)!.key, 'tab:t-5');
  assert.equal(V.stepLine(line, at('tab:t-5'), 1)!.key, 'split:sp', 'the keys know the row they stand on: the split in its place');
});

test('a split with a pane that isn\'t open: opened, not switched to', () => {
  const s = plainState({
    tabs: [t(1, 0, { active: true }), t(2, 1)], kept: [keptTab({ id: 't-3', url: 'https://t3.example/', spaceId: 'personal', order: 2 })],
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-2', 't-3'], ratios: [0.5, 0.5] }],
  });
  assert.deepEqual(V.tabLine(s, 1, 1).map((r) => [r.key, r.open]), [['split:sp', false], ['tab:t-1', true]]);
});

test('nothing else to go to: null', () => {
  assert.equal(pressTab(plainState({ tabs: [t(1, 0, { active: true })] }), 1, 1, 1), null);
  assert.equal(pressTab(plainState({ tabs: [t(1, 0, { active: true })], pins: [pin('p', 0)] }), 1, 1, 1), 'pin:p', 'a pin that isn\'t open is somewhere to go');
});
