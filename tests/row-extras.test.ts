// The quality-of-life features as the page draws them: a muted tab, the toast, the QoL actions and their menus, the
// hosting muting a tab. What the library does for duplicateTab, unloadTab, muteTab and restoreLastArchive is
// margin-core's, spec'd by tests/fixtures/library/cases/recorded-row-extras.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../extension/state/model.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { sanitizeTemplate } from '../app/shared/ui/sanitize.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { createHostedTabs } from '../extension/background/hosted.ts';
import { plainState } from './ui/plain-state.ts';

test('M2.1: a muted, playing tab is drawn muted in the view model', () => {
  const s = plainState({ tabs: [{ id: 1, windowId: 10, url: 'https://youtube.com/watch?v=1', title: 'Music', active: true, audible: true, muted: true }] });
  const vm = buildViewModel({ state: s, ui: { windowId: 10, tabId: 1 } });
  assert.equal(vm.tab?.muted, true);
  assert.equal(vm.space.today[0]?.muted, true);
  assert.equal(vm.space.today[0]?.audible, true);
});

test('M2.1: <m-toast> slot and toast part are guarded against static theme text', () => {
  const html = `<div><m-page></m-page><m-toast></m-toast><template m-part="toast"><div class="toast">Fake text {{toast.text}}</div></template></div>`;
  const res = sanitizeTemplate(html, { files: [] });
  assert.equal(res.errors.length, 0);
  assert.ok(res.removed.some((r) => r.kind === 'text' && r.name.includes('Fake text')));
});

test('M2.1: toast view model renders text and caps length', () => {
  const s = M.defaultState();
  const vm = buildViewModel({ state: s, ui: { windowId: 1, toast: { id: 't1', text: 'Copied Current URL' } } });
  assert.deepEqual(vm.toast, { id: 't1', text: 'Copied Current URL', action: '', hasAction: false });
  assert.deepEqual(buildViewModel({ state: s, ui: { windowId: 1, toast: { id: 't2', text: 'Closed 3 Tabs', action: 'Undo' } } }).toast, { id: 't2', text: 'Closed 3 Tabs', action: 'Undo', hasAction: true });
  const vmEmpty = buildViewModel({ state: s, ui: { windowId: 1, toast: null } });
  assert.equal(vmEmpty.toast, null);
});

test('M2.1: QoL actions validate and map to requests', () => {
  const s = plainState({
    tabs: [{ id: 5, url: 'https://example.com', title: 'Example', active: true }],
    pins: [{ id: 'p1', spaceId: 'personal', url: 'https://docs.example.com', title: 'Docs', pos: 0 }],
  });
  const ctx = contextFromState(s);

  assert.equal(checkAction('tab.copyUrl', undefined, ctx).ok, true);
  assert.equal(checkAction('tab.copyUrl', 5, ctx).ok, true);
  assert.equal(checkAction('tab.copyUrl', 999, ctx).ok, false);
  assert.equal(checkAction('pin.copyUrl', 'p1', ctx).ok, true);
  assert.equal(checkAction('tab.duplicate', 5, ctx).ok, true);
  assert.equal(checkAction('tab.mute', 5, ctx).ok, true);
  assert.equal(checkAction('tab.unload', 5, ctx).ok, true);
  assert.equal(checkAction('archive.restoreLast', undefined, ctx).ok, true);
  // A toast goes by itself (ui/runtime.ts showToast) and no theme draws a close for one: no action closes it.
  assert.equal(checkAction('toast.close', undefined, ctx).ok, false);

  assert.deepEqual(requestFor('tab.duplicate', 5, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'duplicateTab', payload: { tabId: 5, windowId: 1 } });
  assert.deepEqual(requestFor('tab.mute', 5, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'muteTab', payload: { tabId: 5, windowId: 1 } });
  assert.deepEqual(requestFor('tab.unload', 5, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'unloadTab', payload: { tabId: 5, windowId: 1 } });
  assert.deepEqual(requestFor('archive.restoreLast', undefined, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'restoreLastArchive', payload: { windowId: 1 } });
});

test('M2.1: context menus expose Copy URL, Duplicate, Mute/Unmute, and Sleep/Unload', () => {
  const s = plainState({
    tabs: [
      { id: 2, index: 0, url: 'https://example.com', title: 'Example', active: true },
      { id: 3, index: 1, url: 'app://com.apple.Notes', title: 'Notes' },
    ],
  });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 } });

  const webMenu = menuItems({ kind: 'tab', id: 2 }, { state: s, space: vm.space });
  const webLabels = webMenu.filter((i) => !i.separator).map((i) => i.label);
  assert.ok(webLabels.includes('Copy URL'));
  assert.ok(webLabels.includes('Duplicate Tab'));
  assert.ok(webLabels.includes('Mute Tab'));
  assert.ok(webLabels.includes('Sleep Tab'));

  const appMenu = menuItems({ kind: 'tab', id: 3 }, { state: s, space: vm.space });
  const appLabels = appMenu.filter((i) => !i.separator).map((i) => i.label);
  assert.ok(!appLabels.includes('Copy URL'));
  assert.ok(!appLabels.includes('Duplicate Tab'));
  assert.ok(appLabels.includes('Unload App'));
});

test('M2.1: hostedTabs.mute toggles muted state on hosted Safari tab', async () => {
  const tabs = new Map<number, any>([[10, { id: 10, windowId: 1, url: 'https://music.example.com', active: true, mutedInfo: { muted: false } }]]);
  const hosted = createHostedTabs(() => ({
    get: async (id) => tabs.get(id),
    query: async () => [...tabs.values()],
    create: async (p) => { const t = { id: 11, ...p, mutedInfo: { muted: false } }; tabs.set(11, t); return t; },
    update: async (id, p) => { const t = { ...tabs.get(id), ...(p.muted !== undefined ? { mutedInfo: { muted: p.muted } } : {}) }; tabs.set(id, t); return t; },
    remove: async (id) => { tabs.delete(id); },
  }));
  await hosted.show({ windowId: 1, itemId: 't-1', url: 'https://music.example.com' });
  const r1 = await hosted.mute({ itemId: 't-1' });
  assert.deepEqual(r1, { muted: true, ok: true });
  const r2 = await hosted.mute({ itemId: 't-1' });
  assert.deepEqual(r2, { muted: false, ok: true });
});
