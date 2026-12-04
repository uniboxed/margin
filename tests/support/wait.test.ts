// tests/support/wait.ts: the tests' one way to wait.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLOW, scaled, until, untilOr, eventually, elapse, tick } from './wait.ts';

// The module again with MARGIN_E2E_SLOW set to `value` (read once, at load: a fresh copy, by its own query).
let copies = 0;
async function withSlow(value: string | undefined) {
  const was = process.env.MARGIN_E2E_SLOW;
  if (value === undefined) delete process.env.MARGIN_E2E_SLOW;
  else process.env.MARGIN_E2E_SLOW = value;
  try {
    return await import(`./wait.ts?slow=${++copies}`) as typeof import('./wait.ts');
  } finally {
    if (was === undefined) delete process.env.MARGIN_E2E_SLOW;
    else process.env.MARGIN_E2E_SLOW = was;
  }
}

test('SLOW and scaled: MARGIN_E2E_SLOW, at least 1; anything else is 1', async () => {
  assert.equal(scaled(250), 250 * SLOW);
  const ten = await withSlow('10');
  assert.equal(ten.SLOW, 10);
  assert.equal(ten.scaled(2000), 20000);
  assert.equal((await withSlow('1.5')).scaled(1000), 1500);
  for (const v of [undefined, '', '0', '-2', '0.5', 'fast']) assert.equal((await withSlow(v)).SLOW, 1, `MARGIN_E2E_SLOW=${v}`);
});

test('until: resolves with what the check gave once it\'s truthy, checking at once and then again', async () => {
  let n = 0;
  assert.equal(await until(() => ++n >= 3 && 'ready', { interval: 1 }), 'ready');
  assert.equal(n, 3);
  n = 0;
  assert.deepEqual(await until(async () => (++n === 1 ? { id: 7 } : null)), { id: 7 }, 'at once: no wait first');
  assert.equal(n, 1);
});

test('until: on timeout throws, naming what it waited for and the scaled time', async () => {
  const started = Date.now();
  await assert.rejects(until(() => false, { timeout: 30, interval: 5, what: 'the page' }), (e: Error) => {
    assert.match(e.message, new RegExp(`^waited ${30 * SLOW} ms \\(30 ms × MARGIN_E2E_SLOW ${SLOW}\\) for the page$`));
    return true;
  });
  assert.ok(Date.now() - started >= 30 * SLOW, 'not before its time');
  await assert.rejects(until(() => 0, { timeout: 1 }), /for a condition$/, 'said even when nothing names it');
});

test('until: the timeout is scaled (MARGIN_E2E_SLOW=10: a condition that comes after the unscaled cap still counts)', async () => {
  const { until: slowUntil } = await withSlow('10');
  const at = Date.now() + 60;
  assert.equal(await slowUntil(() => Date.now() >= at, { timeout: 40, interval: 5 }), true);
});

test('until: a check that throws ends the wait with its error (eventually is the one for assertions)', async () => {
  await assert.rejects(until(() => { throw new Error('broken check'); }), /broken check/);
});

test('untilOr: false on timeout instead of throwing; what the check gave when it comes', async () => {
  assert.equal(await untilOr(() => null, { timeout: 20, interval: 5 }), false);
  assert.equal(await untilOr(() => 0, { timeout: 1 }), false);
  let n = 0;
  assert.equal(await untilOr(() => ++n === 2 && 42, { interval: 1 }), 42);
  const { untilOr: slowUntilOr } = await withSlow('10');
  const at = Date.now() + 60;
  assert.equal(await slowUntilOr(() => Date.now() >= at, { timeout: 40, interval: 5 }), true, 'scaled too');
});

test('eventually: retries a throwing assertion until it passes, resolving with what it returned', async () => {
  let n = 0;
  const got = await eventually(() => { n++; assert.ok(n >= 3, `try ${n}`); return n * 10; }, { interval: 1 });
  assert.equal(got, 30);
  assert.equal(await eventually(async () => 'at once'), 'at once');
});

test('eventually: on timeout throws the last error again, not the first', async () => {
  let n = 0;
  await assert.rejects(eventually(() => { n++; throw new Error(`failure ${n}`); }, { timeout: 25, interval: 5 }), (e: Error) => {
    assert.equal(e.message, `failure ${n}`);
    assert.ok(n > 1, `tried more than once (${n})`);
    return true;
  });
});

test('eventually: the timeout is scaled', async () => {
  const { eventually: slowEventually } = await withSlow('10');
  const at = Date.now() + 60;
  assert.equal(await slowEventually(() => { assert.ok(Date.now() >= at); return 'late'; }, { timeout: 40, interval: 5 }), 'late');
});

test('elapse: real time, never scaled, and only with a reason', async () => {
  const { elapse: slowElapse } = await withSlow('10');
  // The timer it sets, seen (and run at once).
  const real = globalThis.setTimeout;
  const asked: (number | undefined)[] = [];
  globalThis.setTimeout = ((fn: () => void, ms?: number) => { asked.push(ms); return real(fn, 0); }) as typeof setTimeout;
  try {
    await slowElapse(40, 'a timer under test');
  } finally {
    globalThis.setTimeout = real;
  }
  assert.deepEqual(asked, [40], 'its own 40 ms, not 40 × 10');
  const started = Date.now();
  await elapse(30, 'real time');
  assert.ok(Date.now() - started >= 29, 'it does wait');
  assert.throws(() => elapse(5, ''), /say why/);
  assert.throws(() => elapse(5, '  '), /say why/);
});

test('tick: what\'s queued runs (promise jobs, a due zero timer), nothing later does', async () => {
  const seen: string[] = [];
  void Promise.resolve().then(() => seen.push('job'));
  setTimeout(() => seen.push('zero'), 0);
  const later = setTimeout(() => seen.push('later'), 50);
  await tick();
  assert.deepEqual(seen, ['job', 'zero']);
  clearTimeout(later);
});
