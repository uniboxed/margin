// Builds ready-to-load extensions, one per engine, from the one shared source:
//   extension/ (shared) + its engine's own code (extension/engines/<engine>/: its capabilities, its modules)
//   and manifest changes (MANIFESTS) → dist/<engine>/ (DIST: dist/webkit/ for Safari, dist/chromium/ for
//   Chrome, Edge and the other Chromium browsers, dist/gecko/ for Firefox), and dist/app/ (Margin.app's host page).
// Each build takes only its own engine's code: shared code reaches it as `#engine` and `#engine/capabilities`
// (package.json "imports"), which the build resolves by its engine's condition (CONDITIONS); unbuilt (unit
// tests), they pick either engine's by the extension's URL. Usage: node scripts/build.ts [chrome|safari|firefox]
// (one browser's extension alone, without the others' and the app's page).
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync, transformSync } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tokenizeCss, type Token } from '../app/shared/ui/sanitize.ts';
import { commandGlyphs, menuGlyphs, toolGlyphs } from '../app/shared/ui/compact-glyphs.ts';
import { BOARD_ICONS } from '../app/shared/ui/easel-style.ts';
import { markName } from '../app/shared/ui/look-marks.ts';
import { ownMistakes } from '../app/shared/ui/own-surfaces.ts';
import { APP_ICONS, appIconPicture } from '../app/shared/ui/app-icons.ts';
import { cleanTheme } from '../app/shared/ui/theme-loader.ts';
import { ARCADIA_LOOKS, BLANK, BLANK_SHAPES, ICON_SETS, PACKAGE_THEMES, type Look } from '../app/shared/ui/themes/packages.ts';
import { themeRecipes } from './theme-recipes.ts';
import { additions, ownParts, shapeFits, sharedSheets, withoutUnplayed, withOwnParts, type OwnParts } from './look-parts.ts';
import { newsFor } from './news.ts';
import { readVersion } from './updates.mts';

const root = new URL('../', import.meta.url);
const SOURCE = new URL('extension/', root);
// The built-in themes' packages (Margin's window's UI: app/shared/ui/).
const THEMES = new URL('app/shared/ui/themes/', root);
// The builds by their name (shared/capabilities.ts Capabilities.name: what saved data and the link call them), each
// one's dist/ folder by its engine, and the package.json "imports" condition that gives `#engine` its engine's code.
export type Target = 'chrome' | 'safari' | 'firefox';
export const TARGETS: Target[] = ['chrome', 'safari', 'firefox'];
export const DIST: Record<Target, string> = { safari: 'webkit', chrome: 'chromium', firefox: 'gecko' };
export const CONDITIONS: Record<Target, string> = { safari: 'margin-webkit', chrome: 'margin-chromium', firefox: 'margin-gecko' };
// How esbuild reads Margin's TypeScript (the bundles are built from copies outside the repo's tsconfig.json too):
// every import kept as written (a module's side effects stay, as in JavaScript), class fields as JavaScript's.
const TSCONFIG = { compilerOptions: { verbatimModuleSyntax: true, useDefineForClassFields: true } };
// extension/engines/ and everything in it: never copied into a build.
const ENGINES_DIR = fileURLToPath(new URL('engines', SOURCE));
const isEngines = (src: string) => src === ENGINES_DIR || src.startsWith(`${ENGINES_DIR}/`);
// The sources, once bundled: not shipped (no page loads them; the bundles have them all).
const isSource = (name: string) => /\.m?ts$/.test(name) && !name.endsWith('.d.ts');
function dropSources(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      dropSources(path);
      if (!readdirSync(path).length) rmSync(path, { recursive: true });
    } else if (isSource(entry.name)) rmSync(path);
  }
}

// Each build's manifest changes, in its engine's folder: Safari's in WebKit's (its only browser there), Chrome's
// build Chromium's own (Chrome, Edge and the other Chromium browsers run it).
export const MANIFESTS: Record<Target, string> = {
  safari: 'extension/engines/webkit/safari/manifest.json',
  chrome: 'extension/engines/chromium/manifest.json',
  firefox: 'extension/engines/gecko/manifest.json',
};
// Overrides replace top-level keys (null: the key left out), except `add_permissions` and `add_content_scripts`, which
// are appended to the shared `permissions` and `content_scripts` (so each list lives in one place).
// The version every part of Margin is built with: the extension's, or a nightly's own (MARGIN_VERSION, `0.2.0.14`: what
// `node scripts/updates.mts nightly` prints; docs/UPDATES.md).
export function builtVersion(): string {
  const its = process.env.MARGIN_VERSION;
  if (!its) return JSON.parse(readFileSync(new URL('manifest.json', SOURCE), 'utf8')).version;
  if (!readVersion(its)) throw Error(`MARGIN_VERSION isn’t a version: ${its}`);
  return its;
}

