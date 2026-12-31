#!/usr/bin/env node
// CI's plan (.github/workflows/ci.yml, the `changes` job): from the files a change touches, which checks it can
// reach, and the browser jobs' matrices, with the theme tests scoped to what the change reaches. Each browser test runs
// where its engine is the real one, and no further: the theme tests in Chromium and the end-to-end tests on Linux
// runners (plenty of them); on our own Mac (its three runners also hold the app's own two jobs) only the theme tests in
// WebKit, Safari's engine, and the end-to-end tests that link Chrome to Margin.app (those that skip anywhere but a Mac),
// in three jobs when they all run. (`npm run gate` still runs every engine on the Mac.)
//
// - the workflow, the lockfiles, the build script or this plan changed, a nightly run, by hand, or no base to compare
//   with: everything, every theme, both engines;
// - a theme's folder changed (app/shared/ui/themes/<id>/): that theme's own browser tests (tests/theme/<id>.test.ts) and
//   its entries in the tests that loop over the themes (those calling themesInScope), nobody else's; the theme kit's
//   example (skills/margin-theme/template/, tests/theme/example.test.ts) the same;
// - what the theme suite's code reaches changed (app/shared/ui/, app/shared/host/, the harness and helpers in
//   tests/theme/, the fixtures, or any module those import): the theme-agnostic browser tests (every
//   tests/theme/*.test.ts but a theme's own) against the reference theme (MARGIN_TEST_THEMES=reference: Arcadia,
//   tests/theme/package.ts themesInScope);
// - a theme test file itself changed: that file, in every theme it has.
// The cheap check of every theme package with no browser (tests/security/packages.test.ts: caps, sanitizer, the
// parts an imported theme needs) is in npm test, which every change to the extension reaches.
//
// Usage: git diff --name-only BASE HEAD | node scripts/ci-plan.mts [--everything]
// With GITHUB_OUTPUT set it writes the job's outputs there (and a summary to GITHUB_STEP_SUMMARY); else it prints the
// plan as JSON.
import { existsSync, readFileSync, readdirSync, statSync, appendFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shardOf } from './ci-test-run.mts';
import { PACKAGE_THEMES, arcadiaBuilt } from '../app/shared/ui/themes/packages.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The workflow itself, the lockfiles, the shared build script and this plan reach everything.
const ALL = /^(\.github\/workflows\/ci\.yml|package(-lock)?\.json|tsconfig(\.tests)?\.json|scripts\/(build|look-parts)\.ts|scripts\/ci-(plan|queue)\.mts)$/;
// (Unit tests read some of the app's files too: the Chromium crate's extension id, the host page; and npm test
// type-checks tools/ and the browser tests. The end-to-end tests
// load the built extension and the host page, their site, harness and fixtures, the tests' shared waits
// (tests/support/), and build the connector for the Chromium relay's test.)
const REACH = {
  // (DECISIONS.md and decisions/: tests/decisions.test.ts keeps them, decisions/README.md.)
  unit: /^(extension|app|tests|types|scripts|skills|tools|decisions)\/|^DECISIONS\.md$/,
  e2e: /^(extension|app\/shared\/(host|connector|ui)|types|scripts|tests\/(e2e|fixtures|support))\/|^tests\/fake-app\.ts$/,
  rust: /\.rs$|(^|\/)Cargo\.(toml|lock)$|^rustfmt\.toml$|^scripts\/rust-test\.sh$|^tests\/fixtures\//,
  app: /^(app|tools|extension|tests\/fixtures)\/|\.swift$/,
};
// Windows' own shell (app/platforms/windows/): never the Mac app's.
const WINDOWS_SHELL = /^app\/platforms\/windows\//;
// Margin for Windows end to end (app/platforms/windows/e2e/, on a Windows runner): what margin.exe --hosted is built from
// and drives (the shell, the shared core, the page and its host, the connector and the Chromium crate, the extension in
// Edge), the Rust build's own files, and the plan.
const WINDOWS_E2E = /^(app\/platforms\/windows|app\/shared\/(core|host|ui|connector)|app\/engines\/chromium|extension|types)\/|(^|\/)Cargo\.(toml|lock)$/;
const TEST_FILE = /^[a-z0-9-]+\.test\.ts$/;

