// The tests' waiting rule kept (tests/support/wait.ts, TESTING.md "Waiting"): no test file defines its own sleep,
// until or eventually, waits out a bare timer or reads MARGIN_E2E_SLOW itself; and Playwright's fixed waits
// (`waitForTimeout`) only go down: tests/wait-rule-baseline.json has each file's count today, a file with more fails,
// one with fewer fails until its entry is lowered too (so the count ratchets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { againstBaseline, countWaitForTimeout, scan, testSources, waitForTimeoutCounts } from './support/wait-rule.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = 'tests/wait-rule-baseline.json';
const kinds = (text: string) => scan(text).map((f) => f.kind);

test('the scanner: a file\'s own sleep, until or eventually', () => {
  assert.deepEqual(kinds('const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));'), ['helper']);
  assert.deepEqual(kinds('const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));'), ['helper']);
  assert.deepEqual(kinds('async function until(test: () => unknown, ms = 2000) {'), ['helper']);
  assert.deepEqual(kinds('    const until = async <T>(what: string, check: () => Promise<T>, ms = 10_000): Promise<T> => {'), ['helper']);
  assert.deepEqual(kinds('const until = async <T,>(check: () => T | Promise<T>, { timeout = 5000 } = {}) => {'), ['helper']);
  assert.deepEqual(kinds('async function eventually<R>(check: () => Promise<R>, ms = 2000): Promise<R> {'), ['helper']);
  assert.deepEqual(kinds('    const eventually = async <T,>(check: () => T | Promise<T>, ms = 3000 * SLOW) => {'), ['helper']);
  assert.deepEqual(kinds('export function elapse(ms) {'), ['helper'], 'the shared names again');
});

test('the scanner: a promise that only waits out a timer, under any name or none', () => {
  assert.deepEqual(kinds('const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));'), ['sleep']);
  assert.deepEqual(kinds('const later = (ms: number) => new Promise((r) => setTimeout(r, ms));'), ['sleep']);
  assert.deepEqual(kinds('const tick = () => new Promise((r) => setTimeout(r, 5));'), ['sleep']);
  assert.deepEqual(kinds('  await new Promise((r) => setTimeout(r, 0));'), ['sleep']);
  assert.deepEqual(kinds('  for (let i = 0; i < 20 && !ready(); i++) await new Promise((resolve) => setTimeout(resolve, 5));'), ['sleep']);
  assert.deepEqual(kinds('    return new Promise<void>((done) => setTimeout(done, materials));'), ['sleep']);
  assert.deepEqual(kinds('await new Promise(r => setTimeout(r, 30));'), ['sleep']);
  assert.deepEqual(kinds('await new Promise((r) => { setTimeout(r, 30); });'), ['sleep']);
});

test('the scanner: the scale factor read again', () => {
  assert.deepEqual(kinds('const SLOW = Math.max(1, Number(process.env.MARGIN_E2E_SLOW) || 1);'), ['scale']);
  assert.deepEqual(kinds('for (let i = 0; i < 5 * Math.max(1, Number(process.env[\'MARGIN_E2E_SLOW\']) || 1); i++) {'), ['scale']);
});

test('the scanner: what it lets through', () => {
  for (const line of [
    'await elapse(50, \'a negative check: nothing happens within it\');',
    'await until(() => ready(), { what: \'ready\' });',
    'const until = Date.now() + ms;', // a deadline, not a helper
    'const after = await readIndex(env, key);',
    'const wait = <A,>(fn: (arg: A) => unknown, arg?: A) => page.waitForFunction(fn, arg, { timeout: 3000 * SLOW });', // a condition
    'const pa = answers.wait(a, 1300);',
    'const tick = () => { const now = frames.splice(0); for (const f of now) f(); };', // a fake's frames, run by hand
    // A page's own waits (in page.evaluate: Node's modules don't load there): a frame, then a timer.
    'await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50))));',
    'setTimeout(() => { up = true; }, 60);',
    '// const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); (said in a comment)',
    'const SLOW = 400; // a slow host\'s answer, not the scale',
  ]) assert.deepEqual(scan(line), [], line);
});