export function manifestFor(target: Target) {
  const base = { ...JSON.parse(readFileSync(new URL('manifest.json', SOURCE), 'utf8')), version: builtVersion() };
  const { add_permissions: addPermissions = [], add_content_scripts: addScripts = [], ...overrides } = JSON.parse(readFileSync(new URL(MANIFESTS[target], root), 'utf8'));
  const manifest = Object.fromEntries(Object.entries({ ...base, ...overrides }).filter(([, v]) => v !== null)) as Record<string, any> & { commands: Record<string, any> };
  if (addScripts.length) manifest.content_scripts = [...manifest.content_scripts, ...addScripts];
  if (addPermissions.length) manifest.permissions = [...new Set([...(manifest.permissions ?? []), ...addPermissions])];
  return manifest;
}

// One build: `profile` decides behavior (its engine's capabilities and modules), `manifest`
// which manifest overrides to use. They're the same for dist/; tests also
// build the Safari profile with Chrome's manifest so Chromium can load it.
export function buildTo(outDir: string | URL, { profile, manifest = profile }: { profile: Target, manifest?: Target }) {
  const out = outDir instanceof URL ? fileURLToPath(outDir) : outDir;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // The files pages load as they are. Skip Finder's .DS_Store files (git-ignored) so a Mac build matches CI, and
  // extension/engines/ (each engine's code is bundled from there; its manifest goes through manifestFor).
  cpSync(fileURLToPath(SOURCE), out, { recursive: true, filter: (src) => !src.endsWith('/.DS_Store') && !isEngines(src) });
  // The built-in themes' files, at themes/<id>/ as before they moved to app/shared/ui/themes/ (2026-11-22): the
  // background still reads the active one from its own URL (background/theme-package.ts) until step 4 removes it.
  cpSync(fileURLToPath(THEMES), `${out}/themes`, { recursive: true, filter: (src) => !src.endsWith('/.DS_Store') });
  for (const id of BUILTIN_THEMES) {
    writeFileSync(`${out}/themes/${id}/theme.css`, builtinThemeCss(id));
    if (!isLook(id)) continue;
    writeFileSync(`${out}/themes/${id}/theme.html`, builtinThemeHtml(id));
    for (const file of ['look.css', 'look.html', 'icons/icons.svg', 'parts']) rmSync(`${out}/themes/${id}/${file}`, { recursive: true, force: true });
  }
  rmSync(`${out}/themes/looks`, { recursive: true });
  const built = manifestFor(manifest);
  bundle(out, built, profile);
  dropSources(out);
  writeFileSync(`${out}/manifest.json`, `${JSON.stringify(built, null, 2)}\n`);
  return out;
}

// Each context's entry module bundled into one plain script, so a page
// injects Margin's core (with the UI runtime) as one file, and the
// background and the new-tab page load one each.
// Minified, but with names kept so errors stay readable. extension/ holds
// ES modules, which content scripts and Safari's service worker can't load:
// dist/ is what browsers run.
const BUNDLES = {
  content: 'content/content.bundle.js',
  background: 'background.bundle.js',
  newtab: 'newtab/newtab.bundle.js',
};
// What every bundle is built with: its engine's code for `#engine` (package.json "imports"), on top of
// esbuild's own conditions.
const engineOptions = (profile: Target) => ({ conditions: [CONDITIONS[profile]], tsconfigRaw: TSCONFIG });

