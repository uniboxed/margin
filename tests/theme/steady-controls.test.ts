// Real pointer capture and delayed palette responses, with all network requests denied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const script = harnessScript();
const pkg = themeForPage(ARCADIA);
const viewport = { width: 1360, height: 870 };

async function mount(page: Page) {
  await page.route('**/*', route => route.abort());
  await page.setContent('<!doctype html><body style="margin:0"></body>');
  await page.addScriptTag({ content: script });
  await page.evaluate(p => T.loadBuiltin(p, 'arcadia'), pkg);
  await page.evaluate(size => {
    T.mountRuntime({ ...size, container: 'document', closed: false, hosted: true, staysOnScreen: true });
  }, viewport);
}

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('Copy URL is reachable beside zero, one or two extension pins in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page);
      await page.evaluate(size => T.mountRuntime({
        ...size, container: 'document', closed: false, hosted: true, staysOnScreen: true, appWindow: true,
        platform: { browser: 'safari', os: 'mac', app: true }, settings: { themes: { arcadia: { sidebarWidth: 160 } } },
      }), viewport);
      const row = page.locator('.address-bar');
      const copy = row.getByRole('button', { name: 'Copy URL' });
      const controls = row.locator('m-site-tools button');
      // (Option-Tab goes to every control in Safari; Tab alone passes buttons by unless "Keyboard navigation" is on in System Settings.)
      const next = name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
      const positions = () => controls.evaluateAll(els => els.map(el => el.getBoundingClientRect().x));
      for (const count of [0, 1, 2]) {
        await page.mouse.move(550, 450);
        await page.evaluate(n => T.rtSettings({ toolbarPins: Array.from({ length: n }, (_, i) =>
          JSON.stringify({ id: 'com.test.' + i, name: 'Reader ' + i, profile: '' })) }), count);
        const rest = await positions();
        assert.equal(rest.length, count + 1);
        await row.hover();
        const box = (await copy.boundingBox())!;
        assert.ok(box.x > (await row.boundingBox())!.x + 16 && box.x + box.width <= rest[0]);
        assert.deepEqual(await positions(), rest);
        await page.mouse.move(550, 450);
        await row.locator('.address').focus();
        await page.keyboard.press(next);
        assert.equal(await copy.evaluate(el => el === document.activeElement), true);
        await page.keyboard.press(next);
        assert.equal(await controls.first().evaluate(el => el === document.activeElement), true);
      }
    } finally { await browser.close(); }
  });

  test('a captured drag keeps Clear steady and the gaps between rows interactive in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page);
      const y = await page.evaluate(() => {
        document.querySelector('.today-split')!.scrollIntoView({ block: 'center' });
        const [a, b] = document.querySelectorAll('.tabs .tab');
        for (let y = a.getBoundingClientRect().bottom; y < b.getBoundingClientRect().top; y++) {
          const hit = document.elementFromPoint(110, y)?.closest('.tab');
          if (hit !== a && hit !== b) throw new Error('Missed tab at ' + y);
        }
        return b.getBoundingClientRect().top + 16;
      });
      await page.mouse.move(111, y);
      const divider = () => page.evaluate(() => [
        getComputedStyle(document.querySelector('.today-split .clear')!).display,
        document.querySelector('.today-split .rule')!.getBoundingClientRect().width,
      ]);
      const start = await divider();
      assert.equal(start[0], 'flex');
      await page.mouse.down();
      for (const x of [124, 166, 254, 332, 311, 221, 122]) {
        await page.mouse.move(x, y - 16);
        assert.ok(await page.evaluate(() => !!document.querySelector('.arcadia.m-dragging')));
        assert.deepEqual(await divider(), start, 'no jump at ' + x);
      }
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await page.mouse.move(412, y);
      assert.equal((await divider())[0], 'none');
    } finally { await browser.close(); }
  });

  test('edge scrolling and interrupted sidebar presses end with their gesture in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page);
      const result = await page.evaluate(async () => {
        const list = document.querySelector<HTMLElement>('[m-scroll=tabs]')!;
        list.style.cssText += ';height:270px!important;flex:0 0 270px!important';
        const [first, second] = document.querySelectorAll<HTMLElement>('.tabs [data-tab-id]');
        first.scrollIntoView({ block: 'center' });
        const frame = () => new Promise<void>(done => requestAnimationFrame(() => done()));
        await frame();
        const fire = (el: Element, type: string, y: number, id = 1) =>
          el.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: id, pointerType: 'mouse',
            clientX: 93, clientY: y, button: 0, buttons: 0 }));
        const take = (row: Element) => {
          const y = row.getBoundingClientRect().top + 12;
          fire(row, 'pointerdown', y);
          fire(row, 'pointermove', y + 7);
        };
        const count = () => document.querySelectorAll('.m-drag-ghost').length;
        T.rtSentClear();
        take(first);
        const started = count();
        // The release of the first press never arrived. No pointerup, no
        // lostpointercapture. An unrelated pointer cannot end its replacement.
        take(second);
        fire(second, 'pointercancel', 0, 7);
        fire(document.querySelector('.arcadia')!, 'lostpointercapture', 0, 7);
        const replaced = [first.classList.contains('m-dragging'), second.classList.contains('m-dragging'), count()];
        list.scrollTop = 0;
        const edge = list.getBoundingClientRect().bottom - 2;
        fire(second, 'pointermove', edge);
        const steps = [list.scrollTop];
        for (let i = 0; i < 4; i++) { await frame(); steps.push(list.scrollTop); }
        document.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
        const stop = list.scrollTop;
        await frame();
        await frame();
        const stopped = [count(), list.scrollTop - stop];
        take(first);
        const again = count();
        fire(first, 'pointercancel', edge);
        return { started, replaced, steps, stopped, again, marks: T.rtMarked(),
          edits: T.rtSent().filter(([type]) => ['moveTab', 'pinTab', 'closeTab', 'moveTabToSpace'].includes(type)) };
      });
      assert.equal(result.started, 1);
      assert.deepEqual(result.replaced, [false, true, 1]);
      assert.ok(result.steps.at(-1)! > result.steps[0], 'the list scrolled');
      for (let i = 1; i < result.steps.length; i++) {
        assert.ok(result.steps[i] - result.steps[i - 1] <= 16, 'one scroll step per frame: ' + result.steps);
      }
      assert.deepEqual(result.stopped, [0, 0]);
      assert.equal(result.again, 1);
      assert.deepEqual(result.marks, []);
      assert.deepEqual(result.edits, []);
    } finally { await browser.close(); }
  });

  test('host hover reaches menus, tools and results and the release card needs a signal in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await page.clock.install({ time: 100000 });
      await page.clock.pauseAt(101000);
      await mount(page);
      await page.evaluate(size => {
        T.mountRuntime({ ...size, container: 'document', closed: false, hosted: true, appWindow: true, windowHover: true,
          platform: { os: 'mac', browser: 'safari', app: true, features: { shortcuts: {
            defaults: { 'toggle-sidebar': 'Alt+KeyS', 'copy-url': 'Shift+Meta+KeyC' }
          } } }, settings: { pageToolbar: true, sidebarShortcut: 'Ctrl+KeyB' } });
      }, viewport);
      const mark = async (target: string) => page.evaluate(selector => {
        const before = document.querySelector('[m-hover]');
        before?.removeAttribute('m-hover');
        const next = selector ? document.querySelector(selector) : null;
        if (selector && !next) throw new Error('No target for ' + selector);
        next?.setAttribute('m-hover', '');
        __rt.runtime.hostHover(next);
      }, target);
      await mark('.margin-sidebar .keep-open');
      await page.clock.runFor(400);
      assert.equal(await page.locator('m-tool-hint').count(), 0);
      await page.clock.runFor(160);
      const hint = page.locator('m-tool-hint');
      assert.deepEqual(await hint.locator('kbd').allTextContents(), ['⌃B']);
      assert.ok((await hint.boundingBox())!.x >= 4);
      await mark('m-page-toolbar [data-tool=copy]');
      assert.equal(await hint.count(), 0);
      await page.clock.runFor(560);
      assert.deepEqual(await hint.locator('kbd').allTextContents(), ['⇧⌘C']);
      await mark('m-page-toolbar [data-tool=controls]');
      await page.clock.runFor(560);
      assert.equal(await page.locator('m-tool-hint').textContent(), 'Site controls');
      await mark('');
      assert.equal(await page.locator('m-tool-hint').count(), 0);
      await page.locator('.tab').first().click({ button: 'right' });
      await mark('m-menu [data-icon=group-more]');
      await page.evaluate(() => document.querySelector('.tabs-section')!.dispatchEvent(new Event('scroll')));
      await page.clock.runFor(120);
      assert.equal(await page.locator('m-menu .child').count(), 1);
      await mark('');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.evaluate(() => T.rtDispatch('palette.open'));
      await mark('.palette .result:nth-of-type(2)');
      const second = page.locator('.palette .result').nth(1);
      assert.equal(await second.getAttribute('aria-selected'), 'true');
      await page.clock.runFor(560);
      assert.equal(await hint.textContent(), await second.getAttribute('data-help'));
      await page.keyboard.press('ArrowUp');
      assert.equal(await hint.count(), 0);
      assert.equal(await second.getAttribute('aria-selected'), 'false');
      await mark('');
      await page.keyboard.press('Escape');
      const update = page.locator('.release-card');
      assert.equal(await update.count(), 0);
      await page.evaluate(() => T.rtSetUi({ updateAvailable: true }));
      assert.equal(await update.locator('button:visible').count(), 0);
      await update.focus();
      assert.equal(await update.locator('button:visible:disabled').count(), 2);
      await page.evaluate(() => T.rtSetUi({ updateAvailable: false }));
      assert.equal(await update.count(), 0);
    } finally { await browser.close(); }
  });

  test('rapid edits and delayed results keep the command bar steady in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport });
      await page.clock.install({ time: 100000 });
      await page.clock.pauseAt(101000);
      await mount(page);
      await page.evaluate(() => {
        Object.assign(__rt.host, { suggest: (q: string) => __rt.notes.push(q) });
        T.rtDispatch('palette.open');
      });
      const results = () => page.evaluate(() => {
        const p = document.querySelector('.palette')!;
        const list = p.querySelector('.results')!;
        const rows = __rt.runtime.vm.palette.rows;
        return { height: p.getBoundingClientRect().height, scroll: list.scrollTop, ids: rows.map(r => r.id),
          selected: rows.find(r => r.selected)?.title, query: __rt.runtime.vm.palette.query };
      });
      const answer = (words: string[]) => page.evaluate(items => {
        const search = { query: __rt.runtime.vm.palette.query, items, engine: { id: 'google', name: 'Google' } };
        __rt.mock.state = { ...__rt.mock.state, search } as typeof __rt.mock.state;
        __rt.host.setState(__rt.mock.state);
      }, words);
      const full = (await results()).height;
      assert.equal(full, 328); // (Arc's: five rows, 12 pt under the last; measured 328.5)
      const schemes = await page.evaluate(() => {
        const root = document.querySelector('.arcadia')!;
        const bar = document.querySelector('.palette')!;
        const colors = ['dark', 'light'].map(mode => {
          root.setAttribute('m-appearance', mode);
          return getComputedStyle(bar).backgroundColor;
        });
        root.removeAttribute('m-appearance');
        return colors;
      });
      assert.notEqual(schemes[0], schemes[1]);
      await page.evaluate(() => { document.querySelector('.palette .results')!.scrollTop = 80; });
      for (const letter of 'github') {
        await page.keyboard.type(letter);
        const now = await results();
        assert.equal(now.scroll, 0);
        assert.equal(now.height, full, now.query);
        assert.ok(!now.ids.some(id => id.startsWith('suggest:')), 'no earlier searches left to click');
        await answer(['login', 'aws', 'free', 'docs'].map(s => now.query + ' ' + s));
        assert.equal((await results()).height, full);
      }
      assert.ok((await results()).ids.slice(0, 5).includes('website:github:com'));
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      assert.equal((await results()).selected, 'github login');
      await answer(['github free', 'github login', 'github docs']);
      assert.equal((await results()).selected, 'github login');
      await answer(['github docs', 'github free']);
      assert.equal((await results()).selected, 'github login', 'a late answer cannot replace a choice under the hand');
      await page.keyboard.type('z');
      const pending = await results();
      assert.equal(pending.selected, 'githubz', 'editing releases the chosen suggestion');
      await page.clock.runFor(999);
      assert.equal((await results()).height, pending.height, 'the bar keeps its room while waiting for the engine');
      await page.clock.runFor(1);
      assert.ok((await results()).height < pending.height, 'fit the contents if the engine never replies');
      await page.evaluate(() => {
        const input = document.querySelector<HTMLInputElement>('.palette input')!;
        __rt.notes.length = 0;
        input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        input.value = 'に';
        input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
        __rt.host.setState(__rt.mock.state);
        if (input.value !== 'に') throw new Error('overwrote marked text');
        input.value = '日本';
        input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
        input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      });
      assert.deepEqual(await page.evaluate(() => __rt.notes), ['日本']);
      assert.equal((await results()).query, '日本');
      await page.keyboard.press('Escape');
      await page.clock.runFor(200);
      assert.equal(await page.locator('.palette').count(), 0);
    } finally { await browser.close(); }
  });
}
