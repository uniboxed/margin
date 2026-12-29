// Loading a theme package (PLAN.md §3, §4, §14): theme.json, theme.html,
// theme.css, and its fonts and images as bytes. The package is size-capped,
// checked as a whole (ui/theme-schema.ts, ui/sanitize.ts), its template
// built as DOM in an inert document, its stylesheet constructed (adopted by
// the container, never a <style> or a <link>), its fonts made as FontFace
// objects from their bytes (no URL, no request; Chromium ignores @font-face
// in shadow roots), and its settings turned into CSS variables after the
// same run-time value checks the view model's go through.
//
// Built-in themes are read from the extension's own files; a user's from
// their stored package (`storage.local`, one key per theme, the bytes as
// base64). Nothing here reads storage or the network itself: callers pass
// `readFile` and `get`/`set`, so the same code runs in pages, the app's web
// view and the unit tests.
import { checkCssValue, sanitizeCss, sanitizeTemplate } from './sanitize.ts';
import { cssIn, type Scheme } from './scheme-css.ts';
import { subjectsCss } from './subject-css.ts';
import { checkManifest, settingValueOk } from './theme-schema.ts';
import { buildTemplate } from './render.ts';
import { takeMarks, type LookMarks } from './look-marks.ts';
import { BLANK, isPackaged, PACKAGE_THEMES } from './themes/packages.ts';
import { madeShapes, layWindow, readRecipes, wearIcons, type MadeValues } from './theme-made.ts';
import { chosenFor, tunedCss } from './theme-options.ts';
import { ownBlocks, pageCss, panelCss, saysOwn, type OwnBlocks, type OwnName, type OwnStyle } from './own-surfaces.ts';
import { dress, drawingKeys, savedDrawings, type Draw } from './theme-code/wear.ts';
import { takeLayouts } from './own-layout.ts';

/** The themes Margin ships as packages (app/shared/ui/themes/<id>/, themes/packages.ts). */
export const BUILTIN_THEMES = PACKAGE_THEMES;

// Caps on a package, beyond the sanitizer's own (template and stylesheet
// 256 KB each, theme.json 32 KB: ui/sanitize.ts LIMITS).
export const PACKAGE_LIMITS = Object.freeze({
  totalBytes: 3 * 1024 * 1024, // everything, text and bytes
  files: 64, // bundled files besides the three
  fontBytes: 512 * 1024, // each
  imageBytes: 256 * 1024, // each
  noteBytes: 64 * 1024, // licence texts and notes (kept, never loaded)
  storedBytes: 4.5 * 1024 * 1024, // a stored package's value, base64 included
});

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', woff2: 'font/woff2' };
const FONT_FILE = /\.woff2$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;
const NOTE_FILE = /\.(txt|md)$/i;
const FILE_PATH = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;

/**
 * A theme package: the three texts, and its other files' bytes by path.
 */
export type ThemePackage = { manifest: string, html: string, css: string, files: Record<string, Uint8Array> };

// What a file's first bytes must be for its kind: a font that isn't woff2,
// or an "image" that's a script or a page, is refused before anything
// decodes it. An svg image is UTF-8 text whose first element is <svg>
// (images never run script or load anything, but a page isn't an image);
// a note is UTF-8 text with no NUL.
const ascii = (bytes: Uint8Array, at: number, text: string) => bytes.length >= at + text.length && [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
const SIGNATURES: Record<string, (b: any) => boolean> = {
  woff2: (b) => ascii(b, 0, 'wOF2'),
  png: (b) => b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
  jpg: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  gif: (b) => ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a'),
  webp: (b) => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP'),
  avif: (b) => ascii(b, 4, 'ftyp') && ['avif', 'avis', 'mif1', 'msf1'].some((brand) => ascii(b, 8, brand)),
};
SIGNATURES.jpeg = SIGNATURES.jpg;
/** the text, if it's UTF-8 with no NUL */
function utf8Text(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\u0000') ? null : text;
  } catch { return null; }
}
/**
 * Does an svg's text start with its <svg> element: a byte-order mark, space,
 * an `<?xml …?>` declaration (at most 200 characters), comments (each at most
 * 4000, ended by the first `-->`, as XML has it), a `<!DOCTYPE svg …>` (at most
 * 400), then `<svg` and a space or `>`? Read once from the start, so a crafted
 * file can't make it slow: a regex with a repeated comment group backtracked
 * for minutes on a few thousand empty comments (CodeQL js/redos, 2026-11-10).
 */
