// Sticky pins as the page draws them: a pin's tab navigated away is still the pin's (drifted, its root shown, never in
// Today), its menu resets it, an unbound tab is Today's; names given to tabs and pins drawn over the page's title; the
// hosting navigating a pin's tab back. What binding, unpinning, renaming and closing do to the state (a pin's tab
// closed without archiving, openPin and resetPin) is margin-core's library's, spec'd by
// tests/fixtures/library/cases/recorded-sticky-pins.json and the core's own tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../extension/shared/view.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { createHostedTabs, type HostedTabsApi } from '../extension/background/hosted.ts';
import { plainState } from './ui/plain-state.ts';

test('M2.2 sticky pins: bound tab stays attached on sub-navigation, marks drifted, and never appears in Today', () => {
  const pins = [{ id: 'p-gh', spaceId: 'personal', url: 'https://github.com/org/repo', title: 'Repo', pos: 0 }];
  // The sticky-pinned tab navigated to another path.
  const prTab = { id: 10, url: 'https://github.com/org/repo/pull/42', title: 'PR #42', active: true };
  const s = plainState({ windows: { 1: 'personal' }, pins, tabs: [{ ...prTab, pinnedBy: 'p-gh' }] });

  const sb = V.sidebar(s, 1);
  assert.equal(sb.tabs.length, 0, 'drifted sticky pin tab does not leak into Today');
  assert.equal(sb.pins.length, 1);
  assert.equal(sb.pins[0].tabId, 10);
  assert.equal(sb.pins[0].drifted, true);
  assert.equal(sb.pins[0].rootUrl, 'https://github.com/org/repo');
  assert.equal(sb.pins[0].url, 'https://github.com/org/repo/pull/42');

  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 10 } });
  const pinRow = vm.space.pins[0];
  assert.equal(pinRow.drifted, true);
  assert.equal(pinRow.rootUrl, 'https://github.com/org/repo');

  // Menu shows Reset to Pinned URL only when drifted.
  const menu = menuItems({ kind: 'pin', id: 'p-gh' }, { state: s, space: vm.space });
  assert.equal(menu[0].label, 'Reset to Pinned URL');
  assert.equal(menu[0].action, 'pin.reset');
  assert.equal(checkAction('pin.reset', 'p-gh', contextFromState(s)).ok, true);
  assert.deepEqual(requestFor('pin.reset', 'p-gh', { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'resetPin', payload: { pinId: 'p-gh', windowId: 1 } });
  // Arc's Separate From Pinned Tab: the page out of the pin as a tab of today's (margin-core's `separatePin`).
  assert.deepEqual([menu[1].label, menu[1].action], ['Separate From Pinned Tab', 'pin.separate']);
  assert.equal(checkAction('pin.separate', 'p-gh', contextFromState(s)).ok, true);
  assert.deepEqual(requestFor('pin.separate', 'p-gh', { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'separatePin', payload: { pinId: 'p-gh', windowId: 1 } });

  // Unpinned (the pin gone, its tab unbound): the tab is back in Today.
  const unpinned = plainState({ windows: { 1: 'personal' }, tabs: [prTab] });
  assert.equal(V.sidebar(unpinned, 1).tabs.map((t) => t.id).includes(10), true);
});

test('M2.2 inline rename: customTitle overrides page title on tabs and pins, clearing resets to original title', () => {
  const pin = { id: 'p1', spaceId: 'personal', url: 'https://docs.example/', title: 'Original Pin', pos: 0 };
  const page = { id: 5, url: 'https://app.example/2', title: 'Changed By Site', active: true };
  // Both renamed, and the page's title changed since.
  const s = plainState({ windows: { 1: 'personal' }, pins: [{ ...pin, customTitle: 'My Docs' }], tabs: [{ ...page, customTitle: 'Daily Standup' }] });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 5 } });
  assert.equal(vm.space.pins[0].title, 'My Docs');
  assert.equal(vm.space.pins[0].hasCustomTitle, true);
  assert.equal(vm.space.today[0].title, 'Daily Standup');
  assert.equal(vm.space.today[0].hasCustomTitle, true);

  // No customTitle: the site's title.
  const cleared = plainState({ windows: { 1: 'personal' }, pins: [pin], tabs: [page] });
  const vm2 = buildViewModel({ state: cleared, ui: { windowId: 1, tabId: 5 } });
  assert.equal(vm2.space.today[0].title, 'Changed By Site');
  assert.equal(vm2.space.today[0].hasCustomTitle, false);
  assert.equal(vm2.space.pins[0].title, 'Original Pin');
  assert.equal(vm2.space.pins[0].hasCustomTitle, false);
});

test('M2.2 hostedTabs.navigate navigates a tagged Safari tab back to root URL', async () => {
  const updates: Array<{ id: number, props: any }> = [];
  const fakeTabs: HostedTabsApi = {
    async get(id) { return { id, windowId: 1, url: 'https://linear.app/issue/1', active: true }; },
    async query() { return [{ id: 77, windowId: 1, url: 'https://linear.app/issue/1', active: true }]; },
    async create({ url }) { return { id: 77, windowId: 1, url, active: true }; },
    async update(id, props) { updates.push({ id, props }); return { id, windowId: 1, url: props.url, active: true }; },
    async remove() {},
  };
  const hosted = createHostedTabs(() => fakeTabs);
  await hosted.show({ windowId: 1, itemId: 't-pin1', url: 'https://linear.app/issue/1' });
  const nav = await hosted.navigate({ itemId: 't-pin1', url: 'https://linear.app/inbox' });
  assert.equal(nav.ok, true);
  assert.deepEqual(updates.at(-1), { id: 77, props: { url: 'https://linear.app/inbox', active: true } });
});
