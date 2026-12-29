import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CAPABILITIES } from '../extension/shared/any-engine-capabilities.ts';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeRecipes } from '../scripts/theme-recipes.ts';
import { DIST, TARGETS, buildTo, manifestFor } from '../scripts/build.ts';
import { ARCADIA_LOOKS, PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { LIMITS, sanitizeCss } from '../app/shared/ui/sanitize.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
// What the tests read of a built manifest (parsed JSON): a content script's entry, a command.
type ContentScript = { js: string[], world?: 'ISOLATED' | 'MAIN' };
type ManifestCommand = { suggested_key?: { default: string, mac: string }, description?: string };

const listFiles = (dir: string, prefix = ''): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? listFiles(path, `${prefix}${name}/`) : [`${prefix}${name}`];
}).sort();

test('dist/ is up to date with extension/ (run `npm run build`)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'margin-build-'));
  try {
    for (const target of TARGETS) {
      const fresh = buildTo(join(tmp, target), { profile: target });
      const committed = join(root, 'dist', DIST[target]);
      assert.deepEqual(listFiles(committed), listFiles(fresh), `dist/${DIST[target]}: file list`);
      for (const f of listFiles(fresh)) {
        assert.ok(readFileSync(join(committed, f)).equals(readFileSync(join(fresh, f))), `dist/${DIST[target]}/${f} is stale`);
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('each build loads one bundled script per context', () => {
  for (const target of TARGETS) {
    const dir = join(root, 'dist', DIST[target]);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.content_scripts[0].js, ['content/content.bundle.js'], target);
    // background/tabs.ts injectIntoOpenTabs finds the sidebar's entry this way.
    assert.deepEqual(manifest.content_scripts.find((c: ContentScript) => c.world !== 'MAIN').js, ['content/content.bundle.js'], target);
    // Safari's background is a page (the link to Margin.app: background/link.ts), and Firefox's; Chrome's a worker.
    if (target !== 'chrome') assert.deepEqual(manifest.background, { scripts: ['background.bundle.js'] }, target); // non-persistent: Manifest V3's default (WebKit), and Safari's converter warns on the key
    else assert.deepEqual(manifest.background, { service_worker: 'background.bundle.js' }, target);
    const background = readFileSync(join(dir, 'background.bundle.js'), 'utf8');
    assert.doesNotMatch(background, /importScripts\(/, `${target}: nothing left to import`);
    const scripts = [...readFileSync(join(dir, 'newtab/newtab.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(scripts, ['newtab.bundle.js'], target);
    for (const file of ['content/content.bundle.js', 'newtab/newtab.bundle.js']) assert.ok(statSync(join(dir, file)).size > 0, `${target}/${file}`);
    // (The stand-in page for a tab shown in another window went with the copy's own spaces: the TS copy's retirement.)
    assert.ok(!existsSync(join(dir, 'away')), `${target}/away: gone`);
    // Nothing in the page's world (the page box, removed 2026-11-16: DECISIONS.md "Hosted only"): from
    // the manifest, registered by the background, or in the build.
    assert.equal(manifest.content_scripts.find((c: ContentScript) => c.world === 'MAIN'), undefined, target);
    assert.doesNotMatch(background, /\bregisterContentScripts/, `${target}: no script registered for the page's world`);
    // (But a page's own `window.open` in Chromium, in Margin's windows alone: engines/chromium/new-tabs.ts `reachPageOpen`.)
    assert.equal(background.match(/world: ?["']MAIN["']/g)?.length ?? 0, target === 'chrome' ? 1 : 0, `${target}: nothing else run in the page's world`);
    for (const gone of ['content/page.bundle.js', 'content/page', 'content/layout']) assert.ok(!existsSync(join(dir, gone)), `${target}/${gone}: gone`);
    // Each built-in theme ships as its package (read by the background for
    // Margin.app); no theme script is registered.
    for (const id of PACKAGE_THEMES) for (const f of ['theme.json', 'theme.html', 'theme.css']) assert.ok(statSync(join(dir, `themes/${id}/${f}`)).size > 0, `${target}/themes/${id}/${f}`);
    // Pages draw none of Margin's UI (Margin 2 Phase 2 step 5): the UI
    // runtime and the theme loader aren't in the content
    // script or the new-tab page.
    for (const file of ['content/content.bundle.js', 'newtab/newtab.bundle.js']) {
      const text = readFileSync(join(dir, file), 'utf8');
      for (const word of ['createRuntime', 'loadTheme', 'sanitizeCss', 'attachShadow']) assert.ok(!text.includes(word), `${target}/${file}: no ${word}`);
    }
  }
});

// Every built-in theme as dist/ ships it (each engine's themes/<id>/, Margin.app's theme.<id>.json and its fallback
// Arcadia) under the sanitizer's limits with room to spare: at least 10% of each limit free, so the next change to a
// theme can't silently reach it (Arcadia's theme.css came within 31 bytes of 256 KB, and over it with CRLF on
// GitHub's Windows runner, 2026-12-01). And still accepted as it is, minified (scripts/build.ts minifyThemeCss).
const HEADROOM = 0.1;
// (A look on Arcadia's window ships Arcadia's rules with its own after them: 5%, so Arcadia has that much to grow by.)
const LOOK_HEADROOM = 0.05;
const fits = (where: string, kind: 'css' | 'html', text: string, headroom: number) => {
  const limit = kind === 'css' ? LIMITS.cssBytes : LIMITS.htmlBytes;
  const room = 1 - text.replace(/\r\n/g, '\n').length / limit;
  assert.ok(room >= headroom, `${where}: ${text.length} of ${limit} (${(room * 100).toFixed(1)}% free, under ${headroom * 100}%)`);
};
test('every built-in theme in dist/ is under the sanitizer\'s limits with room to spare, and accepted', () => {
  for (const id of PACKAGE_THEMES) {
    const packages: [string, { html: string, css: string }][] = TARGETS.map((target) => {
      const dir = join(root, 'dist', DIST[target], 'themes', id);
      return [`dist/${DIST[target]}/themes/${id}`, { html: readFileSync(join(dir, 'theme.html'), 'utf8'), css: readFileSync(join(dir, 'theme.css'), 'utf8') }];
    });
    packages.push([`dist/app/theme.${id}.json`, JSON.parse(readFileSync(join(root, 'dist', 'app', `theme.${id}.json`), 'utf8'))]);
    for (const [where, pkg] of packages) {
      const headroom = Object.hasOwn(ARCADIA_LOOKS, id) ? LOOK_HEADROOM : HEADROOM;
      fits(`${where} theme.css`, 'css', pkg.css, headroom);
      fits(`${where} theme.html`, 'html', pkg.html, headroom);
      const css = sanitizeCss(pkg.css, { files: [] });
      assert.deepEqual(css.errors, [], `${where}: its theme.css accepted`);
    }
  }
  // The fallback Arcadia bundled with Margin.app's overlay: the same package.
  const fallback = readFileSync(join(root, 'dist', 'app', 'arcadia.js'), 'utf8');
  assert.ok(fallback.includes(JSON.stringify(JSON.parse(readFileSync(join(root, 'dist', 'app', 'theme.arcadia.json'), 'utf8')).css)), 'arcadia.js: the shipped theme.css');
});

test('each build has its own engine\'s profile and modules, and none of the other\'s', () => {
  assert.deepEqual(DIST, { safari: 'webkit', chrome: 'chromium', firefox: 'gecko' }, 'named by engine');
  // A function only one engine's module has: [the engine whose build has it, its name].
  const only = [['safari', 'newTabPageSeen'], ['safari', 'reportEvent'], ['safari', 'hostedNavigation'], ['neither', 'followFullscreen'], ['neither', 'toggleMarginFullscreen']];
  for (const target of TARGETS) {
    // (The sources aren't shipped: the profile is in the bundles.)
    const bundle = readFileSync(join(root, 'dist', DIST[target], 'background.bundle.js'), 'utf8');
    for (const name of TARGETS) assert.equal(bundle.includes(`name:"${name}"`), name === target, `${target}: ${name}'s profile`);
    for (const [owner, fn] of only) assert.equal(new RegExp(`function ${fn}\\b`).test(bundle), owner === target, `${target}: ${fn}`);
  }
  assert.equal(CAPABILITIES.safari.fetchFavicons, true, 'Safari gives no tab.favIconUrl');
  assert.equal(CAPABILITIES.chrome.fetchFavicons, false, 'Chrome provides tab.favIconUrl');
});

// The rules of WebKit's parseCommandShortcut (Safari's command loading): 2–3
// parts, the last one the key; modifiers Command/Ctrl (⌘), Alt (⌥), MacCtrl
// (⌃), Shift; at most 4 commands with a shortcut. An invalid shortcut drops
// just that command. The key list is the subset Margin could plausibly use.
const WEBKIT_MODIFIERS: Record<string, string> = { Command: '⌘', Ctrl: '⌘', Alt: '⌥', MacCtrl: '⌃', Shift: '⇧' };
const WEBKIT_KEYS = /^([A-Z0-9]|F([1-9]|1[0-2])|Comma|Period|Home|End|PageUp|PageDown|Space|Insert|Delete|Up|Down|Left|Right)$/;
function webkitShortcut(spec: string) {
  const parts = spec.split('+');
  if (parts.length < 2 || parts.length > 3) return null;
  const key = parts.pop()!; // two or three parts
  if (!WEBKIT_KEYS.test(key)) return null;
  const mods = parts.map((p) => WEBKIT_MODIFIERS[p]);
  if (mods.some((m) => !m) || new Set(mods).size !== mods.length) return null;
  if (mods.every((m) => m === '⇧')) return null; // Shift alone isn't a shortcut
  return { mods: new Set(mods), key };
}

// Chrome refuses Command+Alt / Ctrl+Alt in manifest commands (verified: the
// whole extension then fails to load, even when the key is only under "ios").
function chromeAccepts(spec: string) {
  const parts = spec.split('+');
  if (parts.includes('Alt') && (parts.includes('Command') || parts.includes('Ctrl'))) return false;
  return parts.length >= 2 && parts.length <= 3 && WEBKIT_KEYS.test(parts.at(-1)!);
}

const ACTIONS = { nextTab: 'next-tab', prevTab: 'prev-tab', nextSpace: 'next-space', prevSpace: 'prev-space' };

for (const target of TARGETS) {
  test(`${target}: manifest commands load in Safari and Chrome and match the profile's shortcuts`, () => {
    const { commands }: { commands: Record<string, ManifestCommand> } = manifestFor(target);
    const withKeys = Object.entries(commands).filter(([, c]) => c.suggested_key);
    assert.ok(withKeys.length <= 4, 'browsers allow at most 4 commands with a shortcut');
    for (const [name, c] of withKeys) {
      const spec = c.suggested_key!.mac; // withKeys: those with one
      assert.ok(webkitShortcut(spec), `${name}: Safari would drop "${spec}"`);
      assert.ok(chromeAccepts(spec) && chromeAccepts(c.suggested_key!.default), `${name}: Chrome refuses "${spec}"`);
    }
    const { navigation } = CAPABILITIES[target];
    assert.deepEqual(Object.keys(navigation).sort(), Object.keys(ACTIONS).sort());
    // The navigation commands have no keys (decided 2026-11-08: no ⌃⌘ arrows): the Settings shortcuts only.
    for (const action of Object.values(ACTIONS)) assert.equal(commands[action].suggested_key, undefined, `${target} ${action}`);
  });
}

test('safari: ⌥⌘↓/↑ for tabs and ⌥⌘→/← for spaces, no ⌃⌘ arrows anywhere', () => {
  const { navigation } = CAPABILITIES.safari;
  assert.deepEqual(navigation, { nextTab: 'Alt+Meta+ArrowDown', prevTab: 'Alt+Meta+ArrowUp', nextSpace: 'Alt+Meta+ArrowRight', prevSpace: 'Alt+Meta+ArrowLeft' });
  const { commands } = manifestFor('safari');
  assert.ok(!JSON.stringify(commands).includes('MacCtrl+Command'), 'no ⌃⌘ command keys');
});

test('the validators agree with what was verified by hand', () => {
  assert.equal(chromeAccepts('Command+Alt+Down'), false, 'Chrome refused this (extension failed to load)');
  assert.equal(chromeAccepts('Ctrl+Alt+Down'), false);
  assert.equal(chromeAccepts('MacCtrl+Command+Down'), true);
  assert.ok(webkitShortcut('Command+Alt+Down'));
  assert.equal(webkitShortcut('Command+Alt+Shift+Down'), null, 'WebKit: at most 3 parts');
  assert.equal(webkitShortcut('Hyper+Down'), null);
});

test('the `search` permission (chrome.search) is Chrome-only; Safari has no search API; `offscreen` is Safari-only', () => {
  assert.ok(manifestFor('chrome').permissions.includes('search'));
  assert.ok(!manifestFor('safari').permissions.includes('search'));
  // Both: nativeMessaging (Safari's extension handler; Chrome's and Edge's connector, docs/PROTOCOL.md).
  assert.ok(manifestFor('safari').permissions.includes('nativeMessaging'));
  assert.ok(manifestFor('chrome').permissions.includes('nativeMessaging'));
  // And `offscreen` Safari-only: its one hidden page keeps the extension's process in front (engines/webkit/safari/foreground.ts).
  assert.ok(manifestFor('safari').permissions.includes('offscreen'));
  assert.ok(!manifestFor('chrome').permissions.includes('offscreen'));
  assert.deepEqual(manifestFor('chrome').permissions.filter((p: string) => p !== 'search').sort(), manifestFor('safari').permissions.filter((p: string) => p !== 'offscreen').sort(), 'otherwise the same list');
  assert.equal(CAPABILITIES.chrome.search, 'browser');
  assert.equal(CAPABILITIES.safari.search, 'app');
});

test('Firefox\'s build: its id the one Margin.app\'s host file names, its new-tab script, no new-tab page, and what it says it reads', () => {
  const manifest = manifestFor('firefox'), dir = join(root, 'dist', DIST.firefox);
  const { id } = manifest.browser_specific_settings.gecko;
  assert.ok(readFileSync(new URL('../app/engines/gecko/src/lib.rs', import.meta.url), 'utf8').includes(`"${id}"`), 'the connector\'s');
  assert.ok(readFileSync(new URL('../app/engines/gecko/mac/GeckoSetup.swift', import.meta.url), 'utf8').includes(`"${id}"`), 'Settings\' check\'s');
  for (const p of ['nativeMessaging', 'search']) assert.ok(manifest.permissions.includes(p), p);
  assert.equal(manifest.chrome_url_overrides, undefined);
  assert.equal(manifest.key, undefined);
  // (Mozilla's word for what goes to another program on the same computer too.)
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, { required: ['browsingActivity', 'websiteContent'] });
  const built = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.deepEqual(built.content_scripts.map((c: ContentScript) => c.js), [['content/content.bundle.js'], ['content/new-tabs-page.bundle.js']]);
  assert.ok(statSync(join(dir, 'content/new-tabs-page.bundle.js')).size > 0);
  // (Chrome's own is another; Safari's pages are tabs of one window: none.)
  const page = (target: 'chrome' | 'firefox') => readFileSync(join(root, 'dist', DIST[target], 'content/new-tabs-page.bundle.js'), 'utf8');
  assert.ok(page('firefox').includes('exportFunction') && !page('chrome').includes('exportFunction'));
  assert.ok(!existsSync(join(root, 'dist', DIST.safari, 'content/new-tabs-page.bundle.js')));
});

test('Chrome\'s build: a fixed key, whose id is the one Margin.app\'s host files name (app/engines/chromium/src/lib.rs, the connector\'s)', () => {
  const key = manifestFor('chrome').key;
  assert.equal(typeof key, 'string');
  // Chrome's id from a key: the SHA-256 of its DER, its first 32 hex digits as a–p.
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
  assert.equal(id, 'njeebbcmlenfopaecfbphgcfihbdmkec');
  assert.ok(readFileSync(new URL('../app/engines/chromium/src/lib.rs', import.meta.url), 'utf8').includes(`"${id}"`), 'the app names the same id');
  assert.equal(manifestFor('safari').key, undefined, 'Safari\'s build has none');
});

test('the chat receives the ready looks and the choices behind a short theme answer', () => {
  const facts = JSON.parse(readFileSync(join(root, 'dist', 'app', 'facts.json'), 'utf8'));
  assert.deepEqual(facts.themeRecipes, themeRecipes());
});
