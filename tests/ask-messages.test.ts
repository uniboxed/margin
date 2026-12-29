// What passes between Ask's panel, a theme's list of changes and the app (app/shared/ui/ask/messages.ts, ui/theme-edit/
// messages.ts): the same names in the page and in the core, each argument checked before it's sent, an answer that says
// what happened in one shape, and the app's own two pushes taken without a redraw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { ASK, answerOf, askPush, type AskPush } from '../app/shared/ui/ask/messages.ts';
import { THEME } from '../app/shared/ui/theme-edit/messages.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { smallState, W } from './ui/fixtures.ts';
import { MAC } from './support/app-platform.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const state = toStorage(smallState(), ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'x', since: 1, synced: true });
const hello = (features: string[]) => ({ host: 'app-window', windowId: W, platform: { ...MAC, features: [...MAC.features, ...features] }, state, windows: [{ windowId: W, state: 'fullscreen', focused: true }], theme: null });
/** An app that says `answer` to every request (its JSON, or a promise that fails), and keeps what it was asked. */
function app(features: string[], answer: unknown = { ok: false, code: 'notYet', error: 'not there yet' }) {
  const asked: any[] = [];
  const post = (op: string, body: any) => {
    if (op !== 'send') return Promise.resolve(null);
    asked.push(body);
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(JSON.stringify(answer));
  };
  return { host: createAppHost({ hello: hello(features), post } as any), asked };
}

