// What ⌘D and ⌘1–9 act on (ui/shortcut-targets.ts, the overlay's keys: app/shared/host/overlay.ts): the pin bound to
// the row in front anywhere in the pinned area (folders too), never a second pin of the same page, the toast once the
// request has come back; the numbered rows in the sidebar's order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainState, type PlainTab } from './ui/plain-state.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { frontRow, numberedAction, numberedRows, pinToggle, togglePin } from '../app/shared/ui/shortcut-targets.ts';
import type { State } from '../types/margin';

// A tab of Personal in window 1 at `index` (its id), titled its address.
const tab = (id: number, url: string, extra: Partial<PlainTab> = {}): PlainTab => ({ id, index: id, order: id - 1, url, title: url, lastActive: id, ...extra });

// Window 1 in Personal: a loose pin, a folder holding a pin and a folder with one more, each pin bound to its tab
// (the one in a folder in front), a tab of today, a favorite; `more` tabs after them.
function state(more: PlainTab[] = []): State {
  return plainState({
    windows: { 1: 'personal' },
    tabs: [
      tab(1, 'https://loose.example/', { pinnedBy: 'p-loose' }),
      tab(2, 'https://in-folder.example/', { active: true, pinnedBy: 'p-in' }),
      tab(3, 'https://today.example/'),
      tab(4, 'https://sub.example/', { pinnedBy: 'p-sub' }),
      ...more,
    ],
    pins: [
      { id: 'p-loose', spaceId: 'personal', url: 'https://loose.example/', title: 'Loose', pos: 0 },
      { id: 'p-in', spaceId: 'personal', url: 'https://in-folder.example/', title: 'In folder', folderId: 'f', pos: 0 },
      { id: 'p-sub', spaceId: 'personal', url: 'https://sub.example/', title: 'Sub pin', folderId: 'f-sub', pos: 0 },
    ],
    folders: [
      { id: 'f', spaceId: 'personal', name: 'Folder', open: true, pos: 1 },
      { id: 'f-sub', spaceId: 'personal', name: 'Sub', open: true, parentId: 'f', pos: 1 },
    ],
    favorites: [{ id: 'fav', scope: 'global', url: 'https://fav.example/', title: 'Fav', pos: 0 }],
  });
}

// The state with these folders closed.
const shut = (s: State, ...ids: string[]): State => ({ ...s, folders: s.folders.map((f) => (ids.includes(f.id) ? { ...f, open: false } : f)) });

test('⌘D: a tab bound to a pin in a folder is unpinned (not pinned again: vm.space.pins holds only the loose pins)', () => {
  const s = state();
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 } });
  assert.equal(vm.space.pins.some((p) => p.id === 'p-in'), false, 'the folder\'s pin is not among the loose pins');
  assert.deepEqual(pinToggle(vm), { kind: 'unpin', pinId: 'p-in' });
  // In a closed folder, a level down.
  const closed = shut(s, 'f', 'f-sub');
  const vm4 = buildViewModel({ state: { ...closed, tabs: { ...closed.tabs, 2: { ...closed.tabs[2], active: false }, 4: { ...closed.tabs[4], active: true } } }, ui: { windowId: 1, tabId: 4 } });
  assert.deepEqual(pinToggle(vm4), { kind: 'unpin', pinId: 'p-sub' });
});

test('⌘D: a tab no pin has is pinned; one whose page is pinned already (to another tab) is not pinned twice', () => {
  const s = state();
  assert.deepEqual(pinToggle(buildViewModel({ state: s, ui: { windowId: 1, tabId: 3 } })), { kind: 'pin', tabId: 3 });
  // Tab 5: the loose pin's page, the pin bound to tab 1.
  const t = state([tab(5, 'https://loose.example/', { title: 'Again' })]);
  assert.deepEqual(pinToggle(buildViewModel({ state: t, ui: { windowId: 1, tabId: 5 } })), { kind: 'pinned-already' });
});

