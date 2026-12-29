// One switch in the app's Settings. The same switch governs both ways to start a talk from a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildViewModel, paletteItems } from '../app/shared/ui/view-model.ts';
import { smallState, W } from './ui/fixtures.ts';

const platform = { browser: 'safari', os: 'mac', features: { ask: true, themeChanges: true, briefAi: {} } } as const;
const ui = { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'brief', askDot: true };
test('Ask replaces the old choices in Settings and marks an unread answer', () => {
  const state = smallState();
  const vm = buildViewModel({ state, ui, platform });
  assert.equal(vm.settingsTab?.current.label, 'AI');
  assert.deepEqual(vm.settingsForm?.fields.map((f) => f.label), ['Ask in Margin']);
  assert.equal(vm.ask?.dot, true);
});

test('the last choice puts the words in Ask, with no completion and only while enabled', () => {
  const state = smallState();
  const bar = { windowId: W, palette: { open: true, query: 'which tabs?' } };
  const rows = paletteItems(state, bar, platform);
  assert.ok(rows.length > 1);
  assert.equal(rows.at(-1)?.title, 'Ask “which tabs?”');
  assert.deepEqual(rows.at(-1)?.action, { run: [{ name: 'ask.typed', arg: 'which tabs?' }] });
  assert.equal(rows.at(-1)?.completion, undefined);
  for (const off of ['smartAsk', 'smartIntelligence']) {
    const changed = { ...state, settings: { ...state.settings, [off]: false } };
    assert.equal(buildViewModel({ state: changed, ui, platform }).ask, undefined);
    assert.ok(!paletteItems(changed, bar, platform).some((r) => r.id === 'ask:typed'));
  }
});