function bundle(out: string, manifest: Record<string, any>, profile: Target) {
  // From the sources themselves (the copy in `out` is for the files pages load as they are), so each engine's
  // modules and the shared ones they import are one module each.
  const source = fileURLToPath(SOURCE);
  const write = (file: string, entries: string[], { format = 'iife' }: { format?: 'iife' | 'esm' } = {}) => buildSync({
    // A module keeps its entry's exports (a theme's new-tab mount()).
    stdin: { contents: entries.map((f) => (format === 'esm' ? `export * from './${f}';` : `import './${f}';`)).join('\n'), resolveDir: source, sourcefile: 'margin-bundle-entry.js' },
    ...engineOptions(profile),
    bundle: true,
    format,
    target: 'esnext',
    minifyWhitespace: true,
    minifySyntax: true,
    legalComments: 'none',
    charset: 'utf8',
    outfile: `${out}/${file}`,
    logLevel: 'warning',
  });

  // Margin's content script (its core on web pages, with the UI runtime).
  const [sidebar, ...more] = manifest.content_scripts;
  write(BUNDLES.content, sidebar.js);
  sidebar.js = [BUNDLES.content];
  // An engine's own ones, a bundle each, by their entry's name.
  for (const script of more) {
    const file = `content/${script.js[0].split('/').pop().replace(/\.ts$/, '')}.bundle.js`;
    write(file, script.js);
    script.js = [file];
  }

  // Chrome's background is a service worker; Firefox's a page, and Safari's (`scripts`,
  // non-persistent, Manifest V3's default, so no `persistent` key: the converter
  // warns on it; extension/engines/webkit/safari/manifest.json), since WebKit hangs a
  // service worker that opens a WebSocket, and the link to Margin.app is one
  // (background/link.ts, PLAN.md §14 Spike 3). One bundle either way.
  const bg = manifest.background;
  write(BUNDLES.background, bg.service_worker ? [bg.service_worker] : bg.scripts);
  if (bg.service_worker) bg.service_worker = BUNDLES.background;
  else bg.scripts = [BUNDLES.background];

  // The new-tab page (a module: it awaits at the top level).
  for (const [page, file] of [['newtab', BUNDLES.newtab]]) {
    const html = readFileSync(`${out}/${page}/${page}.html`, 'utf8');
    const tag = /<script src="([^"]+)" type="module"><\/script>/.exec(html);
    if (!tag) throw new Error(`${page}.html: module script not found`);
    write(file, [`${page}/${tag[1]}`], { format: 'esm' });
    writeFileSync(`${out}/${page}/${page}.html`, html.replace(tag[0], `<script src="${file.split('/').pop()}" type="module"></script>`));
  }
}

