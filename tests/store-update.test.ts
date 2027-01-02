// A version the browser's store approved, taken in while nobody is at the computer (extension/background/upgrade.ts
// `storeUpdate`): what it waits for, who says when, and what it does without Margin.app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINK_COMES_MS, storeUpdate, TRY_AGAIN_MS } from '../extension/background/upgrade.ts';

function copy({ linked = true, inUse = false }: { linked?: boolean, inUse?: boolean } = {}) {
  const world = { linked, inUse, alone: !linked, told: [] as string[], reloads: 0, timers: [] as { fn: () => void, ms: number }[] };
  const update = storeUpdate({
    inUse: async () => world.inUse,
    tell: (version) => { if (world.linked) world.told.push(version); return world.linked; },
    alone: () => world.alone,
    reload: () => { world.reloads++; },
    later: (fn, ms) => { world.timers.push({ fn, ms }); },
  });
  // The timers set so far run, and what they start.
  const pass = async () => {
    for (const { fn } of world.timers.splice(0)) fn();
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { world, update, pass };
}

test('linked, Margin.app is told of it and says when', async () => {
  const { world, update, pass } = copy();
  assert.equal(await update.take(), false, 'nothing waits');
  update.found('0.2.1');
  await pass();
  assert.deepEqual([world.told, world.reloads], [['0.2.1'], 0], 'told, and nothing of its own');
  world.inUse = true;
  assert.equal(await update.take(), false, 'a private page or a quick window is open, or something plays');
  world.inUse = false;
  assert.equal(await update.take(), true);
  assert.equal(world.reloads, 0, 'the answer goes out first');
  assert.equal(await update.take(), false, 'once');
  await pass();
  assert.equal(world.reloads, 1);
});

test('a link that comes back is told again, one that is being mended starts nothing', async () => {
  const { world, update, pass } = copy();
  update.link('linked');
  update.found('0.2.1');
  world.linked = false;
  update.link('reconnecting');
  await pass();
  assert.equal(world.reloads, 0);
  world.linked = true;
  update.link('linked');
  assert.deepEqual(world.told, ['0.2.1', '0.2.1']);
});

test('with no Margin.app it takes it in by itself, once nothing is in use', async () => {
  const { world, update, pass } = copy({ linked: false, inUse: true });
  update.found('0.2.1');
  assert.deepEqual(world.timers.map((t) => t.ms), [LINK_COMES_MS], 'a link may be on its way');
  await pass();
  assert.deepEqual([world.reloads, world.timers.map((t) => t.ms)], [0, [TRY_AGAIN_MS]], 'in use: later');
  update.link('off');
  await pass();
  assert.equal(world.reloads, 0);
  world.inUse = false;
  await pass();
  await pass();
  assert.equal(world.reloads, 1);
  await pass();
  assert.equal(world.reloads, 1, 'once');
});

test('a link that came meanwhile: Margin.app says when', async () => {
  const { world, update, pass } = copy({ linked: false });
  update.found('0.2.1');
  Object.assign(world, { linked: true, alone: false });
  update.link('linked');
  await pass();
  assert.deepEqual([world.reloads, world.told, world.timers.length], [0, ['0.2.1'], 0]);
  // …and goes away again: its turn.
  Object.assign(world, { linked: false, alone: true });
  update.link('off');
  await pass();
  await pass();
  assert.equal(world.reloads, 1);
});

test('what it can not read counts as in use, and a word that is no version is nothing', async () => {
  const update = storeUpdate({ inUse: async () => { throw new Error('gone'); }, tell: () => true, alone: () => false, reload: () => assert.fail('never'), later: () => assert.fail('never') });
  update.found(undefined);
  assert.equal(await update.take(), false);
  update.found('0.2.1');
  assert.equal(await update.take(), false);
});