export function svgStarts(text: string): boolean {
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const space = () => { while (at < text.length && /\s/.test(text[at])) at++; };
  const opens = (word: string) => text.slice(at, at + word.length).toLowerCase() === word;
  space();
  if (opens('<?xml')) {
    const end = text.indexOf('>', at + 5);
    if (end < 0 || text[end - 1] !== '?' || end - 1 - (at + 5) > 200) return false;
    at = end + 1;
    space();
  }
  while (opens('<!--')) {
    const end = text.indexOf('-->', at + 4);
    if (end < 0 || end - (at + 4) > 4000) return false;
    at = end + 3;
    space();
  }
  if (opens('<!doctype svg')) {
    const end = text.indexOf('>', at + 13);
    if (end < 0 || end - (at + 13) > 400) return false;
    at = end + 1;
    space();
  }
  return opens('<svg') && at + 4 < text.length && /[\s>]/.test(text[at + 4]);
}
/** Does the file's content match its kind (by its extension)? */
export function contentMatches(path: string, bytes: Uint8Array) {
  const ext = path.split('.').pop()!.toLowerCase();
  if (ext === 'svg') { const text = utf8Text(bytes); return text !== null && svgStarts(text); }
  if (ext === 'txt' || ext === 'md') return utf8Text(bytes) !== null;
  return SIGNATURES[ext]?.(bytes) ?? false;
}

const byteLength = (s: string) => (typeof s === 'string' ? new TextEncoder().encode(s).length : 0);
// A text file's bytes as the caps count them: a line ending is one byte, LF, however it's written (CRLF: as ui/sanitize.ts
// longerThan measures the texts).
const textBytes = (s: string) => (typeof s === 'string' ? byteLength(s.replace(/\r\n/g, '\n')) : 0);

/**
 * The size caps and which files a package may hold: fonts (.woff2), images,
 * and notes (licences; kept, never loaded).
 * what's wrong (nothing: fine)
 */
export function checkPackage(pkg: ThemePackage): string[] {
  const errors: string[] = [];
  if (!pkg || typeof pkg !== 'object') return ['package: not an object'];
  for (const key of ['manifest', 'html', 'css'] as const) if (typeof pkg[key] !== 'string') errors.push(`package: ${key} is not text`);
  const files = pkg.files && typeof pkg.files === 'object' ? pkg.files : {};
  const paths = Object.keys(files);
  if (paths.length > PACKAGE_LIMITS.files) errors.push(`package: more than ${PACKAGE_LIMITS.files} files`);
  let total = textBytes(pkg.manifest) + textBytes(pkg.html) + textBytes(pkg.css);
  // Paths that differ only by case are one file on the Mac's disk.
  const folded = new Set<any>();
  for (const path of paths) {
    const bytes = files[path];
    if (!(bytes instanceof Uint8Array)) { errors.push(`${path}: not bytes`); continue; }
    total += bytes.length;
    const kind = FONT_FILE.test(path) ? 'font' : IMAGE_FILE.test(path) ? 'image' : NOTE_FILE.test(path) ? 'note' : null;
    if (!FILE_PATH.test(path) || path.length > 200 || path.split('/').some((seg) => /^\.+$/.test(seg))) { errors.push(`${path}: bad path`); continue; }
    if (folded.has(path.toLowerCase())) { errors.push(`${path}: another file has the same name but for case`); continue; }
    folded.add(path.toLowerCase());
    if (!kind) { errors.push(`${path}: not a file a theme may bundle (woff2 fonts, png, jpg, gif, webp, avif, svg images, txt or md notes)`); continue; }
    const cap = PACKAGE_LIMITS[`${kind}Bytes`];
    if (bytes.length > cap) errors.push(`${path}: ${kind} larger than ${cap} bytes`);
    else if (!contentMatches(path, bytes)) errors.push(`${path}: its content isn't a ${path.split('.').pop()!.toLowerCase()} ${kind}`);
  }
  if (total > PACKAGE_LIMITS.totalBytes) errors.push(`package: larger than ${PACKAGE_LIMITS.totalBytes} bytes`);
  return errors;
}

