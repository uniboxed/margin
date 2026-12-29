// A pin dragged under the pinned area unpins wherever it's let go: on the tabs, on the line between, or in the room under
// the last tab (ui/behaviors/drag.ts below: the list's lower part is the tabs' drop; that room glided it back,
// still pinned, before). It lands where the line is, after the last one there. Real engines, Arcadia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';
import { eventually } from '../support/wait.ts';

declare const T: Harness;
const script = harnessScript();

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`a pin let go under the last tab is unpinned, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 1400 } })).newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      assert.equal((await ev(({ p }) => T.loadBuiltin(p, 'arcadia'), { p: themeForPage(ARCADIA) })).ok, true);
      await ev(() => T.mountRuntime({ width: 1280, height: 1400, mode: 'fullscreen', closed: false, hosted: true }));
      await ev(() => T.rtFrames(2));
      // A short list (three of today's tabs): room under it.
      await ev(() => {
        const keep = new Set(T.rtTodayIds(3).map(String));
        T.rtChange('tabs', (tabs: Record<string, unknown>) => Object.fromEntries(Object.entries(tabs).filter(([id]) => keep.has(id))));
        T.rtChange('build');
      });
      await ev(() => T.rtFrames(2));
      const pinId = (await ev(() => T.rtAttr('.pins .pin', 'data-pin-id')))!;
      assert.ok(pinId, 'a pin drawn');
      const pin = (await ev(() => T.rtRect('.pins .pin')))!;
      await ev(() => T.rtSentClear());
      await page.mouse.move(pin.x, pin.y);
      await page.mouse.down();
      await page.mouse.move(pin.x + 4, pin.y + 12, { steps: 4 });
      // Dragging, the list at its end (the pinned area is tall): the room under the last tab in view.
      await ev(() => T.rtSetScroll('.tabs-section', 1e6));
      await ev(() => T.rtFrames(2));
      const tabs = (await ev(() => T.rtRect('.tabs')))!;
      const section = (await ev(() => T.rtRect('.tabs-section')))!;
      // Under the tabs' own element, in the list: what was no drop.
      const at = { x: tabs.x, y: tabs.bottom + 30 };
      assert.ok(at.y < section.bottom - 40, `room under the tabs: ${JSON.stringify({ tabs, section })}`);
      const hit = await ev(({ x, y }) => T.rtHitClasses(x, y), at);
      assert.ok(!hit.some((c) => /^div\.tabs(\.|$)/.test(c)) && hit.some((c) => /tabs-section/.test(c)), `under the tabs, in the list: ${hit}`);
      await page.mouse.move(at.x, at.y, { steps: 10 });
      await eventually(async () => assert.ok((await ev(() => T.rtClasses('.tabs > :last-child')))!.includes('m-drop-after'), 'the line under the last tab'), { timeout: 2000 });
      await page.mouse.up();
      await eventually(async () => assert.ok((await ev(() => T.rtSent())).some(([type, p]) => type === 'unpin' && p?.pinId === pinId && p.side === 'after' && p.nextTo != null), `asked to unpin it: ${JSON.stringify(await ev(() => T.rtSent()))}`), { timeout: 2000 });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
