// CI's plan (scripts/ci-plan.mts): what a change reaches, and the theme browser tests scoped to it, Chromium's on Linux
// and WebKit's on the Mac; and how a theme test file picks its themes from MARGIN_TEST_THEMES (tests/theme/package.ts
// themesInScope) and its engines from MARGIN_TEST_ENGINES (tests/theme/engines.ts enginesInScope).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { plan, type Plan } from '../scripts/ci-plan.mts';
import { shardOf } from '../scripts/ci-test-run.mts';
import { ARCADIA, themeDir, themesInScope } from './theme/package.ts';
import { ARCADIA_LOOKS } from '../app/shared/ui/themes/packages.ts';
import { enginesInScope } from './theme/engines.ts';

const THEME_TESTS = readdirSync(new URL('./theme/', import.meta.url)).filter((n) => n.endsWith('.test.ts')).sort().map((n) => `tests/theme/${n}`);
const OWN = ['tests/theme/arcadia.test.ts', 'tests/theme/example.test.ts'];
const AGNOSTIC = THEME_TESTS.filter((f) => !OWN.includes(f));
const LOOPED = ['tests/theme/add-ons.test.ts', 'tests/theme/update-card.test.ts', 'tests/theme/app-icon.test.ts', 'tests/theme/side-menu.test.ts', 'tests/theme/settings-kept.test.ts', 'tests/theme/start.test.ts', 'tests/theme/switch-motion.test.ts', 'tests/theme/private-windows.test.ts', 'tests/theme/private-margin-window.test.ts', 'tests/theme/easels.test.ts', 'tests/theme/many-spaces.test.ts', 'tests/theme/library-pages.test.ts', 'tests/theme/library-slide.test.ts', 'tests/theme/library-spaces-themes.test.ts', 'tests/theme/library-spaces-slides.test.ts', 'tests/theme/background.test.ts', 'tests/theme/behaviors.test.ts', 'tests/theme/picker.test.ts', 'tests/theme/page-state.test.ts', 'tests/theme/feedback.test.ts', 'tests/theme/security.test.ts', 'tests/theme/sidebar-input.test.ts', 'tests/theme/space-settle.test.ts', 'tests/theme/next-space.test.ts', 'tests/theme/open-buttons.test.ts', 'tests/theme/intents.test.ts', 'tests/theme/row-icons.test.ts', 'tests/theme/space-themes.test.ts', 'tests/theme/nested-indent.test.ts', 'tests/theme/favorites-drop.test.ts', 'tests/theme/mini-player.test.ts', 'tests/theme/peek-card.test.ts', 'tests/theme/rename.test.ts', 'tests/theme/folder-card.test.ts', 'tests/theme/split-view.test.ts', 'tests/theme/card-over-split.test.ts', 'tests/theme/pane-ring.test.ts', 'tests/theme/empty-dblclick.test.ts', 'tests/theme/split-drop.test.ts', 'tests/theme/split-tree.test.ts', 'tests/theme/split-moves.test.ts', 'tests/theme/chrome.test.ts', 'tests/theme/pane-cover.test.ts', 'tests/theme/command-rows.test.ts', 'tests/theme/command-bar-ways.test.ts', 'tests/theme/history-rows.test.ts', 'tests/theme/quick-bar.test.ts', 'tests/theme/space-appearance.test.ts', 'tests/theme/tab-selection.test.ts', 'tests/theme/pane-toolbars.test.ts', 'tests/theme/split-background.test.ts', 'tests/theme/split-row.test.ts', 'tests/theme/theme-store.test.ts', 'tests/theme/store-worn.test.ts', 'tests/theme/window-buttons.test.ts', 'tests/theme/theme-options.test.ts', 'tests/theme/theme-sheet.test.ts', 'tests/theme/every-theme.test.ts', 'tests/theme/own-surfaces.test.ts', 'tests/theme/card-words.test.ts', 'tests/theme/hidden-sidebar.test.ts', 'tests/theme/panel-shape.test.ts', 'tests/theme/sidebar-undo.test.ts', 'tests/theme/spaces-room.test.ts', 'tests/theme/at-rest.test.ts', 'tests/theme/hidden-sidebar-closes.test.ts', 'tests/theme/page-as-used.test.ts'];
const MAC_E2E = ['tests/e2e/chromium-hosted.test.ts', 'tests/e2e/chromium-relay.test.ts', 'tests/e2e/chromium-start.test.ts', 'tests/e2e/webkit-chat.test.ts'];
// Linux's jobs by kind and shard, then the Mac's: WebKit's theme tests, Chrome linking to the app, or both.
const kinds = (p: Plan) => [
  ...p.browsers_linux.include.map((j) => `${j.kind} ${j.shard}${j.themes ? ` ${j.themes}` : ''}`),
  ...p.browsers.include.map((j) => `mac ${j.shard}: ${[j.engines === 'webkit' && j.files.includes('tests/theme/') ? 'webkit' : null, j.rust ? 'chrome' : null].filter(Boolean).join('+')}${j.themes ? ` ${j.themes}` : ''}`),
];

