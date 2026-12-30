// Margin's own chrome round a hosted page, in all five built-in themes, in real engines (Playwright's WebKit and Chromium):
// the page toolbar, the site colours, and the bar over the top band of a hosted Chrome or Edge window on Windows
// (behaviors/chrome.ts): drawn inside its item's box (the page area's, or its split pane's), readable on its own ground,
// hiding what's under it and taking the pointer.

import { test } from 'node:test';
import { buildSync } from 'esbuild';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { ARCADIA_LOOKS, arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { frames } from '../support/frames.ts';

declare const T: Harness;
declare const tint: typeof import('../../extension/content/toolbar-tint.ts');

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const tintScript = buildSync({
  entryPoints: ['extension/content/toolbar-tint.ts'], bundle: true, write: false, format: 'iife', globalName: 'tint',
}).outputFiles[0].text;
const near = (a: number, b: number, e = 1) => Math.abs(a - b) <= e;
const readable = (p: { background: string, color: string } | null) => !!p && p.background !== 'rgba(0, 0, 0, 0)' && p.color !== p.background;
// WCAG contrast of sRGB colours, the text over its ground and the ground over the scheme's (what's under it).
const lum = ([r, g, b]: number[]) => { const f = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const [name, engine] of ENGINES) {
  test('the first toolbar colour arrives before the body, then in the next frame in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent('<meta name="theme-color" content="#123"><style>body{margin:0}header{height:50px}</style>');
      await page.addScriptTag({ content: tintScript });
      const reports = await page.evaluate(async () => {
        const body = document.body;
        body.remove();
        const seen: (string | null)[] = [];
        const next = async () => {
          await Promise.resolve(); // let the mutation observers schedule their frame first
          await new Promise(requestAnimationFrame);
          return seen.splice(0);
        };
        const update = tint.watchToolbarTint(() => true, async (_, color) => { seen.push(color); return true; });
        update();
        const first = seen.splice(0);
        document.querySelector('meta')!.remove();
        body.innerHTML = '<main></main>';
        document.documentElement.append(body);
        await next();
        body.firstElementChild!.innerHTML = '<header style="background:#abcdef"></header>';
        const inserted = await next();
        const header = document.querySelector('header')!;
        for (const color of ['red', 'green', '#654321']) header.style.background = color;
        const burst = await next();
        header.outerHTML = '<header style="background:#cc0033"></header>';
        const replaced = await next();
        document.querySelector('header')!.style.background = 'black';
        window.dispatchEvent(new Event('pagehide'));
        const hidden = await next();
        window.dispatchEvent(new Event('pageshow'));
        return { first, inserted, burst, replaced, hidden, restored: seen };
      });
      assert.deepEqual(reports, {
        first: ['#112233'], inserted: ['#abcdef'], burst: ['#654321'], replaced: ['#cc0033'], hidden: [], restored: ['#000000'],
      });
    } finally { await browser.close(); }
  });

  test('the address field waits for a choice between namesakes and keeps local routes private in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      await page.evaluate(() => T.mountRuntime({ container: 'document', hosted: true,
        platform: { os: 'mac', browser: 'safari', app: true }, settings: { pageToolbar: true },
        prepare(mock) {
          Object.assign(mock.state, { apps: ['first', 'second'].map(id => ({ bundleId: 'org.' + id, name: 'Notes', icon: null })) });
          Object.assign(mock.state.tabs[1000], { url: 'app://org.second', title: 'Custom title' });
        },
      }));
      await frames(page);
      const label = page.locator('m-page-toolbar .m-tool-title');
      assert.equal(await label.textContent(), 'app://notes/org.second');
      await label.click();
      const input = page.locator('[m-input=palette]');
      await input.fill('app://notes');
      await input.press('Enter');
      assert.equal(await page.evaluate(() => T.rtVmFull().selected), null);
      assert.equal(await page.evaluate(() => T.rtPerformed().includes('app.open')), false);
      await input.press('ArrowDown');
      await input.press('ArrowDown');
      await input.press('Enter');
      assert.deepEqual(await page.evaluate(() => T.rtPerformedFull().at(-1)), ['app.open', { bundleId: 'org.second', name: 'Notes' }]);
      await label.click();
      await input.fill('app://unknown');
      await input.press('Enter');
      assert.equal(await page.evaluate(() => T.rtVm().palette), true);
      await input.fill('margin://settings');
      await input.press('Enter');
      assert.deepEqual(await page.evaluate(() => T.rtSent().at(-1)), ['openLauncher', { windowId: 1, settings: true }]);
      assert.deepEqual(await page.evaluate(() => T.rtHistoryAsked()), []);
    } finally { await browser.close(); }
  });

  test('site colours follow the visible header and the page colour scheme in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ colorScheme: 'light' });
      await page.setContent('<style>body{margin:0}header{height:60px;background:#cc0033}.dark header{background:#0d1010}</style><header></header>');
      await page.addScriptTag({ content: tintScript });
      const read = () => page.evaluate(() => tint.toolbarTint(document, window));
      assert.equal(await read(), '#cc0033');
      await page.evaluate(() => {
        const update = tint.watchToolbarTint(() => true, async (_, color) => {
          document.body.dataset.report = String(color);
          return true;
        });
        update();
        document.documentElement.className = 'dark';
      });
      const reported = (color: string) => page.waitForFunction(value => document.body.dataset.report === value, color, { timeout: 2500 });
      await reported('#0d1010');
      await page.evaluate(() => { document.querySelector('header')!.style.background = '#116980'; });
      await reported('#116980');
      // (The corner as it's drawn before the colour a site names, as Arc: a dark header under a light theme-color is dark.)
      await page.evaluate(() => { document.head.insertAdjacentHTML('beforeend', '<meta name="theme-color" content="#ffffff">'); });
      assert.equal(await read(), '#116980');
      await page.evaluate(() => {
        document.querySelector('meta')!.remove();
        document.querySelector('header')!.style.background = 'none';
      });
      await reported('null');
      await page.evaluate(() => document.head.insertAdjacentHTML('beforeend',
        '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#123"><meta name="theme-color" content="rgb(247, 247, 247)">'));
      await reported('#f7f7f7');
      await page.emulateMedia({ colorScheme: 'dark' });
      await reported('#112233');
      await page.evaluate(() => document.querySelector('meta')!.setAttribute('content', '#00AA66'));
      await reported('#00aa66');
      await page.evaluate(() => {
        document.querySelectorAll('meta').forEach(el => el.remove());
        document.querySelector('header')!.style.background = 'linear-gradient(red, blue)';
      });
      await reported('null');
      await page.evaluate(() => document.querySelector('header')!.remove());
      assert.equal(await read(), null, 'transparent default leaves appearance to Margin');
      await page.evaluate(() => { document.body.style.background = 'white'; });
      assert.equal(await read(), '#ffffff', 'explicit white is a real page colour');
    } finally { await browser.close(); }
  });
  test('the compact toolbar follows only its current page, then the Space in Developer Mode in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ colorScheme: 'light', viewport: { width: 1280, height: 800 } });
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      const url = 'https://www.example.org/test?q=1#top';
      await page.evaluate(url => T.mountRuntime({ container: 'document', hosted: true,
        platform: { os: 'mac', browser: 'safari', app: true },
        settings: { pageToolbar: true, sidebarSide: 'right', toolbarPins: [JSON.stringify({ id: 'com.test', name: 'Reader', profile: '' })] },
        prepare(mock) { mock.state.tabs[1000].url = url; mock.state.spaces[0].color = '#116980'; },
      }), url);
      await frames(page);
      const bar = page.locator('m-page-toolbar');
      const background = () => bar.evaluate(el => getComputedStyle(el).backgroundColor);
      const say = (color: string | null) => page.evaluate(({ url, color }) => T.rtToolbarTint(1000, url, color), { url, color });
      // (Each page has said it has none: till then the bar is as dark as Safari's empty page on a dark Mac.)
      await say(null);
      await page.evaluate(() => { const { url } = T.rtState().tabs[1001]; T.rtToolbarTint(1001, url, null); });
      const light = await background();
      await page.emulateMedia({ colorScheme: 'dark' });
      await frames(page);
      const dark = await background();
      assert.notEqual(light, dark);
      assert.equal(await bar.locator('.m-tool-url').textContent(), 'example.org');
      assert.ok(await bar.evaluate(el => {
        const a = el.getBoundingClientRect(), c = el.querySelector('.m-tool-url')!.getBoundingClientRect();
        return a.height === 32 && Math.abs(c.left + c.right - a.left - a.right) < 2;
      }));
      await say('#cc0033');
      assert.equal(await background(), 'rgb(204, 0, 51)');
      await bar.locator('[data-tool=controls]').click();
      await say('#f7f7f7');
      assert.equal(await background(), 'rgb(247, 247, 247)');
      assert.equal(await page.locator('m-site-panel').count(), 1, 'a colour update leaves controls open');
      const panel = page.locator('m-site-panel');
      assert.equal(await panel.locator('.site-host').textContent(), 'HTTPS');
      const origin = panel.locator('.site-origin');
      assert.equal(await origin.isVisible(), false);
      await panel.getByRole('button', { name: 'More site actions' }).click();
      assert.equal(await origin.isVisible(), true);
      assert.equal(await origin.textContent(), 'https://www.example.org');
      await page.keyboard.press('Escape');
      await page.evaluate(() => T.rtApply('activate', 1001));
      await frames(page);
      assert.equal(await background(), dark);
      await say('#cc0033');
      assert.equal(await background(), dark, 'late report from a hidden tab');
      await page.evaluate(() => T.rtApply('activate', 1000));
      await frames(page);
      assert.equal(await background(), 'rgb(204, 0, 51)');
      await page.evaluate(() => T.rtSettings({ developerSites: ['www.example.org'] }));
      await frames(page);
      assert.equal(await bar.locator('.m-tool-url').textContent(), url);
      assert.equal(await background(), 'rgb(17, 105, 128)');
      assert.match(await bar.evaluate(el => getComputedStyle(el).backgroundImage), /repeating-linear-gradient/);
      await say('#ffffff');
      assert.equal(await background(), 'rgb(17, 105, 128)');
      await page.evaluate(() => T.rtChange('setBackground', 'personal', { colors: ['#ffddee', '#334477'], intensity: 0.7, appearance: 'light' }));
      await frames(page);
      assert.ok(await bar.evaluate(el => {
        const expected = document.createElement('div');
        expected.style.background = 'var(--m-bg)';
        el.append(expected);
        const same = getComputedStyle(el).backgroundColor === getComputedStyle(expected).backgroundColor;
        expected.remove();
        return same;
      }), 'custom Space background');
      await say(null);
      await page.evaluate(() => T.rtSettings({ developerSites: [] }));
      await frames(page);
      assert.equal(await background(), light, 'forced light appearance overrides dark system');
    } finally { await browser.close(); }
  });
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: Margin's bar over a hosted window's own top band in ${name}`, { skip: absent(engine) }, async () => {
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
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        const tabs = (await ev(() => T.rtTodayIds(3))) as number[];
        const item = String(tabs[0]);

        // One item shown: the bar over its band, its height, at the page area's top.
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: 52 } });
        await frames(page);
        let c = await ev(() => T.rtChromeCovers());
        assert.equal(c.length, 1, 'one bar');
        assert.equal(c[0].inPane, false, 'one item shown: the page area\'s box');
        // (The band is the box's top 52 pt, its border box's: a theme's frame over its edge, the bar inside it.)
        const band = (part: { top: number, height: number, left: number, width: number } | null, h: number) => !!part && part.top >= c[0].box.top - 0.5 && part.top <= c[0].box.top + 4 && near(part.top + part.height, c[0].box.top + h) && part.width >= c[0].box.width - 8;
        assert.ok(c[0].bar?.visible && c[0].bar.inside && band(c[0].bar, 52), `the bar over the band: ${JSON.stringify(c[0])}`);
        assert.ok(readable(c[0].bar), `readable on its own ground: ${c[0].bar?.color} on ${c[0].bar?.background}`);
        assert.equal(c[0].bar?.pointer, 'auto', 'it takes the pointer: the band under it never does');
        const hits = await ev(() => T.rtPageHits());
        assert.ok(hits.some(([x, y, w, h]) => near(x, c[0].bar!.left) && near(y, c[0].bar!.top) && near(w, c[0].bar!.width) && near(h, c[0].bar!.height)), `its band Margin's to press: ${JSON.stringify(hits)}`);
        assert.ok((c[0].title ?? '') !== '', 'the item\'s title on it');

        // A split: inside its own pane only.
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        const p = await ev(() => T.rtPanes());
        assert.equal(p.panes.length, 2, 'two panes');
        const one = String(tabs[1]);
        await ev((m) => T.rtHostChrome(m), { [one]: { bar: 52 } });
        await frames(page);
        c = await ev(() => T.rtChromeCovers());
        assert.ok(c.length === 1 && c[0].inPane && c[0].item === one, 'in its pane');
        assert.ok(near(c[0].box.left, p.panes[1].left) && near(c[0].box.width, p.panes[1].width), `its pane's box: ${JSON.stringify(c[0].box)} ${JSON.stringify(p.panes[1])}`);
        assert.ok(c[0].bar?.inside, 'nothing of it outside its pane');

        // The theme's own look, light and dark: styled by its CSS, nearly opaque (a see-through bar would show the band under
        // it), its words readable on it.
        assert.ok(themeForPage(dir).css.includes('m-chrome-bar'), `${id} styles m-chrome-bar`);
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await frames(page);
          const { bar } = await ev(() => T.rtChromeColors());
          assert.ok(bar && bar.bg[3] >= 0.85, `${scheme}: the bar hides the band under it (alpha ${bar?.bg[3]})`);
          const ground = over(bar.bg, scheme === 'light' ? [255, 255, 255] : [30, 30, 30]);
          const seen = contrast(over(bar.fg, ground), ground);
          assert.ok(seen >= 4.5, `${scheme}: its words readable (${seen.toFixed(2)}: ${JSON.stringify(bar)})`);
        }
        await page.emulateMedia({ colorScheme: 'light' });

        // None said: none drawn.
        await ev((m) => T.rtHostChrome(m), {});
        await frames(page);
        assert.equal((await ev(() => T.rtChromeCovers())).length, 0, 'gone');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}

