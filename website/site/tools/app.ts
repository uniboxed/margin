// Margin's own page for the website: the very page Margin.app's window draws its interface with (app/shared/host/overlay.ts),
// as one script, and each built-in theme as the app hands it to that page. Into public/margin/ and public/window/, which aren't in git:
// `npm run build` and `npm run dev` make it first. The app's side of the talk is played by src/scripts/live/.
//   node tools/app.ts
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { buildSync, build } from 'esbuild';
import { CONDITIONS, cleanBuiltin, themePackage } from '../../../scripts/build.ts';
import { PACKAGE_THEMES } from '../../../app/shared/ui/themes/packages.ts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url)), root = here('../../../'), out = here('../public/margin/');
const size = (s: string) => `${Math.round(s.length / 1024)} KB, ${Math.round(gzipSync(s).length / 1024)} KB sent`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out + 'themes', { recursive: true });

// The page itself. One module is another here: how it reaches the app. The app is `marginPlayed`, a function of ours.
const app = await build({
  entryPoints: [root + 'app/shared/host/overlay.ts'], conditions: [CONDITIONS.safari], bundle: true, minify: true, target: 'es2022', format: 'iife', write: false, legalComments: 'none', logLevel: 'warning',
  plugins: [{ name: 'the app is played', setup(b) { b.onLoad({ filter: /overlay-bridge\.ts$/ }, () => ({ loader: 'ts', contents: 'export const pickBridge = () => (m: unknown) => (globalThis as any).marginPlayed(m);' })); } }],
});
writeFileSync(out + 'app.js', app.outputFiles[0].text); console.log('app.js', size(app.outputFiles[0].text));

// Each theme as Margin's build made it (`clean`). Of the package it came from, the page then reads only its names, settings and fonts, so that's all that's sent.
let all = 0;
for (const id of PACKAGE_THEMES) {
  const pkg = themePackage(id), files = Object.fromEntries((JSON.parse(pkg.manifest).fonts ?? []).map((f: { file: string }) => [f.file, pkg.files[f.file]])), text = JSON.stringify({ pkg: { id: pkg.id, manifest: pkg.manifest, html: '', css: '', files }, clean: cleanBuiltin(pkg) });
  writeFileSync(`${out}themes/${id}.json`, text); all += text.length;
}
// Its first start (window/#first, for the film of it), and the icon that stands in it.
mkdirSync(here('../public/window/'), { recursive: true });
buildSync({ entryPoints: [root + 'app/shared/ui/start/index.ts'], bundle: true, minify: true, target: 'es2022', format: 'iife', legalComments: 'none', logLevel: 'warning', outfile: here('../public/window/start.js') });
cpSync(root + 'brand/margin-logo/png/margin-icon-256.png', here('../public/window/margin-icon.png'));
// The pictures of Margin's own Themes page, where that page looks for them: beside the page it's in.
const shots = here('../public/window/pictures/'); rmSync(shots, { recursive: true, force: true }); cpSync(root + 'app/shared/ui/theme-store/pictures', shots, { recursive: true, filter: (f) => !/\.(ts|md)$/.test(f) });
console.log(PACKAGE_THEMES.length, 'themes,', Math.round(all / 1048576), 'MB');