/**
 * The whole package checked, with one report: manifest, template and
 * stylesheet. `files`: the package's file paths; `assetUrl`: what a bundled
 * image becomes in the DOM and the CSS (a data: URL of its bytes).
 */
export function sanitizeTheme(pkg: { manifest: string, html: string, css: string, files: string[] }, { assetUrl = (p) => p }: { assetUrl?: (path: string) => string } = {}) {
  const files = pkg.files ?? [];
  const manifest = checkManifest(pkg.manifest, { files });
  // Images only as the manifest declares them (fonts are never named in CSS).
  const images = manifest.manifest ? manifest.manifest.images : files.filter((f) => IMAGE_FILE.test(f));
  const html = sanitizeTemplate(pkg.html, { files: images, assetUrl });
  const css = sanitizeCss(pkg.css ?? '', { files: images, assetUrl });
  const removed = [
    ...manifest.removed.map((r) => ({ file: 'theme.json', ...r })),
    ...html.removed.map((r) => ({ file: 'theme.html', ...r })),
    ...css.removed.map((r) => ({ file: 'theme.css', ...r })),
  ];
  const errors = [...manifest.errors, ...html.errors, ...css.errors];
  return { ok: errors.length === 0, manifest: manifest.manifest, tree: html.tree, css: css.css, removed, errors, stats: { ...html.stats, ...css.stats }, structure: html.structure };
}

// ---------------------------------------------------------------------------
// Settings as CSS variables.

