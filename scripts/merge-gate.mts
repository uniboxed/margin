// Which check a branch needs before it's merged into main (decided by Tirth, 2026-11-30: the two sessions shouldn't queue
// behind one Mac's 27-minute gate when a change can't reach the Mac at all).
//
// - `ci`: every file it changes is Windows-only or documentation. GitHub's CI on its pull request runs everything such
//   a change can reach (scripts/ci-plan.mts: the type check and unit tests on Linux, Rust on Linux with both Windows
//   targets and on Windows itself; the Mac app's jobs don't run for Windows' own shell, which can't reach them). It's merged
//   once every check of its pull request is green, through the pull request.
// - `local`: anything else (the shared core, the extension, the Mac app, the UI, the build, the tests, the workflows):
//   `npm run gate` on a Mac before main, as always. Only a real Mac runs the app's end-to-end checks against macOS's
//   window server, which a CI virtual machine is too slow for. Several branches ready at once are merged together and
//   gated once.
//
// `node scripts/merge-gate.mts [range]` (default `origin/main...HEAD`): says which, and why.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Windows-only: its shell and engine, its docs. (The shared core, the Chromium crate and the root Cargo.toml reach the Mac.)
const WINDOWS_ONLY = [/^app\/platforms\/windows\//, /^docs\/windows\//, /^docs\/HOSTED-WINDOWS-CHROMIUM\.md$/];
// Documentation: no code reads it.
const DOCS = [/^docs\/.+\.md$/, /^[^/]+\.md$/];
// The lock file, when the change's own crate is the only one that moves in it (the root Cargo.toml unchanged): what the
// Windows crate adds is built only for Windows, and CI builds the whole workspace `--locked` on Linux, Windows and the Mac.
const LOCK = /^Cargo\.lock$/;

export type Gate = { gate: 'ci' | 'local'; reasons: string[] };

export function mergeGate(files: string[]): Gate {
  const changed = files.map((f) => f.trim()).filter(Boolean);
  if (!changed.length) return { gate: 'local', reasons: ['no files changed: nothing to tell apart (the gate, to be safe)'] };
  const windows = changed.some((f) => WINDOWS_ONLY.some((re) => re.test(f)));
  const reaching = changed.filter((f) => {
    if (WINDOWS_ONLY.some((re) => re.test(f)) || DOCS.some((re) => re.test(f))) return false;
    if (LOCK.test(f)) return !windows || changed.includes('Cargo.toml');
    return true;
  });
  if (reaching.length) return { gate: 'local', reasons: reaching.map((f) => `${f}: can reach the Mac`) };
  return { gate: 'ci', reasons: [windows ? 'Windows-only and documentation: its pull request\'s CI' : 'documentation only: its pull request\'s CI'] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const range = process.argv[2] ?? 'origin/main...HEAD';
  const files = execFileSync('git', ['diff', '--name-only', range], { encoding: 'utf8' }).split('\n');
  const g = mergeGate(files);
  console.log(g.gate === 'ci' ? `ci: merge through its pull request once every check is green (${range})` : `local: npm run gate on a Mac before main (${range})`);
  for (const r of g.reasons.slice(0, 20)) console.log(`  ${r}`);
  if (g.reasons.length > 20) console.log(`  … and ${g.reasons.length - 20} more`);
}
