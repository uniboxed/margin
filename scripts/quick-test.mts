#!/usr/bin/env node
// npm run test:quick: the fast tier, for while you work, run before each commit. By default it's LIGHT: the build, the
// type checks and the unit tests a change can reach, about a minute. The heavy parts the change reaches (the theme tests,
// the Swift checks, the Rust checks, changed e2e files) are left to CI, which runs them once on the same Mac's runner
// (CLAUDE.md: CI is the check; running them here too only doubles the Mac's work). They're listed at the end. Run them
// here with --full (all of them, as this tier did before 2026-12-04) or one at a time (--theme, --swift, --rust, --e2e):
// to reproduce a CI failure, or for what CI can't run.
//
// What changed: this branch's commits since it left main (git merge-base), plus whatever is
// staged, unstaged or untracked. Then:
// - always: the build (dist/, 0.6 s) and the type checks (tsc, 1 s each: the code, and the tests
//   and tools, tsconfig.tests.json);
// - JS tests (tests/*.test.ts, tests/security/, tests/theme/): those whose imports reach a
//   changed file, followed through every relative import; tests that name a changed non-JS
//   file (a theme's HTML or CSS, the new-tab page); every theme test when a theme changed;
//   and any changed test file itself (theme tests two at a time: three and four made the drag tests flaky);
// - Swift (app/platforms/macos/, each engine's app side in app/engines/, app/shared/connector/, tools/app-tests): the app's unit checks (compiled on every
//   core; the randomized runs cut to 50 and 80 from 300 and 1000; the gate runs them all);
// - Margin's own updates (their code, on the Mac or in margin-core): with --swift, npm run test:updates too;
// - Rust (*.rs, Cargo.toml, Cargo.lock, rustfmt.toml): npm run test:rust, all of it (format, clippy, tests, the Windows check);
// - e2e test files that changed, run on their own (source changes leave e2e to the gate);
// - what the quick tier never runs is listed at the end (WebKit host, the app's e2e, the e2e
//   suite), so you know what the gate still has to say.
//
// Options: --base REF (compare with REF instead of main), --files a b … (these files instead of
// git's), --all (every quick test), --dry (print the plan, run nothing), --full (the heavy parts too), --theme, --swift,
// --rust, --e2e (that heavy part too).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const started = Date.now();
const rel = (p: string) => relative(ROOT, p).split('\\').join('/');
const git = (...a: string[]) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

// ---- what changed ----------------------------------------------------------------------------
function changedFiles() {
  const listed = option('--files') !== null ? args.slice(args.indexOf('--files') + 1).filter((a) => !a.startsWith('--')) : null;
  if (listed) return listed;
  const baseRef = option('--base') ?? 'main';
  const base = git('merge-base', 'HEAD', baseRef) || git('rev-parse', 'HEAD');
  return [...new Set([
    ...lines(git('diff', '--name-only', base, 'HEAD')),
    ...lines(git('diff', '--name-only', '--cached')),
    ...lines(git('diff', '--name-only')),
    ...lines(git('ls-files', '--others', '--exclude-standard')),
  ])];
}

// ---- the JS import graph ----------------------------------------------------------------------
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'xcode', 'site']);
function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(m?[jt]s)$/.test(name)) out.push(p);
  }
  return out;
}
const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
// package.json "imports" (`#engine`, `#engine/capabilities`): as Node resolves them unbuilt, to their `default`,
// which reaches every engine's modules.
const IMPORTS: Record<string, string | Record<string, string>> = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).imports ?? {};
function resolveImport(from: string, spec: string): string | null {
  if (spec.startsWith('#')) { const to = IMPORTS[spec]; const target = typeof to === 'string' ? to : to?.default; return target ? resolve(ROOT, target) : null; }
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, `${base}.mts`, `${base}.js`, `${base}.mjs`, join(base, 'index.ts')]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}
const graph = new Map<string, Set<string>>(); // file → files it imports
const texts = new Map<string, string>();
for (const f of [...walk(join(ROOT, 'extension')), ...walk(join(ROOT, 'app')), ...walk(join(ROOT, 'tests')), ...walk(join(ROOT, 'scripts')), ...walk(join(ROOT, 'cloud'))]) {
  const text = readFileSync(f, 'utf8');
  texts.set(f, text);
  const deps = new Set<string>();
  for (const m of text.matchAll(IMPORT)) { const r = resolveImport(f, m[1] ?? m[2] ?? m[3]); if (r) deps.add(r); }
  graph.set(f, deps);
}
const reachCache = new Map<string, Set<string>>();
function reach(file: string): Set<string> { // every file `file` imports, directly or not
  if (reachCache.has(file)) return reachCache.get(file)!;
  const seen = new Set<string>(); const stack = [file];
  while (stack.length) { const f = stack.pop()!; for (const d of graph.get(f) ?? []) if (!seen.has(d)) { seen.add(d); stack.push(d); } }
  reachCache.set(file, seen);
  return seen;
}