test('docs only: nothing heavy runs', () => {
  const p = plan(['README.md', 'docs/HANDOFF.md']);
  assert.deepEqual([p.unit, p.e2e, p.rust, p.rust_mac, p.app, p.browsers_any, p.browsers_linux_any], [false, false, false, false, false, false, false]);
  assert.deepEqual(kinds(p), []);
});

test('a decision recorded (DECISIONS.md, decisions/): the unit tests only, which keep their form', () => {
  for (const f of ['DECISIONS.md', 'decisions/2026-12-04-one-wait-rule.md', 'decisions/follow-ups.md']) {
    const p = plan([f]);
    assert.deepEqual([p.unit, p.e2e, p.rust, p.rust_mac, p.app, p.browsers_any, p.browsers_linux_any], [true, false, false, false, false, false, false], f);
  }
});

test('everything (a nightly, by hand, no base) and the workflow itself: every theme test in every theme, Chromium in four Linux jobs, WebKit in three on the Mac', () => {
  for (const p of [plan([], { everything: true }), plan(['.github/workflows/ci.yml']), plan(['package-lock.json'])]) {
    assert.deepEqual([p.unit, p.e2e, p.rust, p.rust_mac, p.app, p.browsers_any, p.browsers_linux_any], [true, true, true, true, true, true, true]);
    assert.deepEqual(p.themes.files, THEME_TESTS);
    assert.equal(p.themes.scope, '');
    assert.deepEqual(kinds(p).filter((k) => !k.startsWith('mac')), ['theme 1/4', 'theme 2/4', 'theme 3/4', 'theme 4/4', 'e2e 1/1']);
    assert.deepEqual(p.browsers.include.map((j) => j.shard), ['1/3', '2/3', '3/3'], 'one for each of our Mac\'s three runners');
  }
});

test('where each browser test runs: Chromium\'s theme tests and the end-to-end tests on Linux, WebKit\'s and Chrome linking to the app on the Mac', () => {
  const p = plan([], { everything: true });
  assert.deepEqual(p.browsers_linux.include.filter((j) => j.kind === 'theme').map((j) => [j.engines, j.files.split(' ')]), Array(4).fill(['chromium', THEME_TESTS]));
  const e2e = p.browsers_linux.include.find((j) => j.kind === 'e2e')!;
  assert.equal(e2e.rust, false, 'no connector to build on Linux');
  assert.ok(!MAC_E2E.some((f) => e2e.files.includes(f)), 'the WebKit and Chrome linking tests are the Mac\'s');
  assert.ok(e2e.files.includes('tests/e2e/chrome-build.test.ts') && e2e.files.includes('tests/e2e/site.test.ts'));
  const times = JSON.parse(readFileSync(new URL('./ci-times.json', import.meta.url), 'utf8'));
  for (const mac of p.browsers.include) {
    assert.equal(mac.engines, 'webkit');
    assert.deepEqual(mac.files.split(' '), [...THEME_TESTS, ...MAC_E2E]);
    const [k, n] = mac.shard.split('/').map(Number);
    assert.equal(mac.rust, shardOf(mac.files.split(' '), k, n, times)!.some((f) => MAC_E2E.includes(f)), 'the connector built where a test links Chrome to it');
  }
});