test('⌘D: the toast comes after the request, and says what came back', async () => {
  const s = state();
  const toasts: string[] = [];
  const order: string[] = [];
  let resolve!: (v: unknown) => void;
  const runner = {
    dispatch: (name: string, arg: unknown) => { order.push(`${name}:${arg}`); return new Promise((r) => { resolve = r; }); },
    showToast: (text: string) => { order.push(`toast:${text}`); toasts.push(text); },
  };
  const pinning = togglePin(buildViewModel({ state: s, ui: { windowId: 1, tabId: 3 } }), runner);
  await Promise.resolve();
  assert.equal(toasts.length, 0, 'no toast before the answer');
  resolve('new-pin');
  assert.equal(await pinning, 'pin');
  assert.deepEqual(order, ['tab.pin:3', 'toast:Pinned Tab']);
  // Refused by the host (already pinned): said so.
  const again = togglePin(buildViewModel({ state: s, ui: { windowId: 1, tabId: 3 } }), runner);
  await Promise.resolve();
  resolve(null);
  await again;
  assert.equal(toasts.at(-1), 'Already Pinned');
  // Unpinned; a failed request: no toast.
  const un = togglePin(buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 } }), runner, () => true);
  await Promise.resolve();
  resolve(undefined);
  await un;
  assert.equal(toasts.length, 2);
  const un2 = togglePin(buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 } }), runner);
  await Promise.resolve();
  resolve(undefined);
  await un2;
  assert.equal(toasts.length, 2, 'the library says it, with its Undo (ui/behaviors/undo.ts)');
  assert.equal(order.at(-1), 'tab.unpin:p-in');
  // An action the runtime refused: nothing.
  const refused = { dispatch: () => false, showToast: (t: string) => toasts.push(t) };
  assert.equal(await togglePin(buildViewModel({ state: s, ui: { windowId: 1, tabId: 3 } }), refused), 'none');
  assert.equal(toasts.length, 2);
});

test('⌘1–9: favorites, then the pins as the sidebar shows them (folders included), then today', () => {
  const s = state();
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 } });
  assert.deepEqual(numberedRows(vm).map((r) => `${r.kind}:${r.id}`), ['favorite:fav', 'pin:p-loose', 'pin:p-in', 'pin:p-sub', 'tab:3']);
  assert.deepEqual(numberedAction(vm, 1), { name: 'favorite.open', arg: 'fav' });
  assert.deepEqual(numberedAction(vm, 3), { name: 'pin.open', arg: 'p-in' });
  assert.deepEqual(numberedAction(vm, 5), { name: 'tab.activate', arg: 3 });
  assert.equal(numberedAction(vm, 6), null, 'nothing there');
  // A closed folder: only the pin shown in it (the one in front) counts.
  const closed = shut(s, 'f');
  const vmClosed = buildViewModel({ state: closed, ui: { windowId: 1, tabId: 2 } });
  assert.deepEqual(numberedRows(vmClosed).map((r) => `${r.kind}:${r.id}`), ['favorite:fav', 'pin:p-loose', 'pin:p-in', 'tab:3']);
  // The pinned area folded away: the one in front alone, as the sidebar shows it.
  const folded = buildViewModel({ state: s, ui: { windowId: 1, tabId: 2, foldedPins: ['personal'] } });
  assert.deepEqual(numberedRows(folded).map((r) => `${r.kind}:${r.id}`), ['favorite:fav', 'pin:p-in', 'tab:3']);
});

test('⌘1–9: a split is the one row it is, its pane with the focus the one shown', () => {
  const s = state([tab(6, 'https://six.example/', { mid: 't-6' }), tab(7, 'https://seven.example/', { mid: 't-7' }), tab(8, 'https://eight.example/')]);
  const split = { ...s, splits: [{ id: 'spv', spaceId: 'personal', axis: 'horizontal', panes: ['t-6', 't-7'], ratios: [0.5, 0.5] }] } as unknown as State;
  const vm = buildViewModel({ state: split, ui: { windowId: 1, tabId: 2, foldedPins: ['personal'] } });
  assert.deepEqual(numberedRows(vm).map((r) => `${r.kind}:${r.id}`), ['favorite:fav', 'pin:p-in', 'tab:8', 'pane:6', 'tab:3'], 'as the list draws them');
  assert.deepEqual(numberedAction(vm, 4), { name: 'split.focus', arg: 6 }, 'none with the focus: its first');
  assert.deepEqual(numberedAction(vm, 5), { name: 'tab.activate', arg: 3 });
  const inside = { ...split, tabs: { ...split.tabs, 2: { ...split.tabs[2], active: false }, 7: { ...split.tabs[7], active: true } } } as State;
  assert.deepEqual(numberedAction(buildViewModel({ state: inside, ui: { windowId: 1, tabId: 7, foldedPins: ['personal'] } }), 3), { name: 'split.focus', arg: 7 });
});

test('the row in front, whose menu a theme\'s own button opens: the tab, its pin (in a closed folder too), a favorite', () => {
  const s = state(), vm = (st: State, tabId: number) => buildViewModel({ state: st, ui: { windowId: 1, tabId } });
  assert.deepEqual(frontRow(vm(s, 2)), { kind: 'pin', id: 'p-in' });
  assert.deepEqual(frontRow(vm(shut(s, 'f'), 2)), { kind: 'pin', id: 'p-in' });
  assert.deepEqual(frontRow(vm(s, 3)), { kind: 'tab', id: 3 });
  assert.equal(frontRow(null), null);
  const model = vm(s, 3), favorites = { ...model.favorites, items: model.favorites.items.map((f) => ({ ...f, active: true })) };
  assert.deepEqual(frontRow({ ...model, favorites }), { kind: 'favorite', id: 'fav' });
});
