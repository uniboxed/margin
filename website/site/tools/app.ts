// Margin's own page for the website: the very page Margin.app's window draws its interface with (app/shared/host/overlay.ts),
// as one script, and each built-in theme as the app hands it to that page. Into public/margin/ and public/window/, which aren't in git:
// `npm run build` and `npm run dev` make it first. The app's side of the talk is played by src/scripts/live/.
//   node tools/app.ts
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { CONDITIONS, cleanBuiltin, themePackage } from '../../../scripts/build.ts';
import { ORDER } from '../src/data/order.js';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url)), root = here('../../../'), out = here('../public/margin/');
const size = (s: string) => `${Math.round(s.length / 1024)} KB, ${Math.round(gzipSync(s).length / 1024)} KB sent`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out + 'themes', { recursive: true });

// Margin's lists of themes hold the ones this site shows, in its order (src/data/order.js).
const LIST = /export const PACKAGE_THEMES: readonly string\[\] = .+;/;
const themes = { name: 'the themes of this site', setup(b: any) { b.onLoad({ filter: /ui\/themes\/packages\.ts$/ }, ({ path }: { path: string }) => { const text = readFileSync(path, 'utf8'); if (!LIST.test(text)) throw Error('packages.ts names its themes in another way now'); return { loader: 'ts', contents: text.replace(LIST, `export const PACKAGE_THEMES: readonly string[] = Object.freeze(${JSON.stringify(ORDER)});`) }; }); } };

// Full Page: in the app it's the page alone to the display's edges. Here the window itself fills the browser's (scripts/window.js, `marginWhole`), sidebar and all, and what it says about it is the same.
const WHOLE: [RegExp, [string, string][]][] = [
  [/ui\/runtime\.ts$/, [["if (name === 'window.fullscreen' && now.windowLook === false) return pageAlone(!ui.fullPage);",
    `if (name === 'window.fullscreen') { const site = globalThis as any, on = site.marginIsWhole = !site.marginIsWhole; hideToast(site.marginTold); site.marginTold = on ? showToast(matchMedia('(pointer:coarse)').matches ? 'Full page.' : 'Full page. Press Escape to go back.', { ms: ALONE_MS, action: { label: 'Go Back', run: () => { dispatch(name, undefined, 'behavior'); } } }) : null; render(); site.marginWhole?.(on); return true; }`]]],
  [/ui\/view-model\.ts$/, [["const full = ui.windowLook === false ? pageAlone : mode === 'fullscreen';", 'const full = (globalThis as any).marginIsWhole === true;']]],
];
const whole = { name: 'Full Page is the site’s', setup(b: any) { for (const [filter, changes] of WHOLE) b.onLoad({ filter }, ({ path }: { path: string }) => { let text = readFileSync(path, 'utf8'); for (const [from, to] of changes) { if (text.split(from).length !== 2) throw Error(`${basename(path)} says Full Page in another way now`); text = text.replace(from, () => to); } return { loader: 'ts', contents: text }; }); } };

// The page itself. One module is another here: how it reaches the app. The app is `marginPlayed`, a function of ours.
const app = await build({
  entryPoints: [root + 'app/shared/host/overlay.ts'], conditions: [CONDITIONS.safari], bundle: true, minify: true, target: 'es2022', format: 'iife', write: false, legalComments: 'none', logLevel: 'warning',
  plugins: [themes, whole, { name: 'the app is played', setup(b) { b.onLoad({ filter: /overlay-bridge\.ts$/ }, () => ({ loader: 'ts', contents: 'export const pickBridge = () => (m: unknown) => (globalThis as any).marginPlayed(m);' })); } }],
});
writeFileSync(out + 'app.js', app.outputFiles[0].text); console.log('app.js', size(app.outputFiles[0].text));

// Each theme as Margin's build made it (`clean`). Of the package it came from, the page then reads only its names, settings and fonts, so that's all that's sent.
let all = 0;
for (const id of ORDER) {
  const pkg = themePackage(id), files = Object.fromEntries((JSON.parse(pkg.manifest).fonts ?? []).map((f: { file: string }) => [f.file, pkg.files[f.file]])), text = JSON.stringify({ pkg: { id: pkg.id, manifest: pkg.manifest, html: '', css: '', files }, clean: cleanBuiltin(pkg) });
  writeFileSync(`${out}themes/${id}.json`, text); all += text.length;
}
// Its first start (window/#first, for the film of it), and the icon that stands in it.
mkdirSync(here('../public/window/'), { recursive: true });
await build({ entryPoints: [root + 'app/shared/ui/start/index.ts'], bundle: true, minify: true, target: 'es2022', format: 'iife', legalComments: 'none', logLevel: 'warning', plugins: [themes], outfile: here('../public/window/start.js') });
// Ask's panel, for the film of it.
await build({ entryPoints: [root + 'app/shared/ui/ask/index.ts'], bundle: true, minify: true, target: 'es2022', format: 'iife', legalComments: 'none', logLevel: 'warning', plugins: [themes], outfile: here('../public/window/ask.js') });
cpSync(root + 'brand/margin-logo/png/margin-icon-256.png', here('../public/window/margin-icon.png'));
// The pictures of Margin's own Themes page, where that page looks for them: beside the page it's in.
const shots = here('../public/window/pictures/'); rmSync(shots, { recursive: true, force: true }); cpSync(root + 'app/shared/ui/theme-store/pictures', shots, { recursive: true, filter: (f) => !/\.(ts|md)$/.test(f) && (!/\.webp$/.test(f) || ORDER.includes(basename(f).split('.')[0])) });
console.log(ORDER.length, 'themes,', Math.round(all / 1048576), 'MB');