test('the UI runtime, the host page or the harness: the theme-agnostic tests, against the reference theme', () => {
  for (const f of ['app/shared/ui/render.ts', 'app/shared/ui/behaviors/drag.ts', 'app/shared/host/overlay.html', 'tests/theme/harness.ts', 'extension/shared/view.ts', 'app/shared/ui/themes/packages.ts']) {
    const p = plan([f]);
    assert.deepEqual(p.themes.files, AGNOSTIC, f);
    assert.equal(p.themes.scope, 'reference', f);
    assert.equal(p.browsers_linux.include.some((j) => j.kind === 'e2e'), !f.startsWith('tests/'), f);
    assert.equal(p.browsers.include.some((j) => j.rust), !f.startsWith('tests/'), f);
    assert.deepEqual([p.browsers_linux.include.filter((j) => j.kind === 'theme').length, p.browsers.include.length], [4, 3], f);
    assert.ok([...p.browsers_linux.include, ...p.browsers.include].every((j) => j.themes === 'reference' || j.kind === 'e2e'), f);
  }
});

test('the theme kit\'s example: its own tests, and its entries in the tests that loop over the themes', () => {
  const p = plan(['skills/margin-theme/template/theme.css']);
  assert.equal(p.unit, true);
  assert.deepEqual(p.themes.files, [...LOOPED, 'tests/theme/example.test.ts'].sort());
  assert.equal(p.themes.scope, 'my-theme');
  const both = plan(['skills/margin-theme/template/theme.css', 'app/shared/ui/render.ts']);
  assert.deepEqual(both.themes.files, [...AGNOSTIC, 'tests/theme/example.test.ts'].sort());
  assert.equal(both.themes.scope, 'reference,my-theme');
});

test('a look on Arcadia\'s window: the looks\' own test, and the look in the tests that loop over the themes; what the looks share: two of them', () => {
  const p = plan(['app/shared/ui/themes/luna/look.css', 'app/shared/ui/themes/luna/icons/icons.svg']);
  assert.deepEqual(p.themes.files, [...LOOPED, 'tests/theme/looks.test.ts'].sort());
  assert.equal(p.themes.scope, 'luna');
  const shared = plan(['app/shared/ui/themes/looks/base.css']);
  assert.deepEqual(shared.themes.files, [...LOOPED, 'tests/theme/looks.test.ts'].sort());
  assert.equal(shared.themes.scope, 'fluent,dots');
  const arcadia = plan(['app/shared/ui/themes/arcadia/theme.css']);
  assert.deepEqual(arcadia.themes.files, [...LOOPED, 'tests/theme/arcadia.test.ts', 'tests/theme/looks.test.ts'].sort(), 'Arcadia\'s own changed: the looks are drawn on it');
  assert.equal(arcadia.themes.scope, 'arcadia');
});

test('a theme test file itself: that file, in every theme it has (and no end-to-end tests)', () => {
  const own = plan(['tests/theme/example.test.ts']);
  assert.deepEqual(own.themes.files, ['tests/theme/example.test.ts']);
  assert.deepEqual(kinds(own), ['theme 1/1', 'mac 1/1: webkit']);
  const p = plan(['tests/theme/behaviors.test.ts']);
  assert.deepEqual(p.themes.files, ['tests/theme/behaviors.test.ts']);
  assert.equal(p.themes.scope, '');
});