const listTests = (root: string, dir: string): string[] => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((n) => TEST_FILE.test(n)).sort().map((n) => `${dir}/${n}`) : []);

// Every module the theme suite's code can load: what tests/theme/ imports (the harness is bundled by path, so every
// file there is a start), and all of app/shared/ui/ (preview.test.ts bundles from it by name), followed through every
// relative import and package.json's own (#engine).
const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.m?[jt]s$/.test(name)) out.push(p);
  }
  return out;
}
// package.json "imports" (`#engine`, `#engine/capabilities`): every engine's target (a bundle picks one).
function resolveImport(from: string, spec: string, root: string): string[] {
  if (spec.startsWith('#')) {
    // package.json's "imports": a path, or a path per condition.
    const to: string | Record<string, string> | undefined = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).imports?.[spec];
    return to ? (typeof to === 'string' ? [to] : Object.values(to)).map((t) => resolve(root, t)).filter((t) => existsSync(t)) : [];
  }
  if (!spec.startsWith('.')) return [];
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, base.replace(/\.js$/, '.ts'), join(base, 'index.ts')]) if (existsSync(c) && statSync(c).isFile()) return [c];
  return [];
}
export function themeSuiteReach(root = ROOT) {
  const seen = new Set<string>();
  const stack = [...walk(join(root, 'tests/theme')), ...walk(join(root, 'app/shared/ui'))];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) for (const r of resolveImport(f, m[1] ?? m[2] ?? m[3], root)) if (!seen.has(r)) stack.push(r);
  }
  return new Set([...seen].map((f) => relative(root, f).split('\\').join('/')));
}

/** One browser job: its files (run by scripts/ci-test-run.mts), MARGIN_TEST_THEMES, MARGIN_TEST_ENGINES, its shard, and
 * whether it builds the connector (Rust) for the end-to-end tests that link Chrome to the app. */
export type BrowserJob = { suite: string, kind: 'theme' | 'e2e' | 'mac', files: string, themes: string, engines: string, shard: string, rust: boolean };
export type Plan = {
  unit: boolean, e2e: boolean, rust: boolean, rust_mac: boolean, app: boolean, windows_e2e: boolean,
  browsers_any: boolean, browsers_linux_any: boolean,
  themes: { files: string[], scope: string, why: string },
  /** The Mac's browser jobs: the theme tests in WebKit, and the Mac's own end-to-end tests. */
  browsers: { include: BrowserJob[] },
  /** Linux's: the theme tests in Chromium, and every other end-to-end test. */
  browsers_linux: { include: BrowserJob[] },
};

// How many jobs the browser tests are spread over when they all run (each file in one, by how long it took:
// tests/ci-times.json). WebKit's half takes about 100 minutes with 31 themes: one job for each of our Mac's three
// runners, about 35 minutes each. More would only wait (of GitHub's Macs, a fork's, an organization has five at once: a
// run that asked for eight had jobs never acquired, run 46901996656, 2026-12-02).
const LINUX_SHARDS = 4;
const MAC_SHARDS = 3;
const FILES_A_SHARD = 25;
const TIMES: Record<string, number> = JSON.parse(readFileSync(join(ROOT, 'tests/ci-times.json'), 'utf8'));

// The looks on Arcadia's window (ui/themes/packages.ts ARCADIA_LOOKS): the test of them all, and two that stand for them.
const LOOKS_TEST = 'tests/theme/looks.test.ts';
const LOOKS_SAMPLE = ['fluent', 'dots'];

// The theme kit's example, a theme with a layout of its own (tests/theme/package.ts EXAMPLE).
const EXAMPLE = { id: 'my-theme', folder: 'skills/margin-theme/template/', test: 'tests/theme/example.test.ts' };

