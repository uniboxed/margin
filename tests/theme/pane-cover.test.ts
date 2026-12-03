// A split's first open in all five built-in themes, in real engines (Playwright's WebKit and Chromium, headless, every
// network request refused), as Margin.app's own window draws it (fix/split-first-open-panes, 2026-12-01). Tirth: "When it
// first loads, it shows one loader with no split view and then loads the split view." A split picked whose windows
// aren't open yet: Margin.app covers its panes (`panesCover`, margin-core page/cover.rs) instead of the page card's one
// loader. What the page draws: the split at once (its panes and dividers, no `m-moving` though the window before is one
// over the whole page), each pane still loading its own loader in the theme's look (its ground the page card loader's,
// the app's icon, Margin's words), opaque edge to edge inside the pane's corners; the page card never `loading`; the
// loaders gone pane by pane as Margin.app lets each window through; nothing over the panes once all are in.
// `npm run test:theme`. PANE_COVER_SHOTS=<folder>: each theme's covered split also saved there as a PNG, to look at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import { APPS, decodePng, px } from './page-card.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
const script = harnessScript();
const SHOTS = process.env.PANE_COVER_SHOTS ?? '';

async function eventually<R>(check: () => Promise<R>, ms = 3000): Promise<R> {
  const end = Date.now() + ms;
  for (;;) {
    try { return await check(); } catch (e) { if (Date.now() > end) throw e; await new Promise((r) => setTimeout(r, 30)); }
  }
}

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: a split's first open, its panes covered by their own loaders, in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        await ev((apps) => T.rtApps(apps), APPS);
        const tabs = (await ev(() => T.rtTodayIds(2))) as number[];
        assert.equal(tabs.length, 2, 'two tabs to split');
        // The one window shown before (an app alone, over the whole page area): a new split's drawing waits for its
        // windows then (`m-moving`); not while its panes are covered.
        await ev((t) => T.rtSplit(t, { id: 'spc-before' }), tabs);
        await frames();
        const pg = (await ev(() => T.rtPanes())).panes;
        assert.equal(pg.length, 2);
        const whole = { left: Math.min(...pg.map((x) => x.left)) - 1, top: Math.min(...pg.map((x) => x.top)) - 1, right: Math.max(...pg.map((x) => x.left + x.width)) + 1, bottom: Math.max(...pg.map((x) => x.top + x.height)) + 1 };
        await ev((w) => T.rtHostedFrames([{ role: 'main', box: w }]), whole);
        await ev((t) => T.rtSplit(t, { id: 'spc-first' }), tabs);
        await eventually(async () => assert.ok((await ev(() => T.rtPanes())).moving, 'without a cover: held back over the window before'));

        // The split picked, neither window open: its panes covered.
        const cover = [{ item: String(tabs[0]), name: 'Notes', bundleId: 'com.apple.Notes' }, { item: String(tabs[1]), name: 'Example Page', bundleId: 'com.apple.Safari' }];
        await ev((c) => T.rtPanesCover(c), cover);
        await frames();
        const split = await ev(() => T.rtPanes());
        assert.ok(split.split === 'spc-first' && !split.moving && split.dividers.length === 1 && split.dividers.every((d) => d.visibility === 'visible'),
          `the split drawn at once, its divider shown: ${JSON.stringify({ moving: split.moving, dividers: split.dividers.map((d) => d.visibility) })}`);
        assert.equal(await ev(() => T.rtPageStateNow()), 'shown', 'the page card shown: its split drawn');
        assert.notEqual(await ev(() => T.rtComputed('m-page-loader', 'visibility')), 'visible', 'never the page card\'s loader');
        const loaders = await ev(() => T.rtPaneLoaders());
        assert.deepEqual(loaders.map((l) => l.loading), [true, true], 'every pane covered');
        for (const [i, l] of loaders.entries()) {
          assert.ok(l.visible && l.inside, `pane ${i}: its loader in its box: ${JSON.stringify(l)}`);
          assert.equal(l.text, `Opening ${cover[i].name}…`, `pane ${i}: Margin's words`);
          assert.ok(l.spinning, `pane ${i}: its loader moves`);
          assert.ok(l.icon && l.icon.width >= 16 && l.icon.width <= 48, `pane ${i}: its app's icon: ${JSON.stringify(l.icon)}`);
          assert.ok(l.background !== 'rgba(0, 0, 0, 0)' && l.color !== l.background, `pane ${i}: readable on its own ground: ${l.color} on ${l.background}`);
          assert.ok(l.radii && Math.abs(l.radii[0] - l.radii[1]) <= 0.5, `pane ${i}: the pane's corners: ${JSON.stringify(l.radii)}`);
        }
        // Themed as the page card's loader: its ground.
        const ground = await ev(() => ({ pane: [T.rtComputed('m-pane-loader', 'background-color'), T.rtComputed('m-pane-loader', 'background-image')], card: [T.rtComputed('m-page-loader', 'background-color'), T.rtComputed('m-page-loader', 'background-image')] }));
        assert.equal(ground.pane[0], ground.card[0], `its ground's colour the page card loader's: ${JSON.stringify(ground)}`);
        if (id !== 'pixel') assert.equal(ground.pane[1], ground.card[1], `its ground the page card loader's: ${JSON.stringify(ground)}`); // (Pixel's card also has its meter's slot in its ground: the pane's has it in its meter)
        // Opaque: nothing behind a pane still loading shows through (the page behind see-through, its alpha read).
        const shot = await page.screenshot({ omitBackground: true, animations: 'disabled' });
        if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${id}-${name}.png`), shot); }
        const at = decodePng(shot);
        for (const [i, l] of loaders.entries()) {
          const b = l.box;
          for (const [fx, fy] of [[0.1, 0.1], [0.9, 0.12], [0.5, 0.5], [0.12, 0.9], [0.88, 0.88], [0.5, 0.2], [0.3, 0.7]]) {
            const [, , , a] = px(at, [b.left + b.width * fx, b.top + b.height * fy]);
            assert.equal(a, 255, `pane ${i}: opaque at ${fx},${fy}`);
          }
        }

        // Notes' window let through first: its loader gone, the other's kept.
        await ev((c) => T.rtPanesCover(c), cover.slice(1));
        await frames();
        const one = await ev(() => T.rtPaneLoaders());
        assert.deepEqual(one.map((l) => [l.loading, l.text]), [[false, null], [true, 'Opening Example Page…']], 'pane by pane');
        assert.ok(!(await ev(() => T.rtPanes())).moving, 'the split still drawn');
        // Both in: nothing over the panes.
        await ev(() => T.rtHostedFrames('atPanes'));
        await ev(() => T.rtPanesCover([]));
        await frames();
        const none = await ev(() => T.rtPaneLoaders());
        assert.deepEqual(none.map((l) => l.loading), [false, false]);
        assert.ok(!(await ev(() => T.rtPanes())).moving);
        assert.equal(errors.length, 0, errors.join('\n'));
      } finally {
        await browser.close();
      }
    });
  }
}