test('what the theme suite never loads (the background, an e2e test, the connector): no theme tests, the end-to-end ones', () => {
  for (const f of ['extension/background/store.ts', 'tests/e2e/chromium-relay.test.ts', 'tests/e2e/build-helpers.ts', 'app/shared/connector/src/lib.rs']) {
    const p = plan([f]);
    assert.deepEqual(p.themes.files, [], f);
    assert.deepEqual(kinds(p), ['e2e 1/1', 'mac 1/1: chrome'], f);
  }
});

test('a unit test alone: the unit tests, no browser', () => {
  const p = plan(['tests/switch-plain.test.ts']);
  assert.equal(p.unit, true);
  assert.deepEqual(kinds(p), []);
});

test('a tool alone: the unit tests (npm test type-checks tools/), no browser', () => {
  for (const f of ['tools/glass-shots/pages.mts', 'tools/webkit-host/scenarios.mts']) {
    const p = plan([f]);
    assert.equal(p.unit, true, f);
    assert.deepEqual(kinds(p), [], f);
  }
});

test('the tests\' shared waits (tests/support/): the unit tests, the theme-agnostic browser tests and the end-to-end ones', () => {
  const p = plan(['tests/support/wait.ts']);
  assert.deepEqual([p.unit, p.e2e], [true, true]);
  assert.deepEqual(p.themes.files, AGNOSTIC);
});

test('Rust and the app only: no browser tests', () => {
  const p = plan(['app/platforms/windows/src/main.rs']);
  assert.equal(p.rust, true);
  assert.equal(p.e2e, false);
  assert.deepEqual(kinds(p), []);
  assert.deepEqual([p.browsers_any, p.browsers_linux_any], [false, false]);
});

