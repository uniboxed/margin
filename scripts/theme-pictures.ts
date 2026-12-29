// The theme store's pictures of the built-in themes (docs/THEME-STORE.md): each real theme, as Margin's window draws
// it (Playwright's WebKit, Margin.app's own engine), over the one invented library of ui/theme-store/sample.ts. A theme made
// of the system's glass (theme.json `systemMaterials`) in macOS's own web view, off screen (tools/glass-shots: macOS 26 and
// later; Playwright's has no such glass, and there it's drawn plain).
//   node scripts/theme-pictures.ts                 every picture, into app/shared/ui/theme-store/ (committed: a build
//                                                  has no browser to draw them with), with pictures.ts beside them
//   node scripts/theme-pictures.ts --only luna     some themes only
//   node scripts/theme-pictures.ts --out folder    into another folder, as PNGs too: to look at, nothing else changed
// Run it after a built-in theme changes: tests/theme-pictures.test.ts fails while a theme's pictures are older than it.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, type Page } from 'playwright';
import { contrast, hexToRgb, lerp, rgbToHex } from '../app/shared/ui/color.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { PICTURE_MODES, PICTURE_SHOTS, SHOT_VIEW, pictureName, type PictureMode, type PictureShot } from '../app/shared/ui/theme-store/shots.ts';
import { builtinThemeCss, builtinThemeHtml } from './build.ts';
import { PAGE_CSS, PAGES, sampleState } from '../app/shared/ui/theme-store/sample.ts';
import type { Harness } from '../tests/theme/harness.ts';

declare const T: Harness;

export const PICTURES = new URL('../app/shared/ui/theme-store/pictures/', import.meta.url);
const FACTS = new URL('../app/shared/ui/theme-store/pictures.ts', import.meta.url);
type Colors = Record<PictureMode, { paper: string, ink: string }>;

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1] ?? ''; };
// Each shot (ui/theme-store/shots.ts: its window, the part of it kept): the picture's width in pixels, and how closely
// it's kept (WebP's quality: all the pictures together stay under tests/theme-pictures.test.ts's limit).
const KEPT: Record<PictureShot, [width: number, quality: number]> = {
  card: [640, 0.74], window: [1440, 0.68], sidebar: [1120, 0.68], palette: [1120, 0.62], split: [1200, 0.6], settings: [1200, 0.6],
};
/** The most a picture may weigh: one over it (a theme drawn in points, Macintosh, MS-DOS) is kept less closely till it's under, to a third at the least. */
const MOST = { card: 17 * 1024, page: 36 * 1024 };

/** What a built-in theme's pictures are drawn from, as one hash: its template, style sheet, fonts, images and layout as
 *  Margin ships them, and the sample and shots of this script. Its words (name, tagline, description) aren't in it. */
