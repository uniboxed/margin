// Margin's covers over Safari's own chrome (behaviors/chrome.ts, margin-core host/chrome.rs; Tirth, 2026-11-29: Safari's
// toolbar never shows, its own dialogs and find bar in Margin's theme; 2026-11-30: a sheet over Margin's opaque backdrop
// with one hole at it, never a bar) in all five built-in themes, in real engines
// (Playwright's WebKit and Chromium): each drawn inside its item's box (the page area's, or its split pane's), readable
// on its own ground, taking the pointer (Safari's own under it never does), its words Safari's as said, and a click on a
// button or a field the right action on Safari's own control.

import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness } from './harness.ts';
import { frames } from '../support/frames.ts';

declare const T: Harness;
declare const tint: typeof import('../../extension/content/toolbar-tint.ts');

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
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
      const light = await background();
      await page.emulateMedia({ colorScheme: 'dark' });
      await frames(page);
      const dark = await background();
      assert.notEqual(light, dark);
      assert.equal(await bar.locator('.m-tool-url').textContent(), 'example.org');
      assert.ok(await bar.evaluate(el => {
        const a = el.getBoundingClientRect(), b = el.querySelector('[data-tool=copy]')!.getBoundingClientRect();
        const c = el.querySelector('.m-tool-url')!.getBoundingClientRect();
        return a.height === 32 && Math.abs(b.left + c.right - a.left - a.right) < 2;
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
    test(`${id}: Margin's covers over Safari's chrome in ${name}`, { skip: absent(engine) }, async () => {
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
        const sent = async (type = 'chromeAction') => (await ev(() => T.rtSent())).filter(([t]) => t === type).map(([, p]) => p);

        // The toolbar a sheet holds down: Margin's bar over its band, its height, at the page area's top.
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: 52, dialog: null, find: null } });
        await frames(page);
        let c = await ev(() => T.rtChromeCovers());
        assert.equal(c.length, 1, 'one cover');
        assert.equal(c[0].inPane, false, 'one item shown: the page area\'s box');
        // (Safari's band is the box's top 52 pt, its border box's: a theme's frame over its edge, the bar inside it.)
        const band = (part: { top: number, height: number, left: number, width: number } | null, h: number) => !!part && part.top >= c[0].box.top - 0.5 && part.top <= c[0].box.top + 4 && near(part.top + part.height, c[0].box.top + h) && part.width >= c[0].box.width - 8;
        assert.ok(c[0].bar?.visible && c[0].bar.inside && band(c[0].bar, 52), `the bar over the toolbar's band: ${JSON.stringify(c[0])}`);
        assert.ok(readable(c[0].bar), `readable on its own ground: ${c[0].bar?.color} on ${c[0].bar?.background}`);
        assert.equal(c[0].bar?.pointer, 'auto', 'it takes the pointer: Safari\'s toolbar under it never does');
        const hits = await ev(() => T.rtPageHits());
        assert.ok(hits.some(([x, y, w, h]) => near(x, c[0].bar!.left) && near(y, c[0].bar!.top) && near(w, c[0].bar!.width) && near(h, c[0].bar!.height)), `its band Margin's to press: ${JSON.stringify(hits)}`);
        assert.ok((c[0].title ?? '') !== '', 'the item\'s title on it');

        // The find banner: Margin's find bar over it, Safari's field as typed and its count; its buttons and field act.
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: null, find: { value: 'margin', matches: '3 matches', height: 43 } } });
        await frames(page);
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c[0].bar, null, 'the bar gone with its sheet');
        assert.ok(c[0].find?.visible && c[0].find.inside && band(c[0].find, 43), `the find bar over the banner: ${JSON.stringify(c[0].find)}`);
        assert.ok(readable(c[0].find), `readable: ${c[0].find?.color} on ${c[0].find?.background}`);
        assert.equal(c[0].field?.text, 'margin', 'Safari\'s field as typed');
        assert.equal(c[0].matches, '3 matches', 'Safari\'s count');
        await ev(() => T.rtSentClear());
        for (const which of ['next', 'previous', 'done']) {
          const b = c[0].buttons.find((x) => x.find === which)!;
          assert.equal(b.role, 'button');
          await page.mouse.click(b.x, b.y);
        }
        await page.mouse.click(c[0].field!.left + 10, c[0].field!.top + c[0].field!.height / 2);
        await frames(page);
        assert.deepEqual(await sent(), [{ item, action: 'findNext' }, { item, action: 'findPrevious' }, { item, action: 'findDone' }, { item, action: 'focusFind' }]);

        // A page's `confirm`: Margin's card over the whole box, Safari's line naming the page, its buttons in order, the
        // last the default; a press of one presses Safari's.
        const confirm = { kind: 'confirm', from: 'From “example.com”:', message: 'Delete this draft?', value: null, buttons: ['Cancel', 'OK'] };
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: confirm, find: null } });
        await frames(page);
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c[0].kind, 'confirm');
        // (The whole box inside a theme's frame drawn over its edge.)
        assert.ok(c[0].dialog?.visible && c[0].dialog.inside && c[0].dialog.width >= c[0].box.width - 8 && c[0].dialog.height >= c[0].box.height - 8, `over the whole box: ${JSON.stringify(c[0].dialog)}`);
        assert.equal(c[0].dialog?.pointer, 'auto', 'the box Margin\'s while it\'s up');
        assert.ok(c[0].card?.visible && c[0].card.inside && readable(c[0].card), `its card, readable: ${JSON.stringify(c[0].card)}`);
        assert.equal(c[0].from, 'From “example.com”:', 'the page that asks, as Safari says it');
        assert.equal(c[0].message, 'Delete this draft?');
        assert.deepEqual(c[0].buttons.map((b) => [b.title, b.def]), [['Cancel', false], ['OK', true]]);
        await ev(() => T.rtSentClear());
        await page.mouse.click(c[0].buttons[0].x, c[0].buttons[0].y);
        await frames(page);
        assert.deepEqual(await sent(), [{ item, action: 'press', title: 'Cancel' }]);

        // Over Safari's own card whole when its box is said (at its middle, at least its size).
        const rect: [number, number, number, number] = [Math.round(c[0].box.width / 2 - 220), Math.round(c[0].box.height / 2 - 60), 440, 120];
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: { ...confirm, rect }, find: null } });
        await frames(page);
        c = await ev(() => T.rtChromeCovers());
        const card = c[0].card!;
        const sx = c[0].box.left + rect[0], sy = c[0].box.top + rect[1];
        assert.ok(card.left <= sx + 1 && card.top <= sy + 1 && card.left + card.width >= sx + rect[2] - 1 && card.top + card.height >= sy + rect[3] - 1 && card.inside,
          `Safari's own card under it whole: ${JSON.stringify(card)} over ${JSON.stringify([sx, sy, rect[2], rect[3]])}`);
        // A `prompt`: its text as typed; its field given Safari's keys at a click.
        const prompt = { kind: 'prompt', from: 'From “example.com”:', message: 'Your name?', value: 'Tirth', buttons: ['Cancel', 'OK'] };
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: prompt, find: null } });
        await frames(page);
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c[0].field?.text, 'Tirth');
        await ev(() => T.rtSentClear());
        await page.mouse.click(c[0].field!.left + 10, c[0].field!.top + c[0].field!.height / 2);
        await page.mouse.click(c[0].buttons[1].x, c[0].buttons[1].y);
        await frames(page);
        assert.deepEqual(await sent(), [{ item, action: 'focusField' }, { item, action: 'press', title: 'OK' }]);

        // A sheet up (Print, Save As; Tirth, 2026-11-30): never a bar, Margin's backdrop over the whole page area, whole
        // (one shield, the pointer Margin's) until the sheet's box is read, then with one hole there: the hole Safari's
        // panel's (no hit over it: a click reaches it), around it Margin's; its page told once it's drawn.
        await ev(() => T.rtSentClear());
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: null, find: null, backdrop: { hole: null } } });
        await frames(page);
        await frames(page);
        let k = await ev(() => T.rtChromeBackdrop());
        const near2 = (a: { left: number, top: number, width: number, height: number } | null, b: { left: number, top: number, width: number, height: number }, e = 2) =>
          !!a && near(a.left, b.left, e) && near(a.top, b.top, e) && near(a.width, b.width, e * 2) && near(a.height, b.height, e * 2);
        assert.equal(k.length, 1, 'one backdrop');
        assert.equal((await ev(() => T.rtChromeCovers())).length, 0, 'no bar, card or find bar with it');
        assert.ok(k[0].visible && near2(k[0].backdrop, k[0].page, 8), `over the whole page area: ${JSON.stringify(k[0])}`);
        assert.equal(k[0].pointer, 'none', 'the backdrop itself never takes the pointer');
        assert.ok(!k[0].hole && k[0].shields.length === 1 && near2(k[0].shields[0], k[0].backdrop!) && k[0].shields[0].pointer === 'auto', `whole, Margin's to press: ${JSON.stringify(k[0].shields)}`);
        assert.deepEqual(await sent('chromeDrawn'), [{ item }], 'its page tells the app it\'s drawn');
        const holeAt = { x: Math.round(k[0].page.width / 2 - 260), y: 40, w: 520, h: 300 };
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: null, find: null, backdrop: { hole: [holeAt.x, holeAt.y, holeAt.w, holeAt.h] } } });
        await frames(page);
        k = await ev(() => T.rtChromeBackdrop());
        assert.ok(k[0].hole && /evenodd/.test(k[0].clip ?? ''), `the sheet's hole cut out of it: ${k[0].clip}`);
        // (The hole from the item's box's top left: here the page area's, inside a theme's frame over its edge.)
        const pageBox = c[0].box;
        const hole = { left: pageBox.left + holeAt.x, top: pageBox.top + holeAt.y, right: pageBox.left + holeAt.x + holeAt.w, bottom: pageBox.top + holeAt.y + holeAt.h };
        let bhits = await ev(() => T.rtPageHits());
        const overlaps = (r: number[], h: typeof hole) => r[0] < h.right - 2 && r[0] + r[2] > h.left + 2 && r[1] < h.bottom - 2 && r[1] + r[3] > h.top + 2;
        assert.ok(!bhits.some((r) => overlaps(r, hole)), `nothing of Margin's to press over the sheet: ${JSON.stringify(bhits)} ${JSON.stringify(hole)}`);
        const hit = (x: number, y: number) => bhits.some(([l, t, w, h]) => x >= l && x <= l + w && y >= t && y <= t + h);
        assert.ok(hit(hole.left - 10, hole.top + 20) && hit(hole.right + 10, hole.top + 20) && hit(hole.left + 20, hole.bottom + 10) && hit(hole.left + 20, hole.top - 5),
          `around the sheet Margin's: ${JSON.stringify(bhits)}`);
        assert.equal(k[0].shields.length, 4);
        // (Its colours, light and dark: opaque, Safari's page never through it.)
        const css0 = readFileSync(join(dir, 'theme.css'), 'utf8');
        assert.ok(css0.includes('m-chrome-backdrop'), `${id} styles m-chrome-backdrop`);
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await frames(page);
          const kc = await ev(() => T.rtChromeColors());
          assert.ok(kc.backdrop && kc.backdrop.bg[3] >= 0.99, `${scheme}: the backdrop opaque (alpha ${kc.backdrop?.bg[3]})`);
        }
        await page.emulateMedia({ colorScheme: 'light' });
        // (Gone with its sheet.)
        await ev((m) => T.rtHostChrome(m), {});
        await frames(page);
        assert.equal((await ev(() => T.rtChromeBackdrop())).length, 0, 'the backdrop gone with its sheet');

        // A split: the cover inside its own pane only.
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        const p = await ev(() => T.rtPanes());
        assert.equal(p.panes.length, 2, 'two panes');
        await ev((m) => T.rtHostChrome(m), { [String(tabs[1])]: { bar: 52, dialog: { kind: 'alert', from: 'From “example.org”:', message: 'Saved.', value: null, buttons: ['Close'] }, find: null } });
        await frames(page);
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c.length, 1, 'one cover');
        assert.ok(c[0].inPane && c[0].item === String(tabs[1]), 'in its pane');
        assert.ok(near(c[0].box.left, p.panes[1].left) && near(c[0].box.width, p.panes[1].width), `its pane's box: ${JSON.stringify(c[0].box)} ${JSON.stringify(p.panes[1])}`);
        assert.ok(c[0].bar?.inside && c[0].dialog?.inside && c[0].card?.inside, 'nothing of it outside its pane');
        assert.deepEqual(c[0].buttons.map((b) => [b.title, b.def]), [['Close', true]]);
        // A pane's sheet: the backdrop over that pane alone, its hole from that pane's box; the split's other pane stays in
        // sight, not Margin's to press (Tirth, 2026-12-20: ⌘S hid every pane but the one saving).
        const second = String(tabs[1]);
        await ev((m) => T.rtHostChrome(m), { [second]: { bar: null, dialog: null, find: null, backdrop: { hole: [20, 30, 300, 200] } } });
        await frames(page);
        k = await ev(() => T.rtChromeBackdrop());
        assert.ok(k.length === 1 && k[0].item === second && near2(k[0].backdrop, p.panes[1], 2), `over its own pane: ${JSON.stringify(k)} ${JSON.stringify(p.panes[1])}`);
        const paneHole = { left: p.panes[1].left + 20, top: p.panes[1].top + 30, right: p.panes[1].left + 320, bottom: p.panes[1].top + 230 };
        bhits = await ev(() => T.rtPageHits());
        assert.ok(!bhits.some((r) => overlaps(r, paneHole)), `its hole at its pane's sheet: ${JSON.stringify(bhits)} ${JSON.stringify(paneHole)}`);
        assert.ok(bhits.some(([l, t, w, h]) => l <= p.panes[1].left + 10 && l + w >= p.panes[1].left + 10 && t <= p.panes[1].top + 10 && t + h >= p.panes[1].top + 10), 'its pane beside the hole, Margin\'s to press');
        assert.ok(!bhits.some(([l, t, w, h]) => l <= p.panes[0].left + 10 && l + w >= p.panes[0].left + 10 && t <= p.panes[0].top + 50 && t + h >= p.panes[0].top + 50), `the other pane not under it: ${JSON.stringify(bhits)}`);
        // (A sheet wider than its pane crosses the split's divider (the real screen, 2026-11-30 22:58): with the backdrop
        // up, the divider is neither drawn nor pressable, so the hole shows the sheet alone; back once the sheet's gone.)
        const divs = await ev(() => T.rtDividers());
        assert.ok(divs.length > 0 && divs.every((d) => d.visibility === 'hidden' && d.pointer === 'none'), `the split's dividers hidden under the backdrop: ${JSON.stringify(divs)}`);
        const hitsUp = await ev(() => T.rtPageHits());
        void hitsUp;
        // (A hole crossing the divider, as a sheet wider than its pane does: inside it, the divider is no press of Margin's.)
        const div = divs[0];
        const crossX = div.left - p.panes[1].left - 60;
        await ev((m) => T.rtHostChrome(m), { [second]: { bar: null, dialog: null, find: null, backdrop: { hole: [crossX, 30, 160, 200] } } });
        await frames(page);
        const crossHits = await ev(() => T.rtPageHits());
        const mx = (div.left + div.right) / 2, my = p.panes[1].top + 130;
        assert.ok(mx > p.panes[1].left + crossX && mx < p.panes[1].left + crossX + 160, `the test's hole crosses the divider: ${mx} ${JSON.stringify(div)}`);
        assert.ok(!crossHits.some(([l, tp, w, h]) => mx >= l && mx <= l + w && my >= tp && my <= tp + h), `the divider inside the hole is no press of Margin's: ${JSON.stringify(crossHits)}`);
        await ev((m) => T.rtHostChrome(m), {});
        await frames(page);
        const back = await ev(() => T.rtDividers());
        assert.ok(back.length > 0 && back.every((d) => d.visibility === 'visible'), `the dividers back with the sheet gone: ${JSON.stringify(back)}`);
        // A sheet with nothing of Safari's to hide (no toolbar: only its box said): no backdrop, every pane in sight, but
        // Margin's own lines kept off it (the real Mac, 2026-12-20: Print's panel, taller than its pane, cut by the
        // divider), and the app told once that's drawn, and again once it's gone (its print key's freeze ends with it).
        await ev((m) => T.rtHostChrome(m), { [second]: { bar: null, dialog: null, find: null, sheet: [20, 0, 300, 900] } });
        await frames(page);
        assert.equal((await ev(() => T.rtChromeBackdrop())).length, 0, 'no backdrop for a bare window\'s sheet');
        const bare = await ev(() => T.rtDividers());
        assert.ok(bare.length > 0 && bare.every((d) => d.visibility === 'hidden' && d.pointer === 'none'), `the dividers off the sheet: ${JSON.stringify(bare)}`);
        const bareArrows = await ev(() => T.rtPaneArrows());
        assert.ok(bareArrows.every((a) => !a.arrow || !a.arrow.shown), `no pane's arrow over it: ${JSON.stringify(bareArrows)}`);
        const bareHits = await ev(() => T.rtPageHits());
        assert.ok(!bareHits.some(([l, t, w, h]) => l <= p.panes[0].left + 10 && l + w >= p.panes[0].left + 10 && t <= p.panes[0].top + 50 && t + h >= p.panes[0].top + 50), `every pane still its own window's: ${JSON.stringify(bareHits)}`);
        await ev((m) => T.rtHostChrome(m), {});
        await frames(page);
        const again = await ev(() => T.rtDividers());
        assert.ok(again.length > 0 && again.every((d) => d.visibility === 'visible'), `the dividers back with the bare sheet gone: ${JSON.stringify(again)}`);

        // The theme's own look, light and dark: its CSS styles each part; each nearly opaque (it hides Safari's own under it:
        // a see-through bar would show Safari's toolbar), its words readable on it.
        const css = readFileSync(join(dir, 'theme.css'), 'utf8');
        for (const part of ['m-chrome-bar', 'm-chrome-find', 'm-chrome-card', 'm-chrome-field', 'm-chrome-button']) assert.ok(css.includes(part), `${id} styles ${part}`);
        const one = String(tabs[1]); // (the split's second pane, shown)
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          const base = scheme === 'light' ? [255, 255, 255] : [30, 30, 30];
          for (const covers of [{ bar: 52, dialog: confirm, find: null }, { bar: null, dialog: null, find: { value: 'margin', matches: '3 matches', height: 43 } }]) {
            await ev((m) => T.rtHostChrome(m), { [one]: covers });
            await frames(page);
            const k = await ev(() => T.rtChromeColors());
            for (const [name, part, min] of [['bar', k.bar, 4.5], ['find bar', k.find, 4.5], ['card', k.card, 4.5], ['message', k.message, 4.5], ['default button', k.def, 3], ['button', k.button, 3]] as const) {
              if (!part) continue;
              // (Words and buttons on the card: over the card's ground; the bar and find bar over what's under them.)
              const card = k.card ? over(k.card.bg, base) : base;
              const ground = name === 'message' ? card : name.includes('button') ? over(part.bg, k.card ? card : over(k.find?.bg ?? [0, 0, 0, 0], base)) : over(part.bg, base);
              if (name === 'bar' || name === 'find bar' || name === 'card') assert.ok(part.bg[3] >= 0.85, `${scheme}: the ${name} hides Safari's own under it (alpha ${part.bg[3]})`);
              const c = contrast(over(part.fg, ground), ground);
              assert.ok(c >= min, `${scheme}: the ${name}'s words readable (${c.toFixed(2)} ≥ ${min}: ${JSON.stringify(part)})`);
            }
          }
        }
        await page.emulateMedia({ colorScheme: 'light' });
        // (Pixel's cursors stand still, its covers' too: fix/pixel-no-blink.)
        if (id === 'pixel') {
          await ev((m) => T.rtHostChrome(m), { [one]: { bar: null, dialog: null, find: { value: 'margin', matches: '', height: 43 } } });
          await frames(page);
          assert.equal(await ev(() => T.rtComputed('m-chrome-caret', 'animation-name')), 'none', 'Pixel\'s cover caret, still');
        }

        // Nothing said: nothing drawn.
        await ev((m) => T.rtHostChrome(m), {});
        await frames(page);
        assert.equal((await ev(() => T.rtChromeCovers())).length, 0, 'gone');
        assert.equal((await ev(() => T.rtChromeBackdrop())).length, 0, 'no backdrop');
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
          platform: { browser: 'safari', os: 'mac', app: true }, replies: { pageTool: [{ id: 'org.test.extension', name: 'Reader' }] },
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
        assert.ok(left && left.x < 320);
        const checkToggle = async (expected: NonNullable<typeof left>) => {
          assert.equal(await bar.locator('[data-tool=sidebar]').count(), 0, 'the toolbar never duplicates the sidebar toggle');
          assert.deepEqual(await toggle.boundingBox(), expected, 'the same corner and hit target');
          assert.equal(await page.locator('.margin-sidebar .top .nav:visible, .sidebar .toolbar .nav:visible').count(), 0);
        };
        const layout = () => page.evaluate(() => T.rtLayouts().at(-1)!);
        const before = await layout();
        const corners = await page.evaluate(() => T.rtRadii()!);
        const outer = () => page.locator('m-page').evaluate(el => getComputedStyle(el).borderRadius);
        const frameCorners = await outer();
        assert.equal(await bar.count(), 0, 'localhost has to be opted in too');
        assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'pageTool').length), 0);
        const click = (label: string) => panel.getByRole('button', { name: label, exact: true }).click();
        await page.locator('m-site-tools [data-tool=controls]').click();
        const dev = panel.getByRole('button', { name: 'Developer Mode', exact: true });
        if (id === 'arcadia') {
          assert.equal(await dev.getAttribute('aria-pressed'), 'false');
          assert.equal(await panel.locator('.site-actions button').count(), 4);
          assert.equal(await panel.locator('footer span').textContent(), 'HTTP · localhost:3000');
          for (const label of ['Share', 'Capture Text', 'Automatic Picture-In-Picture']) {
            const placeholder = panel.getByRole('button', { name: label, exact: true });
            assert.equal(await placeholder.isDisabled(), true);
            assert.equal(await placeholder.getAttribute('aria-description'), 'Unavailable');
          }
          const manage = panel.locator('strong button').first();
          assert.equal(await manage.evaluate(el => getComputedStyle(el).opacity), '0');
          await panel.locator('.site-tiles').hover();
          assert.equal(await manage.evaluate(el => getComputedStyle(el).opacity), '1');
          assert.equal(await manage.textContent(), 'Manage');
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
          assert.equal(await dev.evaluate(el => getComputedStyle(el, '::after').content), 'none',
            'the label and badge show state without a second switch');
        }
        await click('Developer Mode');
        const patch = () => page.evaluate(() => T.rtSent().filter(([k]) => k === 'updateSettings').at(-1)?.[1].patch);
        assert.deepEqual(await patch(), { developerSites: ['localhost'] });
        await page.evaluate(() => T.rtSettings({ developerSites: ['localhost'] }));
        await frames(page);
        await checkToggle(left);
        assert.equal(await bar.locator('.m-tool-url').textContent(), 'http://localhost:3000/path?q=1#here');
        assert.equal((await layout()).top, before.top + 40);
        assert.deepEqual(await page.evaluate(() => T.rtRadii()), [0, 0, ...corners.slice(2)], 'straight join below Developer Mode');
        assert.equal(await outer(), frameCorners, 'the outer frame keeps the theme corners');
        assert.equal((await layout()).left, before.left);
        if (id === 'arcadia') {
          assert.deepEqual(await bar.locator('button:disabled:visible').evaluateAll(els => els.map(el => el.getAttribute('aria-label'))),
            ['Network Inspector', 'Inspect Element']);
          await page.setViewportSize({ width: 640, height: 800 });
          await frames(page);
          assert.equal(await bar.locator('button:disabled:visible').count(), 0);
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
        if (id === 'arcadia') {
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
        assert.ok(right && right.x > 960);
        await page.evaluate(() => T.rtSettings({ pageToolbar: true }));
        await frames(page);
        assert.equal(await bar.locator('[data-tool=inspector]').count(), 0);
        const full = 'https://www.docs.example.org:8443/www.path?q=www.test#here';
        const address = bar.locator('.m-tool-url');
        assert.equal(await address.textContent(), id === 'arcadia' ? 'docs.example.org:8443' : 'https://docs.example.org:8443/www.path?q=www.test#here');
        assert.equal(await address.getAttribute('data-help'), full);
        assert.equal(await address.getAttribute('title'), null, 'one tooltip source on the app toolbar');
        await address.hover();
        const urlHint = page.locator('m-tool-hint');
        assert.equal(await urlHint.textContent(), full);
        assert.equal(await urlHint.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
        await page.keyboard.press('Escape');
        assert.equal(await urlHint.count(), 0);
        await bar.locator('[data-tool=copy]').click();
        assert.deepEqual(await page.evaluate(() => T.rtPerformedFull().at(-1)), ['copyUrl', { url: full }]);
        await checkToggle(right);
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
        await click('Site permissions in Safari');
        assert.equal((await last()).action, 'permissions');
        await page.evaluate(() => T.rtHostChrome({ '1001': { bar: null, dialog: null, find: null, backdrop: { hole: [50, 30, 250, 100] } } }));
        await frames(page);
        const sheet = await page.evaluate(() => T.rtChromeBackdrop()[0]);
        const above = sheet.shields.find((x) => x.side === 'top')!;
        assert.ok(near(above.top + above.height, sheet.page.top + (id === 'arcadia' ? 32 : 40) + 30), 'sheet hole follows the hosted window');
        await page.evaluate(() => T.rtHostChrome({}));
        // An app has the same page inset without any of the last site's commands.
        const checkLocal = async (title: string, content?: string) => {
          await frames(page);
          assert.equal(await bar.count(), 1);
          assert.equal(await bar.locator('.m-tool-title').textContent(), title);
          assert.equal(await bar.locator('svg,img').count(), 1, title + ' has just the link icon');
          assert.ok(await bar.locator('[data-tool=copy] svg').isVisible());
          const seam = await bar.evaluate(el => {
            const rect = el.getBoundingClientRect();
            const b = el.querySelector('.m-tool-title')!.getBoundingClientRect();
            const link = el.querySelector('[data-tool=copy]')!.getBoundingClientRect();
            return { bottom: rect.bottom, centerOffset: (link.left + b.right - rect.left - rect.right) / 2,
              hit: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('m-page-toolbar') === el };
          });
          assert.ok(seam.hit, title + ' toolbar takes clicks');
          if (id === 'arcadia') assert.ok(near(seam.centerOffset, 0), 'link and address remain centered');
          assert.ok(near(seam.bottom, topOfPage), 'stable hosted inset');
          if (content) {
            const top = await page.locator(content).evaluate(el => el.getBoundingClientRect().top);
            assert.ok(near(top, seam.bottom), title + ' ' + content + ' starts at ' + top + ', toolbar ends at ' + seam.bottom);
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
        await checkLocal('margin://newtab', 'm-launcher');
        await bar.locator('.m-tool-title').click();
        await page.locator('[m-input=palette]').fill('margin://settings');
        await page.keyboard.press('Enter');
        assert.deepEqual(await page.evaluate(() => T.rtSent().at(-1)), ['openLauncher', { windowId: 1, settings: true }]);
        await page.evaluate(() => T.rtSetUi({ settingsPage: true }));
        await checkLocal('margin://settings', '.settings-page');
        await page.evaluate(() => T.rtSettings({ pageToolbar: false }));
        await frames(page);
        assert.equal(await bar.count(), 0);
        assert.ok(near(await page.locator('.settings-page').evaluate(el => el.getBoundingClientRect().top), before.top));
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
        assert.deepEqual(await page.evaluate(() => T.rtRadii()), [0, 0, ...corners.slice(2)], 'straight join above both panes');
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
