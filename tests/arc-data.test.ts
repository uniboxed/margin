// The Arc features' data as the page reads it: a pin's or favorite's tab (pinnedBy, favoriteId) found by its pin or
// favorite, open or asleep, and never a Today row; a tab moved to another space a Today row there; a pin's guess by
// address never taking another's tab; favorites' scope as the sidebar shows them; splits' panes found by Margin tab
// ids; link rules removed and turned off from the menu and Settings. What binds, moves, closes, keeps and splits do to
// the state (customTitle, pinnedBy and favoriteId kept through every way a Margin tab goes, a binding dropped as its
// tab changes space, splits cleaned up as their tabs go, favorites' cap and what one can be, link rules' cap) is
// margin-core's library's, spec'd by tests/fixtures/library/cases/recorded-arc-data.json and the core's own tests.
// The background's side (the handlers, against a fake Safari) is in tests/arc-data-background.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../extension/shared/view.ts';
import { boundElsewhere } from '../extension/shared/pinned-rules.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { settingsFields, saveField, runField, fieldsIn } from '../app/shared/ui/settings-form.ts';
import { PERSONAL, keptTab, plainState } from './ui/plain-state.ts';

const NOW = 1_000_000;
const WORK = { id: 'work', name: 'Work', emoji: '💼', color: '#0984e3' };
const TWO_SPACES = [PERSONAL, WORK];
// Margin.app's library: spaces `a` (Safari's default profile) and `b` (profile "work"), window 1 showing `a`.
const LIBRARY_SPACES = [
  { id: 'a', name: 'A', emoji: '', color: '', browser: 'safari', profile: null },
  { id: 'b', name: 'B', emoji: '', color: '', browser: 'safari', profile: 'work' },
];
const SAFARI = { kind: 'web', browser: 'safari', profile: null };

// ---- 1. bindings through every way a Margin tab goes -----------------------------------------------------------

test('arc data: a pin\'s and a favorite\'s tab opened again as its Margin tab, with its name and binding: found by its pin and favorite', () => {
  const s = plainState({
    spaces: TWO_SPACES, windows: { 1: 'personal' },
    pins: [{ id: 'p1', spaceId: 'personal', url: 'https://gh.example/repo', title: 'Repo', pos: 0 }],
    favorites: [{ id: 'f1', scope: 'global', url: 'https://mail.example/', title: 'Mail', pos: 0 }],
    tabs: [
      { id: 20, index: 0, url: 'https://gh.example/repo/pull/1', title: 't20', lastActive: NOW + 2, mid: 't-pr', pinnedBy: 'p1', customTitle: 'My PR' },
      { id: 21, index: 1, url: 'https://mail.example/inbox', title: 't21', lastActive: NOW + 2, mid: 't-inbox', favoriteId: 'f1', customTitle: 'Inbox' },
    ],
  });
  const sb = V.sidebar(s, 1, 20);
  assert.equal(sb.pins[0].tabId, 20, 'the pin finds its tab again');
  assert.equal(sb.favorites[0].tabId, 21, 'the favorite finds its tab again');
});

// ---- 5. a binding holds in its own space only ---------------------------------------------------------------------

test('arc data: a pin\'s tab moved to another space, unbound, is a Today row of its new space', () => {
  const s = plainState({
    spaces: TWO_SPACES, windows: { 1: 'work' },
    pins: [{ id: 'p1', spaceId: 'personal', url: 'https://docs.example/', title: 'Docs', pos: 0 }],
    tabs: [{ id: 1, url: 'https://docs.example/a', title: 't1', active: true, lastActive: NOW, space: 'work' }],
  });
  assert.equal(V.sidebar(s, 1, 1).tabs.some((t) => t.id === 1), true, 'a Today row of its new space');
});

// ---- 11. a sticky pin's item closed: the pin stays, not open ------------------------------------------------------