export function pictureHash(id: string) {
  const dir = new URL(`../app/shared/ui/themes/${id}/`, import.meta.url);
  const { layout, fonts, images, settings, systemMaterials } = JSON.parse(readFileSync(new URL('theme.json', dir), 'utf8'));
  const defaults = Object.fromEntries(Object.entries(settings ?? {}).map(([key, spec]) => [key, (spec as { default: unknown }).default]));
  const hash = createHash('sha256');
  for (const part of [builtinThemeHtml(id), builtinThemeCss(id), JSON.stringify([layout, fonts, images, defaults, systemMaterials])]) hash.update(part).update('\0');
  for (const file of [...(fonts ?? []).map((f: { file: string }) => f.file), ...(images ?? [])]) hash.update(readFileSync(new URL(file, dir)));
  hash.update(readFileSync(new URL('../app/shared/ui/theme-store/sample.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n')).update(JSON.stringify([SHOT_VIEW, KEPT]));
  return hash.digest('hex').slice(0, 16);
}

/** One theme drawn over the sample, ready for a picture. */
export async function stage(page: Page, id: string, shot: PictureShot, mode: PictureMode, settings: Record<string, unknown> = {}) {
  const [width, height] = SHOT_VIEW[shot].size;
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' });
  await page.evaluate(([state, settingsPage, width, height]) => {
    T.mountRuntime({
      container: 'document', width, height, mode: 'windowed',
      platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, nestedTabs: true, sleepTabs: 'close', themeStore: { state: 'ready', rows: [] } } },
      ...(settingsPage ? { appWindow: true } : { hosted: true }),
      prepare: (mock: { state: unknown }) => { mock.state = state; },
    } as never);
  }, [sampleState(id, settings, { small: shot === 'card', page: shot === 'settings' ? 'Settings' : undefined }), shot === 'settings', width, height] as const);
  if (shot === 'settings') await page.evaluate(() => T.rtSetUi({ settingsPage: true }));
  if (shot === 'split') await page.evaluate(async () => { T.rtSplit([100, 101]); await T.rtFrames(6); });
  await page.evaluate(([css, pages, dark, split]) => {
    const style = document.head.querySelector('[data-sample]') ?? document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
    style.setAttribute('data-sample', '');
    document.querySelectorAll('.sample-page').forEach((e) => e.remove());
    const area = document.querySelector('m-page') as HTMLElement | null;
    if (!area) return;
    const put = (html: string, on: Element) => {
      const el = document.createElement('div');
      el.className = `sample-page${dark ? ' dark' : ''}`;
      el.innerHTML = html;
      on.append(el);
    };
    if (split) {
      const panes = [...area.querySelectorAll('m-pane')];
      panes.forEach((pane, i) => put(pages[i ? 'chart' : 'article'], pane));
      // (Margin's own background is open where each page is, as in the app, never across the gap between them.)
      T.rtGroundHoles(panes.map((pane) => { const b = pane.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height, radii: [0, 0, 0, 0] }; }));
    }
    else if (!document.querySelector('.settings-page')) put(pages.article, area);
  }, [PAGE_CSS, PAGES, mode === 'dark', shot === 'split'] as const);
  if (shot === 'palette') await page.evaluate(() => { (window as never as { __rt: { runtime: { openPalette(o: object): void } } }).__rt.runtime.openPalette({ newTab: false }); });
  await page.evaluate(() => T.rtFrames(4));
}

// Keep the theme's colours where possible. On a mid-tone even black and white can both fall short.
// Tint the ground just enough, testing the rounded colour the card will actually use.
export function cardColors(paper: string, own: string) {
  const ground = hexToRgb(paper)!;
  if (contrast(ground, hexToRgb(own)!) >= 7) return { paper, ink: own };
  const black = hexToRgb('#000000')!, white = hexToRgb('#ffffff')!;
  const [ink, far] = contrast(ground, black) > contrast(ground, white) ? [black, white] : [white, black];
  for (let i = 0; i < 100; i++) {
    const tint = rgbToHex(lerp(ground, far, i / 100));
    if (contrast(hexToRgb(tint)!, ink) >= 7) return { paper: tint, ink: rgbToHex(ink) };
  }
  return { paper: rgbToHex(far), ink: rgbToHex(ink) };
}

/** A theme's own two colours, for its card's back in the store: its sidebar's ground (the colour most of it is, read
 *  off the picture) and its words' (as computed), or black or white where those two are too close to read. */