for (const [name, engine] of ENGINES) {
  test(`page toolbar in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of themesInScope(THEMES)) await t.test(id, async () => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        page.setDefaultTimeout(2500);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><body style="margin:0"></body>');
        await page.addScriptTag({ content: script });
        await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(dir), id] as const);
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, hosted: true, container: 'document',
          platform: { browser: 'safari', os: 'mac', app: true, features: { pip: true } }, replies: { pageTool: [{ id: 'org.test.extension', name: 'Reader' }] },
          settings: { sidebarSide: 'left', sidebarPinnedOpen: true },
          prepare(mock) {
            mock.state.tabs[1000].url = 'http://localhost:3000/path?q=1#here';
            mock.state.tabs[1001].url = 'https://www.docs.example.org:8443/www.path?q=www.test#here';
            Object.assign(mock.state.tabs[1002], { url: 'app://com.example.Notes', title: 'Notes' });
            Object.assign(mock.state, { apps: [
              { bundleId: 'com.example.Notes', name: 'Notes', icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==' },
              { bundleId: 'org.first', name: 'Mail', icon: null },
              { bundleId: 'org.second', name: 'Mail', icon: null },
            ] });
          },
        }));
        await frames(page);
        const bar = page.locator('m-page-toolbar');
        const panel = page.locator('m-site-panel');
        const toggle = page.locator('.keep-open, .side-toggle, .sidebar-toggle');
        const left = await toggle.boundingBox();
        // (Ubuntu's window stands 10 px under its panel, or right at it where it fills the screen, this button in the header over its page. With the toolbar on that
        // header goes, the page's upper corner round then, and the button goes up into the panel, beside the window's.)
        // (Omarchy's page is a tile: its border of 2 px over it, and 10 px round that where there's no strip.)
        // (Airbnb's is a card with all four corners round, 12 px under its header; with no header, 8 px in as Arcadia's.)
        const ubuntu = String(id) === 'ubuntu', tiled = String(id) === 'omarchy', gap = ubuntu ? await page.evaluate(() => (document.querySelector('.card-edge')!.getBoundingClientRect().right < innerWidth ? 10 : 0)) : tiled ? 2 : String(id) === 'airbnb' ? 12 : 0;
        const besideThree = async (at: NonNullable<typeof left>) => { const three = (await page.locator('.margin-sidebar .window-controls').boundingBox())!; return { ...at, x: three.x - at.width }; };
        // (Macintosh's page is a window by itself: its zoom box, at its title's right end, puts the sidebar away.)
        assert.ok(left && (String(id) === 'macintosh' ? left.x > 1200 : left.x < (ubuntu ? 360 : 320)));
        const checkToggle = async (expected: NonNullable<typeof left>) => {
          assert.equal(await bar.locator('[data-tool=sidebar]').count(), 0, 'the toolbar never duplicates the sidebar toggle');
          const now = (await toggle.boundingBox())!;
          // (A look with a bar across the window, or a strip on the page's box, has none under the page toolbar: its toggle in the same corner of what's left.
          // A strip's row of tools goes with it, its title bar stays: in that, beside the window's buttons where they're at that end.)
          // (Or, at its far end, a Mac's lozenge: all of it takes the press.)
          // (NeXTSTEP's is in its sidebar's own title bar, which stays as it is.)
          if (ARCADIA_LOOKS[id]?.lozenge) {
            const end = await page.evaluate(() => document.querySelector('m-page')!.getBoundingClientRect().right); // (its window's: beside the sidebar's, where that's on the right)
            assert.ok(now.x + now.width > end - 20 && now.x + now.width <= end + 1 && now.y >= 0 && now.y + now.height <= 30, `the title bar's far end: ${JSON.stringify(now)}`);
            assert.ok(now.width >= 28 && now.height >= 24, `${now.width} by ${now.height} to press`);
            const taken = await page.evaluate((b) => [[b.x + 1, b.y + 1], [b.x + b.width - 1, b.y + 1], [b.x + 1, b.y + b.height - 1], [b.x + b.width - 1, b.y + b.height - 1]].map(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.keep-open')), now);
            assert.deepEqual(taken, [true, true, true, true], 'its every corner');
          } else if (String(id) !== 'nextstep' && (ARCADIA_LOOKS[id]?.bar || ARCADIA_LOOKS[id]?.lid || ARCADIA_LOOKS[id]?.strip)) assert.ok(Math.abs(now.x + now.width / 2 - expected.x - expected.width / 2) <= (ARCADIA_LOOKS[id]?.strip ? 100 : 10) && now.y < 48 && now.y <= expected.y + 5, `the same corner: ${JSON.stringify([expected, now])}`);
          else assert.deepEqual(now, expected, 'the same corner and hit target');
          assert.equal(await page.locator('.margin-sidebar .top .nav:visible, .sidebar .toolbar .nav:visible').count(), 0);
        };
        const layout = () => page.evaluate(() => T.rtLayouts().at(-1)!);
        const before = await layout();
        // (A look with a bar across the window has none with the toolbar on or the sidebar hidden: its page from Arcadia's top.)
        // (One with a strip on the page's box: its page under what's left of that.)
        // (GNOME's page goes to the window's edges. Linear's strip is where you are, which the toolbar says: none of it is left.)
        const plainTop = async () => (String(id) === 'adwaita' ? 0 : ARCADIA_LOOKS[id]?.bar || ARCADIA_LOOKS[id]?.strip || String(id) === 'linear' ? 8 : ARCADIA_LOOKS[id]?.lid ? await page.evaluate(() => document.querySelector('.margin-sidebar > .lid')!.getBoundingClientRect().bottom) : before.top);
        // (A strip stays over it, as tall as it is then.)
        // (Macintosh's window under it keeps its title too, MS-DOS's frame its first line.)
        const underStrip = () => page.evaluate(() => (document.querySelector(':is(.macintosh, .dos) .lid') ?? document.querySelector('.look-strip .strip'))?.getBoundingClientRect().bottom);
        const corners = await page.evaluate(() => T.rtRadii()!);
        // (The page's bottom corners with the toolbar on: a look with a bar has them as with none.)
        const below = () => (ARCADIA_LOOKS[id]?.bar ? Array(2).fill(Math.max(...corners)) : corners.slice(2));
        const outer = () => page.locator('m-page').evaluate(el => getComputedStyle(el).borderRadius);
        const frameCorners = await outer();
        assert.equal(await bar.count(), 0, 'localhost has to be opted in too');
        assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'pageTool').length), 0);
        const click = (label: string) => panel.getByRole('button', { name: label, exact: true }).click();
        await page.locator('m-site-tools [data-tool=controls]').click();
        const dev = panel.getByRole('button', { name: 'Developer Mode', exact: true });
        if (arcadiaBuilt(id)) {
          assert.equal(await dev.getAttribute('aria-pressed'), 'false');
          assert.equal(await panel.locator('.site-actions button').count(), 4);
          assert.equal(await panel.locator('footer span').textContent(), 'HTTP · localhost:3000');
          assert.equal(await panel.locator('button:disabled').count(), 0, 'nothing drawn that does nothing');
          const pip = panel.getByRole('button', { name: 'Auto Picture in Picture', exact: true });
          assert.equal(await pip.locator('small').innerText(), 'On for all sites', 'as it is with nothing chosen');
          assert.equal(await pip.getAttribute('aria-pressed'), 'true');
          // (One way to each thing: the site's settings, the extensions.)
          assert.deepEqual(await panel.locator('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')).filter((l) => /setting|permission|extension/i.test(l!))),
            ['Manage Extensions', 'Site Settings in Safari']);
          const camera = panel.locator('[data-tool=camera]');
          const hint = page.locator('m-tool-hint');
          await camera.hover();
          await hint.waitFor();
          assert.equal(await hint.textContent(), 'Copy screenshot');
          assert.equal(await hint.getAttribute('aria-hidden'), 'true');
          assert.equal(await camera.getAttribute('title'), null);
          await dev.hover();
          assert.equal(await hint.count(), 0);
          const more = panel.getByRole('button', { name: 'More site actions' });
          const copy = panel.locator('[data-tool=copy]');
          assert.equal(await copy.isVisible(), false);
          await more.click();
          assert.equal(await more.getAttribute('aria-expanded'), 'true');
          assert.equal(await copy.isVisible(), true);
          await more.click();
          assert.equal(await copy.isVisible(), false);
          assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'pageTool').length), 0);
          assert.equal(await dev.locator('small').innerText(), 'Off');
          // (Or a switch in the badge's place, as GNOME's rows have one: then the icon has no ground, and never dims.)
          const plainIcon = await dev.locator('svg').evaluate(el => { const s = getComputedStyle(el); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.opacity === '1'; });
          if (!plainIcon) assert.equal(await dev.evaluate(el => getComputedStyle(el, '::after').content), 'none',
            'the label and badge show state without a second switch');
        }
        const patch = () => page.evaluate(() => T.rtSent().filter(([k]) => k === 'updateSettings').at(-1)?.[1].patch);
        if (arcadiaBuilt(id)) for (const [now, want, said] of [[true, false, 'Off for all sites'], [false, true, 'On for all sites']] as const) {
          await click('Auto Picture in Picture');
          assert.deepEqual(await patch(), { autoPip: want }, `off and on again: from ${now}`);
          await page.evaluate((p) => T.rtSettings(p), await patch());
          assert.ok(await panel.isVisible(), 'the panel stays open for the next press');
          assert.equal(await panel.locator('[data-tool=pip] small').innerText(), said);
        }
        await click('Developer Mode');
        assert.deepEqual(await patch(), { developerSites: ['localhost'] });
        await page.evaluate(() => T.rtSettings({ developerSites: ['localhost'] }));
        await frames(page);
        assert.ok(await panel.isVisible(), 'changing Developer Mode leaves the controls open');
        await page.keyboard.press('Escape');
        assert.equal(await panel.count(), 0);
        await checkToggle(ubuntu ? await besideThree(left) : left);
        assert.equal(await bar.locator('.m-tool-url').textContent(), 'http://localhost:3000/path?q=1#here');
        assert.equal((await layout()).top, (await underStrip() ?? await plainTop()) + gap + 40);
        assert.deepEqual(await page.evaluate(() => T.rtRadii()), [0, 0, ...below()], 'straight join below Developer Mode');
        // (Its bar gone, the page of a look that rounds only the corners under it has all four round.)
        // (Linear's is that too, its header gone with its own round corners.)
        if (String(id) === 'linear') assert.deepEqual([frameCorners, await outer()], ['0px 0px 10px 10px', '10px'], 'under its header, then all of the panel');
        else if (!ARCADIA_LOOKS[id]?.bar && !ubuntu) assert.equal(await outer(), frameCorners, 'the outer frame keeps the theme corners');
        assert.equal((await layout()).left, before.left);
        if (arcadiaBuilt(id)) {
          assert.equal(await bar.locator('button:disabled').count(), 0, 'nothing in it that does nothing');
          await page.setViewportSize({ width: 640, height: 800 });
          await frames(page);
          assert.ok(await bar.evaluate(el => el.scrollWidth <= el.clientWidth));
          assert.ok(await bar.locator('.m-tool-url').isVisible());
          await bar.locator('[data-tool=controls]').click();
          assert.ok(await panel.locator('[data-tool=inspector]').isVisible());
          assert.ok(await panel.locator('[data-tool=console]').isVisible());
          assert.ok(await panel.locator('[data-tool=camera]').isVisible());
          await page.keyboard.press('Escape');
          await page.setViewportSize({ width: 1280, height: 800 });
          await frames(page);
        }
        await bar.getByRole('button', { name: 'Web Inspector' }).click();
        const last = () => page.evaluate(() => T.rtSent().filter(([k]) => k === 'pageTool').at(-1)?.[1]);
        assert.equal((await last()).action, 'inspector');
        await bar.locator('[data-tool=camera]').click();
        assert.equal((await last()).action, 'screenshot');
        await bar.locator('[data-tool=extensions]').click();
        await click('Reader');
        assert.equal(await panel.count(), 0, 'the menu gives way to the native extension');
        assert.equal((await last()).action, 'extension');
        assert.equal((await last()).id, 'org.test.extension');
        await bar.locator('[data-tool=extensions]').click();
        await click('Safari Settings…');
        assert.equal(await panel.count(), 0, 'Settings opens with the menu dismissed');
        assert.equal((await last()).action, 'settings');
        await bar.locator('[data-tool=extensions]').click();
        await click('Pin Reader');
        const saved = await patch();
        assert.equal(JSON.parse(saved.toolbarPins[0]).name, 'Reader');
        await page.evaluate((p) => T.rtSettings(p), saved);
        await bar.getByRole('button', { name: 'Reader', exact: true }).click();
        assert.equal((await last()).id, 'org.test.extension');
        await bar.locator('[data-tool=controls]').click();
        await page.keyboard.press('Escape');
        assert.equal(await panel.count(), 0);
        await bar.locator('[data-tool=controls]').click();
        if (arcadiaBuilt(id)) {
          assert.equal(await dev.getAttribute('aria-pressed'), 'true');
          assert.equal(await dev.locator('small').innerText(), 'On');
          assert.equal(await dev.locator('svg').evaluate(el => getComputedStyle(el).opacity), '1');
          assert.equal(await panel.locator('.site-pin').getAttribute('aria-label'), 'Reader');
          const unpin = panel.getByRole('button', { name: 'Unpin Reader' });
          assert.equal(await unpin.getAttribute('aria-pressed'), 'true');
          assert.equal(await unpin.isVisible(), true);
          assert.equal(await panel.locator('[data-tool=camera],[data-tool=inspector],[data-tool=extensions]').count(), 0);
        }
        await click('Developer Mode');
        assert.deepEqual(await patch(), { developerSites: [] }, 'turn off for this host only');
        await page.evaluate(() => T.rtApply('activate', 1001));
        await frames(page);
        assert.equal(await bar.count(), 0, 'leaving the enabled site restores the sidebar');
        assert.equal((await layout()).top, before.top);
        assert.deepEqual(await page.evaluate(() => T.rtRadii()), corners, 'leaving the site restores the corners');
        await page.evaluate(() => T.rtSettings({ sidebarSide: 'right' }));
        await frames(page);
        const right = await toggle.boundingBox();
        // (One on the page's box has it at that box's end, beside the sidebar; Mondrian's window buttons, three planes, and One UI's, a capsule of three, stand between.)
        assert.ok(right && right.x > (String(id) === 'one-ui' ? 840 : ubuntu || String(id) === 'blocks' ? 880 : ARCADIA_LOOKS[id]?.lid ? 900 : 960));
        await page.evaluate(() => T.rtSettings({ pageToolbar: true }));
        await frames(page);
        assert.equal(await bar.locator('[data-tool=inspector]').count(), 0);
        const full = 'https://www.docs.example.org:8443/www.path?q=www.test#here';
        const address = bar.locator('.m-tool-url');
        assert.equal(await address.textContent(), arcadiaBuilt(id) ? 'docs.example.org:8443' : 'https://docs.example.org:8443/www.path?q=www.test#here');
        assert.equal(await address.getAttribute('data-help'), full);
        assert.equal(await address.getAttribute('title'), null, 'one tooltip source on the app toolbar');
        await address.hover();
        const urlHint = page.locator('m-tool-hint');
        assert.equal(await urlHint.textContent(), 'docs.example.org:8443/www.path?q=www.test#here', 'a compact hint with the port, path, query and fragment');
        assert.equal(await urlHint.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
        await page.keyboard.press('Escape');
        assert.equal(await urlHint.count(), 0);
        await bar.locator('[data-tool=copy]').click();
        assert.deepEqual(await page.evaluate(() => T.rtPerformedFull().at(-1)), ['copyUrl', { url: full }]);
        // (Windows 95's title bar has the window's own buttons in that corner: its toggle right beside them.)
        await checkToggle(ubuntu || String(id) === 'gray' ? await besideThree(right) : right);
        assert.deepEqual(await bar.locator('[data-tool=back], [data-tool=forward], [data-tool=reload]').evaluateAll(
          els => els.map(el => el.getAttribute('data-tool'))), ['back', 'forward', 'reload']);
        await toggle.click();
        assert.deepEqual(await patch(), { sidebarPinnedOpen: false });
        await bar.locator('[data-tool=controls]').click();
        await click('Site Boosts');
        await page.locator('[data-boosts]').waitFor({ state: 'attached' });
        await page.keyboard.press('Escape');
        await page.locator('[data-boosts]').waitFor({ state: 'detached' });
        await bar.locator('[data-tool=controls]').click();
        await click('Site Settings in Safari');
        assert.equal((await last()).action, 'permissions');
        // An app has the same page inset without any of the last site's commands.
        const checkLocal = async (title: string, content?: string) => {
          await frames(page);
          assert.equal(await bar.count(), 1);
          assert.equal(await bar.locator('.m-tool-title').textContent(), title);
          assert.equal(await bar.locator('svg,img').count(), 1, title + ' has just the link icon');
          assert.ok(await bar.locator('[data-tool=copy] svg').isVisible());
          // (Found and measured in one go: the bar is a new one once the hidden sidebar comes back, at any moment here.)
          const seam = await page.evaluate(() => {
            const el = document.querySelector('m-page-toolbar')!;
            const rect = el.getBoundingClientRect();
            const b = el.querySelector('.m-tool-title')!.getBoundingClientRect();
            return { bottom: rect.bottom, centerOffset: (b.left + b.right - rect.left - rect.right) / 2,
              hit: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('m-page-toolbar') === el };
          });
          assert.ok(seam.hit, title + ' toolbar takes clicks');
          // (BeOS's is a field to type in, its words from its start, the buttons after it.)
          if (arcadiaBuilt(id) && String(id) !== 'beos') assert.ok(near(seam.centerOffset, 0), `the address stays in the middle of the bar: ${seam.centerOffset} off`);
          // (A strip or a title bar goes with the sidebar, which the click above hides till that goes unanswered: the inset is the app's own then.)
          // (GNOME's page goes to the window's edges beside the sidebar, and stands 8 px in with it away.)
          const top = String(id) === 'adwaita' || ARCADIA_LOOKS[id]?.strip || ARCADIA_LOOKS[id]?.lid ? (await layout()).top : topOfPage;
          assert.ok(near(seam.bottom, top), `stable hosted inset: ${seam.bottom} ${top}`);
          if (content) {
            const from = await page.locator(content).evaluate(el => el.getBoundingClientRect().top);
            assert.ok(near(from, seam.bottom), title + ' ' + content + ' starts at ' + from + ', toolbar ends at ' + seam.bottom);
          }
        };
        const topOfPage = (await layout()).top;
        await page.evaluate(() => T.rtApply('activate', 1002));
        await checkLocal('app://notes');
        await bar.evaluate(el => { (el as HTMLElement).style.width = '410px'; });
        await checkLocal('app://notes');
        await bar.evaluate(el => { (el as HTMLElement).style.removeProperty('width'); });
        assert.equal((await layout()).top, topOfPage);
        await bar.locator('[data-tool=copy]').click();
        assert.deepEqual(await page.evaluate(() => T.rtPerformedFull().at(-1)), ['copyUrl', { url: 'app://notes' }]);
        await bar.locator('.m-tool-title').click();
        assert.equal(await page.evaluate(() => T.rtVm().palette), true);
        assert.equal(await page.evaluate(() => T.rtVmFull().query), 'app://notes');
        assert.equal(await page.evaluate(() => {
          const f = document.activeElement as HTMLInputElement;
          return f.value.slice(f.selectionStart!, f.selectionEnd!);
        }), 'app://notes');
        await page.keyboard.press('Enter');
        assert.deepEqual(await page.evaluate(() => T.rtPerformedFull().at(-1)), ['app.open', { bundleId: 'com.example.Notes', name: 'Notes' }]);
        await bar.locator('.m-tool-title').click();
        await page.locator('[m-input=palette]').fill('app://mail');
        await frames(page);
        for (const id of ['org.first', 'org.second']) {
          const detail = page.getByText('app://mail/' + id);
          assert.ok(await detail.isVisible(), 'duplicate app addresses are visible');
        }
        await page.keyboard.press('Escape');
        for (const state of ['loading', 'minimized', 'outside', 'elsewhere'] as const) {
          await page.evaluate(state => T.rtPageState(state, 'Notes', 'com.example.Notes', null, true), state);
          await checkLocal('app://notes', 'm-page-loader');
        }
        await page.evaluate(() => T.rtPageState('empty'));
        await checkLocal('New Tab', 'm-launcher');
        await bar.locator('.m-tool-title').click();
        await page.locator('[m-input=palette]').fill('margin://settings');
        await page.keyboard.press('Enter');
        // (The list's place, saved a moment after it moved, may come after it.)
        assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([type]) => type !== 'setSidebarScroll').at(-1)), ['openLauncher', { windowId: 1, settings: true }]);
        await page.evaluate(() => T.rtSetUi({ settingsPage: true }));
        await checkLocal('Settings', '.settings-page');
        await page.evaluate(() => T.rtSettings({ pageToolbar: false }));
        await frames(page);
        assert.equal(await bar.count(), 0);
        // (The sidebar, hidden by the click above, comes back once that change goes unanswered: a look's bar with it.)
        const [settingsTop, sidebarIn] = await page.locator('.settings-page').evaluate(el =>
          [el.getBoundingClientRect().top, !!(el.getRootNode() as ShadowRoot | Document).querySelector('[data-sidebar=open]')] as const);
        // (What of each look's frame stays round the page then; a page that fills the window: only the window's own gap.)
        const stays = ({ dos: 20, blocks: 6, duolingo: 10, airbnb: 8 } as Record<string, number>)[id], fills = ubuntu || ['plasma', 'crowd', 'carbon', 'vercel'].includes(String(id));
        const top0 = sidebarIn || !(ARCADIA_LOOKS[id]?.bar || ARCADIA_LOOKS[id]?.lid || ARCADIA_LOOKS[id]?.strip) ? before.top : tiled ? 12 : stays ?? (fills ? gap : gap || 8);
        assert.ok(near(settingsTop, top0), `Settings from the page's top: ${settingsTop} vs ${top0}`);
        await page.evaluate(() => {
          T.rtSettings({ pageToolbar: true });
          T.rtSetUi({ settingsPage: false });
          T.rtPageState('shown');
          T.rtApply('activate', 1001);
        });
        await frames(page);
        assert.equal(await bar.locator('[data-tool=controls]').count(), 1);
        await page.evaluate(() => T.rtSplit(T.rtTodayIds(2) as number[]));
        await frames(page);
        const split = await page.evaluate(() => T.rtSplitTree());
        assert.equal(split.panes.length, 2);
        // (The sidebar's on the right by now: one with only its window's own corners round has the other one.)
        assert.deepEqual(await page.evaluate(() => T.rtRadii()), [0, 0, ...below().reverse()], 'straight join above both panes');
        const top = (await layout()).top;
        assert.ok(split.panes.every((p) => p.top >= top - 1), 'split panes start below the toolbar');
        await page.evaluate(() => {
          T.rtSettings({ sidebarPinnedOpen: false });
          T.rtSetUi({ sidebarDocked: false, sidebar: 'peek' });
        });
        await frames(page);
        assert.equal(await bar.locator('[data-tool=sidebar]').count(), 0);
        await toggle.click();
        assert.deepEqual(await patch(), { sidebarPinnedOpen: true }, 'the floating sidebar can be pinned again');
        await page.evaluate(() => T.rtPageState('empty'));
        assert.equal(await bar.count(), 1);
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });
}
