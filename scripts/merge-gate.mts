// How a branch gets into main (2026-12-01 and 2026-12-03: every change through a pull request, CI the gate):
// through its pull request and main's merge queue, once its one required check, `CI result`, is green
// (.github/workflows/ci.yml: every job the change reaches passed). The Mac jobs run on our own Mac's runner
// (DECISIONS.md "The Mac jobs on our own Mac"); what a change reaches decides which run (scripts/ci-plan.mts).
//
// Said here: whether the change reaches the Mac at all (`mac`), and why. A change of Windows, documentation or the
// website alone runs no Mac job and waits for none; anything else (the shared core, the extension, the Mac app, the UI,
// the build, the tests, the workflows) does. `npm run gate` on a Mac is no longer required before main: run it to check
// a change yourself.
//
// `node scripts/merge-gate.mts [range]` (default `origin/main...HEAD`): says which, and why.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Windows-only: its shell and engine, its docs. (The shared core, the Chromium crate and the root Cargo.toml reach the Mac.)
const WINDOWS_ONLY = [/^app\/platforms\/windows\//, /^docs\/windows\//, /^docs\/HOSTED-WINDOWS-CHROMIUM\.md$/];
// Documentation: no code reads it.
const DOCS = [/^docs\/.+\.md$/, /^decisions\/.+\.md$/, /^[^/]+\.md$/];
// margin.style, with packages and a build of its own (website/site/README.md): nothing else reads its files.
const SITE = /^website\/site\//;
// The lock file, when the change's own crate is the only one that moves in it (the root Cargo.toml unchanged): what the
// Windows crate adds is built only for Windows, and CI builds the whole workspace `--locked` on Linux, Windows and the Mac.
const LOCK = /^Cargo\.lock$/;

export type Gate = { gate: 'queue'; mac: boolean; reasons: string[] };

export function mergeGate(files: string[]): Gate {
  const changed = files.map((f) => f.trim()).filter(Boolean);
  if (!changed.length) return { gate: 'queue', mac: true, reasons: ['no files changed: nothing to tell apart (the Mac jobs, to be safe)'] };
  const windows = changed.some((f) => WINDOWS_ONLY.some((re) => re.test(f)));
  const reaching = changed.filter((f) => {
    if (WINDOWS_ONLY.some((re) => re.test(f)) || DOCS.some((re) => re.test(f)) || SITE.test(f)) return false;
    if (LOCK.test(f)) return !windows || changed.includes('Cargo.toml');
    return true;
  });
  if (reaching.length) return { gate: 'queue', mac: true, reasons: reaching.map((f) => `${f}: can reach the Mac`) };
  return { gate: 'queue', mac: false, reasons: [`${windows ? 'Windows' : changed.some((f) => SITE.test(f)) ? 'the website' : 'documentation'} only: no Mac job`] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const range = process.argv[2] ?? 'origin/main...HEAD';
  const files = execFileSync('git', ['diff', '--name-only', range], { encoding: 'utf8' }).split('\n');
  const g = mergeGate(files);
  console.log(`through its pull request and main's merge queue, once \`CI result\` is green; ${g.mac ? 'the Mac jobs run (our own Mac\'s runner)' : 'no Mac job'} (${range})`);
  for (const r of g.reasons.slice(0, 20)) console.log(`  ${r}`);
  if (g.reasons.length > 20) console.log(`  … and ${g.reasons.length - 20} more`);
}