export function plan(files: string[], { everything = false, root = ROOT } = {}): Plan {
  const all = everything || files.some((f) => ALL.test(f));
  const reaches = (re: RegExp) => all || files.some((f) => re.test(f));
  const unit = reaches(REACH.unit);
  const e2e = reaches(REACH.e2e);
  const rust = reaches(REACH.rust);
  // Rust on a Mac (scripts/rust-test.sh there: margin-ffi's macOS parts, the system's sorter, the connector's socket):
  // any Rust change but Windows' own shell's, which the Linux and Windows jobs build and test.
  const rust_mac = all || files.some((f) => REACH.rust.test(f) && !WINDOWS_SHELL.test(f));
  // (Windows' own shell can't reach the Mac app: its Rust is built and tested by the Rust jobs, on Linux and Windows.)
  const app = all || files.some((f) => REACH.app.test(f) && !WINDOWS_SHELL.test(f));
  const windows_e2e = reaches(WINDOWS_E2E);

  const themeTests = listTests(root, 'tests/theme');
  const own = new Map([...PACKAGE_THEMES.map((id): [string, string] => [id, `tests/theme/${id}.test.ts`]), [EXAMPLE.id, EXAMPLE.test] as [string, string]].filter(([, f]) => themeTests.includes(f)));
  const owns = new Set(own.values());
  // (The looks' own test takes the themes given too, but has nothing for the kit's example.)
  const looped = themeTests.filter((f) => f !== LOOKS_TEST && readFileSync(join(root, f), 'utf8').includes('themesInScope('));
  const agnostic = themeTests.filter((f) => !owns.has(f));

  let themes: Plan['themes'];
  if (all) themes = { files: themeTests, scope: '', why: everything ? 'everything runs' : 'the workflow, a lockfile, the build or the plan changed' };
  else {
    const inFolder = (id: string) => files.some((f) => f.startsWith(id === EXAMPLE.id ? EXAMPLE.folder : `app/shared/ui/themes/${id}/`));
    const inTheme = (f: string) => ['looks', ...PACKAGE_THEMES].some((id) => f.startsWith(`app/shared/ui/themes/${id}/`));
    // (What the looks on Arcadia's window share (themes/looks/) changed: held up by two of them, one with a bar across
    // the window and one without, and all of them in their own test.)
    const changedThemes = [...PACKAGE_THEMES, EXAMPLE.id].filter((id) => inFolder(id) || (inFolder('looks') && LOOKS_SAMPLE.includes(id)));
    const changedTests = files.filter((f) => themeTests.includes(f));
    const reach = themeSuiteReach(root);
    const runtime = files.filter((f) => !inTheme(f) && !themeTests.includes(f) && (reach.has(f)
      || /^(app\/shared\/ui|app\/shared\/host|tests\/fixtures|tests\/theme)\//.test(f)
      || /^app\/shared\/ui\/themes\/[^/]+$/.test(f)
      || /\/OverlayWebView\.swift$/.test(f)));
    const picked = new Set<string>();
    if (runtime.length) for (const f of agnostic) picked.add(f);
    for (const id of changedThemes) { if (own.has(id)) picked.add(own.get(id)!); for (const f of looped) picked.add(f); }
    // (A look is Arcadia's window with its own rules over it: Arcadia's changed, each is checked too.)
    if (changedThemes.some((id) => arcadiaBuilt(id)) && themeTests.includes(LOOKS_TEST)) picked.add(LOOKS_TEST);
    for (const f of changedTests) picked.add(f);
    // A looped test changed itself: in every theme. Else the reference theme (if the runtime changed) and the themes changed.
    const scope = changedTests.some((f) => f === LOOKS_TEST || looped.includes(f)) ? '' : [runtime.length ? 'reference' : null, ...changedThemes].filter(Boolean).join(',');
    const why = [
      runtime.length ? `the theme suite's code changed (${runtime.slice(0, 3).join(', ')}${runtime.length > 3 ? ', …' : ''}): the theme-agnostic tests` : null,
      changedThemes.length ? `theme folders changed (${changedThemes.join(', ')}): their own tests` : null,
      changedTests.length ? `theme tests changed (${changedTests.join(', ')})` : null,
    ].filter(Boolean).join('; ') || 'nothing the theme tests load changed';
    const list = themeTests.filter((f) => picked.has(f));
    themes = { files: list, scope, why };
  }

  const linux: BrowserJob[] = [];
  const mac: BrowserJob[] = [];
  const scoped = (label: string) => (themes.scope ? `${label}, ${themes.scope}` : label);
  const shards = (files: string[], most: number) => Math.min(most, Math.ceil(files.length / FILES_A_SHARD));
  const of = (k: number, n: number) => (n > 1 ? ` ${k} of ${n}` : '');
  const linuxShards = shards(themes.files, LINUX_SHARDS);
  for (let k = 1; k <= linuxShards; k++) {
    linux.push({ suite: scoped(`theme in Chromium${of(k, linuxShards)}`), kind: 'theme', files: themes.files.join(' '), themes: themes.scope, engines: 'chromium', shard: `${k}/${linuxShards}`, rust: false });
  }
  // The end-to-end tests that need a Mac say so themselves (skipped where process.platform isn't darwin): on the Mac.
  const e2eTests = e2e ? listTests(root, 'tests/e2e') : [];
  const macOnly = e2eTests.filter((f) => /process\.platform !== 'darwin'/.test(readFileSync(join(root, f), 'utf8')));
  const elsewhere = e2eTests.filter((f) => !macOnly.includes(f));
  if (elsewhere.length) linux.push({ suite: 'end to end', kind: 'e2e', files: elsewhere.join(' '), themes: '', engines: '', shard: '1/1', rust: false });
  const macFiles = [...themes.files, ...macOnly];
  const macShards = shards(macFiles, MAC_SHARDS);
  for (let k = 1; k <= macShards; k++) {
    // (The connector is built where the tests that link Chrome to it land: the runner's own spread, scripts/ci-test-run.mts.)
    const mine = shardOf(macFiles, k, macShards, TIMES)!;
    const links = mine.some((f) => macOnly.includes(f));
    const suite = [mine.some((f) => !macOnly.includes(f)) ? scoped(`theme in WebKit${of(k, macShards)}`) : null, links ? 'Chrome linking to Margin.app' : null].filter(Boolean).join(', ');
    mac.push({ suite, kind: 'mac', files: macFiles.join(' '), themes: themes.scope, engines: 'webkit', shard: `${k}/${macShards}`, rust: links });
  }
  return { unit, e2e, rust, rust_mac, app, windows_e2e, browsers_any: mac.length > 0, browsers_linux_any: linux.length > 0, themes, browsers: { include: mac }, browsers_linux: { include: linux } };
}