test('MARGIN_TEST_THEMES: every theme by default; ids; the reference theme, or a file\'s first where it has no Arcadia', () => {
  const three = [['arcadia', 1], ['my-theme', 2], ['pixel', 3]];
  const two = [['my-theme', 2], ['pixel', 3]];
  assert.deepEqual(themesInScope(three, undefined, ''), three);
  assert.deepEqual(themesInScope(three, undefined, 'all'), three);
  assert.deepEqual(themesInScope(three, undefined, 'pixel'), [['pixel', 3]]);
  assert.deepEqual(themesInScope(three, undefined, 'reference'), [['arcadia', 1]]);
  assert.deepEqual(themesInScope(two, undefined, 'reference'), [['my-theme', 2]]);
  assert.deepEqual(themesInScope(three, undefined, 'reference, pixel'), [['arcadia', 1], ['pixel', 3]]);
  assert.deepEqual(themesInScope(three, undefined, 'my-theme'), [['my-theme', 2]], 'the theme kit\'s example');
  assert.deepEqual(themesInScope(two, undefined, 'arcadia'), [], 'a file without the theme runs none');
  const pkgs = [{ id: 'arcadia' }, { id: null }];
  assert.deepEqual(themesInScope(pkgs, (p) => p.id, 'pixel'), [{ id: null }], 'a package with no id (MARGIN_THEMES) is always kept');
  // A look on Arcadia's window: in Arcadia's row, its own id and folder in place of Arcadia's; none unless it's named.
  assert.deepEqual(themesInScope([['arcadia', ARCADIA, 1], ['my-theme', 'p', 3]] as const, undefined, 'luna'), [['luna', themeDir('luna'), 1]]);
  assert.equal(themesInScope([['arcadia', ARCADIA]] as const, undefined, 'looks').length, Object.keys(ARCADIA_LOOKS).length);
  assert.throws(() => themesInScope(three, undefined, 'arcadai'), /isn't a built-in theme/);
});

test('MARGIN_TEST_ENGINES: every engine by default or with all; one by name; a name the file hasn\'t, an error', () => {
  const engine = (name: string) => ({ name: () => name }) as unknown as import('playwright').BrowserType;
  const both = [['webkit', engine('webkit')], ['chromium', engine('chromium')]] as const;
  const names = (l: readonly (readonly [string, unknown])[]) => l.map(([n]) => n);
  assert.deepEqual(names(enginesInScope(both, '')), ['webkit', 'chromium']);
  assert.deepEqual(names(enginesInScope(both, 'all')), ['webkit', 'chromium']);
  assert.deepEqual(names(enginesInScope(both, 'chromium')), ['chromium']);
  assert.deepEqual(names(enginesInScope(both, ' WebKit ')), ['webkit']);
  assert.deepEqual(names(enginesInScope([['WebKit', engine('webkit')]] as const, 'webkit')), ['WebKit'], 'by the engine, not the label');
  assert.deepEqual(names(enginesInScope([['webkit', engine('webkit')]] as const, 'chromium')), [], 'a file in one engine only: the other half runs it');
  assert.throws(() => enginesInScope(both, 'firefox'), /isn't one of CI's engines/);
});

test('windows\' own shell: rust and unit, never the mac app job; anything else in app/ still reaches it', () => {
  const p = plan(['app/platforms/windows/src/hosted/engine.rs', 'app/platforms/windows/Cargo.toml', 'docs/windows/UNVERIFIED.md']);
  assert.deepEqual([p.rust, p.unit, p.app, p.rust_mac], [true, true, false, false]);
  assert.equal(plan(['app/platforms/windows/src/main.rs', 'app/shared/core/src/apps.rs']).app, true, 'with the shared core: the mac app too');
  assert.equal(plan(['app/platforms/windows/src/main.rs', 'app/shared/core/src/apps.rs']).rust_mac, true, 'with the shared core: rust on a mac too');
  assert.equal(plan(['app/platforms/macos/shell/HostEngine.swift']).app, true);
  assert.equal(plan(['app/platforms/windows-old/x.rs']).app, true, 'a look-alike folder: reached');
});

test('rust on a mac: any rust change but windows\' own shell\'s (margin-ffi, the core, the connector, the lockfile, the script)', () => {
  for (const f of ['app/platforms/macos/ffi/src/collation.rs', 'app/shared/core/src/apps.rs', 'app/shared/connector/src/unix.rs', 'Cargo.lock', 'scripts/rust-test.sh', 'rustfmt.toml']) assert.equal(plan([f]).rust_mac, true, f);
  for (const f of ['app/platforms/windows/src/main.rs', 'app/platforms/windows/Cargo.toml', 'app/platforms/macos/shell/HostEngine.swift', 'README.md']) assert.equal(plan([f]).rust_mac, false, f);
});

test('margin for windows end to end: the windows shell, the shared core, the page, the extension, the build; never docs or the mac app alone', () => {
  for (const f of ['app/platforms/windows/src/hosted/engine.rs', 'app/platforms/windows/e2e/run.mts', 'app/shared/core/src/session/card.rs',
    'app/shared/ui/behaviors/split.ts', 'app/shared/host/overlay.ts', 'app/shared/connector/src/windows.rs', 'app/engines/chromium/src/lib.rs',
    'extension/background/hosted.ts', 'types/browser.d.ts', 'Cargo.lock', 'app/platforms/windows/Cargo.toml']) {
    assert.equal(plan([f]).windows_e2e, true, f);
  }
  for (const f of ['README.md', 'docs/windows/UNVERIFIED.md', 'app/platforms/macos/shell/HostEngine.swift', 'tests/theme/harness.ts', 'tools/app-tests/e2e.swift']) {
    assert.equal(plan([f]).windows_e2e, false, f);
  }
  assert.equal(plan([], { everything: true }).windows_e2e, true, 'nightly, by hand: it too');
  assert.equal(plan(['.github/workflows/ci.yml']).windows_e2e, true, 'the workflow itself');
  // (A Mac-reaching change plans the Mac jobs as before: the new key changes nothing else.)
  const mac = plan(['app/shared/core/src/session/card.rs']);
  assert.deepEqual([mac.app, mac.rust, mac.unit, mac.windows_e2e], [true, true, true, true]);
});
