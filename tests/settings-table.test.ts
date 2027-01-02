import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fieldsIn, moveShortcut, saveField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { ROWS, rowById, OFTEN } from '../app/shared/ui/settings/table.ts';
import { resetPatch } from '../app/shared/ui/settings/changes.ts';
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

test('the AI page beside Ask: a switch for each thing the Brief may use, and what was turned off before shows so', () => {
  const page = (settings: object, more = {}) => fieldsIn(settingsFields(settings, { ...features, ...more }, { os: 'mac', browsers: PAGE_BROWSERS }), 'brief').filter(f => !f.isGroup);
  const parts = ['smartLocal', 'smartMorning', 'smartApps', 'smartCalendar'];
  const on = (settings: object) => page(settings).filter(f => f.isToggle && f.checked).map(f => f.id);
  assert.deepEqual(page({}).map(f => f.id), ['smartAsk', 'briefOpen', ...parts]);
  assert.deepEqual(on({}), ['smartAsk', ...parts], 'none said: on, as the app takes it');
  for (const id of parts) {
    const row = page({}).find(f => f.id === id)!;
    assert.ok(row.note, id);
    assert.deepEqual(saveField(row, false, {})?.payload, { patch: { [id]: false } });
    assert.ok(!on({ [id]: false }).includes(id));
  }
  // Morning updates write the local Brief: gone with it, and found by a search that says what to turn on first.
  assert.deepEqual(page({ smartLocal: false }).map(f => f.id), ['smartAsk', 'briefOpen', 'smartLocal', 'smartApps', 'smartCalendar']);
  const found = byId({ smartLocal: false }, true).smartMorning;
  assert.ok(found.disabled && /Local Brief/.test(found.note));
  // All of it off, from when one switch did that: each shows off, and the Brief has nothing to open.
  assert.deepEqual(on({ smartIntelligence: false }), []);
  assert.ok(!page({ smartIntelligence: false }).some(f => f.id === 'briefOpen'));
  // Without Ask the page is the Brief's own (ui/brief-settings.ts): nothing twice.
  const alone = page({}, { ask: false, briefAi: { backends: [], onDevice: true } }).map(f => f.id);
  assert.equal(new Set(alone).size, alone.length);
  // Putting everything back leaves what somebody turned off for their privacy as it is.
  assert.deepEqual(resetPatch({ smartAsk: false, smartLocal: false, smartMorning: false, smartApps: false, smartCalendar: false, smartIntelligence: false }), {});
});

test('a theme that can\'t be drawn: the Theme row says why', () => {
  const row = (status: object) => settingsFields({}, features, { os: 'mac', browsers: PAGE_BROWSERS, status } as any).find(f => f.id === 'themeStore')!;
  const text = 'Margin couldn’t draw the theme chosen here (its page slot is too small or outside the window), so it’s using Arcadia.';
  assert.deepEqual([row({ theme: { text, error: true } }).note, row({ theme: { text, error: true } }).error], [text, true]);
  assert.match(row({}).note, /in this space/);
  assert.equal(row({}).error, false);
});
