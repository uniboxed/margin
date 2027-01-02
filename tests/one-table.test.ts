// What keeps Margin easy to extend (docs/EXTENDING.md): the browsers are named in one table (app/engines/browsers) and
// what an OS's app can do in that app's own list (margin-core page/features.rs), and shared code asks those. This test
// fails where a browser or an OS is asked for by name anywhere else, and where a copy of a list no longer agrees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { find, sources, codeOf } from './support/one-table.ts';
import { MAC_FEATURES, PAGE_BROWSERS, WINDOWS_FEATURES } from './support/app-platform.ts';
import { DEFAULT_BROWSER, FEATURES } from '../app/shared/ui/platform.ts';
import { CAPABILITIES } from '../extension/shared/any-engine-capabilities.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

// The table's rows, as app/engines/browsers/src/lib.rs writes them.
const table = read('app/engines/browsers/src/lib.rs');
const rows = table.slice(table.indexOf('pub const ALL: &[Browser]'), table.indexOf('\n];', table.indexOf('pub const ALL: &[Browser]')))
  .split(/\n {4}Browser \{/).slice(1).map((row) => {
    const field = (name: string) => row.match(new RegExp(`\\b${name}: (?:Some\\()?"([^"]+)"`))?.[1];
    const bundles = row.match(/bundles: &\[([^\]]*)\]/)?.[1] ?? '';
    return {
      id: field('id')!, name: field('name')!, engine: row.match(/engine: Engine::(\w+)/)![1].toLowerCase(), tabbed: /pages: Pages::Tabs/.test(row),
      bundles: [...bundles.matchAll(/"([^"]+)"/g)].map((m) => m[1]), macData: row.match(/mac: Some[\s\S]*?data: Some\("([^"]+)"\)/)?.[1] ?? null,
      macHosts: field('hosts') ?? null,
    };
  });
const ids = rows.map((r) => r.id);

