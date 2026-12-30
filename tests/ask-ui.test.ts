// One switch in the app's Settings. The same switch governs both ways to start a talk from a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildViewModel, paletteItems } from '../app/shared/ui/view-model.ts';
import { settingsFields } from '../app/shared/ui/settings-form.ts';
import { BLANK, PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { builtinThemeHtml } from '../scripts/build.ts';
import { smallState, W } from './ui/fixtures.ts';

import { ASK } from '../app/shared/ui/ask/messages.ts';
import { modelOf, answeredBy, pickerName } from '../app/shared/ui/ask/models.ts';
import { palette, reference } from '../app/shared/ui/ask/reference.ts';
import { Talk } from '../app/shared/ui/ask/talk.ts';

const platform = { browser: 'safari', os: 'mac', features: { ask: true, themeChanges: true, briefAi: {} } } as const;
const ui = { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'brief', askDot: true };
test('every sidebar has one Ask button with its own mark and room for the unread dot', () => {
  const marks = new Set<string>();
  for (const id of [...PACKAGE_THEMES, ...BLANK]) {
    const html = builtinThemeHtml(id);
    assert.equal(html.match(/m-action="ask\.toggle"/g)?.length, 1, id);
    const mark = /<m-if test="ask">\s*<button [^>]*m-action="ask\.toggle"[^>]*>(.*?)<m-if test="ask\.dot">/s.exec(html)?.[1];
    assert.ok(mark && !marks.has(mark), id);
    marks.add(mark);
  }
});

test('Ask replaces the old choices in Settings and marks an unread answer', () => {
  const state = smallState();
  const vm = buildViewModel({ state, ui, platform });
  assert.equal(vm.settingsTab?.current.label, 'AI');
  assert.deepEqual(vm.settingsForm?.fields.map((f) => f.label), ['Ask in Margin']);
  assert.equal(vm.ask?.dot, true);
});

test('Edit Theme is next to the store in Appearance, even with Ask switched off', () => {
  const look = (themeChanges: boolean) => settingsFields({ smartAsk: false }, { themeChanges }, { spaceTheme: 'arcadia' });
  assert.deepEqual(look(true).filter((f) => !f.isGroup).slice(0, 2).map((f) => f.label), ['Change Theme…', 'Edit Theme…']);
  assert.ok(!look(false).some((f) => f.id === 'themeEdit'));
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

test('a connected AI names the models and thinking steps, including when it lists nothing', () => {
  const row = { id: 'one', name: 'One', models: [{ id: 'a', name: 'Small' }, { id: 'b', name: 'Big', thinking: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'Highest' }] }] };
  assert.equal(pickerName({ id: 'one', name: 'One' }), 'One · Automatic');
  assert.deepEqual(modelOf({ ...row, model: 'a' }).steps, []);
  assert.equal(modelOf({ ...row, model: 'b' }).steps.length, 2);
  assert.equal(modelOf({ model: 'c', models: [{ id: 'c', thinking: ['low', 'high'] }] }).steps[1].name, 'High');
  assert.equal(pickerName({ ...row, model: 'b', thinking: 'high' }), 'One · Big · Highest');
  assert.equal(modelOf({ ...row, model: 'no-longer-listed' }).missing, true);
  const pick = { ai: 'one', model: 'b', thinking: 'high' };
  assert.deepEqual(ASK['ai.model']({ ...pick, extra: 'discard' }), pick);
  assert.equal(ASK['ai.model']({ ...pick, thinking: ['high'] }), null);
  assert.deepEqual(ASK['ai.model']({ ai: 'one', model: '' }), { ai: 'one', model: '' });
});

test('changing the saved model does not rename an earlier answer', () => {
  const talk = new Talk();
  talk.take({ type: 'ask', chat: 'abc', rev: 1, add: [{ turn: { n: 1, who: 'one', name: 'One', model: 'a' } }, { n: 1, end: 'done' }] });
  const rows = [{ id: 'one', model: 'b', models: [{ id: 'a', name: 'Small' }, { id: 'b', name: 'Big' }] }];
  assert.equal(answeredBy(talk.last!, rows), 'One · Small');
});

test('a long talk starts at its last fifty messages and can show what came before', () => {
  const talk = new Talk();
  const turns = Array.from({ length: 105 }, (_, n) => ({ n, who: 'person', text: String(n) }));
  const pick = (chat: string) => talk.take({ type: 'ask', chat, rev: 1, all: { turns }, add: [] });
  pick('one');
  assert.equal(talk.shown[0].n, 55);
  talk.showEarlier();
  assert.equal(talk.shown[0].n, 5);
  talk.showEarlier();
  assert.equal(talk.shown.length, 105);
  pick('two');
  assert.equal(talk.shown.length, 50);
});


test('a pasted picture gives editable colors and relative placement without the picture', async () => {
  const pixels = new Uint8ClampedArray(36);
  pixels.set([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 12, 13, 14, 0]);
  const draft = palette(pixels, 3);
  assert.match(draft, /first\) #ff0000 #0000ff\n/);
  assert.match(draft, /bottom\) #ff0000 #ff0000 #0000ff \/ clear clear clear/);
  assert.doesNotMatch(draft, /0c0d0e/);
  assert.throws(() => palette(new Uint8ClampedArray(36), 3));
  await assert.rejects(reference(new File(['<svg>'], 'image.svg', { type: 'image/svg+xml' })));
});
