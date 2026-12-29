import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fieldsIn, moveShortcut, saveField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { ROWS, rowById, OFTEN } from '../app/shared/ui/settings/table.ts';
import { MAC_FEATURES, PAGE_BROWSERS } from './support/app-platform.ts';

const shortcuts = JSON.parse(readFileSync(new URL('./fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).mac;
const features = { ...Object.fromEntries(MAC_FEATURES.map(k => [k, true])), appSearch: true, shortcuts, nestedTabs: true, history: true, blockGestures: true, newTabHint: true, ask: true };
const form = (settings: object, includeInactive = false, os = 'mac') => settingsFields(settings, features, {
  os, browsers: PAGE_BROWSERS, includeInactive, airTraffic: { spaces: [{ browser: 'safari' }] },
});
const byId = (settings: object, search = false) => Object.fromEntries(form(settings, search).map(f => [f.id, f]));

test('each setting has one name, its default is offered, and a condition explains itself', () => {
  assert.equal(rowById.size, ROWS.length);
  assert.deepEqual(OFTEN.map(r => r.often), [1, 2, 3, 4, 5, 6]);
  for (const row of ROWS) {
    assert.ok(row.name && row.name.length <= 48, row.id);
    assert.ok([row.note, row.otherwise].every(line => (line?.length ?? 0) <= 100), row.id);
    if (row.when) assert.ok(row.otherwise, row.id);
    if (row.values) assert.ok(row.values.some(([value]) => value === row.comes), row.id);
  }
});

test('older choices survive opening Settings, mixed preferences change together only on request', () => {
  const old = Object.freeze({ archiveAfterHours: 36, nestAppTabs: false, swipeFeedback: 'enhanced', pickerFeedback: 'sound',
    askBeforeQuit: false, appsAtQuit: 'keep', saveMemory: false, instantHighlights: true, blockGestures: false, swipeNavigation: false, newTabHint: false });
  const rows = byId(old);
  assert.equal(rows.archiveAfterHours.value, '36');
  assert.deepEqual(rows.archiveAfterHours.options.map(o => o.id), ['12', '24', '36', '168', '720', '0']);
  assert.equal(rows.nestTabs.note, 'Only from websites.');
  assert.equal(rows.whenQuit.value, 'keep');
  const save = (id: string, v: unknown) => saveField(rows[id], v, old)?.payload;
  assert.deepEqual(save('nestTabs', false), { patch: { nestAppTabs: false, nestWebTabs: false } });
  assert.deepEqual(save('trackpadTicks', false), { patch: { swipeFeedback: 'off', pickerFeedback: 'off' } });
  assert.deepEqual(save('whenQuit', 'ask'), { patch: { askBeforeQuit: true } });
  assert.deepEqual(save('whenQuit', 'quit'), { patch: { askBeforeQuit: false, appsAtQuit: 'quit' } });
  for (const key of ['saveMemory', 'instantHighlights', 'blockGestures', 'swipeNavigation', 'newTabHint']) {
    assert.equal(rows[key].group, 'From before', key);
    assert.equal(byId({})[key], undefined);
  }
});

test('inactive rows can be found, explain why, and refuse edits', () => {
  const all = byId({}, true);
  for (const id of ['spaceTransition', 'favoritesScope', 'neverSleepSites', 'quickWindows', 'spaceBrowser']) {
    assert.equal(byId({})[id], undefined);
    assert.ok(all[id].disabled && all[id].note, id);
    assert.equal(saveField(all[id], true, {}), null);
  }
  const windows = form({}, true, 'win');
  assert.ok(!windows.some(f => /Safari|Dock|Trackpad/.test(f.label + f.note)));
  assert.equal(fieldsIn(windows, 'browsing').find(f => f.id === 'searchWith')!.options[0].label, 'Automatic');
});

test('a movable shortcut has one patch for both rows and a menu shortcut cannot move', () => {
  const move = moveShortcut('copyUrl', 'Shift+Meta+KeyT', {}, features);
  assert.equal(move?.other, 'reopenArchived');
  assert.equal(move?.patch.appKeys.reopenArchived, '');
  assert.equal(move?.patch.appKeys.copyUrl, 'Shift+Meta+KeyT');
  assert.equal(moveShortcut('copyUrl', 'Meta+KeyT', {}, features), null);
  assert.equal(moveShortcut('copyUrl', 'Meta+KeyQ', {}, features), null);
});
