// extension/engines/webkit/safari/foreground.ts: one offscreen document kept open (the extension's process held at
// foreground priority), against a fake browser API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fakeBrowser } from '../../../../../tests/fake-browser.ts';
import { manifestFor } from '../../../../../scripts/build.ts';

let open = false;
let refuse: string | null = null;
const made: { url: string, reasons: string[], justification: string }[] = [];
const offscreen = {
  hasDocument: async () => open,
  createDocument: async (options: { url: string, reasons: string[], justification: string }) => {
    await Promise.resolve();
    if (refuse) throw new Error(refuse);
    if (open) throw new Error('only a single offscreen document may be created');
    made.push(options);
    open = true;
  },
};
const api: { offscreen?: typeof offscreen } = { offscreen };
globalThis.chrome = fakeBrowser(api);

const { keepForeground, PAGE } = await import('../foreground.ts');
const reset = () => { open = false; refuse = null; made.length = 0; api.offscreen = offscreen; };

test('foreground: one blank page made, said once, and not again while it is open', async () => {
  reset();
  const notes: string[] = [];
  assert.equal(await keepForeground((l) => notes.push(l)), true);
  assert.deepEqual(made.map((m) => m.url), [PAGE]);
  assert.ok(made[0].reasons.length && made[0].justification);
  assert.deepEqual(notes, ['extension process kept in front (an offscreen document)']);
  assert.equal(await keepForeground((l) => notes.push(l)), true, 'a background loaded again finds it open');
  assert.equal(made.length, 1);
  assert.equal(notes.length, 1);
});

test('foreground: two calls at once make one', async () => {
  reset();
  const [a, b] = await Promise.all([keepForeground(), keepForeground()]);
  assert.deepEqual([a, b], [true, true]);
  assert.equal(made.length, 1);
});

test('foreground: one made meanwhile elsewhere counts as open; a refusal is said and is false', async () => {
  reset();
  const notes: string[] = [];
  api.offscreen = { ...offscreen, hasDocument: async () => false };
  open = true; // another load of the background made it between the look and the ask
  assert.equal(await keepForeground((l) => notes.push(l)), true);
  assert.equal(notes.length, 0);
  reset();
  refuse = 'the extension is not loaded';
  assert.equal(await keepForeground((l) => notes.push(l)), false);
  assert.deepEqual(notes, ['extension process not kept in front: the extension is not loaded']);
  refuse = null;
  assert.equal(await keepForeground(), true, 'asked again later, made');
});

test('foreground: a Safari without the API (before 27.3) does nothing', async () => {
  reset();
  delete api.offscreen;
  assert.equal(await keepForeground(() => assert.fail('nothing said')), false);
  assert.equal(made.length, 0);
});

test("foreground: the page is in the build, runs nothing, and Safari's manifest asks for the API (Chrome's doesn't)", () => {
  const page = new URL(`../../../../${PAGE}`, import.meta.url);
  assert.ok(existsSync(page), PAGE);
  assert.doesNotMatch(readFileSync(page, 'utf8'), /<script/i);
  assert.ok(manifestFor('safari').permissions.includes('offscreen'));
  assert.ok(!manifestFor('chrome').permissions.includes('offscreen'));
});