// Margin.app's overlay page (app/shared/host/: the UI runtime with the app's
// host, app/shared/ui/host-app.ts) as one script and its page, for the app's
// Resources/app/ (scripts/xcode-add-sources.py). Safari's profile for now
// (Margin 2 Phase 2 is Safari's; Chrome and Edge are Phase 5). The library's rules are margin-core's since step 4's
// switch (docs/CORE-REFACTOR.md); their TS copy (library.ts) and its vectors' recorder went in the TS copy's
// retirement, step f.
// Every built-in theme's package, for Margin.app to hand its window when that theme is chosen (ShellThemes.swift
// BuiltinThemes): the window's page has only Arcadia of its own (FALLBACK_FILE), and the others came only from a
// browser's copy, so choosing one in Margin's own Settings changed nothing (2026-11-19).
export const BUILTIN_THEMES = PACKAGE_THEMES;
export const builtinThemeFile = (id: string) => `theme.${id}.json`;
// ...and what the page would make of each before it's drawn (ui/theme-loader.ts `cleanTheme`: checked, its template a tree,
// its rules cleaned), made here once: 45-90 ms of the page at every start, and again for each space's theme (2026-12-28).
// The app says it beside a package that's its own, never of any other.
export const cleanThemeFile = (id: string) => `theme.${id}.clean.json`;
export function cleanBuiltin(pkg: ReturnType<typeof themePackage>) {
  const files = Object.fromEntries(Object.entries(pkg.files).map(([path, data]) => [path, new Uint8Array(Buffer.from(data, 'base64'))]));
  const clean = cleanTheme({ manifest: pkg.manifest, html: pkg.html, css: pkg.css, files });
  if (!clean.ok) throw new Error(`${pkg.id}: ${clean.errors.join('; ')}`);
  return { manifest: clean.manifest, tree: clean.tree, css: clean.css };
}
// Margin's quit prompt's page (app/shared/ui/quit-prompt.ts), for the window of its own the app shows it in.
export const QUIT_PROMPT_FILES = ['quit-prompt.html', 'quit-prompt.js'];
// Picture in picture's page (app/shared/host/pip.ts), for its floating panel (docs/PICTURE-IN-PICTURE.md).
export const PIP_FILES = ['pip.html', 'pip.js'];
// Margin's own bar over a quick window (app/shared/host/quick-bar.ts), for its panel (QuickBar.swift).
export const QUICK_BAR_FILES = ['quick-bar.html', 'quick-bar.js'];
export const PICTURES_DIR = 'pictures';
const FACTS_FILE = 'facts.json';
export const APP_FILES = ['website-notice.txt', 'move-in.webp', 'overlay.html', 'overlay.js', 'ask.js', 'start.js', 'margin-icon.png', FACTS_FILE, 'arcadia.js', ...[...BUILTIN_THEMES, ...BLANK].flatMap((id) => [builtinThemeFile(id), cleanThemeFile(id)]), ...QUIT_PROMPT_FILES, ...PIP_FILES, ...QUICK_BAR_FILES];
export function buildApp(outDir: string | URL, { profile = 'safari' }: { profile?: Target } = {}) {
  const out = outDir instanceof URL ? fileURLToPath(outDir) : outDir;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // The page's entry and the extension's modules it imports, with the profile's engine's code.
  // (With what's new in this version, for Settings: scripts/news.ts.)
  bundleScript(out, 'overlay', 'host', profile, 'overlay', { MARGIN_NEWS: JSON.stringify(newsFor(builtVersion())) });
  cpSync(fileURLToPath(new URL('app/shared/core/websites/NOTICE.txt', root)), `${out}/website-notice.txt`);
  cpSync(fileURLToPath(new URL('app/shared/host/overlay.html', root)), `${out}/overlay.html`);
  // Margin's icon, for Set Up; the ones to choose from beside the theme store's pictures (below).
  cpSync(fileURLToPath(new URL('brand/margin-logo/png/margin-icon-256.png', root)), `${out}/margin-icon.png`);
  bundleScript(out, 'start', 'ui/start', profile, 'index');
  bundleScript(out, 'ask', 'ui/ask', profile, 'index');
  // What Margin knows about itself, for the core at the app's start (facts.ts).
  // (Read here: the add-on alone is built from sources without them, scripts/sign-firefox.sh.)
  const { facts } = createRequire(import.meta.url)('./facts.ts') as typeof import('./facts.ts');
  writeFileSync(`${out}/${FACTS_FILE}`, JSON.stringify({ ...facts(), themeRecipes: themeRecipes() }));
  // Margin's quit prompt's page, for the window of its own the app shows it in.
  bundleScript(out, 'quit-prompt', 'ui', profile);
  cpSync(fileURLToPath(new URL('app/shared/ui/quit-prompt.html', root)), `${out}/quit-prompt.html`);
  // Picture in picture's page, for its floating panel.
  bundleScript(out, 'pip', 'host', profile);
  cpSync(fileURLToPath(new URL('app/shared/host/pip.html', root)), `${out}/pip.html`);
  // Margin's own bar over a quick window, for its panel.
  bundleScript(out, 'quick-bar', 'host', profile);
  cpSync(fileURLToPath(new URL('app/shared/host/quick-bar.html', root)), `${out}/quick-bar.html`);
  writeFileSync(`${out}/${FALLBACK_FILE}`, fallbackScript());
  for (const id of [...BUILTIN_THEMES, ...BLANK]) {
    const pkg = themePackage(id);
    writeFileSync(`${out}/${builtinThemeFile(id)}`, JSON.stringify(pkg));
    writeFileSync(`${out}/${cleanThemeFile(id)}`, JSON.stringify(cleanBuiltin(pkg)));
  }
  // The theme store's pictures of them (scripts/theme-pictures.ts), in a folder of their own: the app reads each from
  // the disk when it's shown (never held in memory as the page's own files may be). Only the app has the store.
  cpSync(fileURLToPath(new URL('app/shared/ui/theme-store/pictures/', root)), `${out}/${PICTURES_DIR}`, { recursive: true, filter: (src) => !src.endsWith('/.DS_Store') });
  // Margin's own icons (ui/app-icons.ts), for Settings and the Dock (AppIcon.swift).
  for (const { id } of APP_ICONS) cpSync(fileURLToPath(new URL(`brand/margin-logo/choices/${id}.webp`, root)), `${out}/${appIconPicture(id)}`);
  // Behind the step that moves Margin to Applications (app/platforms/macos/updates/MoveIn.swift; the picture is scripts/disk-picture.ts's).
  cpSync(fileURLToPath(new URL('app/platforms/macos/disk-image/move-in.webp', root)), `${out}/move-in.webp`);
  return out;
}