test('arc data: Margin.app: a sticky pin whose item closed is drawn not open, with no Today row', () => {
  // As the UI draws the library's snapshot: the pin, no item.
  const state = plainState({
    spaces: LIBRARY_SPACES, windows: { 1: 'a' },
    pins: [{ id: 'p-inbox', spaceId: 'a', url: 'https://linear.example/inbox', title: 'Inbox', pos: 0, target: SAFARI }],
  });
  const sb = V.sidebar(state, 1, null);
  assert.deepEqual(sb.pins.map((p) => [p.id, p.tabId, p.active]), [['p-inbox', null, false]], 'shown as not open');
  assert.equal(sb.tabs.length, 0);
});

// ---- 12. an item pinned stays, the pin's tab (sticky pins in Margin.app's library) --------------------------------

// What the UI draws in Margin.app: the library's snapshot with the open items as tabs (HostedSession.live/liveTab):
// item `t-inbox`, open as tab 1 (`open`) or asleep, the pin `pinnedBy`'s if given.
function drawn(open: boolean, pinnedBy?: string) {
  const item = { url: 'https://linear.example/inbox', title: 'Inbox', lastActive: NOW, order: 0, ...(pinnedBy ? { pinnedBy } : {}) };
  return plainState({
    spaces: LIBRARY_SPACES, windows: { 1: 'a' },
    pins: pinnedBy ? [{ id: pinnedBy, spaceId: 'a', url: 'https://linear.example/inbox', title: 'Inbox', customTitle: 'My Inbox', pos: 0, target: SAFARI }] : [],
    tabs: open ? [{ id: 1, index: 0, active: true, mid: 't-inbox', space: 'a', ...item }] : [],
    kept: open ? [] : [keptTab({ id: 't-inbox', spaceId: 'a', keptAt: NOW, why: 'library', wasActive: true, customTitle: 'My Inbox', ...item })],
  });
}

test('arc data: Margin.app: a pin\'s item is drawn as the pin\'s tab: not in Today, the pin open and active, its address shown', () => {
  const state = drawn(true, 'p-inbox');
  const sb = V.sidebar(state, 1, 1);
  assert.deepEqual(sb.pins.map((p) => [p.id, p.tabId, p.active]), [['p-inbox', 1, true]], 'the pin is open and active (its row highlighted)');
  assert.equal(sb.tabs.length, 0, 'not in Today: it\'s the pin\'s tab');
  const vm = buildViewModel({ state, ui: { windowId: 1, tabId: 1 } });
  assert.equal(vm.tab?.url, 'https://linear.example/inbox', 'the address field has its page');
  // Asleep (not open), it's still hidden from Today.
  const asleep = V.sidebar(drawn(false, 'p-inbox'), 1, null);
  assert.deepEqual([asleep.tabs.length, asleep.pins[0].tabId], [0, null]);
});

test('arc data: Margin.app: an unpinned item, still open, is Today\'s again', () => {
  const sb = V.sidebar(drawn(true), 1, 1);
  assert.deepEqual(sb.tabs.map((t: any) => t.mid ?? t.id), ['t-inbox'], 'back in Today, still open');
});

// ---- 8. a pin's search by address never takes another's tab -------------------------------------------------------

test('arc data: a pin\'s guess by address skips a tab another pin or a favorite has (view, pinned rules)', () => {
  const pins = [
    { id: 'p1', spaceId: 'personal', url: 'https://app.example/', title: 'App', pos: 0 },
    { id: 'p2', spaceId: 'personal', url: 'https://app.example/other', title: 'Other', pos: 1 },
  ];
  const favorites = [{ id: 'f1', scope: 'global', url: 'https://mail.example/', title: 'Mail', pos: 0 }];
  const p2Tab = { id: 1, index: 0, url: 'https://app.example/', title: 't1', lastActive: NOW, pinnedBy: 'p2' }; // p2's tab, navigated to p1's address
  let s = plainState({ spaces: TWO_SPACES, windows: { 1: 'personal' }, pins, favorites, tabs: [p2Tab] });
  assert.equal(V.pinTabId(s, 'p1', 1), null, 'the view\'s guess: not p2\'s tab');
  s = plainState({ spaces: TWO_SPACES, windows: { 1: 'personal' }, pins, favorites, tabs: [p2Tab, { id: 2, index: 1, url: 'https://app.example/', title: 't2', lastActive: NOW, favoriteId: 'f1' }] });
  assert.equal(V.pinTabId(s, 'p1', 1), null, 'nor the favorite\'s');
  assert.equal(boundElsewhere(s, s.tabs[1], 'personal', { pinId: 'p1' }), true);
  assert.equal(boundElsewhere(s, s.tabs[1], 'personal', { pinId: 'p2' }), false, 'its own pin');
});

