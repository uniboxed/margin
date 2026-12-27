// The theme store's pictures of the built-in themes (docs/THEME-STORE.md): each real theme, as Margin's window draws
// it (Playwright's WebKit, Margin.app's own engine), over the one invented library of theme-pictures/sample.ts.
//   node scripts/theme-pictures.ts                 every picture, into app/shared/ui/theme-store/ (committed: a build
//                                                  has no browser to draw them with), with pictures.ts beside them
//   node scripts/theme-pictures.ts --only luna     some themes only
//   node scripts/theme-pictures.ts --out folder    into another folder, as PNGs too: to look at, nothing else changed
// Run it after a built-in theme changes: tests/theme-pictures.test.ts fails while a theme's pictures are older than it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, type Page } from 'playwright';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { PICTURE_MODES, PICTURE_SHOTS, pictureName, type PictureMode, type PictureShot } from '../app/shared/ui/theme-store/shots.ts';
import { builtinThemeCss, builtinThemeHtml } from './build.ts';
import { PAGE_CSS, PAGES, sampleState } from './theme-pictures/sample.ts';
import type { Harness } from '../tests/theme/harness.ts';

declare const T: Harness;

export const PICTURES = new URL('../app/shared/ui/theme-store/pictures/', import.meta.url);
const FACTS = new URL('../app/shared/ui/theme-store/pictures.ts', import.meta.url);
type Colors = Record<PictureMode, { paper: string, ink: string }>;

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1] ?? ''; };
// Each shot: the window it's drawn in, the part of it kept (all of it with none), the picture's width in pixels, and
// how closely it's kept (WebP's quality: all the pictures together stay under tests/theme-pictures.test.ts's limit).
// `card`: a small window, so that the theme fills the store's small picture.
type Clip = { x: number, y: number, width: number, height: number };
const SHOT: Record<PictureShot, { size: [number, number], clip?: Clip, width: number, quality: number }> = {
  card: { size: [768, 480], width: 640, quality: 0.74 },
  window: { size: [1280, 800], width: 1440, quality: 0.68 },
  sidebar: { size: [1280, 800], clip: { x: 0, y: 0, width: 640, height: 400 }, width: 1120, quality: 0.68 },
  palette: { size: [1280, 800], clip: { x: 224, y: 60, width: 832, height: 520 }, width: 1120, quality: 0.62 },
  split: { size: [1280, 800], width: 1200, quality: 0.6 },
  settings: { size: [1280, 800], width: 1200, quality: 0.6 },
};

/** What a built-in theme's pictures are drawn from, as one hash: its template, style sheet, fonts, images and layout as
 *  Margin ships them, and the sample and shots of this script. Its words (name, tagline, description) aren't in it. */
export function pictureHash(id: string) {
  const dir = new URL(`../app/shared/ui/themes/${id}/`, import.meta.url);
  const { layout, fonts, images, settings, systemMaterials } = JSON.parse(readFileSync(new URL('theme.json', dir), 'utf8'));
  const defaults = Object.fromEntries(Object.entries(settings ?? {}).map(([key, spec]) => [key, (spec as { default: unknown }).default]));
  const hash = createHash('sha256');
  for (const part of [builtinThemeHtml(id), builtinThemeCss(id), JSON.stringify([layout, fonts, images, defaults, systemMaterials])]) hash.update(part).update('\0');
  for (const file of [...(fonts ?? []).map((f: { file: string }) => f.file), ...(images ?? [])]) hash.update(readFileSync(new URL(file, dir)));
  hash.update(readFileSync(new URL('theme-pictures/sample.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n')).update(JSON.stringify(SHOT));
  return hash.digest('hex').slice(0, 16);
}

/** One theme drawn over the sample, ready for a picture. */
export async function stage(page: Page, id: string, shot: PictureShot, mode: PictureMode, settings: Record<string, unknown> = {}) {
  const [width, height] = SHOT[shot].size;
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
    document.querySelectorAll('.sample-page,.sample-lights').forEach((e) => e.remove());
    const lights = document.createElement('div');
    lights.className = 'sample-lights';
    lights.innerHTML = '<i></i><i></i><i></i>';
    // (Where the theme says the window's own buttons go, as Margin.app places them: ui/host-app.ts chromeRects.)
    const at = [...document.querySelectorAll('m-window-controls')].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0 && r.height > 0);
    if (at) Object.assign(lights.style, { left: `${at.left + Math.max(0, (at.width - 52) / 2)}px`, top: `${at.top + (at.height - 12) / 2}px` });
    if (at) document.body.append(lights);
    const area = document.querySelector('m-page') as HTMLElement | null;
    if (!area) return;
    const put = (html: string, on: Element) => {
      const el = document.createElement('div');
      el.className = `sample-page${dark ? ' dark' : ''}`;
      el.innerHTML = html;
      on.append(el);
    };
    if (split) area.querySelectorAll('m-pane').forEach((pane, i) => put(pages[i ? 'chart' : 'article'], pane));
    else if (!document.querySelector('.settings-page')) put(pages.article, area);
  }, [PAGE_CSS, PAGES, mode === 'dark', shot === 'split'] as const);
  if (shot === 'palette') await page.evaluate(() => { (window as never as { __rt: { runtime: { openPalette(o: object): void } } }).__rt.runtime.openPalette({ newTab: false }); });
  await page.evaluate(() => T.rtFrames(4));
}