const runners = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
function summary(p: Plan, files: string[], macos: string, everything: boolean) {
  const out = ['| Checks | Run |', '|---|---|',
    `| unit tests (with every theme package's checks) | ${p.unit} |`,
    `| theme browser tests | ${p.themes.files.length ? `${p.themes.files.length} files, ${p.themes.scope ? `MARGIN_TEST_THEMES=${p.themes.scope}` : 'every theme'}: Chromium on ${runners(p.browsers_linux.include.filter((j) => j.kind === 'theme').length, 'Linux runner')}, WebKit on ${runners(p.browsers.include.length, 'Mac')} (macOS: ${macos})` : 'false'} |`,
    `| end-to-end tests | ${p.e2e ? `Linux; those linking Chrome to Margin.app on a Mac (macOS: ${macos})` : 'false'} |`,
    `| Rust | ${p.rust} |`, `| Rust on macOS (macOS: ${macos}) | ${p.rust_mac} |`,
    `| Margin.app, its Swift checks, WebKit host and end-to-end checks (macOS: ${macos}) | ${p.app} |`,
    `| Margin for Windows end to end | ${p.windows_e2e} |`,
    '', `Theme tests: ${p.themes.why}.`, ''];
  if (p.themes.files.length) out.push(`<details><summary>theme test files</summary>`, '', '```', ...p.themes.files, '```', '</details>', '');
  if (everything) out.push('Everything runs (a nightly run, by hand, or no base to compare with).');
  else out.push(`<details><summary>${files.length} changed files</summary>`, '', '```', ...files.slice(0, 200), '```', '</details>');
  return out.join('\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const everything = process.argv.includes('--everything');
  const files = everything ? [] : readFileSync(0, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  const p = plan(files, { everything });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, (['unit', 'rust', 'rust_mac', 'app', 'windows_e2e', 'browsers_any', 'browsers_linux_any'] as const).map((k) => `${k}=${p[k]}\n`).join('') + `browsers=${JSON.stringify(p.browsers)}\nbrowsers_linux=${JSON.stringify(p.browsers_linux)}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(p, files, process.env.MACOS ?? '', everything));
  } else console.log(JSON.stringify(p, null, 2));
}