// ---- 4, 9. favorites: their scope, and what one can be --------------------------------------------------------------

test('arc data: favorites scoped by profile as the sidebar shows them: the window\'s space profile\'s', () => {
  const web = (profile: string | null) => ({ kind: 'web', browser: 'safari', profile });
  // Window 1 on space b (profile "work"), favoritesScope profile (favoriteScopeOf with the profile's settings).
  const state = plainState({
    spaces: LIBRARY_SPACES, windows: { 1: 'b' }, settings: { favoritesScope: 'profile' },
    favorites: [
      { id: 'fav-one', scope: 'global', url: 'https://one.example/', title: 'One', pos: 0, target: web(null) },
      { id: 'fav-two', scope: 'profile:default', url: 'https://two.example/', title: 'https://two.example/', pos: 0, target: web(null) },
      { id: 'fav-three', scope: 'profile:work', url: 'https://three.example/', title: 'https://three.example/', pos: 0, target: web('work') },
    ],
    kept: [keptTab({ id: 't-one', url: 'https://one.example/', title: 'One', spaceId: 'a', lastActive: NOW, keptAt: NOW, why: 'library', wasActive: true, favoriteId: 'fav-one' })],
  });
  assert.deepEqual(V.sidebar(state, 1, null).favorites.map((f) => f.id), ['fav-three']);
});

// ---- 6. splits by Margin tab ids ------------------------------------------------------------------------------------

test('arc data: a split\'s panes are Margin tab ids: the view finds them by their tabs\' new ids after a restart, and a kept one', () => {
  // Safari restarted: two of its tabs open again with new ids (window 9), the third asleep.
  const s = plainState({
    spaces: TWO_SPACES, windows: { 9: 'personal' },
    tabs: [
      { id: 71, windowId: 9, index: 0, url: 'https://a.example/', title: 't71', active: true, lastActive: NOW + 10, mid: 't-a' },
      { id: 72, windowId: 9, index: 1, url: 'https://b.example/', title: 't72', lastActive: NOW + 10, mid: 't-b' },
    ],
    kept: [keptTab({ id: 't-c', url: 'https://c.example/', title: 't3', spaceId: 'personal', order: 2, lastActive: NOW + 10, keptAt: NOW + 10, why: 'sleep', wasActive: false })],
    splits: [{ id: 'sp', spaceId: 'personal', axis: 'horizontal', panes: ['t-a', 't-b', 't-c'], ratios: [0.5, 0.3, 0.2] }],
  });
  const vm = buildViewModel({ state: s, ui: { windowId: 9, tabId: 71 } });
  assert.deepEqual(vm.space.splits[0].panes.map((p) => p.tabId), [71, 72, 't-c'], 'the view finds them by their new ids');
});

// ---- 7. Link Rules: removing and turning off rules -------------------------------------------------------------

