// tests/support/motion.ts: motion checks judged or only logged (MARGIN_MOTION).
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { motion, motionLine, motionMode } from './motion.ts';

test('motionMode: MARGIN_MOTION when it says judge or log; unset, judge without CI and log under CI; anything else throws', () => {
  assert.equal(motionMode({}), 'judge');
  assert.equal(motionMode({ CI: '' }), 'judge');
  assert.equal(motionMode({ CI: 'false' }), 'judge');
  assert.equal(motionMode({ CI: '0' }), 'judge');
  assert.equal(motionMode({ CI: 'true' }), 'log');
  assert.equal(motionMode({ CI: '1' }), 'log');
  assert.equal(motionMode({ MARGIN_MOTION: '' , CI: 'true' }), 'log');
  assert.equal(motionMode({ MARGIN_MOTION: 'judge', CI: 'true' }), 'judge'); // CI's nightly run on our Mac
  assert.equal(motionMode({ MARGIN_MOTION: 'log' }), 'log');
  assert.throws(() => motionMode({ MARGIN_MOTION: 'off' }), /MARGIN_MOTION=off: judge or log/);
});

// A stand-in for node:test's context: runs the subtest at once, keeping its name, its diagnostics and what it threw.
function fakeContext() {
  const seen: { name: string, diagnostics: string[], error?: unknown }[] = [];
  const t = {
    async test(name: string, fn: (sub: TestContext) => Promise<void>) {
      const entry: (typeof seen)[number] = { name, diagnostics: [] };
      seen.push(entry);
      try {
        await fn({ diagnostic: (line: string) => entry.diagnostics.push(line) } as unknown as TestContext);
      } catch (error) {
        entry.error = error;
      }
    },
  } as unknown as TestContext;
  return { t, seen };
}

test('motion: a subtest named motion: <name>; under judge its failure is the subtest\'s, under log only a diagnostic', async () => {
  const judged = fakeContext();
  await motion(judged.t, 'slides in 300 ms', () => assert.ok(false, 'took 450 ms'), 'judge');
  assert.equal(judged.seen[0].name, 'motion: slides in 300 ms');
  assert.match(String((judged.seen[0].error as Error).message), /took 450 ms/);
  assert.deepEqual(judged.seen[0].diagnostics, []);

  const logged = fakeContext();
  const was = process.env.GITHUB_STEP_SUMMARY;
  delete process.env.GITHUB_STEP_SUMMARY;
  try {
    await motion(logged.t, 'slides in 300 ms', async () => { throw new Error('took\n450 ms'); }, 'log');
  } finally {
    if (was !== undefined) process.env.GITHUB_STEP_SUMMARY = was;
  }
  assert.equal(logged.seen[0].error, undefined);
  assert.deepEqual(logged.seen[0].diagnostics, ['motion (logged, not judged): slides in 300 ms: took 450 ms']);

  // A check that holds: nothing said, in either mode; what it gets is the subtest's own context.
  for (const mode of ['judge', 'log'] as const) {
    const fine = fakeContext();
    let ran = false;
    await motion(fine.t, 'fine', (sub) => { ran = typeof sub.diagnostic === 'function'; }, mode);
    assert.ok(ran);
    assert.equal(fine.seen[0].error, undefined);
    assert.deepEqual(fine.seen[0].diagnostics, []);
  }
});

test('motion under log: the line also in GITHUB_STEP_SUMMARY\'s file when it\'s set', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'margin-motion-'));
  const summary = join(dir, 'summary.md');
  writeFileSync(summary, '');
  const was = process.env.GITHUB_STEP_SUMMARY;
  process.env.GITHUB_STEP_SUMMARY = summary;
  try {
    const { t } = fakeContext();
    await motion(t, 'frames paced', () => { throw new Error('a 90 ms gap'); }, 'log');
    assert.equal(readFileSync(summary, 'utf8'), `${motionLine('frames paced', new Error('a 90 ms gap'))}\n`);
  } finally {
    if (was === undefined) delete process.env.GITHUB_STEP_SUMMARY;
    else process.env.GITHUB_STEP_SUMMARY = was;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('motion in node:test itself: a failing motion check fails the file under judge, passes it with the line logged under log', () => {
  const dir = mkdtempSync(join(tmpdir(), 'margin-motion-'));
  try {
    const file = join(dir, 'sample.test.ts');
    writeFileSync(file, [
      `import { test } from 'node:test';`,
      `import assert from 'node:assert/strict';`,
      `import { motion } from ${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'motion.ts')).href)};`,
      `test('a behaviour', async (t) => {`,
      `  assert.equal(1 + 1, 2);`,
      `  await motion(t, 'the slide', () => assert.ok(false, 'a 70 ms gap'));`,
      `});`,
    ].join('\n'));
    const run = (MARGIN_MOTION: string) => {
      const env: NodeJS.ProcessEnv = { ...process.env, MARGIN_MOTION };
      delete env.GITHUB_STEP_SUMMARY;
      delete env.NODE_TEST_CONTEXT; // its own run, not a child of this one
      return spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], { env, encoding: 'utf8' });
    };
    const judged = run('judge');
    assert.equal(judged.status, 1, judged.stdout);
    assert.match(judged.stdout, /not ok \d+ - motion: the slide/);
    const logged = run('log');
    assert.equal(logged.status, 0, logged.stdout);
    assert.match(logged.stdout, /ok \d+ - motion: the slide/);
    assert.match(logged.stdout, /# motion \(logged, not judged\): the slide: a 70 ms gap/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