/** A setting's CSS variable: `--m-` and its name in kebab case (`accentColor` → `--m-accent-color`). */
export const settingVar = (key: string) => `--m-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/**
 * The theme's settings as the theme sees them: each one the user saved
 * (settings.themes[id]) if it's good for its spec (ui/theme-schema.ts
 * settingValueOk: no url(), strings, escapes or !important), else the
 * theme's default. Settings the theme doesn't declare are left out.
 * @param manifest the checked manifest */
export function resolveSettings(manifest: any, saved: Record<string, any> | null | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, spec] of Object.entries((manifest?.settings ?? {}) as Record<string, any>)) { // (the checked manifest's: theme-schema.ts)
    const value = saved && Object.prototype.hasOwnProperty.call(saved, key) ? saved[key] : undefined;
    out[key] = value !== undefined && settingValueOk(spec, value) ? value : spec.default;
  }
  return out;
}

/**
 * The settings' stylesheet text: one rule on the container (`:host` in a
 * shadow root, `:root` in a document) with a variable per setting. A value
 * is written only if it passes the CSS value check again; a toggle is 1 or 0.
 * */
export function settingsCss(values: Record<string, string | number | boolean>) {
  const decls: string[] = [];
  for (const [key, value] of Object.entries(values ?? {})) {
    if (!/^[a-z][A-Za-z0-9]{0,31}$/.test(key)) continue;
    const css = typeof value === 'boolean' ? (value ? '1' : '0') : value;
    if (!checkCssValue(css)) continue;
    decls.push(`${settingVar(key)}:${String(css)}`);
  }
  return decls.length ? `:host,:root{${decls.join(';')}}` : '';
}

// ---------------------------------------------------------------------------
// Loading.

function base64(bytes: Uint8Array<ArrayBufferLike>) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]); // (apply takes an array-like)
  return btoa(bin);
}

/**
 * A theme, loaded and ready for ui/runtime.ts.
 */
export type LoadedTheme = {
  ok: true, id: string, manifest: any, report: any,
  /** The name it's worn under (ui/theme-names.ts), where that isn't its `id`. */
  worn?: string,
  /** Try one answer against this exact theme without changing what's worn. Built-ins and made themes only. */
  draw?: Draw, refusedDrawings?: string[],
  template: DocumentFragment, marks?: LookMarks | null, sheet: CSSStyleSheet, settingsSheet: CSSStyleSheet,
  /** What a built-in says of what Margin draws itself (ui/own-surfaces.ts); null for an imported theme. */
  own?: OwnStyle | null,
  fonts: FontFace[], fontErrors: string[],
  /** True: its sheet itself is another one now (Margin's own options: ui/theme-options.ts), not only its variables. */
  setSettings(values: Record<string, any> | null | undefined): boolean,
  /** Whether these settings ask for what its sheet alone can't show: a made theme's other window, or other icons (ui/theme-fields.ts
   *  `redraw`). It's loaded and drawn anew then. */
  outgrown(values: Record<string, any> | null | undefined): boolean,
  /** Its sheet as it is in one light or dark, whatever the page's own is (ui/scheme-css.ts); made once, as it's needed. */
  inScheme(scheme: Scheme): CSSStyleSheet,
  /** The variables its sheet gives a value to, on its root or anywhere in it (ui/theme-store/worn.ts reads its root's). */
  names(): readonly string[],
  /** Its sheets made afresh (`sheet`, and `inScheme`'s: now with `schemes`, else as they're needed). */
  remake(schemes: boolean): void,
  /** Told as `sheet` is written again (`setSettings`): what its owner had changed in its rules is gone (host/overlay.ts). */
  rewritten?: ((sheet: CSSStyleSheet) => void) | null,
  unload(): void,
};

/** A package checked and sanitized, its images `data:` URLs of their bytes: what a theme is drawn from. */
export type CleanTheme = { manifest: any, tree: any, css: string };
export function cleanTheme(pkg: ThemePackage) {
  const sizes = checkPackage(pkg);
  if (sizes.length) return { ok: false as const, errors: sizes, removed: [] };
  const files = pkg.files ?? {};
  const assetUrl = (path: string) => `data:${MIME[path.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'};base64,${base64(files[path])}`;
  const clean = sanitizeTheme({ manifest: pkg.manifest, html: pkg.html, css: pkg.css, files: Object.keys(files) }, { assetUrl });
  return { ...clean, css: subjectsCss(clean.css) };
}

/**
 * Loads a package into `document`: checked, sanitized, its template built,
 * its sheets constructed, its fonts made from bytes and added to the
 * document's fonts. A font that doesn't load is reported, not fatal.
 * @param options `clean`: what `cleanTheme` gives for this package, worked out as Margin was built (scripts/build.ts): only
 *   for one of Margin's own, said so by the app beside the package, never by the package (host/overlay.ts `cleanOnes`);
 *   none: worked out here (a third of a slow start's page, 2026-12-28); `worn`: the name it's worn under, where that isn't the
 *   package's; `settings`: the user's saved ones (settings.themes[worn]); `schemes`: its sheets for either light or
 *   dark (`inScheme`) made now, with it (a theme of the system's materials, which a sheet keeps only as it's read:
 *   host/materials.ts)
 * */
export async function loadTheme(pkg: ThemePackage, { document: doc = globalThis.document, clean = null, worn, settings = null, schemes = false }: { document?: Document, clean?: CleanTheme | null, worn?: string, settings?: Record<string, any> | null, schemes?: boolean } = {}): Promise<LoadedTheme | { ok: false, report: { errors: string[], removed: any[] } }> {
  const files = pkg.files ?? {};
  const report = clean ? { ok: true as const, ...clean, errors: [], removed: [] } : cleanTheme(pkg);
  if (!report.ok) return { ok: false, report };
  // (A live document, with its window: themes are drawn only in one.)
  const win = doc.defaultView!;
  let template = buildTemplate(report.tree!); // (ok: the template parsed, so there's a tree)
  const sheetOf = (css: string) => { const sheet = new win.CSSStyleSheet(); sheet.replaceSync(css); return sheet; };
  const settingsSheet = new win.CSSStyleSheet();
  const manifest = report.manifest;
  // (Its own settings as variables; what Margin's own options change, in its sheet: ui/theme-options.ts. Read again only
  // when one of those changed: a sidebar's edge being dragged comes through here with each step.)
  // (What a built-in says of Margin's own panels is taken out of it, each panel's a sheet made as it first opens.)
  const builtin = isPackaged(manifest.id);
  let blocks: OwnBlocks = {};
  const pageOf = (text: string) => {
    if (!builtin) return text;
    const parts = ownBlocks(text);
    blocks = parts.blocks;
    return parts.page + pageCss(blocks, parts.page);
  };
  let tuned = '{}', css = pageOf(report.css);
  const panels = new Map<OwnName, CSSStyleSheet>();
  let theme: LoadedTheme | null = null;
  let made: Partial<Record<Scheme, CSSStyleSheet>> = {};
  // (The window under a made theme: how each thing asked for is drawn, from its own package, and the icons asked for put in
  // its template. Another set, or another shape of window, is the theme loaded anew: ui/theme-fields.ts `redraw`.)
  const blank = BLANK.includes(manifest.id), text = (path: string) => (files[path] ? new TextDecoder().decode(files[path]) : '');
  const recipes = blank ? readRecipes(text('recipes.txt')) : undefined;
  const drawnAs = (saved: Record<string, any> | null | undefined) => { const made = chosenFor(manifest.id, saved).made as MadeValues; return JSON.stringify([made.icons, ...madeShapes(made)]); };
  const shape = blank ? drawnAs(settings) : '';
  let current = settings;
  const arrange = (template: DocumentFragment) => {
    if (!blank) return;
    const made = chosenFor(manifest.id, settings).made as MadeValues, set = made.icons && text(`icons/${made.icons}.svg`);
    const icons = set && buildTemplate(sanitizeTemplate(set).tree!).firstElementChild;
    if (icons) wearIcons(template, icons);
    layWindow(template, made);
  };
  arrange(template);
  let extra = '';
  const drawings = builtin ? savedDrawings(settings) : [];
  const changed = (saved?: Record<string, any> | null) => builtin && (JSON.stringify(savedDrawings(saved)) !== JSON.stringify(drawings)
    || drawings.length > 0 && JSON.stringify(chosenFor(manifest.id, saved)) !== tuned);
  const setSettings = (saved: Record<string, any> | null | undefined) => {
    if (theme && changed(saved)) return false;
    current = saved ?? null;
    settingsSheet.replaceSync(settingsCss(resolveSettings(manifest, saved)));
    const chosen = chosenFor(manifest.id, saved), now = JSON.stringify(chosen);
    if (now === tuned) return false;
    tuned = now;
    css = pageOf(tunedCss(report.css, manifest.id, chosen, recipes)) + extra;
    if (!theme) return true; // (being read: its sheets are made of this)
    theme.sheet.replaceSync(css);
    for (const [name, sheet] of panels) { sheet.replaceSync(panelCss(blocks, name)); theme.rewritten?.(sheet); }
    for (const scheme of ['light', 'dark'] as const) made[scheme]?.replaceSync(cssIn(css, scheme));
    theme.rewritten?.(theme.sheet);
    return true;
  };
  setSettings(settings);
  // Keep the packaged tree and rules separate. When nothing is saved, pay for the sample window only on a request.
  const drawOn = () => dress({ doc, id: manifest.id, settings: resolveSettings(manifest, current), vars: settingsCss(resolveSettings(manifest, current)) },
    report.tree!, (tree) => { const fragment = buildTemplate(tree); arrange(fragment); return fragment; }, { template, css }, drawings);
  const drawn = drawings.length ? drawOn() : null;
  if (drawn) {
    extra = drawn.css.slice(css.length);
    template = drawn.template;
    css = drawn.css;
  }
  let named: { of: string, names: readonly string[] } | null = null;
  const names = () => {
    if (named?.of !== css) named = { of: css, names: [...new Set(`${css}${settingsCss(resolveSettings(manifest, null))}`.match(/--[a-zA-Z][\w-]*(?=\s*:)/g))] };
    return named.names;
  };
  const inScheme = (scheme: Scheme) => (made[scheme] ??= sheetOf(cssIn(css, scheme)));
  const both = () => { inScheme('light'); inScheme('dark'); };
  const sheet = sheetOf(css);
  if (schemes) both();
  // (The checked manifest's fonts: theme-schema.ts.)
  const faces = manifest.fonts.map((f: { family: string, file: string, weight?: string, style?: string, unicodeRange?: string }) => new win.FontFace(f.family, files[f.file].slice().buffer, {
    weight: f.weight, style: f.style, ...(f.unicodeRange ? { unicodeRange: f.unicodeRange } : {}), display: 'block',
  }));
  const loaded = await Promise.allSettled(faces.map((face: FontFace) => face.load()));
  const fonts: FontFace[] = [];
  const fontErrors: string[] = [];
  loaded.forEach((r, i) => {
    if (r.status === 'fulfilled') { doc.fonts.add(r.value); fonts.push(r.value); } else fontErrors.push(`${manifest.fonts[i].file}: ${r.reason?.message ?? r.reason}`);
  });
  const layouts = takeLayouts(template);
  const own: LoadedTheme = theme = {
    ok: true,
    id: manifest.id,
    ...(worn && worn !== manifest.id && { worn }),
    manifest,
    report,
    template,
    ...(builtin && { draw: drawn?.draw ?? ((request) => drawOn().draw(request)), refusedDrawings: drawn?.refused.map((i) => drawingKeys(settings)[i].replace('marginDrawing', 'drawing.')) }),
    marks: takeMarks(manifest.id, template),
    own: !builtin ? null : {
      says: (name) => saysOwn(blocks, name),
      sheet(name) {
        const kept = panels.get(name), text = kept ? '' : panelCss(blocks, name);
        if (!kept && text) panels.set(name, sheetOf(text));
        return panels.get(name) ?? null;
      },
      layout: (name) => (layouts.get(name)?.cloneNode(true) as DocumentFragment | undefined) ?? null,
    },
    sheet,
    settingsSheet,
    fonts,
    fontErrors,
    setSettings,
    outgrown: (saved) => changed(saved) || blank && drawnAs(saved) !== shape,
    inScheme,
    names,
    remake(schemes) { own.sheet = sheetOf(css); made = {}; panels.clear(); if (schemes) both(); },
    unload() { for (const face of fonts) doc.fonts.delete(face); },
  };
  return own;
}

// ---------------------------------------------------------------------------
// An imported theme as Margin.app keeps it (host/overlay.ts, read back by
// core/src/data/themes.rs): { format: 2, id, version, savedAt, manifest, html,
// css, files: { [path]: base64 } }. It's checked again every time it loads.

const STORED_FORMAT = 2;

/**
 * A package as stored. Refused (an Error) if it fails the caps or the checks.
 */
export function encodeStoredTheme(pkg: ThemePackage, { now = Date.now() }: { now?: number } = {}) {
  const sizes = checkPackage(pkg);
  if (sizes.length) throw new Error(sizes.join('; '));
  const report = sanitizeTheme({ manifest: pkg.manifest, html: pkg.html, css: pkg.css, files: Object.keys(pkg.files) });
  if (!report.ok) throw new Error(report.errors.join('; '));
  const files = Object.fromEntries(Object.entries(pkg.files).map(([path, bytes]) => [path, base64(bytes)]));
  const value = { format: STORED_FORMAT, id: report.manifest.id, version: report.manifest.version, savedAt: now, manifest: pkg.manifest, html: pkg.html, css: pkg.css, files };
  const bytes = byteLength(JSON.stringify(value));
  if (bytes > PACKAGE_LIMITS.storedBytes) throw new Error(`stored theme larger than ${PACKAGE_LIMITS.storedBytes} bytes`);
  return { value, entry: { id: report.manifest.id, name: report.manifest.name, version: report.manifest.version, author: report.manifest.author ?? '', bytes, savedAt: now } };
}
