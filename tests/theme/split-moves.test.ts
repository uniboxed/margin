// A split's panes by Margin.app's keys (docs/FLEX-SPLIT.md step 4) in all five built-in themes, in real engines
// (Playwright's WebKit and Chromium, headless, every network request refused): in a pane beside a column of two, the
// pane beside the focused one toward each side by their boxes (focused: its tab asked for), none past the edges, and
// the focused pane moved there (the two trading places: `swapSplit` with their indexes). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
const script = harnessScript();

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: a split's panes by their keys (the one beside, the focused one moved) in ${name}`, { skip: absent(engine) }, async () => {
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
        const tabs = (await ev(() => T.rtTodayIds(3))) as number[];
        const [a, b, c] = tabs.map(String);
        const tree = { axis: 'horizontal', kids: [a, { axis: 'vertical', kids: [b, c], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] };
        // (a in front: the focused pane.)
        assert.ok(await ev(({ t, tree }) => T.rtSplit(t, { ratios: [0.5, 0.25, 0.25], tree }), { t: tabs, tree }));
        await frames();
        const key = (verb: 'focus' | 'move', d: 'left' | 'right' | 'top' | 'bottom') => ev(({ verb, d }) => T.rtSplitKey(verb, d), { verb, d });
        const focused = (r: { sent: [string, any][] }) => r.sent.filter(([type]) => type === 'activateTab').map(([, p]) => p?.tabId);
        // From a: right is b (the nearer one at the top of the column, first of the two as near); nothing to its left.
        assert.deepEqual(focused(await key('focus', 'right')), [tabs[1]]);
        const none = await key('focus', 'left');
        assert.equal(none.did, false);
        assert.deepEqual(none.sent, [], 'nothing past the edge');
        // a moved right: a and b trade places.
        const moved = await key('move', 'right');
        assert.equal(moved.did, true);
        assert.deepEqual(moved.sent.filter(([type]) => type === 'swapSplit').map(([, p]) => [p.splitId, p.a, p.b]), [['spv-1', 0, 1]]);
        // With c focused: up is b, left is a, down none.
        await ev(({ t, tree }) => T.rtSplit(t, { ratios: [0.5, 0.25, 0.25], tree, front: t[2] }), { t: tabs, tree });
        await frames();
        assert.deepEqual(focused(await key('focus', 'top')), [tabs[1]]);
        assert.deepEqual(focused(await key('focus', 'left')), [tabs[0]]);
        assert.equal((await key('focus', 'bottom')).did, false);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
