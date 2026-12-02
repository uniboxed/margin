// CI's browser-test runner (scripts/ci-test-run.mts): the shard, the failing tests read from a spec report, and the
// retry: a file that fails then passes is a flake (the job green), one that fails twice a failure, none run again
// without --retry; and a run's flakes merged into tests/flaky.json (scripts/flaky.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { failedTests, runFiles, shardOf, type FileRun } from '../scripts/ci-test-run.mts';
import { mergeFlaky, type FlakyEntry } from '../scripts/flaky.mts';

test('the shard: the files sorted, every n-th from the k-th; nothing for a k/n that makes no sense', () => {
  const files = ['e.ts', 'a.ts', 'd.ts', 'b.ts', 'c.ts'];
  assert.deepEqual(shardOf(files, 1, 3), ['a.ts', 'd.ts']);
  assert.deepEqual(shardOf(files, 2, 3), ['b.ts', 'e.ts']);
  assert.deepEqual(shardOf(files, 3, 3), ['c.ts']);
  assert.deepEqual([1, 2, 3].flatMap((k) => shardOf(files, k, 3) ?? []).sort(), [...files].sort());
  for (const [k, n] of [[0, 3], [4, 3], [Number.NaN, 2]]) assert.equal(shardOf(files, k, n), null);
});

test('the shard by CI\'s times: the longest first, each to the shard with the least; every file in exactly one', () => {
  const times = { 'a.ts': 100, 'b.ts': 60, 'c.ts': 50, 'd.ts': 40, 'e.ts': 10 };
  // a (100) → 1, b (60) → 2, c (50) → 3, d (40) → 3 (50 the least), e (10) → 2 (60 against 90 and 100).
  const shards = [1, 2, 3].map((k) => shardOf(['e.ts', 'd.ts', 'c.ts', 'b.ts', 'a.ts'], k, 3, times)!);
  assert.deepEqual(shards, [['a.ts'], ['b.ts', 'e.ts'], ['c.ts', 'd.ts']]);
  // A file with no time counts as the table's median (50): a → 1, b → 2, new → 2 (60 against 100).
  const withNew = [1, 2].map((k) => shardOf(['a.ts', 'b.ts', 'new.ts'], k, 2, times)!);
  assert.deepEqual(withNew, [['a.ts'], ['b.ts', 'new.ts']]);
  // Times for none of the files: every n-th, as before.
  assert.deepEqual(shardOf(['x.ts', 'y.ts', 'z.ts'], 2, 2, {}), ['y.ts']);
});

test('the failing tests: read from the report\'s list at the end, nested ones too, each once', () => {
  const report = [
    '✖ early output that looks like a failure (3ms)',
    'ℹ fail 2',
    '✖ failing tests:',
    '',
    'test at tests/theme/x.test.ts:10:1',
    '✖ the sidebar lined up (1234.5ms)',
    '  AssertionError: ...',
    '',
    'test at tests/theme/x.test.ts:20:3',
    '  ✖ a nested check (12ms)',
    '✖ the sidebar lined up (1234.5ms)',
  ].join('\n');
  assert.deepEqual(failedTests(report), ['the sidebar lined up', 'a nested check']);
  assert.deepEqual(failedTests('✔ all good (2ms)'), []);
});

// A runner whose files pass or fail by a script of results, one per run, in order.
function scripted(results: Record<string, boolean[]>) {
  const calls: string[] = [];
  const run = async (file: string): Promise<FileRun> => {
    calls.push(file);
    const ok = results[file].shift() ?? true;
    return { ok, failed: ok ? [] : [`${file} check`], ms: 5 };
  };
  return { run, calls };
}
const quiet = { log: () => {} };

test('retry: a file that fails then passes is a flake, the run not failed; one that fails twice is a failure', async () => {
  const { run, calls } = scripted({ 'a.ts': [true], 'b.ts': [false, true], 'c.ts': [false, false] });
  const out = await runFiles(['a.ts', 'b.ts', 'c.ts'], run, { retry: true, ...quiet });
  assert.deepEqual(calls, ['a.ts', 'b.ts', 'b.ts', 'c.ts', 'c.ts']);
  assert.deepEqual(out.flakes, [{ file: 'b.ts', tests: ['b.ts check'] }]);
  assert.deepEqual(out.failures, [{ file: 'c.ts', tests: ['c.ts check'] }]);
  assert.deepEqual(out.times.map((t) => t.file), ['a.ts', 'b.ts', 'c.ts']);
});

test('no retry (locally): a failure is a failure at once, nothing run again', async () => {
  const { run, calls } = scripted({ 'a.ts': [false, true], 'b.ts': [true] });
  const out = await runFiles(['a.ts', 'b.ts'], run, quiet);
  assert.deepEqual(calls, ['a.ts', 'b.ts']);
  assert.deepEqual(out.flakes, []);
  assert.deepEqual(out.failures, [{ file: 'a.ts', tests: ['a.ts check'] }]);
});

test('tests/flaky.json: a run\'s flakes merged in, one entry per file and test, dates widened, run ids once', () => {
  const list: FlakyEntry[] = [{ file: 'tests/theme/x.test.ts', test: 'old one', firstSeen: '2026-12-01', lastSeen: '2026-12-01', runIds: ['1'] }];
  const merged = mergeFlaky(list, [
    { file: 'tests/theme/x.test.ts', tests: ['old one', 'new one'], date: '2026-12-02', run: '2', job: 'theme 1 of 3' },
    { file: 'tests/theme/x.test.ts', tests: ['old one'], date: '2026-12-02', run: '2', job: 'theme 1 of 3' },
    { file: 'tools/webkit-host fast-keys', tests: [], date: '2026-12-03', run: '3', job: 'macos' },
  ]);
  assert.deepEqual(merged, [
    { file: 'tests/theme/x.test.ts', test: 'new one', firstSeen: '2026-12-02', lastSeen: '2026-12-02', runIds: ['2'] },
    { file: 'tests/theme/x.test.ts', test: 'old one', firstSeen: '2026-12-01', lastSeen: '2026-12-02', runIds: ['1', '2'] },
    { file: 'tools/webkit-host fast-keys', test: '', firstSeen: '2026-12-03', lastSeen: '2026-12-03', runIds: ['3'] },
  ]);
  assert.deepEqual(list[0].runIds, ['1'], 'the list given is left as it was');
});

test('tests/flaky.json is a list of entries', () => {
  const list = JSON.parse(readFileSync(new URL('./flaky.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(list));
  for (const e of list) assert.deepEqual(Object.keys(e).sort(), ['file', 'firstSeen', 'lastSeen', 'runIds', 'test']);
});