// ---- the plan -----------------------------------------------------------------------------------
const UNIT = readdirSync(join(ROOT, 'tests')).filter((n) => n.endsWith('.test.ts')).map((n) => join(ROOT, 'tests', n));
// The tests' shared helpers' own tests (tests/support/: the waits).
UNIT.push(...readdirSync(join(ROOT, 'tests/support')).filter((n) => n.endsWith('.test.ts')).map((n) => join(ROOT, 'tests/support', n)));
// Tests next to what they test: each engine's and browser's own (extension/engines/**/tests/*.test.ts), run with the unit tests.
UNIT.push(...walk(join(ROOT, 'extension/engines')).filter((f) => /\/tests\/[^/]+\.test\.ts$/.test(rel(f))));
const SECURITY = existsSync(join(ROOT, 'tests/security')) ? readdirSync(join(ROOT, 'tests/security')).filter((n) => n.endsWith('.test.ts')).map((n) => join(ROOT, 'tests/security', n)) : [];
const THEME = readdirSync(join(ROOT, 'tests/theme')).filter((n) => n.endsWith('.test.ts')).map((n) => join(ROOT, 'tests/theme', n));
const E2E = readdirSync(join(ROOT, 'tests/e2e')).filter((n) => n.endsWith('.test.ts')).map((n) => join(ROOT, 'tests/e2e', n));

const all = flag('--all');
const changed = all ? [] : changedFiles();
const abs = changed.map((f) => resolve(ROOT, f));
const why = new Map<string, string>(); // test → the first reason it was picked
const pick = (t: string, reason: string) => { if (!why.has(t)) why.set(t, reason); };

