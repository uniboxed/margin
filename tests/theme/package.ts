// Reads a theme package from disk (Node), for the unit tests and for handing
// to a browser page as base64.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { ARCADIA_LOOKS, BLANK, PACKAGE_THEMES, type Look } from '../../app/shared/ui/themes/packages.ts';
import { blankFiles, builtinThemeCss, builtinThemeHtml, builtinThemeSource, minifyThemeCss, type Trial } from '../../scripts/build.ts';
import { LOOK_SHAPES, shapeFor } from '../../scripts/look-parts.ts';

export const ARCADIA = fileURLToPath(new URL('../../app/shared/ui/themes/arcadia/', import.meta.url));
// The theme kit's example (skills/margin-theme/): a theme with a layout of its own, as anyone's imported one can be. Every
// built-in theme is Arcadia's window (ui/themes/packages.ts), so it's what holds Margin to the others.
export const EXAMPLE = fileURLToPath(new URL('../../skills/margin-theme/template/', import.meta.url));
export const EXAMPLE_THEME = 'my-theme';

// The reference theme: the one the theme-agnostic browser tests run in when CI scopes them to one.
export const REFERENCE_THEME = 'arcadia';

/**
 * Which of a test file's themes it runs in: MARGIN_TEST_THEMES, set by CI from what a change reaches
 * (.github/workflows/ci.yml, scripts/ci-plan.mts). Unset, empty or `all`: every one (local runs and npm run gate).
 * Else built-in ids and the kit's example's, comma-separated; `reference` stands for Arcadia, or the file's first theme where it has no
 * Arcadia (behaviors.test.ts: the kit's example, whose sidebar has classes of its own). An entry with no id (a package named
 * in MARGIN_THEMES, security.test.ts) is always kept. (Not MARGIN_THEMES: that one adds packages to the security suite.)
 * A look on Arcadia's window (ARCADIA_LOOKS) named there runs in Arcadia's place in each of these files, held to what
 * Arcadia is (`looks`: every one of them); unnamed, it's checked by looks.test.ts alone, or each file would run 16 more.
 */
export function themesInScope<T>(themes: readonly T[], idOf: (t: T) => string | null = (t) => (t as any)[0], env: string = process.env.MARGIN_TEST_THEMES ?? ''): T[] {
  const want = env.split(',').map((s) => s.trim()).filter(Boolean).flatMap((w) => (w === 'looks' ? Object.keys(ARCADIA_LOOKS) : [w]));
  if (!want.length || want.includes('all')) return [...themes];
  for (const w of want) if (w !== 'reference' && w !== EXAMPLE_THEME && !PACKAGE_THEMES.includes(w)) throw new Error(`MARGIN_TEST_THEMES: ${w} isn't a built-in theme (${PACKAGE_THEMES.join(', ')}, ${EXAMPLE_THEME}, reference or all)`);
  const ids = themes.map(idOf).filter((id): id is string => id != null);
  const keep = new Set(want.filter((w) => w !== 'reference'));
  if (want.includes('reference') && ids.length) keep.add(ids.includes(REFERENCE_THEME) ? REFERENCE_THEME : ids[0]);
  const model = themes.find((t) => idOf(t) === REFERENCE_THEME);
  const looks = Array.isArray(model) ? want.filter((w) => Object.hasOwn(ARCADIA_LOOKS, w) && !ids.includes(w))
    .map((id) => (model as unknown[]).map((v) => (v === REFERENCE_THEME ? id : v === ARCADIA ? themeDir(id) : v)) as T) : [];
  return [...themes.filter((t) => { const id = idOf(t); return id == null || keep.has(id); }), ...looks];
}

/** A built-in theme's folder, or the kit's example's. */
export const themeDir = (id: string) => id === EXAMPLE_THEME ? EXAMPLE : fileURLToPath(new URL(`../../app/shared/ui/themes/${id}/`, import.meta.url));

