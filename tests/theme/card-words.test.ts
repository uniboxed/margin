// The words where a page or an app should be, and in passing (ui/page-card.ts, ui/runtime.ts): readable on every card in
// every theme, light and dark; an app's loader in the system's light or dark, not its space's; a toast
// up for as long as it takes to read. In Playwright's WebKit, headless, every request refused. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { APPS, W, H } from './page-card.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const THEMES = themesInScope([...PACKAGE_THEMES, 'my-theme'].map((id) => [id, themeDir(id)] as const));
const script = harnessScript();

async function open(browser: Browser, id: string, dir: string, colorScheme: 'light' | 'dark') {
  const context = await browser.newContext({ viewport: { width: W, height: H }, colorScheme, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await context.route('**/*', (route) => route.abort());
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
  await page.addScriptTag({ content: script });
  const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
  assert.equal((await ev(([p, i]) => T.loadBuiltin(p, i, []), [themeForPage(dir), id] as const)).ok, true);
  await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
  await page.waitForFunction(() => T.rtLayouts().length > 0);
  await ev((apps) => T.rtApps(apps), APPS);
  return { context, page, ev };
}

for (const [engineName, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test(`the words of the page's cards and loaders, in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of THEMES) {
        for (const scheme of ['light', 'dark'] as const) {
          await t.test(`${id}, ${scheme}: every card's words at 4.5:1 or more on its ground`, async () => {
            const { context, ev } = await open(browser, id, dir, scheme);
            for (const [state, why] of [['failed', 'window'], ['outside', null], ['minimized', null], ['elsewhere', null]] as const) {
              const low = await ev(([s, y]) => {
                T.rtPageState(s, 'Notes', s === 'outside' ? 'com.google.Chrome' : 'com.apple.Notes', null, true, y);
                // (Each word's colour as it lands on the card, its own and its parents' opacity and alpha with it.)
                const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
                const rgba = (c: string) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
                const over = (top: number[], a: number, on: number[]) => on.slice(0, 3).map((u, i) => top[i] * a + u * (1 - a));
                const light = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
                const card = document.querySelector('m-page-loader')!;
                // (What a word lies on: the card, or a box of the card's drawn under it, as Windows 95's window on its desktop.)
                const grounds = [card, ...card.querySelectorAll('*')].map((n) => ({ c: rgba(getComputedStyle(n).backgroundColor), b: n.getBoundingClientRect() })).filter((g) => g.c[3] > 250)
                  .sort((p, q) => p.b.width * p.b.height - q.b.width * q.b.height);
                const under = (b: DOMRect) => { const x = b.left + b.width / 2, y = b.top + b.height / 2; return grounds.find((g) => x >= g.b.left && x <= g.b.right && y >= g.b.top && y <= g.b.bottom)?.c ?? rgba(getComputedStyle(card).backgroundColor); };
                return ['.opening-label', 'm-page-restore > [m-restore-detail]'].map((sel) => {
                  const el = document.querySelector(sel);
                  if (!el?.textContent) return null;
                  const ground = under(el.getBoundingClientRect());
                  let a = 1;
                  for (let n: Element | null = el; n; n = n.parentElement) a *= Number(getComputedStyle(n).opacity);
                  const color = rgba(getComputedStyle(el).color);
                  // (On a box of its own where it has one, as MS-DOS's gray dialog: the nearest solid ground under it in the card.)
                  let box: Element | null = el;
                  while (box && !box.matches('m-page-loader, m-page-restore') && rgba(getComputedStyle(box).backgroundColor)[3] < 250) box = box.parentElement;
                  const under = box && !box.matches('m-page-loader, m-page-restore') ? rgba(getComputedStyle(box).backgroundColor) : ground;
                  const [x, y] = [light(over(color, a * color[3] / 255, under)), light(under.slice(0, 3))];
                  return { sel, text: el.textContent, ground: ground[3], ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) };
                }).filter((r) => r && (r.ratio < 4.5 || r.ground < 250));
              }, [state, why] as const);
              assert.deepEqual(low, [], `${state}: too faint to read`);
              // (What to do and why lie over the card, which says what: 8-Bit's paper covered it, 2026-12-28.)
              assert.equal(await ev(() => { const over = document.querySelector('m-page-restore'); return over && getComputedStyle(over).backgroundColor; }) ?? 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', `${state}: the card's words not covered`);
            }
            await context.close();
          });
        }
        await t.test(`${id}: an app opens in the system's own light or dark, a page in its space's`, async () => {
          // (macOS dark, the space light: a white card stood there until the dark app came, 2026-12-27.)
          const { context, ev } = await open(browser, id, dir, 'light');
          const ground = (bundleId: string, dark: boolean | null) => ev(([b, d]) => {
            (window as unknown as { __systemDark?: boolean | null }).__systemDark = d;
            T.rtPageState('loading', 'Opening', b);
            const l = document.querySelector('m-page-loader')!;
            const c = document.createElement('canvas').getContext('2d')!;
            c.fillStyle = getComputedStyle(l).backgroundColor;
            c.fillRect(0, 0, 1, 1);
            return c.getImageData(0, 0, 1, 1).data[1] < 90 ? 'dark' : 'light';
          }, [bundleId, dark] as const);
          assert.deepEqual([await ground('com.apple.Notes', true), await ground('com.apple.Notes', false), await ground('com.apple.Notes', null)], ['dark', 'light', 'light']);
          assert.equal(await ground('com.apple.Safari', true), 'light', 'a page is its space\'s');
          await context.close();
        });
      }

      await t.test('a toast stays as long as it takes to read: a few words 1.8 s, a sentence at least 4', async () => {
        const [id, dir] = THEMES[0];
        const { context, page, ev } = await open(browser, id, dir, 'light');
        await page.clock.install();
        for (const [text, ms] of [['Copied Current URL', 1800], ['Not enough room for “GitHub” in Split View', 4000]] as const) {
          await ev((s) => { T.rtShowToast(s); }, text);
          await page.clock.runFor(ms - 100);
          assert.equal(await ev(() => T.rtCount('m-toast .toast-pill, m-toast[m-default]')), 1, `${text}: still there`);
          await page.clock.runFor(2200);
          assert.equal(await ev(() => T.rtCount('m-toast .toast-pill, m-toast[m-default]')), 0, `${text}: gone after`);
        }
        await context.close();
      });
    } finally {
      await browser.close();
    }
  });
}
