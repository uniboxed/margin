// Arcadia's details against Arc's (decisions/2026-12-27-arcadia-details.md), in real engines (Playwright's WebKit and
// Chromium, headless, every network request refused): every space's icon in the bottom bar is seen on its ground, light
// and dark, greyed too; favorites side by side as Arc balances them, fewer in a narrow sidebar; the bottom bar has its
// edge only while the list goes on under it. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

// (Seen in the trial app, 2026-12-27: the outlines this test's own WebKit drew were missing in Margin's windows. On the
// screen Safari's engine leaves out a drop-shadow() that follows another filter: an icon's outline is a text-shadow.)
test('no theme draws an outline with drop-shadow()', () => {
  const themes = new URL('../../app/shared/ui/themes/', import.meta.url);
  const css = readdirSync(themes, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'));
  assert.ok(css.length > 10);
  assert.deepEqual(css.filter((f) => /drop-shadow\(/.test(readFileSync(new URL(f, themes), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))), []);
});

const script = harnessScript();
const pkg = themeForPage(ARCADIA);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  // The Mac's Increase Contrast: the site's name and the sidebar's buttons too, the faintest things there, on every color
  // a space can have (they stayed as they were, 2.8 to 3.9:1 in the dark).
  test(`Arcadia with Increase Contrast: the address and the buttons over it read on every space color, light and dark, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      assert.equal((await ev(({ p }) => T.loadBuiltin(p, 'arcadia'), { p: pkg })).ok, true);
      await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', container: 'document', closed: false, hosted: true, appWindow: true, platform: { os: 'mac', browser: 'safari', app: true } }));
      const weak: string[] = [];
      for (const color of ['#6c5ce7', '#0984e3', '#00b894', '#fdcb6e', '#e17055', '#d63031', '#e84393', '#ffffff']) for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, contrast: 'more', reducedMotion: 'reduce' });
        await ev((c) => { T.rtChange('setBackground', 'personal', { colors: [c], intensity: 1 }); }, color);
        await ev(() => T.rtFrames(2));
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity)); // (its colors, not some on their way)
        for (const [what, found] of await ev(() => {
          const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
          // (Over each other as they're drawn: the sidebar's ground, what's on it, the words or the lines.)
          const over = (...layers: [string, number][]) => { ctx.clearRect(0, 0, 1, 1); for (const [c, a] of layers) { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const light = (c: number[]) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          const ratio = (a: number[], b: number[]) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
          const probe = document.querySelector('.margin-sidebar')!.appendChild(document.createElement('i'));
          probe.style.background = 'var(--frame)';
          const frame = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const host = document.querySelector('.margin-sidebar .address .host')!, pill = getComputedStyle(host.closest('.address')!).backgroundColor;
          const icon = [...document.querySelectorAll('.margin-sidebar .bar-button :is(.line-icon, .fill-icon)')].find((e) => e.getClientRects().length)!, i = getComputedStyle(icon);
          return [['the address', ratio(over([frame, 1], [pill, 1], [getComputedStyle(host).color, 1]), over([frame, 1], [pill, 1]))], ['a button', ratio(over([frame, 1], [i.color, Number(i.opacity)]), over([frame, 1]))]] as [string, number][];
        })) if (!(found >= 4.5)) weak.push(`${what} on ${color}, ${colorScheme}: ${found.toFixed(2)}`);
      }
      assert.deepEqual(weak, []);
    } finally { await browser.close(); }
  });

  test(`Arcadia's icons on every ground, its favorites and the bottom bar's edge in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      await ev((p) => T.loadBuiltin(p, 'arcadia'), pkg);
      await ev(() => T.mountRuntime({ width: 1000, height: 700, container: 'document', mode: 'fullscreen', closed: false, appWindow: true, hosted: true, settings: { sharedSidebarWidth: 260 } }));
      await page.waitForFunction(() => T.rtLayouts().length > 0);

      // How far the picture of a box strays from its ground (its commonest colour): the most any channel differs.
      const seen = async (selector: string, i: number) => {
        const box = (await page.locator(selector).nth(i).boundingBox())!;
        // (Its middle: a chip is as wide as the bar lets it be.)
        const clip = { x: box.x + box.width / 2 - 11, y: box.y + box.height / 2 - 11, width: 22, height: 22 };
        const png = (await page.screenshot({ clip })).toString('base64');
        return ev(async (data) => {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height;
          const g = c.getContext('2d')!;
          g.drawImage(img, 0, 0);
          const px = g.getImageData(0, 0, c.width, c.height).data;
          const count = new Map<string, number>();
          for (let k = 0; k < px.length; k += 4) { const s = `${px[k]},${px[k + 1]},${px[k + 2]}`; count.set(s, (count.get(s) ?? 0) + 1); }
          const ground = [...count].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
          // (The strongest fiftieth: a shape, not a stray pixel; a dot is a twenty-fourth.)
          const far: number[] = [];
          for (let k = 0; k < px.length; k += 4) far.push(Math.max(...ground.map((v, j) => Math.abs(px[k + j] - v))));
          return far.sort((a, b) => b - a)[Math.floor(far.length / 50)];
        }, png);
      };
      // (A space with no colour of its own, a middling pink, a yellow and a violet: where a pale icon or a dark one went.)
      const weak: string[] = [];
      for (const colors of [null, ['#c5588c'], ['#f2d64b'], ['#6a4cc0']]) for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await ev((c) => { if (c) T.rtChange('setBackground', 'personal', { colors: c, intensity: 1 }); }, colors);
        for (const emoji of ['✨', '🤍', '☁️', '🖤', '🍋', '']) {
          await ev((e) => {
            for (const s of T.rtState().spaces) Object.assign(s, { emoji: e });
            T.rtApply('setSidebar', null);
          }, emoji);
          await page.mouse.move(700, 300);
          await ev(() => T.rtFrames(3));
          const grey = await ev(() => [...document.querySelectorAll('.chip')].findIndex((c) => !c.classList.contains('active')));
          const strength = await seen('.chip', grey);
          if (strength < 50) weak.push(`${emoji || 'a dot'} greyed on ${colors?.[0] ?? 'no colour'}, ${scheme}: ${strength} of 255 from its ground`);
        }
      }
      assert.deepEqual(weak, []);
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });

      // Four favorites: a row where there's room, two by two where there isn't.
      const rows = async (width: number) => {
        await ev((w) => T.rtSettings({ sharedSidebarWidth: w }), width);
        await ev(() => T.rtFrames(3));
        return ev(() => {
          const by = new Map<number, number>();
          for (const t of document.querySelectorAll('.favorite-tile')) { const y = Math.round(t.getBoundingClientRect().top); by.set(y, (by.get(y) ?? 0) + 1); }
          return [...by.values()];
        });
      };
      await ev(() => {
        Object.assign(T.rtState(), { favorites: ['a', 'b', 'c', 'd'].map((id, pos) => ({ id: `fav-${id}`, scope: 'global', url: `https://${id}.example/`, title: id, pos })) });
        T.rtApply('setSidebar', null);
      });
      await page.waitForFunction(() => document.querySelectorAll('.favorite-tile').length === 4, null, { timeout: scaled(3000) });
      assert.deepEqual(await rows(260), [4]);
      assert.deepEqual(await rows(190), [2, 2]);
      await rows(260);

      // The bar's edge: while rows go on under it, not at the list's end, nor with a short list.
      const edge = () => ev(() => document.querySelector('.arcadia')!.hasAttribute('m-list-more'));
      const says = (on: boolean) => page.waitForFunction((v) => document.querySelector('.arcadia')!.hasAttribute('m-list-more') === v, on, { timeout: scaled(3000) });
      await says(true);
      await ev(() => { const l = document.querySelector('[m-scroll="tabs"]')!; l.scrollTop = l.scrollHeight; });
      await says(false);
      await ev(() => { document.querySelector('[m-scroll="tabs"]')!.scrollTop = 0; });
      await says(true);
      await ev(() => { for (const f of T.rtState().folders) T.rtApply('toggleFolder', f.id); T.rtApply('clearToday'); });
      await says(false);
      assert.equal(await edge(), false);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