const PACKAGE_FILES = new Set(['theme.json', 'theme.html', 'theme.css']);
// A package's own files: the three, and what's under fonts/ and images/.
// (A built-in theme's folder also holds its descriptor, theme.ts: not the package's.)
const BUNDLED = /^(fonts|images)\//;

export function readTheme(dir = EXAMPLE): { manifest: string, html: string, css: string, files: Record<string, Buffer> } {
  const files: Record<string, Buffer> = {};
  const walk = (sub: string) => {
    for (const name of readdirSync(join(dir, sub))) {
      const rel = sub ? `${sub}/${name}` : name;
      if (statSync(join(dir, rel)).isDirectory()) { if (BUNDLED.test(`${rel}/`)) walk(rel); }
      else if (!PACKAGE_FILES.has(rel) && BUNDLED.test(rel) && name !== '.DS_Store') files[rel] = readFileSync(join(dir, rel));
    }
  };
  walk('');
  const text = (f: string) => readFileSync(join(dir, f), 'utf8');
  // (A look on Arcadia's window is put together as it's built: scripts/build.ts.)
  const builtin = BUILTIN_DIRS.get(resolve(dir));
  return { manifest: text('theme.json'), html: builtin ? builtinThemeHtml(builtin) : text('theme.html'), css: builtin ? builtinThemeSource(builtin) : text('theme.css'), files: builtin && BLANK.includes(builtin) ? blankFiles() : files };
}

const folders = new Map<string, string>();
/** A built-in theme's folder as a package anyone could pack: put together as it's built, in a new one. */
export function themeFolder(id: string) {
  if (!PACKAGE_THEMES.includes(id)) return themeDir(id);
  let dir = folders.get(id);
  if (!dir) {
    dir = mkdtempSync(join(tmpdir(), `margin-${id}-`));
    folders.set(id, dir);
    const t = readTheme(themeDir(id));
    for (const [path, body] of Object.entries({ 'theme.json': t.manifest, 'theme.html': t.html, 'theme.css': t.css, ...t.files })) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), body);
    }
    process.on('exit', () => rmSync(dir!, { recursive: true, force: true }));
  }
  return dir;
}

// The same, with the files as base64 strings (for page.evaluate), and a built-in theme's theme.css as Margin ships it
// (minified: scripts/build.ts builtinThemeCss), so the browser tests draw what Margin's window draws.
const BUILTIN_DIRS = new Map([...PACKAGE_THEMES, ...BLANK].map((id) => [resolve(themeDir(id)), id]));
export function themeForPage(dir = EXAMPLE) {
  const t = readTheme(dir);
  const builtin = BUILTIN_DIRS.get(resolve(dir));
  return { ...t, css: builtin ? builtinThemeCss(builtin) : t.css, files: Object.fromEntries(Object.entries(t.files).map(([k, v]) => [k, v.toString('base64')])) };
}

/** Shapes of window a look can take (scripts/look-parts.ts LOOK_SHAPES), one or more at once, on a look with no design of
 *  its own (the shared tokens and icons.svg are all it has), as a page's package. `more`: other flags with them. */
export function shapesForPage(shapes: string[], more: Look = {}, parts: Record<string, string> = {}) {
  const id = 'material', made = shapes.map((s) => shapeFor(id, s));
  const trial: Trial = {
    look: Object.assign({}, ...shapes.map((s) => LOOK_SHAPES[s].look), more),
    own: { html: new Map([...made.flatMap((m) => [...m.html]), ...Object.entries(parts)]), css: new Map(made.flatMap((m) => [...m.css])) },
    css: made.map((m) => m.rules).join('\n'),
  };
  return { ...themeForPage(themeDir(id)), html: builtinThemeHtml(id, trial), css: minifyThemeCss(builtinThemeSource(id, trial)) };
}

// The browser harness (tests/theme/harness.ts) as one plain script.
export function harnessScript() {
  const out = buildSync({
    entryPoints: [fileURLToPath(new URL('./harness.ts', import.meta.url))],
    bundle: true, format: 'iife', write: false, target: 'es2022', logLevel: 'silent',
  });
  return out.outputFiles[0].text;
}