// app/shared/<from>/<entry>.ts (or its folder's own `file`) as one script, <out>/<entry>.js.
function bundleScript(out: string, entry: string, from: string, profile: Target, file = entry, define: Record<string, string> = {}) {
  buildSync({
    define,
    entryPoints: [fileURLToPath(new URL(`app/shared/${from}/${file}.ts`, root))],
    ...engineOptions(profile),
    bundle: true,
    format: 'iife',
    target: 'esnext',
    minifyWhitespace: true,
    minifySyntax: true,
    legalComments: 'none',
    charset: 'utf8',
    outfile: `${out}/${entry}.js`,
    logLevel: 'warning',
  });
}

// Arcadia, bundled with the overlay (docs/phase6-themes.md §3): what it draws
// when the theme it's handed is refused, missing, or leaves no usable page.
// A script, not JSON: the overlay's policy allows no connections (fetch),
// only Margin's own scripts from its folder. The package in the `theme`
// message's shape (background/theme-package.ts ThemeMessage), loaded only
// when it's needed (app/shared/host/overlay.ts fallBack).
export const FALLBACK_FILE = 'arcadia.js';
export function fallbackPackage() { return themePackage('arcadia'); }
// A built-in theme's package in the `theme` message's shape ({ id, manifest, html, css, files }: its fonts and images
// as base64).
export function themePackage(id: string) {
  const dir = new URL(`${id}/`, THEMES);
  const manifest = readFileSync(new URL('theme.json', dir), 'utf8');
  const raw = JSON.parse(manifest);
  const named: string[] = [...(raw.fonts ?? []).map((f: { file: string }) => f.file), ...(raw.images ?? [])];
  const own: Record<string, Buffer> = BLANK.includes(id) ? blankFiles() : Object.fromEntries(named.map((p) => [p, readFileSync(new URL(p, dir))]));
  const files = Object.fromEntries(Object.entries(own).map(([p, bytes]) => [p, bytes.toString('base64')]));
  return { id, manifest, html: builtinThemeHtml(id), css: builtinThemeCss(id), files };
}
// The files of the window under a made theme (ui/theme-made.ts): the icon sets to choose from and the pixel letters, each
// some look's own already, and the recipes (blank/recipes/<field>-<value>.css) in one text, each after a line with its name.
export function blankFiles(): Record<string, Buffer> {
  const sets = Object.entries(ICON_SETS).filter(([set]) => set !== 'plain').map(([set, from]): [string, string] => [`icons/${set}.svg`, themeText(`${from}/icons/${from === 'blank' ? set : 'icons'}.svg`).replace(/<!--[\s\S]*?-->\s*/g, '')]);
  const recipes = readdirSync(new URL('blank/recipes/', THEMES)).filter((f) => f.endsWith('.css')).sort();
  const text = recipes.map((f) => `@@ ${f.slice(0, -4)}\n${minifyThemeCss(themeText(`blank/recipes/${f}`))}`).join('\n');
  const fonts = JSON.parse(themeText('blank/theme.json')).fonts.map((f: { file: string }): [string, Buffer] => [f.file, readFileSync(new URL(`pixel/${f.file}`, THEMES))]);
  return Object.fromEntries([...fonts, ...[...sets, ['recipes.txt', text] as const].map(([path, t]) => [path, Buffer.from(t)])]);
}
// A look on Arcadia's window (ui/themes/packages.ts ARCADIA_LOOKS) is put together here, once, for every place that
// ships it: Arcadia's template with the parts it owns in Arcadia's place (scripts/look-parts.ts) and the look's classes on
// its roots (the window's, and Margin's bar over a quick window's), and Arcadia's rules and the looks' shared ones, without
// those parts', with its own after them. Arcadia: its own files, without the marks of its parts.
// (The window under a made theme is put together the same way, with every shape there is in its sidebar and none of their
// classes on its root: what was asked for puts them there.)
const isLook = (id: string) => Object.hasOwn(ARCADIA_LOOKS, id) || BLANK.includes(id);
const lookOf = (id: string): Look => (BLANK.includes(id) ? BLANK_SHAPES : ARCADIA_LOOKS[id]);
const themeText = (path: string) => readFileSync(new URL(path, THEMES), 'utf8');
/** A look tried out with other flags, parts and rules than its folder's (a shape of the window: looks/shapes/, in its tests). */
export type Trial = { look: Look, own: OwnParts, css: string };
export function builtinThemeHtml(id: string, trial?: Trial) {
  if (!isLook(id)) return withOwnParts(themeText(`${id}/theme.html`), new Map());
  const look = trial?.look ?? lookOf(id);
  const { sites, ...has } = look;
  const classes = ['look', ...(BLANK.includes(id) ? [] : Object.keys(has).map((k) => `look-${k}`)), id].join(' ');
  const own = (trial?.own ?? ownParts(id)).html;
  const its = !trial && existsSync(new URL(`${id}/look.html`, THEMES)) ? additions(`${id}/look.html`) : {};
  const shared = additions('looks/parts.html');
  const placed = new Set<string>();
  let html = themeText('arcadia/theme.html');
  // (Transit's rows: which ones follow a tab of the same site, and the site's colour; and how full its list is. An element's
  // own attributes, so not parts. Rows of its own say so themselves.)
  const row = '<a class="tab" data-tab-id="{{t.id}}"';
  const pane = '<div class="space-pane"';
  // (The colour on the title only: a variable of its own on every row has Safari's engine work out all its parts again.)
  const title = '<span class="title" m-rename="tab"';
  if (sites) for (const [part, at, more] of [['rows', row, 'm-class:same-site="{{t.sameSite}}"'], ['rows', title, 'm-style:--site="{{t.color}}"'], ['sidebar', pane, 'm-attr:data-crowd="{{space.crowd}}"']]) {
    if (own.has(part)) continue;
    if (!html.includes(at)) throw new Error(`Arcadia's template has no ${at}`);
    html = html.replace(at, `${at} ${more}`);
  }
  // (Up to `/look: name` is Arcadia's own: in its place, the looks' part of that name.)
  html = withOwnParts(html, own, id)
    .replace(/<!-- look: (\w+) -->([\s\S]*?)<!-- \/look: \1 -->/g, (_, name, ours) => { placed.add(name); return its[name] ?? shared[name] ?? ours; })
    .replace(/<!-- look: (\w+) -->/g, (_, name) => { placed.add(name); return its[name] ?? shared[name] ?? ''; })
    .replaceAll(/class="arcadia(?=[ "])/g, `class="arcadia ${classes}`);
  html = withIcons(id, html);
  for (const name of Object.keys(its)) if (!placed.has(name)) throw new Error(`${id}/look.html: there's no place for its ${name}: Arcadia's template has none, or a part ${id} owns leaves it out (\`<!-- look: ${name} -->\` there, or the HTML itself)`);
  shapeFits(id, look, html);
  return html;
}
// A look's own icons (its icons/icons.svg: one `<g id="name">` a line) in place of Arcadia's, where the template says
// `icon: <name>` before one (`a+b`: both, the second for when the first's thing is off, base.css), each keeping its place's
// classes; and the ones Margin draws itself (its menus, bars and panels: ui/look-marks.ts), at `look: marks`.
const LOOK_MARKS = [...new Set([
  ...Object.keys(toolGlyphs).map((n) => markName('tool', n)), ...Object.keys(menuGlyphs).map((n) => markName('menu', n)),
  ...Object.keys(commandGlyphs).map((n) => markName('command', n)), ...Object.keys(BOARD_ICONS).map((n) => markName('panel', n)),
  'route', 'media', 'downloads', 'play', 'sound', 'check', 'chevron-down', 'bulb', 'controls', 'power', 'zap', 'code', // the Library's and the Boost editor's
])];
function withIcons(id: string, html: string) {
  const blank = BLANK.includes(id), text = themeText(`${blank ? ICON_SETS.plain : id}/icons/icons.svg`);
  const box = /<svg [^>]*viewBox="([^"]+)"/.exec(text)?.[1];
  const icons = new Map([...text.matchAll(/^<g id="([\w-]+)"([^>]*)>(.*)<\/g>$/gm)].map(([, name, rest, inner]) => [name, { tone: /class="([^"]*)"/.exec(rest)?.[1].replace(/^/, ' ') ?? '', inner }]));
  const icon = (name: string) => {
    const found = icons.get(name);
    if (!box || !found) throw new Error(`${id}: its icons.svg has no ${name}`);
    return found;
  };
  const marks = LOOK_MARKS.map((name) => `<g class="mark-${name}${icon(name).tone}">${icon(name).inner}</g>`).join('');
  return html.replace(/<!-- icon: ([\w+-]+) -->\s*<svg\b([^>]*)>[\s\S]*?<\/svg>/g, (_, names: string, attrs: string) => names.split('+').map((name, i) => {
    const own = (/\bclass="([^"]*)"/.exec(attrs)?.[1] ?? '').replace('copy-check', 'k-copied');
    // (On the blank window each says which it is: another set may be asked for, ui/theme-made.ts `wearIcons`.)
    return `<svg class="${`${own} k-i${blank ? ` i-${name}` : ''}${i ? ' k-off' : ''}`.trim()}" viewBox="${box}" aria-hidden="true">${icon(name).inner}</svg>`;
  }).join('')).replace('<!-- marks -->', () => `<svg class="look-marks" viewBox="${box}">${marks}</svg>`);
}
// Arcadia's sheet without how its Library's own icons move (60 KB of it): a look draws other ones, with no part by those names.
export const withoutLibraryIcons = (css: string) => css
  .replace(/@keyframes ai-[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  .replace(/([^{}/]*\.ai\b[^{}/]*)\{[^{}]*\}/g, (rule, selectors: string) => (selectors.split(',').every((one) => /\.ai\b/.test(one)) ? '' : rule));
// Its style sheet as written, before it's minified.
export function builtinThemeSource(id: string, trial?: Trial) {
  if (!isLook(id)) return themeText(`${id}/theme.css`);
  const own = (trial?.own ?? ownParts(id)).css;
  const sheet = [...sharedSheets(new Set(own.keys()), trial?.look ?? lookOf(id)), trial?.css ?? themeText(`${id}/look.css`), ...own.values()].join('\n');
  const css = withoutLibraryIcons(own.size ? withoutUnplayed(sheet) : sheet);
  // (A block for a surface Margin doesn't draw, or a part it doesn't have, would match nothing and say nothing.)
  const wrong = ownMistakes(css);
  if (wrong.length) throw new Error(`${id}: ${wrong.join('; ')}`);
  return css;
}
// A built-in theme's theme.css as Margin ships it (each engine's themes/<id>/, the app's theme.<id>.json and
// arcadia.js), minified: its comments and the whitespace between tokens taken out, so a theme keeps room under the
// sanitizer's 256 KB (ui/sanitize.ts LIMITS.cssBytes: Arcadia's readable source came within 31 bytes of it,
// 2026-12-01). The source stays as written, comments and all.
export function builtinThemeCss(id: string) {
  return minifyThemeCss(builtinThemeSource(id));
}
// esbuild's CSS printer with whitespace minifying only: comments and the whitespace no token needs dropped, and
// attribute selectors' quotes where the value is a plain name ([a="b"] as [a=b]); nothing else rewritten (no
// syntax minifying: it merges and rewrites rules, more change than the room needs), and
// non-ASCII characters kept as they are (the sanitizer refuses escapes outside strings). Its tokens are the source's
// (tests/theme-minify.test.ts checks every built-in theme's, the sanitizer's output token for token), and it keeps what
// the browser would drop as it is (a stray `}`, which takes the next rule with it, stays in). A custom property's value it
// leaves as written: `tight` takes out the spaces there too, and the 0 before a point (0.4, .4: the same number).
export function minifyThemeCss(css: string) {
  return tight(transformSync(css, { loader: 'css', minifyWhitespace: true, legalComments: 'none', charset: 'utf8', target: 'esnext', logLevel: 'silent' }).code);
}
function tight(css: string) {
  const tokens = tokenizeCss(css);
  let out = '', from = 0;
  const cut = (start: number, end: number) => { out += css.slice(from, start); from = end; };
  tokens.forEach((t, i) => {
    const before = tokens[i - 1]?.t, after = tokens[i + 1]?.t;
    if (t.t === 'ws') {
      if (before === ',' || after === ',' || (before === ':' && after !== ';' && after !== '}')
        || numericSlash(tokens[i - 1], tokens[i + 1])) cut(t.s, t.e);
      return;
    }
    if (t.t !== 'num' && t.t !== 'dim' && t.t !== 'pct') return;
    const zero = /^[+-]?0(?=\.\d)/.exec(css.slice(t.s, t.e));
    if (zero) cut(t.s + zero[0].length - 1, t.s + zero[0].length);
  });
  return out + css.slice(from);
}
// In e.g. rgb(0 0 0 / 40%), a slash separates the numbers on its own. Keep spaces beside
// other delimiters so we never make a comment opener or join the signs of a calculation.
function numericSlash(p?: Token, q?: Token) {
  if (!p || !q) return false;
  const number = (t: Token) => t.t === 'num' || t.t === 'dim' || t.t === 'pct';
  return (p.t === 'delim' && p.v === '/' && number(q))
    || (q.t === 'delim' && q.v === '/' && (number(p) || p.t === ')'));
}
// Whether `minified` is `source` with only comments, a block's last `;`, the whitespace no token needs (beside `,` `:`
// `;` `{` `}`, beside a numeric slash, around a combinator, before `!`, a media query's `and`/`or` after a `)`, an at-rule's name before its
// `(`) and an attribute selector's quotes around a plain name ([a="b"] as [a=b]) taken out: the same tokens in the same
// order. Why not, when not (null: the same). For a theme's own style sheet minified as it's packed
// (scripts/pack-theme.ts), whatever it holds: Margin's built-ins are checked rule for rule by tests/theme-minify.test.ts.
export function sameStyleSheet(source: string, minified: string): string | null {
  const PUNCT = new Set([',', ':', ';', '{', '}']);
  const needless = (p: Token, q: Token) => PUNCT.has(p.t) || PUNCT.has(q.t) || (p.t === 'delim' && /^[>+~]$/.test(p.v)) || (q.t === 'delim' && /^[>+~!]$/.test(q.v))
    || (p.t === ')' && q.t === 'ident' && /^(and|or)$/.test(q.v)) || (p.t === 'at' && q.t === '(') || numericSlash(p, q);
  const solid = (css: string) => {
    const out: { t: Token, ws: boolean }[] = [];
    let ws = false;
    for (const t of tokenizeCss(css.replace(/\r\n?|\f/g, '\n'))) {
      if (t.t === 'ws') { ws = true; continue; }
      out.push({ t, ws });
      ws = false;
    }
    // (A `;` with nothing after it in its block, before `}` or another `;`, says nothing: esbuild drops it.)
    return out.filter((x, i) => !(x.t.t === ';' && (out[i + 1]?.t.t === '}' || out[i + 1]?.t.t === ';')));
  };
  const name = (t: Token) => `${t.t}:${JSON.stringify(t.v)}${t.unit ?? ''}${t.type ?? ''}`;
  const a = solid(source);
  const b = solid(minified);
  if (a.length !== b.length) return `${a.length} tokens became ${b.length}`;
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [a[i].t, b[i].t];
    const quoteless = x.t === 'str' && y.t === 'ident' && x.v === y.v && a[i - 1]?.t.t === 'delim' && a[i - 1].t.v === '=' && a[i + 1]?.t.t === ']';
    if (!quoteless && name(x) !== name(y)) return `token ${i}: ${name(x)} became ${name(y)}`;
    if (i > 0 && a[i].ws !== b[i].ws && (!a[i].ws || !needless(a[i - 1].t, x))) return `token ${i}: its space ${a[i].ws ? "taken out" : "added"} where it may matter: ${JSON.stringify(source.slice(a[i - 1].t.s - 30, x.e + 20))}`;
  }
  return null;
}
function fallbackScript() {
  return `// Arcadia for Margin.app's overlay to fall back on (scripts/build.ts fallbackPackage).\nglobalThis.marginFallbackTheme = ${JSON.stringify(fallbackPackage())};\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv[2];
  if (only && !(TARGETS as string[]).includes(only)) throw new Error(`No build for ${only}: ${TARGETS.join(', ')}`);
  for (const target of TARGETS.filter((t) => !only || t === only)) {
    buildTo(new URL(`dist/${DIST[target]}/`, root), { profile: target });
    console.log(`dist/${DIST[target]}/`);
  }
  if (!only) {
    buildApp(new URL('dist/app/', root));
    console.log('dist/app/');
  }
}
