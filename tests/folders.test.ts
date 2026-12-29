// Folders of pins as the sidebar shows them (shared/view.ts): their pins in order, a closed folder's, next/previous
// through them, old saved data read as storage is (state/model.ts normalizeState). The rules that make, move, rename,
// open, close and delete folders are margin-core's library's, spec'd by tests/fixtures/library/cases (its Rust
// tests): the states here are plain data (tests/ui/plain-state.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../extension/state/model.ts';
import * as view from '../extension/shared/view.ts';
import { PERSONAL, plainState, pressTab } from './ui/plain-state.ts';
import type { PlainTab } from './ui/plain-state.ts';
import type { Folder, Pin, State } from '../types/margin.d.ts';

// An open tab of window 1 at `index` (its place too), titled `t<id>`.
const tab = (id: number, url: string, index: number, extra: Partial<PlainTab> = {}): PlainTab => ({ id, url, title: `t${id}`, index, ...extra });
// A pin of Personal for https://<id>.com/, at `pos` (in its folder's pins, if `folderId`).
const pin = (id: string, pos: number, folderId?: string): Pin => ({ id, spaceId: 'personal', url: `https://${id}.com/`, title: id, pos, ...(folderId ? { folderId } : {}) });
const folder = (id: string, name: string, pos: number, open: boolean): Folder => ({ id, spaceId: 'personal', name, open, pos });
const shown = (s: State) => view.sidebar(s, 1).pinned.map((item) => (item.kind === 'folder' ? `${item.name}[${item.pins.map((p) => p.id).join(',')}]${item.open ? '' : '(closed)'}` : item.id));

test('folders: saved data from before folders (no pos) and unknown folders still show, in order', () => {
  const raw = {
    spaces: [PERSONAL],
    pins: [
      { id: 'a', spaceId: 'personal', url: 'https://a.com/', title: 'a' },
      { id: 'b', spaceId: 'personal', url: 'https://b.com/', title: 'b', folderId: 'deleted' },
      { id: 'c', spaceId: 'personal', url: 'https://c.com/', title: 'c' },
    ],
    folders: [{ id: 'ok', spaceId: 'personal', name: 'OK', open: true, pos: 9 }, { bogus: true }],
  };
  const s = M.normalizeState(raw);
  assert.equal(s.folders.length, 1, 'malformed folders dropped');
  assert.deepEqual(view.sidebar(s, 1).pinned.map((item) => item.id), ['a', 'b', 'c', 'ok']);
  // Pages read raw storage: the view must cope with it as it is.
  // As read, not as Margin writes it (a malformed folder, no settings): no State.
  const v = view.sidebar({ ...raw, activeSpaceByWindow: {}, tabSpace: {}, tabs: {} } as unknown as State, 1);
  assert.deepEqual(v.pinned.map((item) => item.id), ['a', 'b', 'c', 'ok']);
  assert.equal(v.pins.find((p) => p.id === 'b')!.folderId, null, 'its folder gone: loose');
  assert.deepEqual(M.normalizeState({}).folders, []);
  assert.ok(M.STATE_KEYS.includes('folders'), 'saved by the background');
});

test('view: folders with their pins in order; a closed folder still shows the tab shown; next/previous follow', () => {
  // Pins a, folder MSU (c, b), d; tabs b (in front), d, x.
  const pins = [pin('a', 0), pin('b', 1, 'f'), pin('c', 0, 'f'), pin('d', 2)];
  const tabs = [tab(1, 'https://b.com/', 1, { order: 0, active: true }), tab(2, 'https://d.com/', 2, { order: 1 }), tab(3, 'https://x.com/', 3, { order: 2 })];
  let s = plainState({ tabs, pins, folders: [folder('f', 'MSU', 1, true)] });
  assert.deepEqual(shown(s), ['a', 'MSU[c,b]', 'd']);
  const v = view.sidebar(s, 1, 1);
  assert.deepEqual(v.pins.map((p) => p.id), ['a', 'c', 'b', 'd'], 'flat, in the order shown');
  assert.equal(v.pins.find((p) => p.id === 'b')!.active, true);
  s = plainState({ tabs, pins, folders: [folder('f', 'MSU', 1, false)] });
  const closed = view.sidebar(s, 1, 1).pinned.find((item) => item.kind === 'folder')!;
  assert.equal(closed.open, false);
  assert.deepEqual(closed.peek.map((p) => p.id), ['b'], 'the shown tab\'s pin stays visible');
  assert.deepEqual(view.sidebar(s, 1, 2).pinned.find((item) => item.kind === 'folder')!.peek, [], 'none when it isn\'t shown');
  assert.equal(pressTab(s, 1, 1, 1), 2, 'the pins in the order shown (b, then d), then the tabs');
  assert.equal(pressTab(s, 1, 2, 1), 3);
});

test('view: next/previous goes through the tabs of a closed folder where it stands; at equal positions a folder comes before a pin', () => {
  // Pins x, closed folder F (a), y; tabs x (in front), a, y.
  const tabs = [tab(10, 'https://x.com/', 10, { order: 0, active: true }), tab(11, 'https://a.com/', 11, { order: 1 }), tab(12, 'https://y.com/', 12, { order: 2 })];
  const s = plainState({ tabs, pins: [pin('x', 0), pin('a', 0, 'f'), pin('y', 2)], folders: [folder('f', 'F', 1, false)] });
  assert.equal(pressTab(s, 1, 10, 1), 11, 'a, in the closed folder');
  assert.equal(pressTab(s, 1, 11, 1), 12, 'from a, shown under its closed folder: on to y');
  assert.equal(pressTab(s, 1, 12, -1), 11, 'and back');
  const tie = plainState({ tabs, pins: [pin('x', 0), pin('a', 0, 'f'), pin('y', 1)], folders: [folder('f', 'F', 1, false)] });
  assert.deepEqual(view.sidebar(tie, 1).pinned.map((item) => item.id), ['x', 'f', 'y']);
});
