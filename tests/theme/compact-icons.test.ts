import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import { menuGlyphs, toolGlyphs } from '../../app/shared/ui/compact-glyphs.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('compact controls, menu artwork and Library motion in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1060, height: 780 }, reducedMotion: 'no-preference' });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      assert.ok((await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA))).ok);
      await page.evaluate(() => T.mountRuntime({
        width: 1060, height: 780, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen',
        platform: { browser: 'safari', os: 'mac', app: true, features: { newSplit: true } }, settings: { pageToolbar: true },
      }));
      const player = page.locator('.mini-player .mini-card').first();
      await player.waitFor();
      const skips = player.locator('[aria-label="Previous track"], [aria-label="Next track"]');
      assert.equal(await skips.count(), 2);
      assert.deepEqual(await skips.evaluateAll(buttons => buttons.map(b => b.matches(':disabled'))), [true, true],
        'a background tab without track controls reserves their space without offering a command');
      const controls = page.locator('m-page-toolbar [data-tool=controls]');
      assert.equal(await controls.locator('path').getAttribute('d'), toolGlyphs.controls.d);
      await controls.click();
      const gear = page.locator('.site-setting[data-tool=permissions] path').first();
      assert.equal(await gear.getAttribute('d'), toolGlyphs.permissions.d);
      assert.ok(await gear.evaluate(p => getComputedStyle(p).fill === getComputedStyle(p).color));
      await page.keyboard.press('Escape');
      await page.locator('.bar-button.add').click();
      const paths = await page.locator('m-menu .menu-item .menu-icon svg path').evaluateAll(list => list.map(p => p.getAttribute('d')));
      assert.deepEqual(paths, [menuGlyphs.space, menuGlyphs.folder, menuGlyphs.easel, menuGlyphs.boost, menuGlyphs.split, menuGlyphs.tab, menuGlyphs.settings].map(g => g.d));
      await page.keyboard.press('Escape');

      await page.evaluate(() => T.rtSetUi({ palette: { query: 'example.org', open: true, selected: 0 } }));
      assert.ok(await page.locator('.palette .web-glyph svg').first().isVisible());
      await page.keyboard.press('Escape');
      await page.locator('.bar-button.archive').click();
      const rail = page.locator('.lib-rail');
      await rail.waitFor();
      const icons = await rail.locator('.lib-section').evaluateAll(list => list.map(el => el.querySelectorAll('svg').length));
      assert.deepEqual(icons, [1, 1, 1, 1, 1, 1, 1], 'no hidden copies in another section');
      const board = rail.locator('[data-icon=easels]');
      await board.hover();
      assert.equal(await board.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      // Seek the actual animations created by selecting a section. Hover and
      // the initial draw of the current choice must leave every layer still.
      const sample = (phase: number) => board.evaluate(async (el, value) => {
        for (const animation of el.getAnimations({ subtree: true })) {
          animation.pause();
          animation.currentTime = Number(animation.effect!.getTiming().duration) * value;
        }
        await new Promise(requestAnimationFrame);
        const transform = (selector: string) => {
          const m = getComputedStyle(el.querySelector(selector)!).transform;
          return m === 'none' ? new DOMMatrix() : new DOMMatrix(m);
        };
        return [transform('.easels').b, transform('.sketch').a];
      }, phase);
      assert.equal(await rail.locator('.active').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      await board.click();
      const [tip, scale] = await sample(10 / 34);
      assert.ok(tip > .09 && tip < .12 && scale > .76 && scale < .8, 'first tilt and sketch compression');
      assert.ok((await sample(.5))[0] < -.05);
      assert.deepEqual(await sample(1), [0, 1]);
      const routing = rail.locator('[data-icon=routing]');
      await routing.click();
      const angle = await routing.locator('.branch').evaluate(async el => {
        const [turn] = el.getAnimations();
        turn.pause();
        turn.currentTime = Number(turn.effect!.getTiming().duration) * .36;
        await new Promise(requestAnimationFrame);
        return new DOMMatrix(getComputedStyle(el).transform).b;
      });
      assert.ok(angle < -.35);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await board.click();
      assert.deepEqual(await sample(10 / 34), [0, 1]);
      assert.equal(await rail.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
  test('icon movement starts on change and reverses from the visible pose in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const container of ['document', 'shadow'] as const) {
        const page = await browser.newPage({ viewport: { width: 1050, height: 810 }, reducedMotion: 'no-preference' });
        await page.route('**/*', route => route.abort());
        await page.setContent('<!doctype html><body style="margin:0"></body>');
        await page.addScriptTag({ content: script });
        await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
        await page.evaluate(container => T.mountRuntime({
          container, width: 1050, height: 810, closed: false, hosted: true, staysOnScreen: true,
          prepare(mock) { mock.state.folders[0].emoji = '❤️'; },
        }), container);
        const folder = page.locator('.folder').first();
        const glyph = folder.locator('.folder-icon');
        assert.equal(await glyph.evaluate(el => el.getAnimations({ subtree: true }).length), 0, 'static on mount');
        const mark = glyph.locator('.folder-mark');
        assert.match(await mark.evaluate(el => getComputedStyle(el).clipPath), /^path\(/);
        const layers = await folder.evaluate(el => {
          const rt = (window as any).__rt;
          const id = el.getAttribute('data-folder-id');
          rt.mock.state = { ...rt.mock.state, folders: rt.mock.state.folders.map((f: { id: string }) =>
            f.id === id ? { ...f, open: false, emoji: '🐟' } : f) };
          rt.host.setState(rt.mock.state);
          return el.querySelector('.folder-icon')!.getAnimations({ subtree: true })
            .map(a => ((a.effect as KeyframeEffect).target as Element).className + ' ' + (a as CSSTransition).transitionProperty);
        });
        assert.ok(layers.includes('fold-back transform') && layers.includes('fold-front transform'), container + ' folder panels ' + layers);
        assert.deepEqual(await mark.evaluate(el => [el.textContent, getComputedStyle(el).clipPath, getComputedStyle(el).fontSize]),
          ['🐟', 'none', '9px'], 'non-preset symbols still render');
        const button = page.locator('.bar-button.archive');
        await button.hover({ position: { x: 4, y: 5 } });
        const star = button.locator('.lb-star');
        const start = await star.evaluate(async el => {
          const rotation = el.getAnimations().find(a => (a as CSSTransition).transitionProperty === 'rotate')!;
          rotation.pause();
          rotation.currentTime = 120;
          await new Promise(requestAnimationFrame);
          return parseFloat(getComputedStyle(el).rotate);
        });
        assert.ok(start > 35 && start < 65, container + ' halfway through the turn ' + start);
        await page.mouse.move(401, 401);
        const end = await star.evaluate(el => {
          const rotation = el.getAnimations().find(a => (a as CSSTransition).transitionProperty === 'rotate')!;
          const [first, last] = (rotation.effect as KeyframeEffect).getKeyframes();
          return [parseFloat(String(first.rotate)), parseFloat(String(last.rotate))];
        });
        assert.ok(Math.abs(end[0] - start) < 2 && Math.abs(end[1] + 8) < 1, container + ' reverses without a jump ' + end);
        // Copied: the link goes and a checkmark draws itself. The page loading: Stop in Reload's place, and what it does.
        // An open pin put back: its row from 0.9.
        const names = (selector: string) => page.locator(selector).first().evaluate(el => el.getAnimations({ subtree: true })
          .map(a => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty));
        await page.locator('.address').hover();
        const copy = page.locator('.address-tool:has(.copy-check)');
        await copy.click();
        await page.locator('.address-tool[m-copied]').waitFor();
        assert.ok((await copy.evaluate(el => el.getAnimations({ subtree: true }).map(a => (a as CSSAnimation).animationName))).includes('copy-check'), container + ' checkmark');
        const load = (status: string) => page.evaluate(status => {
          const rt = (window as any).__rt, tabs = { ...rt.mock.state.tabs };
          for (const id in tabs) if (tabs[id].active) tabs[id] = { ...tabs[id], status };
          rt.mock.state = { ...rt.mock.state, tabs };
          rt.host.setState(rt.mock.state);
        }, status);
        const reload = page.locator('.bar-button:has(.nav-reload)');
        assert.equal(await reload.getAttribute('aria-label'), 'Reload');
        await load('loading');
        assert.deepEqual([await reload.getAttribute('aria-label'), await reload.getAttribute('data-help')], ['Stop', 'Stop']);
        assert.ok((await names('.nav-stop')).includes('scale'), container + ' one into the other');
        await reload.click();
        await load('complete');
        await reload.click();
        assert.deepEqual((await page.evaluate(() => T.rtPerformed())).slice(-2), ['nav.stop', 'nav.reload']);
        await button.locator('.archive-icon').evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished.catch(() => {}))).then(() => {}));
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await button.hover();
        assert.equal(await button.locator('.archive-icon').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
        await page.close();
      }
    } finally { await browser.close(); }
  });

  test('drifted pins: the icon is the way back (⌘: separate), Arc\'s, beside working rename and close targets in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 820 }, reducedMotion: 'reduce' });
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      for (const sidebarSide of ['left', 'right']) {
        await page.evaluate(sidebarSide => T.mountRuntime({
          width: 1100, height: 820, container: 'document', closed: false, hosted: true, staysOnScreen: true,
          settings: { sidebarSide },
          prepare(mock) {
            const tab = mock.state.tabs[1000];
            tab.pinnedBy = mock.state.pins[0].id;
            tab.url += '/story';
          },
        }), sidebarSide);
        const pin = page.locator('.pin.drifted').first();
        await pin.locator('.title').dblclick();
        assert.equal(await pin.locator('.title.m-renaming').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await pin.locator('.m-renaming').count(), 0);
        await pin.locator('.title').hover();
        const reset = pin.locator('.reset'), close = pin.locator('.close');
        // Arc's: the icon is the way back (the button under it, to the title's start), then the title, then the close.
        const targets = await pin.evaluate(el => ['.reset', '.title', '.close'].map(selector => {
          const node = el.querySelector(selector)!, box = node.getBoundingClientRect();
          return [box.left, box.right, node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))];
        }));
        assert.ok(targets.every(([x, , hit], i) => hit && (!i || targets[i - 1][1] <= x)), JSON.stringify(targets));
        assert.ok(await pin.evaluate(el => {
          const box = el.querySelector('.avatar')!.getBoundingClientRect();
          return el.querySelector('.reset')!.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }), 'the icon: the way back');
        const look = () => pin.evaluate(el => {
          const shown = (s: string) => { const n = el.querySelector(s); return !!n && getComputedStyle(n).visibility === 'visible' && getComputedStyle(n).display !== 'none'; };
          return { hint: shown('.pin-hint'), back: shown('.pin-hint .back'), apart: shown('.pin-hint .apart'), slash: shown('.pin-slash'), close: shown('.close'),
            rise: getComputedStyle(el.querySelector('.title')!).translate };
        });
        assert.deepEqual(await look(), { hint: false, back: false, apart: false, slash: true, close: true, rise: 'none' }, 'over the title: the slash, the close');
        await reset.hover();
        assert.deepEqual(await look(), { hint: true, back: true, apart: false, slash: false, close: false, rise: '0px -6px' }, 'over the icon: Back to Pinned URL under the title');
        assert.equal(await reset.getAttribute('data-help'), await pin.locator('.title').textContent(), 'its tooltip: the tab\'s title');
        await page.keyboard.down('Meta');
        assert.deepEqual(await look(), { hint: true, back: false, apart: true, slash: false, close: false, rise: '0px -6px' }, '⌘: Separate From Pinned Tab');
        await page.keyboard.up('Meta');
        assert.equal((await look()).back, true, '⌘ let go: back again');
        await reset.click({ modifiers: ['Meta'] });
        assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'separatePin').at(-1)?.[1].pinId), 'pin-1000', '⌘-click: separated');
        await reset.click();
        assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'resetPin').at(-1)?.[1].pinId), 'pin-1000');
        await pin.locator('.title').hover(); // (the close hides while the pointer is on the icon, as Arc's)
        await close.click();
        assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'closeTab').at(-1)?.[1].tabId), 1000);
      }
    } finally { await browser.close(); }
  });
}
