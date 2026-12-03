// The browser tests' runner on CI (.github/workflows/ci.yml, the macOS browser jobs): this shard's test files, one
// `node --test` each, one after another (as `--test-concurrency=1` ran them). With --retry (CI only; never locally), a
// file that fails is run once more on its own: a pass then is a flake (scripts/flaky.mts: a warning, the job's summary,
// test-results/flaky.json, to be recorded in tests/flaky.json); the job stays green. A second failure fails it.
// (DECISIONS.md, "The whole gate in CI".)
//
//   node scripts/ci-test-run.mts [--retry] [--shard k/n] file...
//
// The shard: the files spread by how long each took on CI (tests/ci-times.json, the seconds a run's "== times" line
// printed; a file not in it counts as the table's median), the longest first, each to the shard with the least so far; with
// no times, every n-th from the k-th of the files sorted (as node --test-shard picks them). Every shard's job works it
// out alike, so each file runs in exactly one.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noteFlake } from './flaky.mts';

/** This shard's files (see above), in name order; null when k/n makes no sense. */
export function shardOf(files: string[], k: number, n: number, times: Record<string, number> = {}): string[] | null {
  if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && k <= n)) return null;
  const sorted = [...new Set(files)].sort();
  const known = Object.values(times).filter((t) => typeof t === 'number' && t >= 0).sort((a, b) => a - b);
  if (!known.length) return sorted.filter((_, i) => i % n === k - 1);
  const median = known[Math.floor(known.length / 2)];
  const weight = (f: string) => (typeof times[f] === 'number' && times[f] >= 0 ? times[f] : median);
  const load = new Array<number>(n).fill(0);
  const mine: string[] = [];
  for (const f of [...sorted].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))) {
    const at = load.indexOf(Math.min(...load));
    load[at] += weight(f);
    if (at === k - 1) mine.push(f);
  }
  return mine.sort();
}

/** The names of the tests a `node --test` spec report failed (its "✖ failing tests:" list at the end), suites too. */
export function failedTests(report: string): string[] {
  const at = report.lastIndexOf('✖ failing tests:');
  if (at < 0) return [];
  return [...new Set([...report.slice(at).matchAll(/^\s*✖ (.+?) \(\d[\d.]*m?s\)$/gm)].map((m) => m[1]))];
}

export type FileRun = { ok: boolean, failed: string[], ms: number };
export type Outcome = { flakes: { file: string, tests: string[] }[], failures: { file: string, tests: string[] }[], times: { file: string, ms: number }[] };

/** Every file run in turn; with retry, one that fails runs once more: a pass then is a flake, a failure stays one. */
export async function runFiles(files: string[], run: (file: string) => Promise<FileRun>, { retry = false, log = console.log } = {}): Promise<Outcome> {
  const out: Outcome = { flakes: [], failures: [], times: [] };
  for (const file of files) {
    const first = await run(file);
    out.times.push({ file, ms: first.ms });
    if (first.ok) continue;
    if (!retry) { out.failures.push({ file, tests: first.failed }); continue; }
    log(`\n== ${file} failed (${first.failed.join('; ') || 'no test named'}): run once more on its own\n`);
    const again = await run(file);
    if (again.ok) out.flakes.push({ file, tests: first.failed });
    else out.failures.push({ file, tests: again.failed });
  }
  return out;
}

// One file: its output passed through as it comes, and the names of the tests it failed.
function runNode(file: string): Promise<FileRun> {
  const from = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', file], { stdio: ['ignore', 'pipe', 'pipe'] });
    let report = '';
    child.stdout.on('data', (d: Buffer) => { process.stdout.write(d); report += d.toString(); });
    child.stderr.on('data', (d: Buffer) => process.stderr.write(d));
    child.on('close', (code) => done({ ok: code === 0, failed: code === 0 ? [] : failedTests(report), ms: Date.now() - from }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const retry = args.includes('--retry');
  const shardAt = args.indexOf('--shard');
  const [k, n] = shardAt >= 0 ? args[shardAt + 1].split('/').map(Number) : [1, 1];
  const files = args.filter((a, i) => !a.startsWith('--') && (shardAt < 0 || i !== shardAt + 1));
  const timesFile = fileURLToPath(new URL('../tests/ci-times.json', import.meta.url));
  const mine = shardOf(files, k, n, existsSync(timesFile) ? JSON.parse(readFileSync(timesFile, 'utf8')) : {});
  if (!mine?.length) {
    console.error(`ci-test-run: no files for shard ${k}/${n} of ${files.length}`);
    process.exit(files.length ? 1 : 0);
  }
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `### ${mine.length} test files, shard ${k}/${n}\n\n`);
  const { flakes, failures, times } = await runFiles(mine, runNode, { retry });
  for (const f of flakes) noteFlake(f.file, f.tests);
  const timeList = times.map((t) => `${t.file.replace(/^tests\//, '')} ${Math.round(t.ms / 1000)} s`).join(', ');
  console.log(`\n== times: ${timeList}`);
  if (summary) {
    const lines = failures.length ? ['', `**Failed${retry ? ' twice' : ''}:**`, '', ...failures.map((f) => `- \`${f.file}\`: ${f.tests.join('; ') || '(no test named)'}`)] : [];
    appendFileSync(summary, `${[...lines, '', `Times: ${timeList}`].join('\n')}\n`);
  }
  if (flakes.length) console.log(`\n== flaky (passed when run again): ${flakes.map((f) => `${f.file} (${f.tests.join('; ')})`).join(', ')}`);
  if (failures.length) {
    console.log(`\n== failed: ${failures.map((f) => `${f.file} (${f.tests.join('; ')})`).join(', ')}`);
    process.exit(1);
  }
}