export async function paperAndInk(page: Page, png: Buffer): Promise<{ paper: string, ink: string }> {
  const pair = await page.evaluate(async (src) => {
    const area = document.querySelector('m-page')!.getBoundingClientRect();
    const side = new DOMRect(0, area.top, area.left, area.height); // (the sidebar's ground: all that's left of the page)
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(side.width), height: Math.round(side.height) });
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const k = img.width / innerWidth;
    g.drawImage(img, side.left * k, side.top * k, side.width * k, side.height * k, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const seen = new Map<string, [number, number, number, number]>();
    for (let i = 0; i < d.length; i += 4) {
      const key = `${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`;
      const s = seen.get(key) ?? [0, 0, 0, 0];
      s[0]++; s[1] += d[i]; s[2] += d[i + 1]; s[3] += d[i + 2];
      seen.set(key, s);
    }
    const [n, ...sum] = [...seen.values()].sort((a, b) => b[0] - a[0])[0];
    const paper = sum.map((v) => Math.round(v / n));
    // (Most rows' words: the one in front may have colours of its own.)
    const words = [...document.querySelectorAll('.tab .title')].map((e) => getComputedStyle(e).color);
    const word = words.sort((a, b) => words.filter((w) => w === b).length - words.filter((w) => w === a).length)[0] ?? 'rgb(0,0,0)';
    g.clearRect(0, 0, 1, 1); g.fillStyle = word; g.fillRect(0, 0, 1, 1);
    const own = [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const hex = (rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    return { paper: hex(paper), ink: hex(own) };
  }, `data:image/png;base64,${png.toString('base64')}`);
  return cardColors(pair.paper, pair.ink);
}

/** The day the pictures are drawn on: a theme's clock, the same at every drawing. */
const DAY = '2027-01-05T10:09:00Z';

/** The same picture with macOS's own glass: `stage`'s steps written down as a page, drawn in a web view of the system's outside
 *  every display (tools/glass-shots/shot.swift). Null: no such glass here. */
function glassShots(script: string): ((id: string, pkg: unknown, shot: PictureShot, mode: PictureMode) => Promise<Buffer>) | null {
  const tools = fileURLToPath(new URL('../tools/glass-shots/', import.meta.url));
  if (process.platform !== 'darwin' || parseInt(release(), 10) < 25) return null; // (Darwin 25: macOS 26)
  execFileSync(join(tools, 'run.sh'), ['--build']);
  return async (id, pkg, shot, mode) => {
    const steps: string[] = [], say = (v: unknown) => (JSON.stringify(v) ?? 'undefined').replaceAll('</', '<\\/');
    const page = { setViewportSize: async () => {}, emulateMedia: async () => {}, evaluate: async (fn: Function, arg?: unknown) => { steps.push(`await (${String(fn)})(${say(arg)});`); } };
    await stage(page as unknown as Page, id, shot, mode);
    const [width, height] = SHOT_VIEW[shot].size, dir = mkdtempSync(join(tmpdir(), 'margin-picture-'));
    try {
      const at = join(dir, 'page.html'), png = join(dir, 'page.png');
      writeFileSync(at, `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><script>
const Day = Date, day = Day.parse('${DAY}');
Date = class extends Day { constructor(...a) { if (a.length) super(...a); else super(day); } static now() { return day; } };
</script><script>${script.replaceAll('</script', '<\\/script')}</script><script>
(async () => { await T.loadBuiltin(${say(pkg)}, ${say(id)}); ${steps.join('\n')} window.drawn = true; })().catch((e) => { window.drawn = String(e && e.stack || e); });
</script></body></html>`);
      const said = execFileSync(join(tools, 'build/shot'), [at, '--size', `${width}x${height}`, `--${mode}`, '--best', '--layers', '--js', 'String(window.drawn)', '--capture', png], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      if (!/^js: true$/m.test(said) || !/^material layers: [1-9]/m.test(said)) throw new Error(`${id}, ${shot}, ${mode}: no glass in it\n${said}`);
      return readFileSync(png);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

/** A PNG as WebP, `width` pixels wide: encoded by Chromium, so nothing else has to be installed. `part`: this much of a
 *  picture of a whole window that wide. */
async function webp(page: Page, png: Buffer, width: number, quality: number, most: number, part?: { x: number, y: number, width: number, height: number, of: number }): Promise<Buffer> {
  const out = await page.evaluate(async ([src, width, quality, most, part]) => {
    const whole = new Image();
    whole.src = src;
    await whole.decode();
    const k = part ? whole.width / part.of : 1, img = part ? await createImageBitmap(whole, part.x * k, part.y * k, part.width * k, part.height * k) : whole;
    const c = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * img.height / img.width) });
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    let q = quality, data = c.toDataURL('image/webp', q).split(',')[1];
    while (data.length * 3 / 4 > most && q > 0.36) data = c.toDataURL('image/webp', q -= 0.06).split(',')[1];
    return data;
  }, [`data:image/png;base64,${png.toString('base64')}`, width, quality, most, part] as const);
  return Buffer.from(out, 'base64');
}

async function draw() {
  const { harnessScript, themeDir, themeForPage } = await import('../tests/theme/package.ts');
  const only = arg('only')?.split(',').filter(Boolean);
  const other = arg('out');
  const themes = PACKAGE_THEMES.filter((id) => !only || only.includes(id));
  const ofGlass = (id: string) => JSON.parse(readFileSync(new URL(`../app/shared/ui/themes/${id}/theme.json`, import.meta.url), 'utf8')).systemMaterials === true;
  const out = other ?? fileURLToPath(PICTURES);
  mkdirSync(out, { recursive: true });
  const [safari, chrome] = await Promise.all([webkit.launch({ headless: true }), chromium.launch({ headless: true })]);
  const script = harnessScript();
  const glass = themes.some(ofGlass) ? glassShots(script) : null;
  if (!glass) for (const id of themes.filter(ofGlass)) console.log(`${id}: drawn without the system's glass (macOS 26 and later has it)`);
  const drawn: Record<string, { hash: string } & Colors> = {};
  const queue = [...themes];
  // (A few themes at a time, each in a page of its own: quick, and never the whole computer.)
  await Promise.all(Array.from({ length: 6 }, async () => {
    const encoder = await chrome.newPage();
    for (let id = queue.shift(); id; id = queue.shift()) {
      const page = await safari.newPage({ deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC' });
      await page.clock.setFixedTime(new Date(DAY)); // (a theme's clock: the same at every drawing)
      page.on('pageerror', (e) => { throw new Error(`${id}: ${e.message}`); });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const loaded = await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const);
      if (!loaded.ok) throw new Error(`${id} didn't load`);
      const colors = {} as Colors;
      for (const shot of PICTURE_SHOTS) for (const mode of PICTURE_MODES) {
        await stage(page, id, shot, mode);
        const { clip, size: [of] } = SHOT_VIEW[shot], real = glass && ofGlass(id);
        const png = real ? await glass(id, themeForPage(themeDir(id)), shot, mode) : await page.screenshot({ animations: 'disabled', clip });
        writeFileSync(join(out, pictureName(id, shot, mode)), await webp(encoder, png, ...KEPT[shot], shot === 'card' ? MOST.card : MOST.page, real && clip ? { ...clip, of } : undefined));
        if (other) writeFileSync(join(out, pictureName(id, shot, mode).replace('.webp', '.png')), png);
        if (shot === 'card') colors[mode] = await paperAndInk(page, png);
      }
      drawn[id] = { hash: pictureHash(id), ...colors };
      await page.close();
    }
  }));
  await Promise.all([safari.close(), chrome.close()]);
  if (other) return writeFileSync(join(out, 'colors.json'), JSON.stringify(drawn, null, 2));
  // A theme that's gone takes its pictures along.
  const names = new Set(PACKAGE_THEMES.flatMap((id) => PICTURE_SHOTS.flatMap((shot) => PICTURE_MODES.map((mode) => pictureName(id, shot, mode)))));
  for (const file of readdirSync(out)) if (!names.has(file)) rmSync(join(out, file));
  const before = existsSync(FACTS) ? (await import(FACTS.href)).BUILTIN_PICTURES : {};
  const line = (id: string) => {
    const { hash, light, dark } = drawn[id] ?? before[id];
    const pair = (c: Colors['light']) => `{ paper: '${c.paper}', ink: '${c.ink}' }`;
    return `  ${/^[a-z]+$/.test(id) ? id : `'${id}'`}: { hash: '${hash}', light: ${pair(light)}, dark: ${pair(dark)} },`;
  };
  writeFileSync(FACTS, `// Written by scripts/theme-pictures.ts with the pictures beside it, never by hand: what each built-in theme's pictures
// were drawn from (tests/theme-pictures.test.ts), and its own two colours, for the back of its card in the store.
export type PictureFacts = { hash: string, light: { paper: string, ink: string }, dark: { paper: string, ink: string } };
export const BUILTIN_PICTURES: Readonly<Record<string, PictureFacts>> = Object.freeze({
${PACKAGE_THEMES.filter((id) => drawn[id] ?? before[id]).map(line).join('\n')}
});
`);
}

if (process.argv[1]?.endsWith('theme-pictures.ts')) await draw();