test('the names are the core\'s, 17 of Ask and the AIs and 8 of a theme\'s list', () => {
  const list = (file: string) => [...read(file).split('pub const NAMES')[1].split('];')[0].matchAll(/"([a-z]+\.[a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(Object.keys(ASK), list('app/shared/core/src/chat/mod.rs'));
  assert.deepEqual(Object.keys(THEME), list('app/shared/core/src/library/changes.rs'));
  assert.equal(Object.keys(ASK).length, 17);
  assert.equal(Object.keys(THEME).length, 8);
});

test('each is asked with its argument checked, and nothing else goes with it', () => {
  const good: [string, any, any][] = [
    ['ask.open', undefined, {}], ['ask.new', { x: 1 }, {}], ['ask.pick', { chat: 'c-8fk2m1', x: 1 }, { chat: 'c-8fk2m1' }], ['ask.delete', { chat: 'all' }, { chat: 'all' }],
    ['ask.send', { text: 'bigger rows' }, { text: 'bigger rows', about: [] }], ['ask.send', { text: 'close it', about: ['t3'] }, { text: 'close it', about: ['t3'] }],
    ['ask.typing', undefined, {}], ['ask.stop', null, {}], ['ask.press', { card: '13.1', button: 'undo' }, { card: '13.1', button: 'undo' }],
    ['ask.press', { card: '13.1', button: 'ok', fields: { name: 'Work', big: true, n: 2 } }, { card: '13.1', button: 'ok', fields: { name: 'Work', big: true, n: 2 } }], ['ask.sent', undefined, {}],
    ['ask.drawing', { id: 'd-2', fits: true }, { id: 'd-2', fits: true }],
    ['ai.list', undefined, {}], ['ai.usage', { ai: 'here' }, { ai: 'here' }], ['ai.port', { port: 8080, x: 1 }, { port: 8080 }], ['ai.port', { port: 0 }, { port: 0 }], ['ai.use', { ai: 'here' }, { ai: 'here' }], ['ai.model', { ai: 'here', model: 'small-2.1' }, { ai: 'here', model: 'small-2.1' }],
    ['ai.setup', { ai: 'here', step: 'code', code: ' ab-12 ' }, { ai: 'here', step: 'code', code: 'ab-12' }], ['ai.stop', { ai: 'here' }, { ai: 'here' }],
    ['theme.changes', { theme: 'made-a1b2c3d4' }, { theme: 'made-a1b2c3d4' }], ['theme.look', { theme: 'arcadia' }, { theme: 'arcadia' }], ['theme.look', { theme: 'arcadia', without: ['r1'] }, { theme: 'arcadia', without: ['r1'] }],
    ['theme.look', { theme: 'luna', to: 'original' }, { theme: 'luna', to: 'original' }], ['theme.look', { theme: 'a', only: [] }, { theme: 'a', only: [] }],
    ['theme.look', { theme: 'luna', without: ['r1/less.red'] }, { theme: 'luna', without: ['r1/less.red'] }],
    ['theme.look', { theme: 'a', rows: ['r1'], on: false, parts: ['rows'] }, { theme: 'a', rows: ['r1'], on: false, parts: ['rows'] }],
    ['theme.changes', { of: 'settings', x: 1 }, { of: 'settings' }],
    ['theme.change', { parts: [{ what: 'rows', by: 1, x: 2 }] }, { parts: [{ what: 'rows', by: 1 }] }], ['theme.change', { theme: 'luna', parts: [{ what: 'only.palette', to: 'olive' }], by: 'asked' }, { theme: 'luna', parts: [{ what: 'only.palette', to: 'olive' }] }],
    ['theme.turn', { rows: ['r1/less.red'], on: false }, { rows: ['r1/less.red'], on: false }],
    ['theme.turn', { rows: ['r1', 'r2'], on: false }, { rows: ['r1', 'r2'], on: false }], ['theme.turn', { rows: ['r1'], parts: ['p1'], on: true }, { rows: ['r1'], parts: ['p1'], on: true }],
    ['theme.back', { theme: 'arcadia', to: 'original' }, { theme: 'arcadia', to: 'original' }], ['theme.name', { row: 'r1', name: ' Warmer ' }, { row: 'r1', name: 'Warmer' }],
    ['theme.make', { base: 'arcadia', values: { rows: 44, tint: '#ffeedd' }, name: 'Rainy' }, { base: 'arcadia', values: { rows: 44, tint: '#ffeedd' }, name: 'Rainy' }], ['theme.delete', { theme: 'made-a1b2c3d4' }, { theme: 'made-a1b2c3d4' }],
    ['theme.make', { base: null, values: {}, name: 'Mine', space: 's1', copy: undefined }, { base: null, values: {}, name: 'Mine', space: 's1' }], ['theme.make', { copy: 'arcadia', row: 'r1', space: 's1' }, { copy: 'arcadia', row: 'r1', space: 's1' }],
    ['theme.delete', { theme: 'made-a1b2c3d4', forever: true }, { theme: 'made-a1b2c3d4', forever: true }],
    ['theme.delete', { theme: 'made-a1b2c3d4', back: true, changes: false, x: 1 }, { theme: 'made-a1b2c3d4', back: true }], ['theme.delete', { theme: 'made-a1b2c3d4', changes: true }, { theme: 'made-a1b2c3d4', changes: true }],
  ];
  const lists = { ...ASK, ...THEME };
  assert.deepEqual([...new Set(good.map(([name]) => name))].sort(), Object.keys(lists).sort(), 'every name has its line here');
  for (const [name, arg, sent] of good) assert.deepEqual(lists[name](arg), sent, name);
  const bad: [string, any][] = [
    ['ask.drawing', { id: 'd-2', fits: true, fault: 'hidden' }], ['ask.drawing', { id: 'd-2', fits: false }],
    ['ask.pick', {}], ['ask.pick', { chat: '../x' }], ['ask.send', { text: '   ' }], ['ask.send', { text: 'x'.repeat(20_001) }], ['ask.send', { text: 'x', about: 't3' }], ['ask.press', { card: 'a' }],
    ['ask.press', { card: 'a', button: 'b', fields: { x: { y: 1 } } }], ['ask.press', { card: 'a', button: 'b', fields: [] }], ['ai.use', { ai: 5 }], ['ai.usage', {}], ['ai.port', { port: 70_000 }], ['ai.port', { port: '8080' }], ['ai.model', { ai: 'here' }], ['ai.setup', { ai: 'here', step: 'code', code: '' }],
    ['theme.changes', undefined], ['theme.look', { theme: 'a', without: ['r'], only: ['r'] }], ['theme.look', { theme: 'a', only: [{}] }], ['theme.turn', { rows: [], on: true }], ['theme.turn', { rows: ['r1'] }],
    ['theme.back', { theme: 'a' }], ['theme.name', { theme: 'a', row: 'r', name: 'x' }], ['theme.name', { name: 'x' }], ['theme.name', { theme: 'a', name: ' ' }], ['theme.make', { base: 'arcadia', values: [], name: 'x' }], ['theme.delete', {}],
    ['theme.look', { theme: 'a', to: 'original', only: [] }], ['theme.look', { theme: 'a', rows: ['r1'] }], ['theme.look', { theme: 'a', without: ['r1/'] }], ['theme.look', { theme: 'a', parts: ['rows'] }],
    ['theme.changes', { of: 'pages' }], ['theme.change', { parts: [] }], ['theme.change', { parts: [{ what: 'rows' }] }], ['theme.change', { parts: [{ what: 'rows', to: 1, by: 1 }] }], ['theme.change', { parts: [{ what: 'rows', by: 0.5 }] }], ['theme.change', { theme: 7, parts: [{ what: 'rows', by: 1 }] }],
    ['theme.delete', { theme: 'made-a1b2c3d4', back: true, changes: 1 }],
    ['theme.turn', { rows: ['r1/a/b'], on: true }], ['theme.make', { values: {}, name: 'x' }], ['theme.make', { base: null, values: {} }], ['theme.make', { copy: 'a', row: 5 }], ['theme.make', { copy: 'a', name: '' }], ['theme.delete', { theme: 'a', changes: 'true' }], ['theme.delete', { theme: 'a', back: true, changes: true }], ['theme.delete', { theme: 'a', changes: true, forever: true }],
  ];
  for (const [name, arg] of bad) assert.equal(lists[name](arg), null, `${name} ${JSON.stringify(arg)?.slice(0, 80)}`);
});

test('asked through the host only while the app has the feature, including an older app’s reply', async () => {
  const both = app(['ask', 'themeChanges']);
  assert.deepEqual(await both.host.ask!('ask.send', { text: 'bigger rows', about: ['t3'], key: 'x' }), { ok: false, code: 'notYet', error: 'not there yet' });
  assert.deepEqual(await both.host.ask!('theme.changes', { theme: 'arcadia' }), { ok: false, code: 'notYet', error: 'not there yet' });
  assert.deepEqual(both.asked, [{ type: 'ask.send', payload: { text: 'bigger rows', about: ['t3'], windowId: W } }, { type: 'theme.changes', payload: { theme: 'arcadia', windowId: W } }]);
  assert.equal(both.host.perform('ask.stop', undefined), true, 'an action\'s way: asked, its answer left');
  assert.equal(both.host.perform('ask.pick', {}), false);
  assert.equal(both.asked.length, 3);
  assert.deepEqual(await both.host.ask!('ask.pick', {}), { ok: false, code: 'refused', error: 'not a request' });
  assert.equal((await both.host.ask!('updateSettings', { x: 1 })).ok, false, 'no other request goes this way');
  assert.equal(both.asked.length, 3);

  const reply = { ok: true, result: { change: 'e-123', name: 'Bigger rows', theme: 'arcadia' } };
  const list = app(['themeChanges'], reply);
  const part = { what: 'rows', by: 1 };
  assert.deepEqual(await list.host.ask!('theme.change', { theme: 'arcadia', parts: [part], by: 'asked' }), reply);
  assert.deepEqual(list.asked, [{ type: 'theme.change', payload: { theme: 'arcadia', parts: [part], windowId: W } }]);
  assert.equal((await list.host.ask!('ask.open')).ok, false, 'no Ask in this app');
  assert.equal(list.host.perform('ask.open', undefined), false);
  assert.equal(list.host.perform('theme.changes', { theme: 'arcadia' }), true);
  const none = app([]);
  assert.deepEqual([(none.host.platform.features as any).ask, (none.host.platform.features as any).themeChanges], [false, false], 'on no OS yet');
  assert.equal(none.host.perform('theme.changes', { theme: 'arcadia' }), false);
  assert.equal(none.asked.length, 0);
});

test('an answer is always one of the shapes', async () => {
  assert.deepEqual(answerOf({ ok: true, result: [1] }), { ok: true, result: [1] });
  assert.deepEqual(answerOf({ ok: false, error: 'It isn\'t there.' }), { ok: false, code: 'refused', error: 'It isn\'t there.' });
  assert.deepEqual(answerOf(null), { ok: false, code: 'gone', error: 'no answer' });
  assert.deepEqual(await app(['ask'], new Error('no app')).host.ask!('ask.open'), { ok: false, code: 'gone', error: 'no app' });
  assert.deepEqual(await app(['ask'], { ok: true, result: { chat: 'c1' } }).host.ask!('ask.open'), { ok: true, result: { chat: 'c1' } });
});

test('a piece of a talk and the AIs there are: the panel\'s alone, nothing drawn for them', () => {
  const { host } = app(['ask']);
  const heard: AskPush[] = [];
  let drawn = 0;
  host.onState(() => { drawn++; });
  const letGo = host.onAsk!((msg) => heard.push(msg));
  host.receive({ type: 'ask', chat: 'c1', rev: 4, add: [{ p: 1, text: 'Hel' }], more: 1 });
  host.receive({ type: 'ai', rows: [{ ai: 'here' }, 'x'] });
  assert.deepEqual(heard, [{ type: 'ask', chat: 'c1', rev: 4, add: [{ p: 1, text: 'Hel' }] }, { type: 'ai', rows: [{ ai: 'here' }] }]);
  host.receive({ type: 'ask', chat: 'c1', rev: -1, add: [] });
  assert.equal(askPush({ type: 'state' }), null);
  letGo();
  host.receive({ type: 'ai', rows: [] });
  assert.equal(heard.length, 2);
  assert.equal(drawn, 0);
  host.receive({ type: 'pageHosted', on: true });
  assert.equal(drawn, 1, '(a word that is drawn, for comparison)');
  // (The page's own message switch gives both to the host first, before anything of its drawing.)
  assert.match(read('app/shared/host/overlay.ts'), /msg\?\.type === 'ask' \|\| msg\?\.type === 'ai'\) \{ host\.receive\(msg\); return; \}/);
});

test('the model menu can restore Automatic and send a maker’s Thinking value', () => {
  const change = ASK['ai.model']!;
  assert.deepEqual(change({ ai: 'here', model: '' }), { ai: 'here', model: '' });
  const pick = { ai: 'here', model: 'maker/model:large', thinking: 'high' };
  assert.deepEqual(change({ ...pick, extra: 42 }), pick);
  assert.equal(change({ ...pick, model: '' }), null);
  assert.equal(change({ ...pick, thinking: 42 }), null);
  assert.equal(change({ ...pick, model: 'x y' }), null);
});