test('the scanner: each finding\'s line', () => {
  const found = scan('import x from \'y\';\n\nconst sleep = (ms) => new Promise((r) => setTimeout(r, ms));\nawait sleep(5);\n');
  assert.deepEqual(found.map((f) => [f.line, f.kind]), [[3, 'helper']]);
});

test('the scanner: waitForTimeout counted in code, not comments', () => {
  assert.equal(countWaitForTimeout('await page.waitForTimeout(50);\nawait p.waitForTimeout (10); await p.waitForTimeout(1);\n// page.waitForTimeout(5)\n'), 3);
});

test('the files the rule covers: the tests\' own sources, not the module, fixtures, the test site\'s pages or the page-side harness', () => {
  const files = testSources(ROOT);
  for (const f of ['tests/link.test.ts', 'tests/theme/arcadia.test.ts', 'tests/e2e/chrome-build.test.ts', 'tests/e2e/site/server.ts', 'tests/support/frames.ts', 'extension/engines/webkit/safari/tests/onboarding.test.ts']) {
    assert.ok(files.includes(f), `covers ${f}`);
  }
  for (const f of files) assert.doesNotMatch(f, /^tests\/support\/wait(\.test)?\.ts$|^tests\/fixtures\/|^tests\/e2e\/site\/sites\/|^tests\/theme\/harness\.ts$|^tests\/wait-rule\.test\.ts$/, f);
  assert.ok(files.every((f) => f.startsWith('tests/') || /^extension\/engines\/.*\/tests\//.test(f)), 'under extension/, only the engines\' tests');
});

test('no test file waits its own way (tests/support/wait.ts: until, untilOr, eventually, elapse, tick, SLOW, scaled)', () => {
  const broken = testSources(ROOT).flatMap((f) => scan(readFileSync(join(ROOT, f), 'utf8')).map((x) => `${f}:${x.line} (${x.kind}) ${x.text}`));
  assert.deepEqual(broken, [], 'use tests/support/wait.ts instead (TESTING.md, "Waiting")');
});

test('the baseline: more than it fails, fewer than it fails too (lower it), a new file with any is more', () => {
  assert.deepEqual(againstBaseline({ 'a.ts': 2, 'b.ts': 1 }, { 'a.ts': 2, 'b.ts': 1 }), { more: [], fewer: [] });
  assert.deepEqual(againstBaseline({ 'a.ts': 3 }, { 'a.ts': 2 }), { more: ['a.ts: 3 (baseline 2)'], fewer: [] });
  assert.deepEqual(againstBaseline({ 'a.ts': 2, 'new.ts': 1 }, { 'a.ts': 2 }), { more: ['new.ts: 1 (baseline 0)'], fewer: [] });
  assert.deepEqual(againstBaseline({ 'a.ts': 1 }, { 'a.ts': 2 }), { more: [], fewer: ['a.ts: 1 (baseline 2)'] });
  assert.deepEqual(againstBaseline({}, { 'gone.ts': 4 }), { more: [], fewer: ['gone.ts: 0 (baseline 4)'] }, 'none left (or the file gone): its entry dropped');
});

test('waitForTimeout only goes down: each file at its baseline, no new file with one', () => {
  const baseline: Record<string, number> = JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8'));
  const { more, fewer } = againstBaseline(waitForTimeoutCounts(ROOT), baseline);
  assert.deepEqual(more, [], 'a new fixed wait: wait for a condition instead (page.waitForFunction, until, eventually), or elapse(ms, why) for real time on purpose');
  assert.deepEqual(fewer, [], `fewer fixed waits: well done; lower these entries in ${BASELINE} (or drop a file's entry at 0)`);
});