test('arc data: linkRules.remove and linkRules.toggle: checked and sent; the tab menu removes the rule routing it', () => {
  const figma = { id: 9, url: 'https://www.figma.example/file/1', title: 't9', active: true, lastActive: NOW };
  const rule = { id: 'r1', pattern: '*.figma.example', spaceId: 'work', enabled: true, order: 0 };
  const s = plainState({ spaces: TWO_SPACES, windows: { 1: 'personal' }, airTraffic: [rule], tabs: [figma] });
  const ctx = contextFromState(s);
  assert.equal(checkAction('linkRules.remove', 'r1', ctx).ok, true);
  assert.equal(checkAction('linkRules.toggle', 'r1', ctx).ok, true);
  assert.equal(checkAction('linkRules.remove', 'nope', ctx).ok, false, 'a rule that isn\'t there');
  assert.equal(checkAction('linkRules.toggle', 9, ctx).ok, false);
  assert.deepEqual(requestFor('linkRules.remove', 'r1', { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'removeAirTrafficRule', payload: { ruleId: 'r1', undo: { words: 'Removed Rule for *.figma.example' } } });
  assert.deepEqual(requestFor('linkRules.toggle', 'r1', { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'toggleAirTrafficRule', payload: { ruleId: 'r1' } });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 9 } });
  const items = menuItems({ kind: 'tab', id: 9 }, { state: s, space: vm.space });
  const remove = items.find((i) => i.action === 'linkRules.remove');
  assert.deepEqual([remove?.label, remove?.arg], ['Remove Rule for *.figma.example', 'r1']);
  assert.equal(checkAction(remove!.action!, remove!.arg, ctx).ok, true);
  // Turned off: it routes nothing, so the menu has nothing to remove.
  const off = plainState({ spaces: TWO_SPACES, windows: { 1: 'personal' }, airTraffic: [{ ...rule, enabled: false }], tabs: [figma] });
  assert.equal(menuItems({ kind: 'tab', id: 9 }, { state: off, space: vm.space }).some((i) => i.action === 'linkRules.remove'), false);
});

test('arc data: Settings › Browsing lists every link rule: a toggle and Remove each; they send the rule\'s own requests', () => {
  const rules = [{ id: 'r2', pattern: 'b.example', spaceId: 'gone', enabled: false, order: 1 }, { id: 'r1', pattern: '*.a.example', spaceId: 'work', order: 0 }];
  const spaces = [{ id: 'work', name: 'Work', emoji: '💼' }];
  const fields = fieldsIn(settingsFields({}, {}, { airTraffic: { rules, spaces } }), 'browsing');
  const ours = fields.filter((f) => /linkRule|LinkRule/.test(f.id));
  assert.deepEqual(ours.map((f) => [f.kind, f.label, f.checked]), [
    ['group', 'Link Rules', false],
    ['toggle', 'Open *.a.example in 💼 Work', true],
    ['button', 'Remove rule for *.a.example', false],
    ['toggle', 'Open b.example in a space that’s gone', false],
    ['button', 'Remove rule for b.example', false],
  ]);
  assert.deepEqual(saveField(ours[3], true, {}), { type: 'toggleAirTrafficRule', payload: { ruleId: 'r2', enabled: true } });
  assert.equal(saveField(ours[3], 'yes', {}), null, 'a toggle\'s value only');
  assert.deepEqual(runField(ours[2]), { type: 'removeAirTrafficRule', payload: { ruleId: 'r1' } });
  const none = fieldsIn(settingsFields({}, {}, { airTraffic: { rules: [], spaces } }), 'browsing').filter((f) => /linkRule/.test(f.id));
  assert.deepEqual(none.map((f) => f.kind), ['group', 'info'], 'none yet: where they\'re made');
  // From the state (the view model passes them).
  const s = plainState({ spaces: TWO_SPACES, windows: { 1: 'personal' }, airTraffic: [{ id: 'r9', pattern: 'c.example', spaceId: 'work', enabled: true, order: 0 }] });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, launcherPage: true, settingsOpen: true }, platform: { browser: 'safari', os: 'mac', features: {} } as any });
  assert.ok(vm.settingsForm?.fields.some((f) => f.id === 'linkRule:r9'), 'drawn in Settings');
});
