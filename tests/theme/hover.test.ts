// Drive both sources through the shipping overlay. In particular, the
// browser keeps a real :hover while the host reports a different point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Locator } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { elapse, scaled } from '../support/wait.ts';
import { mountOverlay } from './overlay-fixture.ts';

type Point = { x: number, y: number };
const centre = (item: Locator) => item.evaluate(el => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('another tab is draggable immediately after a missed drop in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference' });
      page.setDefaultTimeout(scaled(4500));
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await mountOverlay(page);
      const rows = page.locator('.tabs [m-drag=tab]:not(.m-drag-ghost)');
      const clear = page.locator('.today-split .clear');
      const ghost = page.locator('.m-drag-ghost');
      const moving = page.locator('.arcadia.m-dragging');
      const send = (type: string, point?: Point) => page.evaluate(({ type, point }) => (window as any).send(type, point ?? {}), { type, point });
      const move = async (p: Point) => { await page.mouse.move(p.x, p.y); await send('hoverAt', p); };
      const blur = () => page.evaluate(() => window.dispatchEvent(new Event('blur')));
      const actions = () => page.evaluate(() => (window as any).requests.map((m: any) => m.type)
        .filter((type: string) => ['moveTab', 'pinTab', 'closeTab', 'moveTabToSpace'].includes(type)));
      const a = await centre(rows.first()), b = await centre(rows.nth(1)), c = await centre(rows.nth(2));
      const empty = await centre(page.locator('.today-split .rule'));
      await page.evaluate(() => {
        // Freeze only the returning copy, as can happen in a suspended web view.
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (...args) {
          const animation = animate.apply(this, args);
          if (this.classList.contains('m-drag-ghost')) animation.pause();
          return animation;
        };
        // A reorder accepted, with the new order still on its way.
        const bridge = (window as any).webkit.messageHandlers.margin;
        const post = bridge.postMessage;
        bridge.postMessage = async (m: any) => {
          const result = await post(m);
          return m.op === 'send' && m.type === 'moveTab' ? JSON.stringify({ ok: true, result: true }) : result;
        };
      });
      await move(a);
      await page.mouse.down();
      await page.mouse.move(empty.x, empty.y);
      assert.equal(await moving.count(), 1);
      await page.mouse.up();
      assert.deepEqual(await actions(), []);
      assert.equal(await rows.first().evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), a), true);
      await move(b);
      await page.mouse.down();
      await blur(); // the new page takes the keyboard
      assert.equal(await clear.isVisible(), true);
      await page.mouse.move(c.x, c.y + 9);
      assert.equal(await moving.count(), 1);
      assert.equal(await ghost.count(), 1);
      assert.equal(await page.locator('.m-landing').count(), 0);
      await page.mouse.up();
      await blur();
      assert.deepEqual(await actions(), ['moveTab']);
      assert.equal(await clear.isVisible(), true);
      await move(a);
      await page.mouse.down();
      await page.mouse.move(a.x + 12, a.y);
      assert.equal(await moving.count(), 1, 'no waiting for the previous reorder');
      await page.mouse.up();
      // The same row accepts another drag, even during a paused return.
      await move(a);
      await page.mouse.down();
      await page.mouse.move(a.x - 10, a.y);
      assert.equal(await moving.count(), 1);
      await page.mouse.up();
      await move(b);
      const close = await centre(rows.nth(1).locator('.close'));
      await move(close);
      await page.mouse.down();
      await page.mouse.up();
      assert.deepEqual(await actions(), ['moveTab', 'closeTab'], 'the next click is never swallowed');
      assert.equal(await ghost.count(), 0);
      await send('hoverAt');
      assert.equal(await clear.isVisible(), false);
      await move(a);
      await page.mouse.down();
      await page.mouse.move(empty.x, empty.y);
      await page.mouse.up();
      await ghost.waitFor({ state: 'detached' });
      assert.equal(await page.locator('.m-dragging,.m-landing,.m-drop-after,.m-drop-before').count(), 0);
      assert.deepEqual(await actions(), ['moveTab', 'closeTab']);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test('pointer ownership in the app overlay in ' + name, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(scaled(4500));
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await mountOverlay(page, 10);
      const host = (point?: Point, sampledAt?: number) => page.evaluate(({ point, sampledAt }) =>
        (window as any).marginApp.receive(JSON.stringify({ type: 'hoverAt', ...point }), sampledAt), { point, sampledAt });
      const add = page.locator('.bar-button.add');
      const library = page.locator('.bar-button.archive');
      const chip = page.locator('.spaces[m-crowded] .chip').nth(3);
      const hint = page.locator('m-tool-hint');
      const none = async () => {
        assert.equal(await page.locator('m-tool-hint,[m-hover-hint]').count(), 0);
        assert.equal(await chip.locator('.chip-tip').isVisible(), false);
      };

      await t.test('a stationary mouse keeps the divider through keyboard handoff and a missed hover sample', async () => {
        const row = page.locator('.tabs [m-drag=tab]').first();
        const p = await centre(row);
        const clear = page.locator('.today-split .clear');
        const rule = page.locator('.today-split .rule');
        await page.mouse.move(p.x, p.y);
        await host(p);
        const width = await rule.evaluate(el => el.getBoundingClientRect().width);
        const handoff = () => page.evaluate(() => window.dispatchEvent(new Event('blur')));
        await page.mouse.down();
        await handoff();
        assert.equal(await clear.isVisible(), true);
        await page.mouse.up();
        await handoff();
        await host(undefined, 1);
        assert.equal(await clear.isVisible(), true);
        assert.equal(await rule.evaluate(el => el.getBoundingClientRect().width), width);
        // No sample at all for the next press. Its own release recovers
        // the point even if the mouse doesn't move again.
        await host();
        assert.equal(await clear.isVisible(), false);
        await page.mouse.down();
        await page.mouse.up();
        await handoff();
        await clear.waitFor({ state: 'visible' });
        await none();
        await page.evaluate(() => (window as any).send('pressOutside', {}));
        assert.equal(await clear.isVisible(), false);
      });

      await t.test('late browser events and older samples cannot reclaim a hint', async () => {
        const a = await centre(add);
        const b = await centre(library);
        await page.mouse.move(a.x, a.y);
        await host(b, await page.evaluate(() => Date.now()));
        assert.equal(await add.evaluate(el => el.matches(':hover')), true);
        assert.equal(await library.getAttribute('m-hover'), '');
        assert.equal(await hint.textContent(), 'Library');
        await page.mouse.move(a.x + 1, a.y);
        await host(b, 1); // queued before the latest point
        await host(undefined, 1);
        assert.equal(await hint.textContent(), 'Library');
        await host(a);
        assert.equal(await hint.textContent(), 'Create new…');
        await host();
        await page.mouse.move(a.x + 2, a.y);
        await none();
        await host(b, await page.evaluate(() => Date.now()));
        assert.equal(await hint.textContent(), 'Library');
        await page.evaluate(() => (window as any).send('pressOutside', {}));
        await none();
        assert.equal(await page.locator('[m-hover]').count(), 0);
      });

      await t.test('space and control hints share cancellation and keep layout stable', async () => {
        await page.evaluate(() => {
          const w = window as any;
          w.measures = 0;
          w.changes = new MutationObserver(rs => { w.measures += rs.length; });
          w.changes.observe(document.querySelector('.spaces'), { attributeFilter: ['m-crowded'] });
        });
        const b = await centre(library);
        await host(await centre(chip));
        await chip.locator('.chip-tip').waitFor({ state: 'visible' });
        await host(b);
        assert.equal(await chip.locator('.chip-tip').isVisible(), false);
        assert.equal(await hint.textContent(), 'Library');
        await page.mouse.move(500, 300);
        await chip.hover();
        await host(await centre(chip));
        await chip.locator('.chip-tip').waitFor({ state: 'visible' });
        assert.equal(await hint.count(), 0);
        await page.keyboard.press('Escape');
        await none();
        assert.equal(await page.evaluate(() => {
          const w = window as any;
          w.changes.disconnect();
          return w.measures;
        }), 0, 'hover alone never remeasures the strip');
        await host(b);
        await page.evaluate(() => (window as any).send('blur', {}));
        await elapse(600, 'the pending 550 ms hint must stay dismissed after a host blur');
        await none();
        await host(b);
        assert.equal(await hint.textContent(), 'Library');
        await page.evaluate(() => window.dispatchEvent(new Event('resize')));
        await none();
        await host({ x: b.x + 1, y: b.y });
        assert.equal(await hint.textContent(), 'Library', 'movement inside a dismissed control re-arms it');
        await host();
      });

      for (const [button, selector] of [
        ['.bar-button.add', 'm-menu .menu-item'],
        ['m-page-toolbar [data-tool=controls]', 'm-site-panel .site-setting'],
      ]) {
        await t.test('rapid sweeps and reversals in ' + selector, async () => {
          await page.locator(button).click();
          const rows = page.locator(selector);
          await rows.first().waitFor();
          const points = await rows.evaluateAll(els => els.map(el => {
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }));
          assert.ok(points.length >= 2);
          // The window already knows the next row when an older mouse move
          // reaches the browser. Check immediately and again on the next frame.
          const lit = () => rows.evaluateAll(els => els.flatMap((el, i) =>
            getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' ? [] : [i]));
          const indices = points.map((_, i) => i);
          for (const i of [...indices, ...indices.reverse()]) {
            const expected = await rows.nth(i).isEnabled() ? [i] : [];
            await host(points[i]);
            assert.deepEqual(await lit(), expected);
            const delayed = points[(i + 1) % points.length];
            await page.mouse.move(delayed.x, delayed.y);
            await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
            assert.deepEqual(await lit(), expected);
            assert.equal(await rows.nth(i).getAttribute('m-hover'), '');
          }
          await host();
          await page.mouse.move(points[1].x, points[1].y + 1);
          assert.deepEqual(await lit(), []);
          if (selector.startsWith('m-menu')) {
            // Keyboard navigation starts from the row that is actually lit.
            await host(points[0]);
            await page.keyboard.press('ArrowDown');
            await host(points[2], 1);
            assert.equal(await rows.nth(1).evaluate(el => el === document.activeElement), true);
            assert.deepEqual(await lit(), [1]);
          }
          await page.keyboard.press('Escape');
          await rows.first().waitFor({ state: 'detached' });
        });
      }

      await t.test('crossing a submenu gap clears its old fill on the first frame', async () => {
        await page.locator('.tab').first().click({ button: 'right' });
        const main = page.locator('m-menu .tab-menu:not(.child)');
        const group = main.locator('[data-icon=group-more]');
        const top = main.locator('button').first();
        const child = page.locator('m-menu .tab-menu.child');
        await group.hover();
        await host(await centre(group));
        await child.waitFor();
        await host({ x: 1000, y: 650 });
        const point = await centre(top);
        const [open, old, current] = await page.evaluate(async p => {
          (window as any).send('hoverAt', p);
          await new Promise(requestAnimationFrame);
          const menu = document.querySelector('m-menu .tab-menu')!;
          const bg = (el: Element) => getComputedStyle(el).backgroundColor;
          const old = menu.querySelector('[data-icon=group-more]')!;
          return [old.getAttribute('aria-expanded'), bg(old), bg(menu.querySelector('button')!)];
        }, point);
        assert.equal(open, 'true', 'the grace period is still active');
        assert.equal(old, 'rgba(0, 0, 0, 0)');
        assert.notEqual(current, old);
        await child.waitFor({ state: 'hidden' });
        await host(await centre(group));
        await child.waitFor();
        await host(point);
        assert.equal(await group.evaluate(el => getComputedStyle(el).backgroundColor), old);
        await host(await centre(child.locator('button:visible').first()));
        assert.notEqual(await group.evaluate(el => getComputedStyle(el).backgroundColor), old);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await host();
      });

      await t.test('scrolling retargets a still host pointer without taking keyboard selection', async () => {
        await page.setViewportSize({ width: 950, height: 271 });
        await add.click();
        await page.mouse.move(515, 44);
        const list = page.locator('m-menu .tab-menu').first();
        const folder = list.locator('[data-icon=folder]');
        const point = await centre(folder);
        await host(point);
        assert.equal(await folder.getAttribute('m-hover'), '');
        await list.evaluate(el => { el.scrollTop = 57; });
        await page.waitForFunction(p => {
          const row = document.elementFromPoint(p.x, p.y)?.closest('.menu-item');
          return row?.hasAttribute('m-hover') && row.getAttribute('data-icon') !== 'folder';
        }, point);
        assert.equal(await folder.getAttribute('m-hover'), null);
        assert.equal(await list.locator('.menu-item[m-hover]').count(), 1);
        await page.keyboard.press('Home');
        await page.waitForFunction(() => document.querySelector('m-menu .tab-menu')!.scrollTop < 57);
        assert.equal(await list.locator('button').first().evaluate(el => el === document.activeElement), true);
        await host(point);
        await page.mouse.move(point.x, point.y);
        await host({ x: point.x + 2, y: point.y }, 1);
        assert.equal(await page.locator('m-menu[m-keyboard]').count(), 1);
        await host({ x: point.x + 1, y: point.y });
        assert.equal(await page.locator('m-menu[m-keyboard]').count(), 0);
        await page.keyboard.press('Escape');
      });
      await t.test('a window without pointer reports keeps browser hover', async () => {
        const direct = await browser.newPage({ reducedMotion: 'reduce' });
        try {
          await mountOverlay(direct, 0, 'windows');
          await direct.locator('.bar-button.add').click();
          const rows = direct.locator('m-menu .menu-item');
          await rows.first().hover();
          await rows.nth(1).hover();
          const fills = await rows.evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor));
          assert.equal(fills[0], 'rgba(0, 0, 0, 0)');
          assert.notEqual(fills[1], fills[0]);
          assert.equal(await direct.locator('[m-hover]').count(), 0);
          // (The row whose menu is open looks as under the pointer here too, with no such reports to say so.)
          await direct.keyboard.press('Escape');
          const tabs = direct.locator('.tabs .tab:not(.active)'), fill = () => tabs.evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor));
          await tabs.nth(1).click({ button: 'right' });
          await direct.mouse.move(900, 600);
          const [other, own] = await fill();
          assert.notEqual(own, other);
          await direct.keyboard.press('Escape');
          await direct.waitForFunction(() => !document.querySelector('[m-menu-row]'));
          assert.equal((await fill())[1], other);
        } finally { await direct.close(); }
      });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
