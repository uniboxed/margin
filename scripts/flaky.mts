// Flaky tests on CI: a test file (or a WebKit host scenario) that failed, then passed when run once more on its own
// (scripts/ci-test-run.mts, tools/webkit-host/run.sh with MARGIN_TEST_RETRY=1). The job stays green; the flake is
// told loudly (a warning on the run, the job's summary) and written to test-results/flaky.json, which the job uploads.
// tests/flaky.json, checked in, is the list over time: CI never commits it, a person records a run's flakes with
//
//   node scripts/flaky.mts record --run <run id>      (the run's test-results artifacts, through gh)
//   node scripts/flaky.mts record <flaky.json>...     (files already downloaded)
//   node scripts/flaky.mts note <file> [test]...      (CI: one flake, from a harness that's not node --test)
//
// (DECISIONS.md, "The whole gate in CI".)
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** One flake as a job saw it (test-results/flaky.json holds a list of them). */
export type Flake = { file: string, tests: string[], date: string, run: string, job: string };
/** One entry of tests/flaky.json: a test (or a whole file, test ''), when it was first and last seen flaking, where. */
export type FlakyEntry = { file: string, test: string, firstSeen: string, lastSeen: string, runIds: string[] };

const LIST = fileURLToPath(new URL('../tests/flaky.json', import.meta.url));
const OUT = 'test-results/flaky.json';

/** A run's flakes merged into the list: one entry per file and test, its dates widened, its run ids kept once each. */
export function mergeFlaky(list: FlakyEntry[], flakes: Flake[]): FlakyEntry[] {
  const out = list.map((e) => ({ ...e, runIds: [...e.runIds] }));
  for (const f of flakes) {
    for (const test of f.tests.length ? f.tests : ['']) {
      let e = out.find((x) => x.file === f.file && x.test === test);
      if (!e) out.push(e = { file: f.file, test, firstSeen: f.date, lastSeen: f.date, runIds: [] });
      if (f.date < e.firstSeen) e.firstSeen = f.date;
      if (f.date > e.lastSeen) e.lastSeen = f.date;
      if (f.run && !e.runIds.includes(f.run)) e.runIds.push(f.run);
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.test.localeCompare(b.test));
}

/** A flake told: a warning on the run, a line in the job's summary, added to test-results/flaky.json. */
export function noteFlake(file: string, tests: string[], env: NodeJS.ProcessEnv = process.env): Flake {
  const flake: Flake = { file, tests, date: new Date().toISOString().slice(0, 10), run: env.GITHUB_RUN_ID ?? '', job: env.SUITE ?? env.GITHUB_JOB ?? '' };
  console.log(`::warning title=Flaky test (passed when run again)::${file}: ${tests.join('; ') || '(no test named)'}`);
  mkdirSync('test-results', { recursive: true });
  // (Read as it is, none there an empty list: never checked first and read after, which a change between the two would
  // race: CodeQL js/file-system-race.)
  let had: Flake[] = [];
  try {
    had = JSON.parse(readFileSync(OUT, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  writeFileSync(OUT, `${JSON.stringify([...had, flake], null, 2)}\n`);
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `- **Flaky** (failed, then passed when run again): \`${file}\`: ${tests.join('; ') || '(no test named)'}. `
      + `Record it: \`node scripts/flaky.mts record --run ${flake.run || '<run id>'}\`\n`);
  }
  return flake;
}

function flakyFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && d.name === 'flaky.json').map((d) => join(d.parentPath, d.name));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'note') {
    const [file, ...tests] = rest;
    if (!file) throw new Error('usage: flaky.mts note <file> [test]...');
    noteFlake(file, tests);
  } else if (cmd === 'record') {
    let files = rest;
    if (rest[0] === '--run') {
      const dir = mkdtempSync(join(tmpdir(), 'margin-flaky-'));
      try { execFileSync('gh', ['run', 'download', rest[1], '--pattern', 'test-results-*', '--dir', dir], { stdio: 'inherit' }); } catch { /* none uploaded */ }
      files = flakyFiles(dir);
    }
    const flakes: Flake[] = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as Flake[]);
    const list: FlakyEntry[] = JSON.parse(readFileSync(LIST, 'utf8'));
    writeFileSync(LIST, `${JSON.stringify(mergeFlaky(list, flakes), null, 2)}\n`);
    console.log(`tests/flaky.json: ${flakes.length} flake(s) recorded${flakes.map((f) => `\n  ${f.file}: ${f.tests.join('; ') || '(whole file)'}`).join('')}`);
  } else {
    console.error('usage: flaky.mts record (--run <id> | <flaky.json>...) | note <file> [test]...');
    process.exit(2);
  }
}
