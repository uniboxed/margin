// A split's gaps and its panes' inner corners while a space's background shows (Tirth, 2026-12-20: "between tab/app
// windows aren't you showing the same color+texture+etc, it just looks like solid color"): the background itself
// there, its colour, grain and picture, as in the frame around the panes, never the theme's flat colour over it
// (ui/render.ts: no divider colour, no --m-pane-ground; ui/background.ts `roundAtPanes`: the layer rounds each pane's
// window's hole itself, square under the pane's own bar). Without a background, the theme's own colours as before.
// Each built-in theme, in real engines (Playwright's WebKit and Chromium). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { decodePng } from './page-card.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { until } from '../support/wait.ts';
import { frames } from '../support/frames.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = themesInScope([['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const);
const script = harnessScript();
const W = 1280, H = 800;
const LIGHT = { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.6, texture: 'grain', amount: 0.4, appearance: 'light' };
// The window (the body's magenta through a hole, a pane's shadow over it or not: no green), or the background (pale:
// green in it).
const page_ = (px: number[]) => px[0] > 150 && px[2] > 150 && px[1] < 40;
const ground = (px: number[], id: string = '') => px[1] > (id === 'liquid-glass' ? 50 : 100); // (Liquid Glass's silk in those colours: deeper)

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of THEMES) {
    test(`${id}: a split's gaps and inner corners are the space's background, in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true,
          platform: { os: 'mac', browser: 'safari', app: true }, settings: { pageToolbar: false } }));
        await ev(() => { document.body.style.background = 'rgb(255, 0, 255)'; });
        const tabs = (await ev(() => T.rtTodayIds(2))) as number[];
        assert.ok(await ev((t) => T.rtSplit(t), tabs), 'a split of two');
        await frames(page);

        // What the theme paints in the gaps and inner corners.
        const paint = () => ev(() => {
          const pageEl = __rt.target.querySelector('m-page')!;
          return {
            dividers: [...pageEl.querySelectorAll('m-divider')].map((d) => { const cs = getComputedStyle(d); return [cs.backgroundColor, cs.backgroundImage]; }),
            grounds: [...pageEl.querySelectorAll('m-pane')].map((p) => getComputedStyle(p).getPropertyValue('--m-pane-ground').trim()),
          };
        });
        const clear = (c: string) => c === 'transparent' || /^rgba\(0, 0, 0, 0\)$/.test(c);
        const none = await paint();
        // (Liquid Glass's ground is Margin's to draw with none too, its silk: clear over it.)
        assert.ok(none.dividers.length >= 1 && none.dividers.every(([c]) => clear(c) === (String(id) === 'liquid-glass')), `no background: the theme's gap colour: ${JSON.stringify(none)}`);

        // A background, Margin.app's holes each pane's window (the core's: square where a pane meets another).
        await ev((b) => T.rtChange('setBackground', 'personal', b), LIGHT);
        await until(async () => {
          const { dividers } = await paint();
          return dividers.length > 0 && dividers.every(([c]) => clear(c));
        }, { what: 'the divider colours after changing the background' });
        const holes = async () => {
          const s = await ev(() => T.rtPaneToolbars());
          const page0 = s.page!;
          const near = (a: number, b: number) => Math.abs(a - b) < 1.5;
          const list = s.panes.map((p) => {
            const outer = [near(p.top, page0.top) && near(p.left, page0.left), near(p.top, page0.top) && near(p.right, page0.right),
              near(p.bottom, page0.bottom) && near(p.right, page0.right), near(p.bottom, page0.bottom) && near(p.left, page0.left)];
            return { left: p.left, top: p.top, width: p.width, height: p.height, radii: outer.map((o) => (o ? 10 : 0)) };
          });
          await ev((l) => T.rtGroundHoles(l), list);
          await frames(page);
          return s;
        };
        let s = await holes();
        const on = await paint();
        assert.ok(on.dividers.every(([c, img]) => clear(c) && img === 'none'), `the gaps: nothing over the background: ${JSON.stringify(on)}`);
        assert.ok(on.grounds.every((g) => clear(g)), `the inner corners: no flat ground: ${JSON.stringify(on)}`);

        const radius = await ev(() => parseFloat(getComputedStyle(__rt.target.querySelector('m-pane:not([m-focused])')!).borderTopLeftRadius) || 0);
        // (Duolingo's page is square under its head and round at its foot, and so is each pane.)
        const foot = String(id) === 'duolingo' ? 16 : radius;
        const shot = async () => decodePng(await page.screenshot({ animations: 'disabled' }));
        let px = await shot();
        const other = s.panes.find((p) => !p.focused)!;
        assert.ok(page_(px(Math.round(other.left + other.width / 2), Math.round(other.top + other.height / 2))), 'the window shows through its hole');
        const gapX = Math.round(Math.min(...s.panes.map((p) => p.right))) + 3;
        assert.ok(!page_(px(gapX, Math.round(other.top + other.height / 2))), 'the gap: never the window (the background, a pane\'s shadow over it)');
        // The other pane's corners where it meets the focused one: the background, rounded as the pane (a square theme: none).
        const inner = other.left > s.panes.find((p) => p.focused)!.left
          ? [[other.left + 1, other.top + 1], [other.left + 1, other.bottom - 2]]
          : [[other.right - 2, other.top + 1], [other.right - 2, other.bottom - 2]];
        for (const [i, [x, y]] of inner.entries()) {
          const at = px(Math.round(x), Math.round(y));
          if ((i ? foot : radius) >= 4) assert.ok(ground(at, id), `${id}: its inner corner at ${x},${y} the background, rounded: ${at}`);
          else assert.ok(page_(at), `${id}: a square pane: its corner the window's: ${at}`);
        }

        // The toolbar on: each pane's bar above it, its window square under it, still round below.
        await ev(() => T.rtSettings({ pageToolbar: true }));
        await frames(page);
        s = await holes();
        const o2 = s.panes.find((p) => !p.focused)!;
        assert.ok(o2.tools, 'the pane has its bar');
        px = await shot();
        const left = o2.left > s.panes.find((p) => p.focused)!.left;
        const top = [left ? o2.left + 1 : o2.right - 2, o2.top + 1], bottom = [left ? o2.left + 1 : o2.right - 2, o2.bottom - 2];
        assert.ok(page_(px(Math.round(top[0]), Math.round(top[1]))), `${id}: under its bar, its window's corner square`);
        if (foot >= 4) assert.ok(ground(px(Math.round(bottom[0]), Math.round(bottom[1])), id), `${id}: its lower inner corner rounded`);

        // The background gone: the theme's colours back.
        await ev(() => T.rtChange('setBackground', 'personal', null));
        await until(async () => {
          const { dividers } = await paint();
          return dividers.length > 0 && dividers.every(([c]) => clear(c) === (String(id) === 'liquid-glass'));
        }, { what: 'the divider colours after changing the background' });
        const back = await paint();
        assert.ok(back.dividers.every(([c]) => clear(c) === (String(id) === 'liquid-glass')), `no background again: the theme's gap colour: ${JSON.stringify(back)}`);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
