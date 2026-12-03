// The next/previous-tab pick Margin.app's overlay makes at the key press (shared/switching.ts pickNavTab), with the
// copy's own rule (shared/view.ts cycleTab): highlighted at once, then asked of the copy (overlay.ts navTab).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAV_CHAIN_MS, pickNavTab } from '../extension/shared/switching.ts';
import { cycleTab } from '../extension/shared/view.ts';
import { keptTab, plainState, type PlainTab } from './ui/plain-state.ts';

// Tabs 1 (in front), 2 and 3 in window 1, 9 in window 2 (in Personal), in that order.
const t = (id: number, order: number, extra: Partial<PlainTab> = {}): PlainTab =>
  ({ id, windowId: id === 9 ? 2 : 1, index: id, order, url: `https://t${id}.example/`, active: id === 1, ...extra });
const WINDOWS = { 2: 'personal' };

function state() {
  return plainState({ windows: WINDOWS, tabs: [t(1, 0), t(2, 1), t(3, 2), t(9, 3)] });
}

test('from the tab in front, the copy\'s order, wrapping both ways', () => {
  const s = state();
  assert.equal(pickNavTab(s, 1, null, 1, cycleTab, 1000), cycleTab(s, 1, 1, 1));
  assert.equal(pickNavTab(s, 1, null, -1, cycleTab, 1000), cycleTab(s, 1, 1, -1));
  const seen = new Set();
  for (let at = 1, i = 0; i < 4; i++) seen.add(at = (pickNavTab(s, 1, null, 1, (st, w, t, d) => cycleTab(st, w, at, d), 1000) as number));
  assert.ok(seen.has(9), 'the list is the space\'s: window 2\'s tab is in it, brought here when chosen (docs/BROWSER-WINDOWS.md §9)');
});

test('fast presses go on from the last one\'s target, for as long as the chain lasts', () => {
  const s = state();
  const first = (pickNavTab(s, 1, null, 1, cycleTab, 1000) as number);
  const second = pickNavTab(s, 1, { tabId: first, at: 1000 }, 1, cycleTab, 1000 + NAV_CHAIN_MS - 1);
  assert.equal(second, cycleTab(s, 1, first, 1), 'from the last target, not the tab in front (Safari not there yet)');
  assert.equal(pickNavTab(s, 1, { tabId: first, at: 1000 }, 1, cycleTab, 1000 + NAV_CHAIN_MS + 1), first, 'the chain over: from the tab in front again');
  assert.equal(pickNavTab(s, 1, { tabId: 77, at: 1000 }, 1, cycleTab, 1001), first, 'a target since closed: from the tab in front');
});

test('nothing known yet: undefined (the copy works it out); nowhere to go: null', () => {
  assert.equal(pickNavTab(null, 1, null, 1, cycleTab), undefined);
  assert.equal(pickNavTab({ tabs: {} }, 1, null, 1, cycleTab), undefined);
  const one = plainState({ tabs: [{ id: 1, url: 'https://only.example/', active: true }] });
  assert.equal(pickNavTab(one, 1, null, 1, cycleTab), null);
});

test('saved rows participate in the overlay key chain before and after reopening', () => {
  const mid = state().tabs[2].mid!;
  // Tab 2 kept (its window closed): its row a kept tab's, where it was.
  let s = plainState({
    windows: WINDOWS,
    tabs: [t(1, 0), t(3, 2), t(9, 3)],
    kept: [keptTab({ id: mid, url: 'https://t2.example/', spaceId: 'personal', order: 1, wasActive: false, keptAt: 1000 })],
  });
  const first = pickNavTab(s, 1, null, -1, cycleTab, 1000);
  assert.equal(first, mid);
  assert.equal(pickNavTab(s, 1, { tabId: mid, at: 1000 }, -1, cycleTab, 1001), cycleTab(s, 1, mid, -1));
  // Opened again as tab 20, in front, its Margin tab id the kept one's.
  s = plainState({
    windows: WINDOWS,
    tabs: [t(1, 0, { active: false, lastActive: 1001 }), t(20, 1, { index: 1, mid, url: 'https://t2.example/', active: true, lastActive: 1001 }), t(3, 2), t(9, 3)],
  });
  assert.equal(pickNavTab(s, 1, { tabId: mid, at: 1000 }, -1, cycleTab, 1002), cycleTab(s, 1, 20, -1));
});
