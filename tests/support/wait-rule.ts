// The waiting rule's scanner (tests/wait-rule.test.ts runs it over the test sources; tests/support/wait.ts says the
// rule). Line-based on purpose: simple enough to trust, tested on snippets of each kind it catches and lets through.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Finding = { line: number, kind: 'helper' | 'sleep' | 'scale', text: string };

// A file's own sleep, until or eventually (or the shared names again): `const sleep = (ms) => …`, `function until(`.
const HELPER = /(?:^|[\s;{(])(?:(?:const|let|var)\s+(sleep|sleepMs|until|untilOr|eventually|elapse)\s*=\s*(?:async\s*)?(?:<[^=]*?>\s*)?(?:\(|\w+\s*=>)|(?:async\s+)?function\s*\*?\s*(sleep|sleepMs|until|untilOr|eventually|elapse)\s*[<(])/;
// A promise that only waits out a timer: `new Promise((r) => setTimeout(r, ms))`, `new Promise<void>(done => setTimeout(done, …))`.
const SLEEP = /new\s+Promise\s*(?:<[^>]*>)?\s*\(\s*\(?\s*(\w+)\s*(?::[^)]*)?\)?\s*=>\s*\{?\s*setTimeout\(\s*\1\s*[,)]/;
// The scale factor read again (wait.ts's SLOW is the one).
const SCALE = /process\.env\.MARGIN_E2E_SLOW|process\.env\[['"]MARGIN_E2E_SLOW['"]\]/;
const WAIT_FOR_TIMEOUT = /\bwaitForTimeout\s*\(/g;

/** What breaks the rule in one file's text: its own wait helpers, timer-only promises, its own read of the scale. */
export function scan(text: string): Finding[] {
  const out: Finding[] = [];
  text.split('\n').forEach((raw, i) => {
    const code = raw.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/\s.*$/, '');
    if (HELPER.test(code)) out.push({ line: i + 1, kind: 'helper', text: raw.trim() });
    else if (SLEEP.test(code)) out.push({ line: i + 1, kind: 'sleep', text: raw.trim() });
    if (SCALE.test(code)) out.push({ line: i + 1, kind: 'scale', text: raw.trim() });
  });
  return out;
}

/** How many times the text calls Playwright's `waitForTimeout(` (comments left out). */
export function countWaitForTimeout(text: string): number {
  return text.split('\n').map((raw) => raw.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/\s.*$/, '')).reduce((n, code) => n + (code.match(WAIT_FOR_TIMEOUT)?.length ?? 0), 0);
}

// What the rule covers: the tests' own sources, run in Node. Left out: the module itself (and its test, which sets
// MARGIN_E2E_SLOW on purpose), this scanner (and its test, whose snippets break the rule on purpose), fixtures, the e2e
// test site's pages, and the theme harness, bundled into a page (tests/theme/package.ts harnessScript), where Node's
// modules don't load.
export const ROOTS = ['tests', 'extension/engines'];
export const EXCLUDED = [
  /^tests\/support\/wait(\.test)?\.ts$/,
  /^tests\/support\/wait-rule\.ts$/,
  /^tests\/wait-rule\.test\.ts$/,
  /^tests\/fixtures\//,
  /^tests\/e2e\/site\/sites\//,
  /^tests\/theme\/harness\.ts$/,
];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git']);

/** Every file the rule covers, relative to `root`, sorted. Under extension/engines only the engines' tests/. */
export function testSources(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(root, dir))) {
      if (SKIP_DIRS.has(name)) continue;
      const rel = `${dir}/${name}`;
      if (statSync(join(root, rel)).isDirectory()) walk(rel);
      else if (/\.m?ts$/.test(name) && (rel.startsWith('tests/') || /\/tests\//.test(rel)) && !EXCLUDED.some((r) => r.test(rel))) out.push(rel);
    }
  };
  for (const r of ROOTS) walk(r);
  return out.sort();
}

/** Today's counts against the baseline: files over it (`more`), and files under it (`fewer`: the baseline to lower). */
export function againstBaseline(counts: Record<string, number>, baseline: Record<string, number>) {
  const more: string[] = [];
  const fewer: string[] = [];
  for (const [f, n] of Object.entries(counts)) if (n > (baseline[f] ?? 0)) more.push(`${f}: ${n} (baseline ${baseline[f] ?? 0})`);
  for (const [f, was] of Object.entries(baseline)) if ((counts[f] ?? 0) < was) fewer.push(`${f}: ${counts[f] ?? 0} (baseline ${was})`);
  return { more, fewer };
}

/** Each covered file's count of `waitForTimeout(` calls, files with none left out. */
export function waitForTimeoutCounts(root: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const rel of testSources(root)) {
    const n = countWaitForTimeout(readFileSync(join(root, rel), 'utf8'));
    if (n) counts[rel] = n;
  }
  return counts;
}