const changedJs = abs.filter((f) => /\.m?[jt]s$/.test(f) && !`/${rel(f)}`.includes('/tests/e2e/'));
// Non-JS files the JS side loads: a theme's HTML and CSS, the new-tab page, manifests, fixtures
// (never Swift or docs, which comments mention without testing them).
const changedOther = abs.filter((f) => !/\.m?[jt]s$/.test(f) && /^(extension|app\/shared\/(host|ui)|tests\/fixtures)\//.test(rel(f)) && !/\.(swift|md)$/.test(f));
for (const t of [...UNIT, ...SECURITY, ...THEME]) {
  if (all) { pick(t, 'all'); continue; }
  if (abs.includes(t)) { pick(t, 'changed'); continue; }
  const r = reach(t);
  const hit = changedJs.find((f) => r.has(f));
  if (hit) { pick(t, `imports ${rel(hit)}`); continue; }
  // A non-JS file a test (or what it imports) names: a theme's HTML/CSS, the new-tab page, a fixture.
  // (Named by the test or its helpers in tests/: source modules naming a page's path don't test it.)
  const names = [t, ...r].filter((f) => rel(f).startsWith('tests/')).map((f) => texts.get(f) ?? '').join('\n');
  const named = changedOther.find((f) => { const r2 = rel(f); const tail = r2.split('/').slice(-2).join('/'); return tail.includes('/') && names.includes(tail); });
  if (named) pick(t, `names ${rel(named)}`);
}
// A theme changed (any of its files): every theme and security test, and the unit tests about themes.
const themeChanged = changed.some((f) => f.startsWith('app/shared/ui/'));
if (themeChanged) for (const t of [...THEME, ...SECURITY, ...UNIT.filter((u) => /theme/.test(basename(u)))]) pick(t, 'a theme or the UI runtime changed');
// The themes server (cloud/): its tests, whatever changed there (its SQL and wrangler.toml too).
if (changed.some((f) => f.startsWith('cloud/'))) for (const t of UNIT.filter((u) => basename(u).startsWith('cloud-'))) pick(t, 'the themes server changed');
// The build's inputs: the build and manifest tests.
if (changed.some((f) => /^(extension|app\/shared\/(host|ui))\/|^scripts\/build\.ts$|^package\.json$/.test(f))) {
  for (const n of ['build.test.ts', 'manifest.test.ts']) { const t = join(ROOT, 'tests', n); if (existsSync(t)) pick(t, 'the build\'s inputs changed'); }
}
// (The app's Swift: app/platforms/macos/, each engine's app side (app/engines/), the connector, and the Swift tests.)
const swift = all || changed.some((f) => /^(app\/platforms\/macos|app\/engines|app\/shared\/connector|tools\/app-tests|tools\/screen-tests\/apps)\//.test(f));
// (Margin's own updates: a stand-in made of the app's update code, updated for real. docs/UPDATES.md.)
const updates = all || changed.some((f) => /^(app\/platforms\/macos\/updates|app\/shared\/core\/src\/updates|tools\/update-tests)\/|^scripts\/(updates\.mts|sparkle\.sh)$/.test(f));
// (The Rust workspace: any crate's source or the workspace's own files.)
// (And the theme store's vectors, which margin-core's tests read: cloud/themes/vectors.json.)
const rust = all || changed.some((f) => /\.rs$|(^|\/)Cargo\.(toml|lock)$|^rustfmt\.toml$|^cloud\/themes\/vectors\.json$/.test(f));
const e2eFiles = all ? [] : E2E.filter((t) => abs.includes(t));
const notRun: string[] = [];
if (changed.some((f) => /^(extension|app\/shared\/(host|ui)|tests\/e2e)\//.test(f)) && !e2eFiles.length) notRun.push('the e2e suite (npm run test:e2e)');
if (changed.some((f) => /^(extension|app\/shared\/ui|tools\/webkit-host)\//.test(f))) notRun.push('the WebKit host (npm run test:webkit)');
if (swift) notRun.push('the app\'s e2e checks (tools/app-tests/run.sh e2e)');

const sel = (list: string[]) => list.filter((t) => why.has(t));
// Light by default: the heavy parts the change reaches go to CI unless asked for here (--full, or each by its flag).
const full = flag('--full');
const want = { theme: full || flag('--theme'), swift: full || flag('--swift'), rust: full || flag('--rust'), e2e: full || flag('--e2e') };
const reached = { unit: sel([...UNIT, ...SECURITY]), theme: sel(THEME), e2e: e2eFiles, swift, updates, rust };
const plan = { unit: reached.unit, theme: want.theme ? reached.theme : [], e2e: want.e2e ? reached.e2e : [], swift: want.swift && reached.swift, updates: want.swift && reached.updates, rust: want.rust && reached.rust };
const toCi: string[] = [];
if (reached.theme.length && !want.theme) toCi.push(`the theme tests (${reached.theme.length} files; --theme)`);
if (reached.swift && !want.swift) toCi.push('the Swift unit checks (--swift)');
if (reached.updates && !want.swift) toCi.push('Margin updated for real (--swift, or npm run test:updates)');
if (reached.rust && !want.rust) toCi.push('the Rust checks (--rust)');
if (reached.e2e.length && !want.e2e) toCi.push(`the changed e2e files (${reached.e2e.length}; --e2e)`);

console.log(`quick tests: ${all ? 'everything quick' : `${changed.length} changed file(s)`}${option('--base') ? ` since ${option('--base')}` : ''}`);
const planned = new Set([...plan.unit, ...plan.theme]);
for (const [t, reason] of [...why].sort()) if (planned.has(t)) console.log(`  ${rel(t)}  (${reason})`);
if (plan.swift) console.log('  Swift unit checks (the app\'s Swift or its tests changed)');
if (plan.updates) console.log('  Margin updated for real (its update code changed)');
if (plan.rust) console.log('  Rust checks (a crate or the workspace changed)');
for (const t of plan.e2e) console.log(`  ${rel(t)}  (changed)`);
if (!planned.size && !plan.swift && !plan.updates && !plan.rust && !plan.e2e.length) console.log('  no unit tests reach these changes: the build and the type checks only');
if (toCi.length) console.log(`  left to CI (light; --full runs them here): ${toCi.join('; ')}`);
if (flag('--dry')) process.exit(0);

// ---- run -------------------------------------------------------------------------------------------
const results: { label: string, ok: boolean, s: string }[] = [];
function step(label: string, cmd: string, cmdArgs: string[], env: Record<string, string> = {}) {
  const t0 = Date.now();
  process.stdout.write(`\n== ${label}\n`);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
  const ok = r.status === 0;
  results.push({ label, ok, s: ((Date.now() - t0) / 1000).toFixed(1) });
  return ok;
}
// The steps that are POSIX sh scripts: run as they are where the OS runs them; on Windows through a sh (PATH's, else Git
// for Windows' own), or not run, saying so. The Swift checks are macOS's only.
const windows = process.platform === 'win32';
const windowsSh = windows
  ? ['sh', join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'bin', 'sh.exe')].find((c) => spawnSync(c, ['-c', 'exit 0'], { stdio: 'ignore' }).status === 0) ?? null
  : null;
function script(label: string, path: string, scriptArgs: string[], env: Record<string, string> = {}) {
  if (!windows) return step(label, path, scriptArgs, env);
  if (!windowsSh) { notRun.push(`${label} (no sh here for ${rel(path)})`); return true; }
  return step(label, windowsSh, [path, ...scriptArgs], env);
}
const node = process.execPath;
const quiet = ['--test-reporter=dot'];
let ok = step('build', node, [join(ROOT, 'scripts/build.ts')]);
ok = step('type check', node, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', '.']) && ok;
ok = step('type check (tests and tools)', node, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.tests.json']) && ok;
if (plan.unit.length) ok = step(`unit (${plan.unit.length} files)`, node, ['--test', ...quiet, ...plan.unit.map(rel)]) && ok;
if (plan.theme.length) ok = step(`theme (${plan.theme.length} files)`, node, ['--test', ...quiet, '--test-concurrency=2', ...plan.theme.map(rel)]) && ok;
if (plan.swift && windows) notRun.push('the Swift unit checks (macOS only)');
else if (plan.swift) ok = step('Swift unit checks', join(ROOT, 'tools/app-tests/run.sh'), ['unit'], { WINDOW_RUNS: process.env.WINDOW_RUNS ?? '50', VISIBLE_RUNS: process.env.VISIBLE_RUNS ?? '80' }) && ok;
if (plan.updates && windows) notRun.push('Margin updated for real (macOS only)');
else if (plan.updates) ok = step('Margin updated for real', node, [join(ROOT, 'tools/update-tests/run.mts')]) && ok;
if (plan.rust) ok = script('Rust checks', join(ROOT, 'scripts/rust-test.sh'), []) && ok;
if (plan.e2e.length) ok = step(`e2e (${plan.e2e.length} changed files)`, node, ['--test', ...quiet, '--test-concurrency=2', ...plan.e2e.map(rel)]) && ok;

console.log('\n== quick tests: ' + (ok ? 'passed' : 'FAILED') + ` in ${((Date.now() - started) / 1000).toFixed(1)} s`);
for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.label} (${r.s} s)`);
if (toCi.length) console.log(`  left to CI (light; --full runs them here): ${toCi.join('; ')}`);
if (notRun.length) console.log(`  never run by this tier (CI runs them): ${notRun.join('; ')}`);
process.exit(ok ? 0 : 1);