/** A theme's own two colours, for its card's back in the store: its sidebar's ground (the colour most of it is, read
 *  off the picture) and its words' (as computed), or black or white where those two are too close to read. */
export async function paperAndInk(page: Page, png: Buffer): Promise<{ paper: string, ink: string }> {
  return page.evaluate(async (src) => {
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
    const lum = (rgb: number[]) => { const [r, gg, b] = rgb.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gg + 0.0722 * b; };
    const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    // (Most rows' words: the one in front may have colours of its own.)
    const words = [...document.querySelectorAll('.tab .title')].map((e) => getComputedStyle(e).color);
    const word = words.sort((a, b) => words.filter((w) => w === b).length - words.filter((w) => w === a).length)[0] ?? 'rgb(0,0,0)';
    g.clearRect(0, 0, 1, 1); g.fillStyle = word; g.fillRect(0, 0, 1, 1);
    const own = [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const ink = [own, [0, 0, 0], [255, 255, 255]].find((i, at) => contrast(i, paper) >= 7 || (at === 2)) ?? own;
    const hex = (rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    return { paper: hex(paper), ink: hex(contrast(ink, paper) >= 4.5 ? ink : [0, 0, 0]) };
  }, `data:image/png;base64,${png.toString('base64')}`);
}

/** A PNG as WebP, `width` pixels wide: encoded by Chromium, so nothing else has to be installed. */
async function webp(page: Page, png: Buffer, width: number, quality: number): Promise<Buffer> {
  const out = await page.evaluate(async ([src, width, quality]) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * img.height / img.width) });
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', quality).split(',')[1];
  }, [`data:image/png;base64,${png.toString('base64')}`, width, quality] as const);
  return Buffer.from(out, 'base64');
}

async function draw() {
  const { harnessScript, themeDir, themeForPage } = await import('../tests/theme/package.ts');
  const only = arg('only')?.split(',').filter(Boolean);
  const other = arg('out');
  const out = other ?? fileURLToPath(PICTURES);
  mkdirSync(out, { recursive: true });
  const [safari, chrome] = await Promise.all([webkit.launch({ headless: true }), chromium.launch({ headless: true })]);
  const script = harnessScript();
  const drawn: Record<string, { hash: string } & Colors> = {};
  const themes = PACKAGE_THEMES.filter((id) => !only || only.includes(id));
  const queue = [...themes];
  // (A few themes at a time, each in a page of its own: quick, and never the whole computer.)
  await Promise.all(Array.from({ length: 6 }, async () => {
    const encoder = await chrome.newPage();
    for (let id = queue.shift(); id; id = queue.shift()) {
      const page = await safari.newPage({ deviceScaleFactor: 2 });
      page.on('pageerror', (e) => { throw new Error(`${id}: ${e.message}`); });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const loaded = await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const);
      if (!loaded.ok) throw new Error(`${id} didn't load`);
      const colors = {} as Colors;
      for (const shot of PICTURE_SHOTS) for (const mode of PICTURE_MODES) {
        await stage(page, id, shot, mode);
        const png = await page.screenshot({ animations: 'disabled', clip: SHOT[shot].clip });
        writeFileSync(join(out, pictureName(id, shot, mode)), await webp(encoder, png, SHOT[shot].width, SHOT[shot].quality));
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