// Where a person's things can be brought from (app/engines/browsers/src/sources.rs): the five again, and browsers Margin only reads.
const brought = read('app/engines/browsers/src/sources.rs').split('pub const SOURCES: &[Source]')[1].split('\n];')[0].split(/\n {4}Source \{/).slice(1)
  .map((row) => ({ id: row.match(/\bid: "([^"]+)"/)![1], bundles: [...row.match(/bundles: &\[([^\]]*)\]/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) }));

// Exactly a browser's id, or one of its apps' bundle ids, in quotes; a host id's prefix too (`chrome:`; not Safari's, whose
// own window the core's flows find by it).
const named = (which: typeof rows) => {
  const dots = (s: string) => s.replaceAll('.', '\\.');
  return new RegExp(`["'\`](?:${which.map((r) => r.id).join('|')})["'\`]|["'\`](?:${which.filter((r) => !r.tabbed).map((r) => r.id).join('|') || '-'}):["'\`]|["'\`](?:${which.flatMap((r) => r.bundles).map(dots).join('|')})["'\`]`);
};
const said = (found: ReturnType<typeof find>) => found.map((f) => `${f.file}:${f.line}: ${f.text}`).join('\n');

test('the table is read whole here', () => {
  assert.ok(rows.length >= 4, `${rows.length} rows`);
  for (const r of rows) assert.ok(r.id && r.name && r.engine && r.bundles.length, JSON.stringify(r));
});

test('the scanner: a name in code, not in a comment or a Rust file\'s own tests', () => {
  const code = codeOf('x.rs', 'let a = "chrome"; // "edge"\n// "edge"\n#[cfg(test)]\nmod tests {\n  "edge"\n}');
  assert.deepEqual(code.filter((l) => named(rows).test(l)), ['let a = "chrome";']);
  assert.equal(named(rows).test("'chrome://settings'"), false, 'an address of its own');
});

test('shared code names no browser: it asks the table what a browser does', () => {
  // Each a line that isn't a question about a browser, or the one constant the table's default is checked against below.
  const allowed = [
    'app/shared/core/src/library/vectors.rs', // the library's shared test vectors
    'app/shared/core/src/page/said.rs', // the page's `chrome` op: its window's controls
    'app/shared/host/overlay.ts', // (the same)
    'app/shared/core/src/session/hosting.rs', // a hosted window's saved kind
    'app/shared/core/src/session/mod.rs', // SAFARI_BUNDLE, the Safari its own flows start
    'app/shared/core/src/session/suggest.rs', // a search engine by the name of a browser
    'app/shared/ui/platform.ts', // DEFAULT_BROWSER
    'app/shared/ui/sanitize.ts', // names a theme's script may not use
  ];
  const found = find(ROOT, sources(ROOT, 'app/shared'), named(rows)).filter((f) => !allowed.includes(f.file))
    // A layout marker for the frame's edge, used by existing theme drawings.
    .filter((f) => !(f.file === 'app/shared/ui/theme-code/piece.ts' && f.text === "export const MARK = 'data-margin-drawn', FRAME = 'data-margin-frame', EDGE = 'edge';"));
  assert.equal(said(found), '', 'ask margin_core::browsers (Rust) or host.platform.browsers (the page)');
});

test('no code names a browser that\'s only brought from: it asks the sources what they have', () => {
  const only = brought.filter((s) => !ids.includes(s.id));
  assert.ok(only.length >= 5 && ids.every((id) => brought.some((s) => s.id === id)), 'the sources are read whole here');
  // A theme's own word for a way of moving or of drawing a menu (`--m-swipe-feel: arc`): no browser is asked for.
  // Words of a wish a ready look answers to (`opera`, `zen`), an AI's model (`helium`) and a search engine (`duckduckgo`)
  // are none either.
  const allowed = ['app/shared/ui/view-model.ts', 'app/shared/ui/row-motion.ts', 'app/shared/ui/behaviors/menus.ts',
    'app/shared/ui/behaviors/menu-items.ts', 'app/shared/ui/behaviors/swipe.ts', 'app/shared/ui/ready-looks.ts', 'app/shared/core/src/chat/models.rs',
    'app/shared/core/src/session/suggest.rs', 'extension/shared/site-search.ts'];
  const what = named(only.map((s) => ({ ...s, tabbed: false })) as typeof rows);
  const files = ['app/shared', 'app/platforms/macos', 'app/platforms/windows/src', 'extension'].flatMap((d) => sources(ROOT, d));
  const found = find(ROOT, files, what).filter((f) => !allowed.includes(f.file))
    // The engine of that name, whose own module the Mac's app asks (app/engines/chromium), not the browser.
    .filter((f) => !(f.file === 'app/platforms/macos/shell/Host.swift' && f.text.startsWith('case "chromium": ChromiumBrowser.')));
  assert.equal(said(found), '', 'ask margin_core::browsers::sources');
});

test('the extension\'s shared code asks its engine\'s capabilities', () => {
  const allowed = ['extension/shared/capabilities.ts', 'extension/shared/any-engine.ts', 'extension/shared/any-engine-capabilities.ts',
    'extension/state/model.ts']; // (the last: whose default shortcuts a library without any was saved under)
  const files = ['shared', 'background', 'content', 'newtab', 'state'].flatMap((d) => sources(ROOT, `extension/${d}`));
  const found = find(ROOT, files, named(rows)).filter((f) => !allowed.includes(f.file));
  assert.equal(said(found), '', 'add a capability: extension/shared/capabilities.ts');
});

test('an OS\'s own app names only the browser it drives itself: Safari, on the Mac', () => {
  const others = named(rows.filter((r) => r.engine !== 'webkit'));
  const mac = find(ROOT, sources(ROOT, 'app/platforms/macos'), others).filter((f) => f.file !== 'app/platforms/macos/helper/main.swift');
  assert.equal(said(mac), '', 'ask Browsers.swift, or put it in app/engines/<engine>/mac');
  assert.equal(said(find(ROOT, sources(ROOT, 'app/platforms/windows/src'), named(rows))), '', 'ask margin_core::browsers');
});

test('the page asks what the app can do, not which OS it is, but for keys and words', () => {
  // How many lines may ask: a click with Ctrl (the Mac's right click) or ⌘, and what a system calls its own things.
  const allowed: Record<string, number> = {
    'app/shared/ui/behaviors/press.ts': 1, 'app/shared/ui/behaviors/settings.ts': 1, 'app/shared/ui/behaviors/tab-selection.ts': 1, 'app/shared/ui/behaviors/undo.ts': 1, 'app/shared/ui/runtime.ts': 2, 'app/shared/ui/settings-form.ts': 1, 'app/shared/ui/start/page.ts': 1,
    'extension/shared/notices.ts': 1, 'extension/shared/palette-ways.ts': 1,
  };
  const found = find(ROOT, ['app/shared/ui', 'app/shared/host', 'extension'].flatMap((d) => sources(ROOT, d)), /\bos\b\s*[!=]==?\s*['"]/);
  const count = (file: string) => found.filter((f) => f.file === file).length;
  assert.equal(said(found.filter((f) => count(f.file) > (allowed[f.file] ?? 0))), '', 'add a feature: app/shared/core/src/page/features.rs');
});

test('the core is every OS\'s: no code of its own for one', () => {
  const files = [...sources(ROOT, 'app/shared/core/src'), ...sources(ROOT, 'app/engines/browsers/src')];
  assert.equal(said(find(ROOT, files, /target_os|cfg\(windows\)|\b(objc2?|windows_sys|windows::Win32|core_foundation)\b/)), '', 'put it behind the shell\'s ports: app/platforms/<os>');
});

test('the copies of the lists agree', () => {
  const list = (file: string) => [...read(file).split('pub const FEATURES')[1].split('];')[0].matchAll(/Feature::(\w+)/g)].map((m) => m[1]);
  const names = Object.fromEntries([...read('app/shared/core/src/page/features.rs').matchAll(/^ {4}(\w+) = "(\w+)",/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual([...FEATURES].sort(), Object.values(names).sort(), 'app/shared/ui/platform.ts FEATURES');
  assert.deepEqual([...MAC_FEATURES].sort(), list('app/platforms/macos/ffi/src/features.rs').map((f) => names[f]).sort(), 'the Mac\'s, in the tests');
  assert.deepEqual([...WINDOWS_FEATURES].sort(), list('app/platforms/windows/src/features.rs').map((f) => names[f]).sort(), 'Windows\', in the tests');
  assert.deepEqual(PAGE_BROWSERS, rows.map(({ id, name, engine, tabbed, bundles }) => ({ id, name, engine, tabbed, bundle: bundles[0] })), 'the browsers, in the tests');
  assert.match(table, /pub const DEFAULT: &str = ALL\[0\]\.id;/);
  assert.equal(DEFAULT_BROWSER, ids[0]);
  // The helper that opens Margin when a browser opens has no core of its own.
  const helper = read('app/platforms/macos/helper/main.swift');
  const watched = helper.slice(helper.indexOf('let browsers: Set<String>'), helper.indexOf(']\n', helper.indexOf('let browsers: Set<String>')));
  assert.deepEqual([...watched.matchAll(/"((?:com|org)\.[\w.]+)"/g)].map((m) => m[1]).sort(), rows.flatMap((r) => r.bundles).sort());
  assert.equal(read('app/shared/core/src/session/mod.rs').match(/SAFARI_BUNDLE: &str = "([^"]+)"/)?.[1], rows.find((r) => r.id === 'safari')!.bundles[0]);
  // A Chromium browser Margin hosts has its host files written too (app/engines/chromium).
  const channels = [...read('app/engines/chromium/src/lib.rs').matchAll(/mac: Some\("([^"]+)"\)/g)].map((m) => m[1]);
  for (const r of rows.filter((x) => x.engine === 'chromium')) assert.ok(channels.includes(r.macData!), `${r.name}: ${r.macData}`);
  // … in the folder it looks in: its own, or the one Settings reads too (the table's `hosts`).
  const [, family, hosts] = read('app/engines/chromium/src/lib.rs').match(/own\.starts_with\("([^"]+)"\) \{ "([^"]+)" \}/)!;
  for (const r of rows.filter((x) => x.engine === 'chromium')) assert.equal(r.macHosts, r.macData!.startsWith(family) ? hosts : null, `${r.name}: hosts`);
  // The names a copy of the extension gives itself to the app.
  const named = read('extension/shared/capabilities.ts').match(/export type BrowserName = ([^;]+);/)![1];
  assert.deepEqual([...named.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), [...ids].sort(), 'extension/shared/capabilities.ts BrowserName');
  // Each engine has its build of the extension, named as a browser of it.
  for (const [name, c] of Object.entries(CAPABILITIES)) assert.ok(c.name === name && ids.includes(name), name);
});
