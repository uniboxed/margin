// Personal commands, feature switches and the hand-off between the sidebar and the core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainState } from './ui/plain-state.ts';
import { addOnCommands, addOns, type AddOn } from '../app/shared/ui/add-ons.ts';
import { ASK } from '../app/shared/ui/ask/messages.ts';
import { addOnRunner } from '../app/shared/ui/behaviors/add-on-run.ts';
import { paletteItems } from '../app/shared/ui/view-model.ts';
import type { Rt } from '../app/shared/ui/runtime.ts';

const row: AddOn = { id: 'add-abc', revision: 3, kind: 'steps', name: 'Morning mail', place: 'command', key: 'M', icon: 'work', on: true };
const ask: AddOn = { ...row, id: 'add-ask', kind: 'ask', name: 'Translate' };
const code: AddOn = { ...row, id: 'add-clock', kind: 'code', name: 'Clock' };

test('an app without add-ons has no personal commands, even with old saved rows and Ask on', () => {
  const state = { ...plainState({}), commands: { list: [] }, addOns: [row, ask, code] };
  for (const features of [undefined, { ask: true }, { ask: true, addOns: false }]) {
    assert.deepEqual(addOns(state, features), []);
    assert.deepEqual(addOnCommands(state, features), []);
    for (const query of ['new add-on', 'morning mail', 'translate', 'clock']) {
      const rows = paletteItems(state, { windowId: 1, palette: { open: true, query } }, { app: true, features });
      assert.ok(!rows.some(r => r.id.startsWith('cmd:personal-')));
    }
  }
});

test('with add-ons enabled, actions work without Ask and saved questions need it', () => {
  const state = { addOns: [row, ask, code] };
  assert.deepEqual(addOns(state, { ask: true, addOns: true }), [row, ask, code]);
  assert.deepEqual(addOns(state, { addOns: true }), [row, code]);
  for (const off of ['smartIntelligence', 'smartAsk']) {
    assert.deepEqual(addOns({ ...state, settings: { [off]: false } }, { ask: true, addOns: true }), [row, code]);
  }
  assert.deepEqual(ASK['ask.send']({ addOn: ask.id, revision: 3, text: 'Do something else', about: ['t4'] }), { addOn: ask.id, revision: 3 });
  assert.equal(ASK['ask.send']({ addOn: ask.id }), null);
});

test('a command-only add-on keeps its menu even when off, and a press carries no request', () => {
  const state = { ...plainState({}), commands: { list: [] }, addOns: [row] };
  const items = (query: string, os = 'mac') => paletteItems(state, { windowId: 1, palette: { open: true, query } }, { app: true, os, features: { addOns: true } });
  assert.ok(items('new add-on').some(r => r.id === 'cmd:personal-new'));
  const pressed = items('morning mail').find(r => r.id === 'cmd:personal-press-' + row.id)!;
  assert.equal(pressed.keys, '⌃⌥⇧M');
  assert.equal(items('morning mail', 'win').find(r => r.id === pressed.id)?.keys, 'Ctrl+Alt+Shift+M');
  assert.deepEqual(pressed.action, { run: [{ name: 'personal', arg: { verb: 'press', id: row.id, revision: 3 } }] });
  const off = addOnCommands({ addOns: [{ ...row, on: false }] }, { addOns: true });
  assert.deepEqual(off.map(c => c.command), ['personal-new', 'personal-menu']);
});

test('a press waits for a real answer, runs once, and offers one Undo after the last action', async () => {
  const calls: any[] = [];
  const question = { id: 'ask-1', title: 'Open this page?', text: 'example.com', main: { words: 'Open' } };
  const host = { async send(type: string, arg: any) {
    calls.push([type, arg]);
    if (type === 'addOn.run') return { run: 'abc', busy: true, question };
    if (arg.yes) return { run: 'abc', busy: true, do: { do: '1.0', type: 'newTab', payload: { url: 'https://example.com' } } };
    if (type === 'newTab') return { tabId: 'page' };
    if (arg.did) return { run: 'abc', busy: false, undo: true };
    return { run: 'abc', busy: false };
  } };
  let action: any, prompt: any;
  const rt = { host, state: {}, ui: {}, windowId: () => 1, setUi: (a: any) => { prompt = a.prompt; },
    showToast: (_: string, t: any) => { action = t.action; return 'toast'; }, hideToast() {} } as unknown as Rt;
  const runner = addOnRunner(rt);
  const first = runner.run(row);
  await runner.run(row);
  assert.deepEqual(calls.map(c => c[0]), ['addOn.run']);
  assert.equal(prompt.actions[0].label, 'Cancel');
  assert.equal(runner.respond('another', 'allow'), false);
  assert.equal(runner.respond(prompt.id, 'allow'), true);
  await first;
  assert.deepEqual(calls.map(c => c[0]), ['addOn.run', 'addOn.next', 'newTab', 'addOn.next']);
  assert.equal(calls[3][1].result.tabId, 'page');
  assert.equal(action.label, 'Undo');
  action.run();
  assert.equal(calls[4][1].takeBack, true);
  await Promise.resolve();
  const again = runner.run(row);
  await Promise.resolve();
  assert.equal(action.label, 'Stop');
  action.run();
  await again;
  assert.equal(calls.at(-1)[1].stop, true);
  assert.equal(calls.filter(c => c[0] === 'newTab').length, 1);
});

test('a saved request goes through Ask with its revision and no page text', async () => {
  let open = false, sent = false;
  const host = {
    async askScript() { assert.ok(open); return {}; },
    async ask(name: string, arg: any) {
      assert.equal(name, 'ask.send');
      assert.deepEqual(arg, { addOn: ask.id, revision: ask.revision });
      sent = true;
      return { ok: true };
    },
  };
  const rt = { host, state: {}, behaviors: { ask: { compose() { open = true; return true; } } } } as unknown as Rt;
  await addOnRunner(rt).run(ask);
  assert.ok(sent);
});
