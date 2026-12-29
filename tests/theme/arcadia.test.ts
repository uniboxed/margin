// Arcadia as a theme package (app/shared/ui/themes/arcadia/) in real engines:
// Playwright's WebKit and Chromium, headless, every network request refused.
// It loads as a built-in theme, passes the sanitizer with nothing removed,
// renders the sidebar and every part (palette, menu, space editor, notice,
// prompt, launcher) through the runtime with a mock host, places the page's
// box as today's Arcadia does (docked, hidden with and without the frame),
// and Margin's renderer keeps a guarded part's words to Margin's labels
// even for a template that never went through the sanitizer.
// `npm run test:theme`. (The pixel comparison with the old theme JS went
// with it in Phase 1 step 4.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import { pageLoaderChecks, rgba, near, decodePng } from './page-card.ts';
import { lookOf, appearanceOf } from '../../app/shared/ui/background-look.ts';
import { backgroundOf } from '../../extension/state/model.ts';
import type { SpaceBackground } from '../../types/margin';
import { MAC_KEYS, settingsPageChecks } from './settings-page.ts';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../../app/shared/ui/themes/packages.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { clipPathBox, hitRects } from '../../app/shared/ui/host-app.ts';
import { switchEasing } from '../../extension/shared/space-swipe.ts';
import { frames } from '../support/frames.ts';
import { SLOW, scaled, until, untilOr, elapse } from '../support/wait.ts';
import { motion } from '../support/motion.ts';

// What the harness puts on the page's window (harness.ts), as the page functions below read it.
declare const T: Harness;
declare const __rt: HarnessRt;

// The core's commands for its test library (margin-core library/commands.rs's own text).
const COMMANDS = JSON.parse(readFileSync(new URL('../fixtures/commands.json', import.meta.url), 'utf8'));
const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const pkg = themeForPage(ARCADIA);

for (const [name, engine] of ENGINES) {
  test('Sidebar resize paints the last covered page and toolbar while the app catches up in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.route('**/*', route => route.abort());
      await page.clock.install({ time: 100000 });
      await page.clock.pauseAt(101000);
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(p => T.loadBuiltin(p, 'arcadia'), pkg);
      for (const side of ['left', 'right']) for (const textured of [false, true]) {
        await page.evaluate(({ side, textured }) => {
          T.mountRuntime({ container: 'document', hosted: true, platform: { browser: 'safari', os: 'mac', app: true },
            settings: { sidebarSide: side, sidebarPinnedOpen: true, pageToolbar: true, sharedSidebarWidth: 310 } });
          if (textured) T.rtChange('setBackground', 'personal', {
            colors: ['#2a6f97', '#d89940'], intensity: 0.8, texture: 'grain', amount: 0.5,
          });
        }, { side, textured });
        await page.clock.runFor(320);
        const read = () => page.evaluate(() => {
          const g = T.rtLayoutNow()!;
          const { left, top, right, bottom } = g.insets;
          const bar = document.querySelector('m-page-toolbar')!.getBoundingClientRect();
          return { bar: [bar.left, bar.right], tile: { left, top, width: innerWidth - left - right,
            height: innerHeight - top - bottom, radii: g.radii } };
        });
        const before = await read();
        await page.evaluate(h => T.rtGroundHoles([h]), before.tile);
        const sign = side === 'left' ? 1 : -1;
        const start = (sign === 1 ? before.bar[0] : before.bar[1]) - sign * 3;
        await page.mouse.move(start, 400);
        await page.mouse.down();
        await page.mouse.move(start - sign * 70, 400);
        await page.clock.runFor(48);
        const growing = await read();
        assert.equal(growing.tile.width, before.tile.width + 70, 'request is not limited by the displayed toolbar');
        assert.deepEqual(growing.bar, before.bar, 'the toolbar waits for the window');
        const x = start - 32 * sign;
        const draw = async () => decodePng(await page.screenshot({ omitBackground: true }));
        const held = await draw();
        for (const y of [20, 400, 750]) assert.ok(held(x, y)[3] > 240, 'frame covers the exposed strip at ' + y);
        assert.ok(held(x + sign * 80, 400)[3] < 10);
        if (textured) assert.ok(await page.evaluate(() => T.rtBackground().shown));
        await page.evaluate(h => T.rtGroundHoles([h]), growing.tile);
        assert.deepEqual((await read()).bar, growing.bar, 'the reported origin can precede the displayed frame');
        await page.clock.runFor(16);
        assert.deepEqual((await read()).bar, growing.bar, 'the first callback can precede paint at a turn');
        await page.clock.runFor(20);
        const covered = await read();
        assert.equal(covered.bar[1] - covered.bar[0], growing.tile.width);
        const fixed = sign === 1 ? 1 : 0;
        const inside = before.bar[fixed] - 2 * sign;
        assert.equal(covered.bar[fixed], before.bar[fixed], 'opposite edge stays fixed on arrival');
        assert.ok(held(inside, 400)[3] < 10, 'no added border at the stationary edge');
        assert.ok(held(inside + 4 * sign, 400)[3] > 240, 'existing border stays opaque');
        assert.ok((await draw())(x, 400)[3] < 10, 'reveal on arrival with the pointer stationary');
        await page.mouse.move(start + sign * 20, 400);
        await page.clock.runFor(32);
        const shrinking = await read();
        assert.equal(shrinking.bar[1] - shrinking.bar[0], shrinking.tile.width, 'cover immediately on reversal');
        // Reverse before the covering frame arrives. A delayed reply
        // for the wider page must not open a strip under the toolbar.
        await page.mouse.move(start, 400);
        await page.clock.runFor(20);
        await page.evaluate(h => T.rtGroundHoles([h]), growing.tile);
        assert.deepEqual((await read()).bar, shrinking.bar, 'hold the latest covered edge through an old reply');
        await page.evaluate(h => T.rtGroundHoles([h]), shrinking.tile);
        await page.mouse.up();
        await page.clock.runFor(32);
        assert.deepEqual((await read()).bar, shrinking.bar, 'release waits for the last application frame');
        if (textured) await page.evaluate(h => T.rtGroundHoles([h]), before.tile);
        else await page.clock.runFor(200);
        assert.deepEqual((await read()).bar, before.bar, 'arrival or timeout restores the requested toolbar');
        await page.evaluate(() => T.unmountRuntime());
      }
    } finally { await browser.close(); }
  });

  test('Library reveals the far edge only as the hosted window covers it in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
      await page.route('**/*', route => route.abort());
      await page.clock.install({ time: 100000 });
      await page.clock.pauseAt(101000);
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(p => T.loadBuiltin(p, 'arcadia'), pkg);
      for (const side of ['left', 'right']) for (const gradient of [true, false]) for (const toolbar of [true, false]) {
        await page.evaluate(({ side, gradient, toolbar }) => {
          T.mountRuntime({ container: 'document', hosted: true, platform: { browser: 'safari', os: 'mac', app: true },
            settings: { sidebarSide: side, sidebarPinnedOpen: true, pageToolbar: toolbar } });
          if (gradient) T.rtChange('setBackground', 'personal', { colors: ['#eb9c3e', '#a9dcce'], intensity: 0.8 });
          document.querySelector('.arcadia')!.setAttribute('m-page-slides', '');
        }, { side, gradient, toolbar });
        await page.clock.runFor(320);
        const before = await page.evaluate(() => {
          const g = T.rtLayoutNow()!;
          const { left, top, right, bottom } = g.insets;
          const tile = { left, top, width: innerWidth - left - right, height: innerHeight - top - bottom, radii: g.radii };
          T.rtGroundHoles([tile]);
          return tile;
        });
        const x = side === 'left' ? 1276 : 3;
        const pixels = async () => decodePng(await page.screenshot({ omitBackground: true }));
        const rest = await pixels();
        await page.evaluate(() => T.rtDispatch('library.open'));
        await page.clock.runFor(80);
        const left = await page.evaluate(() => T.rtLayoutsAll().at(-1)!);
        const dx = left - before.left;
        assert.ok(Math.abs(dx) > 16, 'the requested far edge has crossed the window');
        // A native hole is the intersection of the new slot with the still-stationary window.
        const partial = { ...before, left: Math.max(before.left, left), width: before.width - Math.abs(dx) };
        await page.evaluate(h => T.rtGroundHoles([h]), partial);
        const held = await pixels();
        for (const y of [28, 49, 400, 784]) {
          assert.ok(held(x, y)[3] > 240 && near(held(x, y), rest(x, y), 20), 'the existing frame stays painted at ' + y);
        }
        assert.ok(held(side === 'left' ? x - 16 : x + 16, 400)[3] < 10, 'the page beside it remains clear');
        const measured = await page.evaluate(() => T.rtLayoutNow()!);
        assert.equal(measured.insets.left, left, 'no change fed back into the host layout');
        assert.equal(measured.container.width - left - measured.insets.right, before.width, 'the page was only translated');
        await page.evaluate(({ tile, partial }) => {
          T.rtGroundHoles([tile]);
          T.rtGroundHoles([partial]); // a late reply must not restore the old margin
        }, { tile: { ...before, left }, partial });
        const shown = await pixels();
        assert.ok(shown(x, 400)[3] < 10, 'the margin clears as soon as the hosted window arrives');
        assert.equal(shown(x, 28)[3] > 240, toolbar, 'only a visible toolbar covers the top strip');
        assert.equal(await page.locator('[m-library-clipped]').count(), 0);
        await page.clock.runFor(800);
      }
    } finally { await browser.close(); }
  });

  test('Library keeps the toolbar, Settings, frame and background aligned through delayed native replies in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(p => T.loadBuiltin(p, 'arcadia'), pkg);
      for (const side of ['left', 'right']) for (const hosted of [true, false]) {
        await page.evaluate(({ side, hosted }) => {
          T.mountRuntime({ container: 'document', appWindow: true, hosted, platform: { browser: 'safari', os: 'mac', app: true },
            settings: { sidebarSide: side, sidebarPinnedOpen: true, pageToolbar: true } });
          if (!hosted) T.rtSetUi({ settingsPage: true });
          T.rtChange('setBackground', 'personal', { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.6, appearance: 'light' });
          document.querySelector('.arcadia')!.setAttribute('m-page-slides', '');
        }, { side, hosted });
        await frames(page);
        const result = await page.evaluate(async hosted => {
          const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
          const root = document.querySelector('.arcadia')!;
          const width = box('m-page').width;
          const hole = () => {
            const b = box('m-page');
            return { left: b.left, top: b.top + 32, width, height: b.height - 32, radii: [0, 0, 6, 6] };
          };
          const errors: string[] = [];
          let led = false;
          let reverseAt = 0, reversed = false;
          const stops = [hole().left];
          for (const action of ['library.open', 'library.section', 'library.close']) {
            const old = hole();
            const queued = [old.left, old.left];
            T.rtGroundHoles(hosted ? [old] : []);
            T.rtDispatch(action, action === 'library.section' ? 'spaces' : undefined);
            for (let i = 0; i < 180; i++) {
              await new Promise(requestAnimationFrame);
              const moving = root.hasAttribute('m-library-swipe') || root.hasAttribute('m-library-wide-slide');
              let reported = old.left;
              if (hosted) {
                const target = T.rtLayoutsAll().at(-1)!;
                if (moving && action === 'library.section' && !reversed) {
                  const distance = Math.abs(target - old.left);
                  if (reverseAt ? distance < reverseAt : distance > 40) {
                    reversed = reverseAt !== 0;
                    reverseAt = distance;
                    T.rtDispatch('library.section', reversed ? 'spaces' : 'archive');
                    if (T.rtLayoutsAll().at(-1) !== target) errors.push('reversal jumped between frames');
                  }
                }
                if (!moving && action === 'library.section') {
                  // The display can deliver several paints before the final tile lands.
                  // Replaying an old hole here would cut a stripe out of the settled page.
                  for (let j = 0; j < 4; j++) {
                    T.rtGroundHoles([old]);
                    await new Promise(requestAnimationFrame);
                    const cut = /Z\s*M\s*(-?[\d.]+)/.exec(T.rtBackground().clip);
                    if (Number(cut?.[1]) !== target) errors.push('unconfirmed handoff after ' + j + ' frames');
                  }
                }
                reported = moving ? queued.shift()! : target;
                queued.push(target);
                T.rtGroundHoles([{ ...old, left: reported }]);
                if (action === 'library.close' && moving && target !== reported) {
                  led = true;
                  // A stale echo must not pull the visible page away from its confirmed position.
                  T.rtGroundHoles([old]);
                  if (box('m-page').left !== reported) errors.push('return did not follow the confirmed tile');
                }
              }
              const b = box('m-page');
              for (const s of ['.card-edge', '.page-loader', 'm-page-toolbar', ...(hosted ? [] : ['.launcher-slot', '.settings-page'])]) {
                if (box(s).left !== b.left || box(s).right !== b.right || box(s).width !== width) errors.push(action + ' ' + s + ' edges');
              }
              if (!hosted && box('.settings-page').top !== box('m-page-toolbar').bottom) errors.push(action + ' Settings seam');
              if (hosted) {
                const cut = /Z\s*M\s*(-?[\d.]+)[ ,]+([\d.]+)\s*H\s*(-?[\d.]+)/.exec(T.rtBackground().clip);
                // At the far edge only the overlap with the reported tile can be exposed.
                const sidebarRight = root.getAttribute('data-side') === 'right';
                const start = Math.max(0, b.left, sidebarRight ? reported : 0);
                const end = Math.min(innerWidth, b.right, sidebarRight ? innerWidth : reported + width);
                if (!cut || Math.max(0, Number(cut[1])) !== start || Number(cut[2]) !== b.top + 32
                  || Math.min(innerWidth, Number(cut[3])) !== end) errors.push(action + ' cut ' + T.rtBackground().clip + ' at ' + start + '..' + end);
              }
              if (!moving) break;
            }
            stops.push(hole().left);
          }
          T.rtGroundHoles([]);
          return { stops, led, reversed, errors: errors.slice(0, 4), cuts: T.rtBackground().clip.match(/M/g)?.length };
        }, hosted);
        assert.deepEqual(result.errors, [], side + (hosted ? ' toolbar' : ' Settings'));
        assert.equal(result.led, hosted, 'the returning window was two frames behind');
        assert.equal(result.reversed, hosted, 'reversed twice during the Spaces slide');
        const [start, library, wide, end] = result.stops;
        assert.equal(end, start);
        assert.ok(side === 'left' ? start < library && library < wide : start > library && library > wide);
        assert.equal(result.cuts, 1, 'native closure covers the page');
      }
    } finally { await browser.close(); }
  });

  test(`Arcadia's package in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const seen: { requests: string[], errors: string[] } = { requests: [], errors: [] };
      page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) seen.requests.push(r.url()); });
      page.on('pageerror', (e) => seen.errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const layout = async () => { await page.waitForFunction(() => T.rtLayouts().length > 0); return (await page.evaluate(() => T.rtLayouts())).at(-1); };

      await t.test('loads as a built-in theme: theme.json, the template and the stylesheet, nothing removed', async () => {
        const r = await page.evaluate((p) => T.loadBuiltin(p, 'arcadia'), pkg);
        assert.equal(r.ok, true);
        assert.equal(r.id, 'arcadia');
        assert.deepEqual(r.read.sort(), ['theme.css', 'theme.html', 'theme.json']);
      });

      await t.test('the sidebar: the space, its folders and pins, "+ New Tab", the tabs, the chips; the page docked beside it', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage' }));
        assert.deepEqual(await page.evaluate(() => T.rtText('.space-title .title')), ['Personal']);
        assert.equal(await page.evaluate(() => T.rtCount('.tabs .tab')), 170);
        assert.equal(await page.evaluate(() => T.rtCount('.folder')), 2);
        assert.ok(await page.evaluate(() => T.rtCount('.pins .pin')) > 0);
        assert.equal(await page.evaluate(() => T.rtCount('.new-tab-row')), 1);
        assert.equal(await page.evaluate(() => T.rtCount('.chip')), 3);
        assert.equal(await page.evaluate(() => T.rtCount('.chip.active')), 1);
        assert.equal(await page.evaluate(() => T.rtCount('.tabs .tab.active, .pins .pin.active')), 1, 'the switch highlight: one row');
        assert.ok(await page.evaluate(() => T.rtCount('.audible-icon')) > 0, 'playing tabs show a speaker');
        assert.ok(await page.evaluate(() => T.rtCount('.tab.asleep')) > 0, 'sleeping tabs are marked');
        assert.equal(await page.evaluate(() => T.rtCount('[m-action], m-for, m-if')), 0, 'no template syntax left');
        // Keep open: the page's card beside the 260 px sidebar, in the 8 px frame, its corners Arc's 6 px.
        assert.deepEqual(await layout(), { left: 260, top: 8, right: 8, bottom: 8, radius: 6, width: 1280, height: 800, windowId: 1, mode: 'inpage' });
      });

      await t.test('the width is the theme\'s setting (160–500, step 10); hidden, the page sits in the frame or fills the window', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', settings: { themes: { 'arcadia': { sidebarWidth: 330 } } } }));
        assert.equal((await layout())!.left, 330);
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', settings: { themes: { 'arcadia': { sidebarWidth: 900 } } } }));
        assert.equal((await layout())!.left, 260, 'out of range: the default');
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', settings: { sidebarPinnedOpen: false } }));
        assert.deepEqual(await layout(), { left: 8, top: 8, right: 8, bottom: 8, radius: 6, width: 1280, height: 800, windowId: 1, mode: 'inpage' }, 'the frame alone around the page, 8 pt all round');
        assert.equal(await page.evaluate(() => T.rtCount('.peek-zone')), 1);
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', settings: { sidebarPinnedOpen: false, frameWhenHidden: false } }));
        assert.deepEqual(await layout(), { left: 0, top: 0, right: 0, bottom: 0, radius: 0, width: 1280, height: 800, windowId: 1, mode: 'inpage' }, 'no frame: the whole window');
        await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForTimeout(50);
        assert.equal((await page.evaluate(() => T.rtLayouts())).at(-1)!.left, 0, 'out over the page, the sidebar moves nothing');
      });

      // On the page card (decisions/2026-12-29-the-panel-on-the-page-card.md), its corner a point tighter; with no frame Arc's
      // floating panel (docs/ARC-SIDEBAR.md, the peek): 5 pt from the window's left, top and bottom, its corner 12 pt.
      for (const [frameWhenHidden, round, out] of [[true, [8, 8, 8, 6], { left: 8, top: 8, bottom: 8, radius: '5px', corners: 1 }], [false, [0, 0, 0, 0], { left: 5, top: 5, bottom: 5, radius: '12px', corners: 1 }]] as const) await t.test(`out over the page, the sidebar ${frameWhenHidden ? 'on the page card' : 'with no frame as Arc\'s floating panel'}`, async () => {
        await page.evaluate((frameWhenHidden) => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', container: 'document', settings: { sidebarPinnedOpen: false, frameWhenHidden } }), frameWhenHidden);
        const card = (await layout())!;
        await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForFunction(() => document.querySelector('.margin-sidebar')!.getAnimations().length === 0);
        const panel = await page.evaluate(() => { const el = document.querySelector('.margin-sidebar')!; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: innerHeight - r.bottom, radius: getComputedStyle(el).borderTopLeftRadius, corners: new Set(['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => (getComputedStyle(el) as any)[k])).size }; });
        assert.deepEqual([card.left, card.top, card.bottom, card.radius], round, 'the card in its frame, 8 pt all round, or the whole window');
        assert.deepEqual(panel, out);
        await page.evaluate(() => T.rtSetUi({ sidebar: null }));
      });

      await t.test('the launcher and Settings as any page: the sidebar\'s button there, the sidebar hidden with Keep open off and out at the edge', async () => {
        const shown = (sel: string) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && getComputedStyle(el).display !== 'none' && (el as HTMLElement).getBoundingClientRect().width > 0; }, sel);
        const side = () => page.evaluate(() => document.querySelector('.arcadia')!.getAttribute('data-sidebar'));
        // Margin.app's own window with nothing hosted: its page area the launcher.
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'windowed', container: 'document', appWindow: true, settings: { sidebarPinnedOpen: true } }));
        assert.equal(await page.evaluate(() => document.querySelector('.arcadia')!.classList.contains('newtab')), true, 'the launcher');
        assert.deepEqual([await side(), await shown('.keep-open')], ['open', true], 'Keep open on: docked, its button there');
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'windowed', container: 'document', appWindow: true, settings: { sidebarPinnedOpen: false } }));
        assert.deepEqual([await side(), await shown('.peek-zone')], ['hidden', true], 'Keep open off: hidden, out at the left edge');
        assert.deepEqual((await layout())!.left, 8, 'the launcher in the frame, as a page');
        // Its Settings tab (margin://settings): the same.
        await page.evaluate(() => { const rt = (window as any).__rt; rt.host.settingsAsked = true; rt.runtime.render(); });
        assert.equal(await shown('.settings-page'), true, 'Settings drawn');
        assert.equal(await side(), 'hidden');
        await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForFunction(() => document.querySelector('.margin-sidebar')!.getAnimations().length === 0);
        assert.equal(await shown('.keep-open'), true, 'out over Settings: its button, to keep it open');
        const toggle = await page.evaluate(() => { const b = document.querySelector('.keep-open')!.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
        const sentBefore = (await page.evaluate(() => T.rtSent())).length;
        await page.mouse.click(toggle.x, toggle.y);
        assert.deepEqual((await page.evaluate(() => T.rtSent())).slice(sentBefore).find(([k]) => k === 'updateSettings')?.[1], { patch: { sidebarPinnedOpen: true } }, 'Keep open, from Settings');
        await page.evaluate(() => T.rtSetUi({ sidebar: null }));
        await page.mouse.move(900, 400);
      });

      await t.test('every part: the palette, a menu, the space editor, a notice, a prompt', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage' }));
        await page.evaluate(() => T.rtDispatch('palette.open'));
        assert.equal(await page.evaluate(() => T.rtCount('.palette')), 1);
        assert.ok(await page.evaluate(() => T.rtCount('.palette .result[aria-selected="true"]')) === 1);
        assert.equal(await page.evaluate(() => T.rtActive()), 'palette', 'its field has the focus');
        await page.keyboard.type('zzzz-nothing');
        await page.waitForFunction(() => T.rtCount('.palette .result') >= 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(() => T.rtCount('.palette')), 0);

        const tab = (await page.evaluate(() => T.rtTodayIds(1)))[0];
        await page.evaluate((id) => T.rtSetUi({ menu: { kind: 'tab', id, x: 40, y: 400 } }), tab);
        assert.deepEqual((await page.evaluate(() => T.rtText('.tab-menu .menu-item'))).slice(0, 1), ['Pin Tab']);
        assert.equal(await page.evaluate(() => T.rtAttr('.tab-menu', 'aria-label')), 'Tab');
        await page.evaluate(() => T.rtSetUi({ menu: null }));

        await page.evaluate(() => T.rtDispatch('space.edit', 'personal'));
        assert.equal(await page.evaluate(() => T.rtCount('.space-pane .editor')), 1, 'the editor, under the space\'s name');
        assert.equal(await page.evaluate(() => T.rtCount('.editor .swatch')), 8);
        assert.deepEqual(await page.evaluate(() => T.rtText('.editor .actions button')), ['Delete', 'Cancel', 'Save']);
        assert.equal(await page.evaluate(() => T.rtAttr('.editor .name', 'placeholder')), 'Space name');
        await page.evaluate(() => T.rtDispatch('editor.cancel'));
        assert.equal(await page.evaluate(() => T.rtCount('.editor')), 0);

        await page.evaluate(() => T.rtSetUi({ notice: { id: 'fs', text: 'Margin works in full screen.', actions: [{ id: 'go', label: 'Full screen', primary: true }, { id: 'no', label: 'Not now' }] } }));
        assert.deepEqual(await page.evaluate(() => T.rtText('.notice .text, .notice button:not(.notice-close)')), ['Margin works in full screen.', 'Full screen', 'Not now']);
        // Over the page, clear of the sidebar and the window's buttons; its words not squeezed beside its buttons; a close.
        const placed = await page.evaluate(() => {
          const at = (s: string) => { const r = T.rtRect(s)!; return [r.left, r.top, r.right, r.bottom]; };
          return { notice: at('.notice'), page: at('m-page'), text: at('.notice .text'), actions: at('.notice-actions'), close: at('.notice-close') };
        });
        assert.ok(placed.notice[0] > placed.page[0] && placed.notice[1] >= placed.page[1] + 8 && placed.notice[2] <= placed.page[2] - 8, `over the page: ${JSON.stringify(placed)}`);
        assert.ok(placed.text[3] <= placed.actions[1] && placed.close[3] <= placed.actions[1], `its buttons in a row of their own: ${JSON.stringify(placed)}`);
        assert.equal(await page.evaluate(() => T.rtAttr('.notice-close', 'aria-label')), 'Close');
        const go = await page.evaluate(() => T.rtBox('.notice button.primary'));
        await page.mouse.click(go!.x, go!.y);
        assert.equal(await page.evaluate(() => T.rtCount('.notice')), 0, 'a button closes it');
        assert.deepEqual(await page.evaluate(() => T.rtPerformedFull()), [['notice', { id: 'fs', action: 'go' }]], 'and the host runs it');

        await page.evaluate(() => T.rtSetUi({ prompt: { id: 'app', title: 'Install Margin.app', text: 'Margin needs its app on the Mac.', actions: [{ id: 'later', label: 'Later' }, { id: 'ok', label: 'Install', primary: true }] } }));
        assert.deepEqual(await page.evaluate(() => T.rtText('.prompt-title, .prompt-text, .prompt button')), ['Install Margin.app', 'Margin needs its app on the Mac.', 'Later', 'Install']);
        await page.evaluate(() => T.rtDispatch('prompt.close'));
        assert.equal(await page.evaluate(() => T.rtCount('.prompt')), 0);
        assert.deepEqual(await page.evaluate(() => T.rtRefused()), []);
      });

      await t.test('the new-tab launcher: the search field focused, the space\'s pins as tiles, the archive; Enter goes', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', inNewTab: true }));
        assert.equal(await page.evaluate(() => T.rtCount('.launcher')), 1);
        assert.ok(await page.evaluate(() => T.rtCount('.launcher .tile')) > 0);
        assert.ok(await page.evaluate(() => T.rtCount('.launcher .archive-row')) > 0);
        assert.equal(await page.evaluate(() => T.rtActive()), 'launcher');
        assert.equal((await layout())!.left, 260, 'beside the sidebar, which stays');
        await page.keyboard.type('example.org');
        await page.keyboard.press('Enter');
        assert.deepEqual(await page.evaluate(() => T.rtPerformedFull()), [['navigate', { url: 'https://example.org' }]], 'an address: this tab goes there');
      });

      await t.test('the host brings the sidebar out: the show/hide key toggles it, Escape takes it back, a flash goes by itself; Keep open turns off', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', settings: { sidebarPinnedOpen: false } }));
        const side = () => page.evaluate(() => [__rt.runtime.vm.window.sidebar, __rt.runtime.sidebar.reason()]);
        assert.deepEqual(await side(), ['hidden', null]);
        await page.evaluate(() => __rt.runtime.sidebar.toggle());
        assert.deepEqual(await side(), ['peek', 'toggle']);
        await page.keyboard.press('Escape');
        assert.deepEqual(await side(), ['hidden', null]);
        await page.evaluate(() => __rt.runtime.sidebar.flash(150));
        assert.deepEqual(await side(), ['peek', 'flash']);
        await page.waitForFunction(() => __rt.runtime.vm.window.sidebar === 'hidden', null, { timeout: scaled(2000) });
        await page.evaluate(() => T.rtSettings({ sidebarPinnedOpen: true }));
        assert.deepEqual(await side(), ['open', null]);
        await page.evaluate(() => __rt.runtime.sidebar.toggle());
        assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'updateSettings').at(-1)), ['updateSettings', { patch: { sidebarPinnedOpen: false } }], 'with Keep open on, the key turns it off');
        await page.evaluate(() => T.unmountRuntime());
      });

      await t.test('enhanced swipe feedback follows the fingers and respects Off on the next gesture', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, settings: { swipeFeedback: 'enhanced' } }));
        const ticks = () => page.evaluate(() => T.rtPerformed().filter(n => n.startsWith('haptic.')));
        const atRest = () => page.waitForFunction(() => T.rtCount('.m-swiping, .m-settling') === 0, null, { timeout: scaled(3000) });
        const flick = () => page.evaluate(() => {
          T.rtWheelPhase('began');
          T.rtTrackpadNow('.space-title .title', Array(24).fill(26));
          T.rtWheelPhase('cancelled');
          T.rtWheelPhase('momentum');
          T.rtTrackpadNow('.space-title .title', Array(24).fill(-26));
          T.rtWheelPhase('momentumEnd');
        });
        await flick();
        await atRest();
        assert.deepEqual(await ticks(), ['haptic.level'], 'one cue with no repeat on momentum or settle');
        await page.evaluate(() => T.rtSettings({ swipeFeedback: 'off' }));
        await flick();
        await atRest();
        assert.deepEqual(await ticks(), ['haptic.level'], 'no tick after turning feedback off');
        // Wait for the cancelled swipe to return to zero. Catching its spring
        // partway through intentionally skips cues already passed.
        await page.evaluate(async () => {
          T.rtSettings({ swipeFeedback: 'enhanced' });
          T.rtWheelPhase('began');
          await T.rtTrackpadRun('.space-title .title', Array(28).fill(8), 20);
        });
        assert.deepEqual(await ticks(), ['haptic.level'], 'slow travel stays quiet before halfway');
        await page.evaluate(async () => {
          await T.rtTrackpadRun('.space-title .title', Array(8).fill(8), 20);
          T.rtWheelPhase('cancelled');
        });
        await atRest();
        assert.deepEqual(await ticks(), ['haptic.level', 'haptic.level'], 'one tick on the slow swipe');
        await page.evaluate(async () => {
          T.rtSettings({ swipeFeedback: 'subtle' });
          T.rtWheelPhase('began');
          await T.rtTrackpadRun('.space-title .title', [20, 20, 20], 8, 'trackpad');
        });
        assert.deepEqual(await ticks(), ['haptic.level', 'haptic.level', 'haptic.alignment'], 'lighter tick before a short flick lifts');
        await page.evaluate(() => T.rtWheelPhase('cancelled'));
        await page.evaluate(() => T.unmountRuntime());
      });

      // Dia's own feel for the space swipe (Tirth, 2026-11-20: Arc's first, then Dia's, its haptic "exactly";
      // shared/space-swipe.ts ARC and FEELS, from their code): half the fingers' distance; with the trackpad's phases
      // (Margin.app), held while the fingers rest and let go at the lift, never by a pause; Dia's tick past halfway; its
      // spring (0.25 s) played as one transition the browser runs; the next space shown as it lands.
      await t.test('space swipe, Dia\'s feel: half the distance, held while the fingers rest, let go at the lift, a tick past halfway, its spring as one animation, its end held', async (st) => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, settings: { swipeFeedback: 'subtle' }, replies: { setSpace: { shown: null } } }));
        assert.equal((await page.evaluate(() => T.rtComputed('.margin-sidebar', '--m-swipe-feel')))?.trim(), 'dia', 'Arcadia asks for Dia\'s feel');
        // (Its switch told as a swipe's (`m-swipe-switch`): Margin's page holds the space's theme while a run of swipes goes on.)
        await page.evaluate(() => { (window as any).__swipeSwitches = []; document.addEventListener('m-swipe-switch', (e) => (window as any).__swipeSwitches.push((e as CustomEvent).detail?.spaceId)); });
        const width = (await page.evaluate(() => T.rtRect('.margin-sidebar')))!.width;
        await page.evaluate(() => T.rtWheelPhase('began'));
        await page.evaluate(() => T.rtTrackpadRun('.space-title .title', Array(15).fill(8), 20));
        const held = await page.evaluate(() => T.rtSwipeTrace('.margin-sidebar', 400)); // the fingers resting, still down
        assert.ok(held.length > 0 && held.every((f) => f.swiping && !f.settling && f.offset === -60), `half of 120 px, held while they rest: ${JSON.stringify(held.slice(-2))}`);
        await motion(st, 'held over more than five frames of the fingers\' 400 ms rest', () => assert.ok(held.length > 5, `${held.length} frames`));
        // The next space's colour mixed in as far as it's drawn while the fingers hold it (Arc: the colour with the swipe).
        const mixed = await page.evaluate(() => { const r = (window as any).__rt.runtime.view.rootElement() as HTMLElement; return { blend: T.rtSlide().p, color: r.style.getPropertyValue('--m-space-blend-color'), work: (window as any).__rt.mock.state.spaces.find((s: any) => s.id === 'work').color }; });
        assert.ok(Math.abs(parseFloat(mixed.blend) - 60 / width) < 0.002 && mixed.color === mixed.work, `the next space's colour 60 px of ${width} in: ${JSON.stringify(mixed)}`);
        assert.deepEqual(await page.evaluate(() => T.rtPerformed().filter((n) => n === 'haptic.alignment')), [], 'no tick short of halfway');
        // On past halfway, still moving as they lift: the next space.
        const more = Math.ceil(width / 20) + 2;
        await page.evaluate((n) => T.rtTrackpadRun('.space-title .title', Array(n).fill(20)), more);
        assert.deepEqual(await page.evaluate(() => T.rtPerformed().filter((n) => n === 'haptic.alignment')), ['haptic.alignment'], 'one tick past halfway');
        // (Dia checks its detent at each of the trackpad's events: back across halfway, the tick in that event's own task,
        // never a frame later.)
        const back = await page.evaluate((n) => T.rtTrackpadNow('.space-title .title', Array(n).fill(-20)), Math.ceil(width / 20) + 4);
        assert.equal(back.ticks, 2, `back across halfway: its tick at that event, before any frame (${JSON.stringify(back)})`);
        await page.evaluate((n) => T.rtTrackpadRun('.space-title .title', Array(n).fill(20)), Math.ceil(width / 20) + 4);
        assert.equal(await page.evaluate(() => T.rtPerformed().filter((n) => n === 'haptic.alignment').length), 3, 'and forward again: one more');
        // (The lift and the trace in one task: the settle starts in the first frame after the lift, which the trace reads
        // too, so at least one frame of it is read on any machine.)
        const settle = await page.evaluate(() => { T.rtWheelPhase('ended'); return T.rtSwipeTraceTimed('.margin-sidebar', 700); });
        // (Every frame of it for a failure's message: its time (ms from the lift), where it's drawn, settling or not, the
        // moving part's and its animation's ids, that animation's own time and the document's: a frame drawn back
        // says whether the animation was restarted, replaced or read at an earlier time.)
        const shown = settle.slice(0, settle.length - [...settle].reverse().findIndex((f) => f.settling) + 2); // (to two frames after it)
        const trace = JSON.stringify(shown.map((f) => [f.t.toFixed(1), f.drawn, f.settling ? 'settling' : '', f.pane, f.anim, f.animTime === null ? null : +f.animTime.toFixed(1), f.timeline === null ? null : +f.timeline.toFixed(1)]));
        const during = settle.filter((f) => f.settling);
        assert.ok(during.length > 0 && during.every((f) => f.offset === -width), `the offset at its end at once: the browser moves it (${JSON.stringify(during.slice(0, 2))}; [t, drawn, settling, pane, animation, its time, timeline] ${trace})`);
        assert.match(during[0].settle, /^\d+ms cubic-bezier\([\d., ]+\)$/, 'its spring as one animation, which the system plays by itself (a linear() the page does)');
        // (Every frame its animation was read in, its end held: WebKit's last millisecond.)
        const read = during.filter((f) => f.anim != null);
        assert.ok(read.every((f) => f.fill === 'forwards'), `its end held (WebKit's last millisecond: ${JSON.stringify(during.map((f) => f.fill))})`);
        const drawn = during.map((f) => f.drawn).filter((x): x is number => x != null);
        // (Each frame drawn toward it from the one before: a frame dropped can't break that, so it's behaviour.)
        const off = drawn.findIndex((x, i) => (i > 0 && x > drawn[i - 1] + 0.05) || x < -width - 0.5);
        assert.ok(off < 0, `toward the next space, never past it: settling frame ${off} drawn ${drawn[off]} after ${drawn[off - 1]}; [t, drawn, settling, pane, animation, its time, timeline] ${trace}`);
        // How many frames its 250 ms gets, and one caught on its way: the machine's pace.
        await motion(st, 'the settle drawn over more than three frames, one of them on its way', () => {
          assert.ok(during.length > 3, `${during.length} settling frames (${trace})`);
          assert.ok(read.length > 0, 'its animation read while running');
          assert.ok(drawn.length > 3 && drawn.some((x) => x > -width + 1 && x < -61), `drawn on its way between frames (${drawn.slice(0, 6)}; ${trace})`);
        });
        assert.equal(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'setSpace').at(-1)?.[1].spaceId), 'work', 'the next space asked for at the lift');
        await page.waitForFunction(() => T.rtVmFull().spaceName === 'Work', null, { timeout: scaled(2000) });
        // (Asked once: its switch as it lands takes the lift's request; each ask has Margin.app show the space's item
        // again, a second Safari show of the same tab, 2026-11-25.)
        assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'setSpace').map(([, p]) => p.spaceId)), ['work'], 'asked for once');
        const told = await page.evaluate(() => (window as any).__swipeSwitches as string[]);
        assert.ok(told.length > 0 && told.every((id) => id === 'work'), `told as a swipe's switch to it: ${JSON.stringify(told)}`);
        assert.equal(await page.evaluate(() => T.rtComputed('.space-pane', 'transition-duration')), '0s', 'no transition of the theme\'s on the moving part');
        await page.evaluate(() => T.unmountRuntime());
      });

      // The spaces beside the one shown drawn ahead, once the sidebar is drawn and nothing goes on (2026-12-11, Tirth:
      // "sure", to making them while Margin is idle; made at the touch, they took the page 11-25 ms then), as Dia keeps its
      // neighbour pages loaded: the touch finds them ready, the swipe's first move only places them. Drawn again if
      // anything changed since.
      await t.test('space swipe: the next space drawn ahead, nothing at the touch, the first move only places it; drawn again if it changed since', async () => {
        // (Every sidebar drawn off screen for a swipe: an open shadow root on a div not in the document, ui/behaviors/swipe.ts.)
        await page.evaluate(() => {
          const own = Element.prototype.attachShadow;
          (window as any).__offscreen = 0;
          Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) { if (!this.isConnected && init?.mode === 'open' && this.localName === 'div') (window as any).__offscreen++; return own.call(this, init); };
          (window as any).__restoreShadow = () => { Element.prototype.attachShadow = own; };
        });
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, replies: { setSpace: { shown: null } } }));
        const drawnOff = () => page.evaluate(() => (window as any).__offscreen as number);
        await page.waitForFunction(() => (window as any).__offscreen >= 1, null, { timeout: scaled(2000) });
        const ahead = await drawnOff();
        assert.equal(ahead, 1, 'the space beside the first one (Work) drawn ahead, once the sidebar was drawn');
        await page.evaluate(() => T.rtWheelPhase('mayBegin'));
        const touched = await drawnOff();
        assert.equal(touched, ahead, 'nothing drawn as the fingers touch: it was ready');
        // The neighbour is placed on the next animation frame. Read it and lift in that frame, before
        // the runner gets control back, preserving the speed of the three trackpad samples.
        const flick = () => page.evaluate(async () => {
          T.rtWheelPhase('began');
          await T.rtTrackpadRun('.space-title .title', [20, 20, 20], 16, 'trackpad');
          await T.rtFrames(1);
          const ghost = [...(window as any).__rt.target.querySelectorAll('.m-swipe-ghost')].map((g: Element) => g.textContent ?? '').join(' ');
          const drawn = (window as any).__offscreen as number;
          const cues = T.rtPerformed().filter(n => n.startsWith('haptic.'));
          T.rtFlickLift(3, 20);
          return { ghost, drawn, cues };
        });
        const first = await flick();
        assert.deepEqual(first.cues, ['haptic.alignment'], 'one light tick before lift by default');
        assert.equal(first.drawn, touched, 'nothing more drawn as they move: the next space placed as it was drawn');
        assert.match(first.ghost, /Work/, 'the next space beside the one shown');
        // Let go still moving: on to Work (Dia's, a short swipe's speed enough). Then, touched again, the space beyond it
        // (Studio) changed before the fingers move: drawn anew, as it is now.
        await page.waitForFunction(() => T.rtCount('.m-swiping, .m-settling') === 0 && T.rtVmFull().space === 'work', null, { timeout: scaled(2000) });
        // Both sides of Work become ready even if no state message or redraw
        // follows the brief hold at the end of the first swipe.
        await page.waitForFunction((n) => (window as any).__offscreen >= n + 2, ahead, { timeout: scaled(3000) });
        const rested = await drawnOff();
        await page.evaluate(() => T.rtWheelPhase('mayBegin'));
        const again = await drawnOff();
        assert.equal(again, rested, 'the next touch also finds both neighbours ready');
        await page.evaluate(() => {
          const r = (window as any).__rt;
          r.mock.state = { ...r.mock.state, spaces: r.mock.state.spaces.map((sp: any) => (sp.id === 'studio' ? { ...sp, name: 'Studio Renamed' } : sp)) };
          r.host.setState(r.mock.state);
        });
        const renamed = await flick();
        assert.ok(renamed.drawn > again, 'Studio changed since the touch: drawn again');
        assert.match(renamed.ghost, /Studio Renamed/, `as it is now, never as it was drawn at the touch: ${renamed.ghost.replace(/\s+/g, ' ').slice(0, 120)}`);
        await page.waitForFunction(() => T.rtCount('.m-swiping, .m-settling') === 0, null, { timeout: scaled(2000) });
        await page.evaluate(() => { (window as any).__restoreShadow(); T.unmountRuntime(); });
      });

      // A theme drawn anew as a swipe's settle ends (a space with another theme: app/shared/host/overlay.ts swapTheme) makes
      // another runtime while the trackpad's momentum still comes, told once as it began: none of it a swipe of the new
      // runtime's (2026-12-08, Tirth: "when I swipe one time it slowly swipe 2 spaces ahead/behind").
      await t.test('space swipe, a theme drawn anew during its momentum: the new runtime takes none of it for a swipe', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, replies: { setSpace: { shown: null } } }));
        const width = (await page.evaluate(() => T.rtRect('.margin-sidebar')))!.width;
        await page.evaluate(() => T.rtWheelPhase('began'));
        await page.evaluate((n) => T.rtTrackpadRun('.space-title .title', Array(n).fill(20)), Math.ceil(width / 20) + 2);
        await page.evaluate(() => { T.rtWheelPhase('ended'); T.rtWheelPhase('momentum'); });
        await page.waitForFunction(() => T.rtVmFull().spaceName === 'Work', null, { timeout: scaled(2000) });
        // (Another runtime, as a theme drawn anew makes one: the trackpad's phases kept, as the page keeps them.)
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, replies: { setSpace: { shown: null } }, keepPhases: true }));
        const before = await page.evaluate(() => T.rtVmFull().spaceName);
        // The momentum's wheel events, decaying (a flick's, after its lift), each one watched for a swipe.
        const momentum = Array.from({ length: 24 }, (_, i) => Math.round(40 * 0.9 ** i * 10) / 10);
        const seen = await page.evaluate(async (d) => {
          const marks: string[] = [];
          const root = (window as any).__rt.runtime.view.rootElement() as HTMLElement;
          const mo = new MutationObserver(() => { const on = root.matches('.m-swiping, .m-settling') ? root : root.querySelector('.m-swiping, .m-settling'); if (on) marks.push(on.className); });
          mo.observe(root, { attributes: true, subtree: true, attributeFilter: ['class', 'style'] });
          await T.rtTrackpadRun('.space-title .title', d);
          await T.rtFrames(10);
          mo.disconnect();
          return { marks };
        }, momentum);
        assert.deepEqual(seen.marks, [], 'never swiping nor settling');
        assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'setSpace')), [], 'no space asked for');
        assert.equal(await page.evaluate(() => T.rtVmFull().spaceName), before, 'the same space');
        // Its momentum over, the fingers again: a swipe as ever.
        await page.evaluate(() => { T.rtWheelPhase('momentumEnd'); T.rtWheelPhase('began'); });
        await page.evaluate((n) => T.rtTrackpadRun('.space-title .title', Array(n).fill(20)), Math.ceil(width / 20) + 2);
        await page.evaluate(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => T.rtSent().some(([k]) => k === 'setSpace'), null, { timeout: scaled(2000) });
        await page.evaluate(() => T.unmountRuntime());
      });

      // A settle caught by the fingers touching again (as Arc and Dia do; 2026-11-20): held where it's drawn, never a jump;
      // nearer the space it headed for, that one shown at once and swiped on from (a third space in two quick swipes);
      // nearer the one it set out from, swiped back there and that space asked back of the copy; a touch with no swipe
      // after it, settled again to the nearest space.
      await t.test('space swipe, a settle caught: held where it\'s drawn; on to a third space; back again, asked back; a touch alone settles again', async (st) => {
        const spaceOf = () => page.evaluate(() => (__rt.runtime.vm as any).space.id as string);
        const asked = () => page.evaluate(() => T.rtSent().filter(([k]) => k === 'setSpace').map(([, p]) => p.spaceId as string));
        const sidebar = '.margin-sidebar';
        // Held where it's drawn: `after` (the behavior's own read, held) at `before` (the test's, just before), give or
        // take how far the settle moves (its speed from `prev` to `before`) in the time the dispatch took, and in the way
        // it was moving (rtPhaseRead): a jump is tens of pixels, this a pixel or two.
        type At = { drawn: number, at: number };
        const heldAt = (r: { prev: At, before: At, after: At }, shift = 0) => {
          const speed = (r.before.drawn - r.prev.drawn) / Math.max(1, r.before.at - r.prev.at); // px a ms
          const moved = r.after.drawn - shift - r.before.drawn;
          const allowed = Math.abs(speed) * (r.after.at - r.before.at);
          return Math.abs(moved) <= 1.5 || (Math.sign(moved) === Math.sign(speed) && Math.abs(moved) <= allowed + 1.5);
        };
        // The settle caught where it's drawn (`when`, rtPhaseReadWhen), from a fresh start and a swipe of `steps`: it runs
        // in real time, so a slow machine's frames can all miss where it's to be caught (the settle on past it, or over);
        // that gesture is made again, up to five times (times MARGIN_E2E_SLOW: a virtual Mac's frames came 100-450 ms apart,
        // the settle 220 ms). Whether a frame is drawn there at all is the machine's pace: a motion check (none caught
        // there fails it); what's caught is the behaviour's.
        // (tryCatchWhere: none caught is null, with what each try saw.)
        type When = { below?: number, above?: number, moving?: boolean, toward?: number };
        const tryCatchWhere = async (steps: number[], when: When, tries: string[]) => {
          for (let i = 0; i < 5 * SLOW; i++) {
            await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, replies: { setSpace: { shown: null } } }));
            const start = await spaceOf();
            await page.evaluate(() => T.rtWheelPhase('began'));
            // (Lifted with the last move, in the page: still moving at the lift on any machine. A round trip to the test,
            // or a slow machine's wait after the last move, is a pause of the fingers past the 100 ms the lift's speed is
            // taken over, and the settle would head back.)
            await page.evaluate(async (d) => { await T.rtTrackpadRun('.space-title .title', d.slice(0, -1)); T.rtTrackpadNow('.space-title .title', d.slice(-1)); T.rtWheelPhase('ended'); }, steps);
            const r = await page.evaluate(([sel, w]) => T.rtPhaseReadWhen(sel, 'mayBegin', w), [sidebar, when] as const);
            if (r) return { ...r, start };
            tries.push(`try ${i + 1}: no frame drawn there before it ended`);
          }
          return null;
        };
        const catchWhere = async (what: string, steps: number[], when: When) => {
          const tries: string[] = [];
          const r = await tryCatchWhere(steps, when, tries);
          await motion(st, `a settle caught ${what}`, () => assert.ok(r, `never caught where ${JSON.stringify(when)}: ${tries.join('; ')}`));
          return r;
        };
        // (1) On past the next space: two quick swipes, a third space.
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, replies: { setSpace: { shown: null } } }));
        const width = (await page.evaluate(() => T.rtRect('.margin-sidebar')))!.width;
        const far = Math.ceil(width * 0.075); // (20 px a step, half of it drawn: three quarters of the width, a settle left to run)
        // (let go a frame after the lift; caught under way, past half the width: nearer the space it heads for)
        const caught = await catchWhere('under way, past half the width (on to a third space)', Array(far).fill(20), { below: -width / 2, moving: true, toward: -1 });
        if (caught) {
        const first = caught.start;
        const second = caught.after.space;
        assert.ok(caught.before.settling && !caught.after.settling && caught.after.swiping, `caught mid-settle: ${JSON.stringify(caught)}`);
        assert.ok(second !== first, `nearer the space it headed for: that one shown at once (${JSON.stringify(caught)})`);
        assert.ok(await page.evaluate(() => T.rtCount('.m-swipe-ghost')) <= 1, 'only the visible neighbour mounted when catching a settle');
        assert.ok(heldAt(caught, width), `held where it's drawn, no jump (${JSON.stringify([caught.prev, caught.before])} + ${width} → ${JSON.stringify(caught.after)})`);
        await page.evaluate((n) => T.rtTrackpadRun('.space-title .title', Array(n).fill(20)), far);
        await page.evaluate(() => T.rtWheelPhase('ended'));
        await page.waitForFunction((s) => (__rt.runtime.vm as any).space.id !== s, second, { timeout: scaled(3000) });
        const third = await spaceOf();
        assert.ok(third !== first && third !== second, `two quick swipes: a third space (${first} → ${second} → ${third})`);
        assert.deepEqual((await asked()).slice(-1), [third]);
        }
        await page.evaluate(() => T.unmountRuntime());

        // (2) Back to where it set out from: caught early, swiped back, at rest there: that space asked back of the copy.
        // (Still moving as they lift: it heads for the next space; caught under way, short of half the width by more than
        // the settle moves while the phase is sent.)
        // (Short of half the width is the settle's first 25-40 ms after the lift; a virtual Mac's first frame of it comes
        // ~50 ms after (CI, 2026-12-03: 15 tries, none drawn there), so there it may have no frame to be caught at.)
        const early = await catchWhere('early, short of half the width (back where it set out from)', [20, 20, 20, 20, 20, 20], { above: -width / 2 + 12, moving: true, toward: -1 });
        if (early) {
        const home = early.start;
        assert.ok(early.before.settling && !early.after.settling, `caught: ${JSON.stringify(early)}`);
        assert.equal(early.after.space, home, `nearer where it set out from: still that space (${JSON.stringify(early)})`);
        assert.ok(heldAt(early), `held where it's drawn (${JSON.stringify([early.prev, early.before])} → ${JSON.stringify(early.after)})`);
        const headedFor = (await asked()).at(-1);
        assert.ok(headedFor && headedFor !== home, 'the next space had been asked for at the lift');
        await page.evaluate(() => T.rtTrackpadRun('.space-title .title', [-10, -10, -10, -10, -10, -10]));
        await page.waitForTimeout(300); // (the fingers resting: no speed at the lift, the nearest space)
        await page.evaluate(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => T.rtCount('.m-swiping') === 0, null, { timeout: scaled(3000) });
        assert.equal(await spaceOf(), home, 'back where it set out from');
        assert.deepEqual((await asked()).slice(-1), [home], 'that space asked back of the copy');
        }
        await page.evaluate(() => T.unmountRuntime());

        // (3) A touch and no swipe: settled again, to the nearest space.
        const touched = await catchWhere('under way, past half the width (a touch alone)', Array(far).fill(20), { below: -width / 2, moving: true, toward: -1 });
        if (touched) {
        assert.ok(!touched.after.settling && touched.after.space !== touched.start, `caught nearer the next space: ${JSON.stringify(touched)}`);
        await page.evaluate(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => T.rtCount('.m-swiping') === 0, null, { timeout: scaled(3000) });
        assert.equal(await spaceOf(), touched.after.space, 'settled again at the space it was nearest');
        }
        await page.evaluate(() => T.unmountRuntime());
      });

      // What takes the pointer over the page, measured mid-swipe as Margin.app's overlay does (host-app.ts hitRects):
      // the list slid sideways under the page area, clipped by the sidebar, is nothing there (2026-11-20, his recording:
      // swiping back, its rows counted, and Margin.app's pointer catcher, alpha 0.01 a box, drew a sidebar-shaped grey
      // band over the page and took its clicks).
      await t.test('space swipe: nothing more takes the pointer over the page than at rest, held and settling', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, replies: { setSpace: { shown: null } } }));
        await page.evaluate(() => T.rtSettings({ sidebarPinnedOpen: true }));
        await page.waitForFunction(() => __rt.runtime.vm.window.sidebar === 'open', null, { timeout: scaled(2000) });
        // (From the second space: back is a space's list too, not Arc's Library before the first.)
        await page.evaluate(() => { const rt = __rt as any; rt.mock.state = { ...rt.mock.state, activeSpaceByWindow: { 1: rt.mock.state.spaces[1].id } }; rt.host.setState(rt.mock.state); });
        await page.waitForFunction(() => (__rt.runtime.vm as any).space.id === (__rt as any).mock.state.spaces[1].id, null, { timeout: scaled(2000) });
        const l = (await layout())!;
        assert.ok(l.left > 0, 'the page beside the sidebar');
        const slot = { left: l.left, top: l.top, right: l.width - l.right, bottom: l.height - l.bottom };
        // (hitRects reads a clip-path's box with clipPathBox, of the same module: given to it by name in the page.)
        const measure = () => page.evaluate(([src, clipSrc, slot]) => {
          const clip = new Function(`return (${clipSrc})`)();
          const hits = new Function('clipPathBox', `return (${src})`)(clip) as typeof hitRects;
          return hits(__rt.runtime.view.rootElement()!, slot as { left: number, top: number, right: number, bottom: number });
        }, [hitRects.toString(), clipPathBox.toString(), slot] as const);
        const rest = await measure();
        assert.equal(rest.all, false);
        // (No more than at rest: the resize edge over the page's edge goes while the sidebar clips, not drawn there.)
        const within = (now: { rects: number[][], all: boolean }) => !now.all && now.rects.every(([x, y, w, h]) =>
          rest.rects.some(([X, Y, W, H]) => x >= X && y >= Y && x + w <= X + W && y + h <= Y + H));
        const width = (await page.evaluate(() => T.rtRect('.margin-sidebar')))!.width;
        // Both ways: back (the list sliding right, toward the page: his recording) and on (away from it, the next
        // space's list coming in under the page area).
        for (const dx of [-20, 20]) {
          await page.evaluate(() => T.rtWheelPhase('began'));
          for (const steps of [6, Math.ceil(width / 40), Math.ceil(width / 20)]) {
            await page.evaluate(([n, d]) => T.rtTrackpadRun('.space-title .title', Array(n).fill(d)), [steps, dx] as const);
            assert.ok(await page.evaluate(() => T.rtCount('.m-swiping')) > 0);
            const now = await measure();
            assert.ok(within(now), `${dx < 0 ? 'back' : 'on'}, held ${steps} steps in: nothing more over the page (${JSON.stringify(now)} vs ${JSON.stringify(rest)})`);
          }
          await page.evaluate(() => T.rtWheelPhase('ended'));
          for (let i = 0; i < 4; i++) {
            await page.evaluate(() => T.rtFrames(2));
            const now = await measure();
            assert.ok(within(now), `${dx < 0 ? 'back' : 'on'}, settling: nothing more over the page (${JSON.stringify(now)})`);
          }
          await page.waitForFunction(() => T.rtCount('.m-swiping, .m-settling') === 0, null, { timeout: scaled(3000) });
        }
        await page.evaluate(() => T.unmountRuntime());
      });

      await t.test('the launcher in Margin.app\'s overlay: not focused as it first draws, focused at the app\'s word or when it comes later', async () => {
        // (Its overlay isn't on screen as it first draws: Margin.app starting, a link back, a page reloaded.)
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', inNewTab: true, focusLauncherAtMount: false }));
        assert.equal(await page.evaluate(() => T.rtCount('.launcher')), 1);
        assert.notEqual(await page.evaluate(() => T.rtActive()), 'launcher', 'nothing focused at the mount');
        await page.evaluate(() => __rt.runtime.render());
        assert.notEqual(await page.evaluate(() => T.rtActive()), 'launcher', 'nor at a later drawing of the same launcher');
        // The app showed it over a new window in front (its `shown` push with `focus`).
        assert.equal(await page.evaluate(() => __rt.runtime.focusLauncher()), true);
        assert.equal(await page.evaluate(() => T.rtActive()), 'launcher');
        // With the palette open, the palette keeps the focus.
        await page.evaluate(() => T.rtDispatch('palette.open'));
        assert.equal(await page.evaluate(() => __rt.runtime.focusLauncher()), false);
        assert.equal(await page.evaluate(() => T.rtActive()), 'palette');
        await page.evaluate(() => T.rtDispatch('palette.close'));
        // A launcher that comes after the first drawing (a new tab in the window): focused as it shows.
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', inNewTab: false, focusLauncherAtMount: false }));
        assert.equal(await page.evaluate(() => T.rtCount('.launcher')), 0);
        assert.equal(await page.evaluate(() => __rt.runtime.focusLauncher()), false, 'no launcher: nothing to focus');
        await page.evaluate(() => { __rt.host.inNewTab = true; __rt.runtime.render(); });
        assert.equal(await page.evaluate(() => T.rtCount('.launcher')), 1);
        assert.equal(await page.evaluate(() => T.rtActive()), 'launcher');
      });

      await t.test('native keyboard selection immediately highlights a saved row', async () => {
        await page.evaluate(() => T.mountRuntime({ container: 'document', mode: 'fullscreen' }));
        const result = await page.evaluate(() => {
          const state = __rt.host.getState()!;
          const id = 't-saved00001';
          __rt.host.setState({ ...state, keptTabs: { ...state.keptTabs, [id]: { id, url: 'https://saved.test/', title: 'Saved', favIconUrl: '', spaceId: state.activeSpaceByWindow[1], order: 999, lastActive: 0, keptAt: 1, why: 'window' } } });
          __rt.runtime.switchTo(id, new Promise(() => {}));
          return { target: __rt.runtime.ui.switchingTo, active: __rt.runtime.vm.space.today.find((row) => row.id === id)?.active };
        });
        assert.deepEqual(result, { target: 't-saved00001', active: true });
      });

      await t.test('dedicated Settings: its own page, as System Settings (the categories beside the chosen one\'s settings); never under the search field in Margin.app\'s window', async () => {
        await settingsPageChecks(page);
      });

      await t.test('the launcher\'s Settings: Margin\'s inputs in the theme\'s settings part, each saving through its field', async () => {
        const platform = { browser: 'safari', os: 'mac', features: { sleepTabs: 'discard', blockGestures: true, newTabHint: true, search: 'app', shortcuts: MAC_KEYS } };
        await page.evaluate((p) => T.mountRuntime({ container: 'document', mode: 'inpage', inNewTab: true, platform: p, replies: { wakeSleeping: 0 } }), platform);
        await page.evaluate(() => T.rtSetUi({ settingsOpen: true }));
        const form = () => page.evaluate(() => {
          const q = <El extends Element = HTMLInputElement>(s: string) => [...document.querySelectorAll<El>(s)];
          return {
            select: q<HTMLSelectElement>('.settings-form select').map((s) => [s.value, [...s.options].map((o) => o.textContent)]),
            numbers: q('.settings-form input[type="number"]').map((i) => i.value),
            toggles: q('.settings-form input[type="checkbox"][switch]').map((i) => [i.checked, i.disabled]),
            lists: q('.settings-form textarea').length,
            shortcuts: q('.settings-form input.shortcut').map((i) => [i.readOnly, i.value]),
          };
        });
        const f = await form();
        assert.deepEqual(f.select, [
          ['arcadia', PACKAGE_THEMES.map((id) => PACKAGE_THEME_NAMES[id as keyof typeof PACKAGE_THEME_NAMES])],
          ['left', ['Left', 'Right']],
          // (Edit Theme Color's ticks: a browser's page plays no haptics, so a click or nothing.)
          ['auto', ['A click', 'Off']],
          // (Its own settings: its own Sidebar position, over every theme's.)
          ['all', ['Left (default)', 'Left', 'Right']],
          ['12', ['After 12 hours', 'After 24 hours', 'After 7 days', 'After 30 days', 'Never']],
          ['global', ['All spaces', 'Spaces with the same browser profile']],
        ]);
        assert.equal(f.numbers.length, 0, 'no sidebar width: its edge sets it');
        assert.equal(f.toggles.length, 7);
        assert.equal(await page.getByLabel('Instant highlights').isChecked(), false);
        assert.equal(f.lists, 1);
        assert.equal(f.shortcuts.length, 16, 'five shared and eleven in the app, including New Private Window');
        assert.ok(f.shortcuts.every(([ro]) => ro));
        const lastSent = (type: string) => page.evaluate((t) => T.rtSent().filter(([k]) => k === t).at(-1) ?? null, type);
        await page.getByLabel('Instant highlights').check();
        assert.deepEqual(await lastSent('updateSettings'), ['updateSettings', { patch: { instantHighlights: true } }]);
        await page.click('label:has-text("Keep the frame") input');
        assert.deepEqual(await lastSent('updateSettings'), ['updateSettings', { patch: { frameWhenHidden: false } }]);
        // Theme: the profile's here. (In Margin.app's window each space has its own, chosen in the theme store:
        // space-themes.test.ts, theme-store.test.ts.)
        await page.selectOption('.settings-form select >> nth=0', 'pixel');
        assert.deepEqual(await lastSent('updateSettings'), ['updateSettings', { patch: { theme: 'pixel' } }]);
        await page.click('label:has-text("Next tab") input');
        await page.keyboard.press('Control+Alt+KeyN');
        const saved = (await lastSent('updateSettings'))![1].patch.shortcuts;
        assert.match(saved.nextTab, /KeyN$/);
        await page.click('label:has-text("Next space") input');
        await page.keyboard.press('Alt+KeyS');
        assert.match(await page.evaluate(() => document.querySelector('.settings-form .help.error')?.textContent ?? ''), /already used for “Show or hide the sidebar”/);
        await page.keyboard.press('Escape');
        // Margin.app's keys: Delete turns one off; a numbered one takes a digit (its modifiers for 1–9).
        await page.click('label:has-text("Pin or unpin the tab") input');
        await page.keyboard.press('Backspace');
        assert.equal((await lastSent('updateSettings'))![1].patch.appKeys.togglePin, '');
        await page.click('label:has-text("Go to space 1–9") input');
        await page.keyboard.press('Alt+Meta+KeyP');
        assert.match(await page.evaluate(() => document.querySelector('.settings-form .help.error')?.textContent ?? ''), /takes a digit/);
        await page.keyboard.press('Alt+Control+Digit4');
        assert.equal((await lastSent('updateSettings'))![1].patch.appKeys.spaceDigits, 'Ctrl+Alt+Digit1');
        await page.click('button:has-text("Wake All Tabs")');
        await page.waitForFunction(() => /No tabs are asleep/.test(document.querySelector('.settings-form')?.textContent ?? ''));
        assert.deepEqual(await lastSent('wakeSleeping'), ['wakeSleeping', {}]);
        assert.deepEqual(await page.evaluate(() => T.rtRefused()), []);
        await page.evaluate(() => T.unmountRuntime());
      });

      await t.test('Margin\'s renderer keeps guarded parts to Margin\'s labels, whatever template it\'s given', async () => {
        const r = await page.evaluate(() => T.guardedRaw());
        assert.equal(r.menu, 'Close Tab', 'no "Delete", no "Remove:" before the label');
        assert.equal(r.notice, 'Margin works in full screen.', 'the notice\'s own text, not "Update required."');
        assert.equal(r.prompt, '', 'the slot\'s own words are gone');
        assert.deepEqual(r.attrs, [], 'no static tooltip or label anywhere in them');
        assert.equal(r.paths, 1, 'the icon stays');
        assert.ok(r.warnings.some((w) => /Delete/.test(w)), r.warnings.join('\n'));
      });

      await t.test('Margin.app\'s own window with nothing hosted: its page area the launcher, opaque, never a see-through hole', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'windowed', appWindow: true }));
        const e = await page.evaluate(() => T.rtEmptyPage());
        assert.ok(e.page && e.launcher, 'a launcher drawn in the page card');
        const [px, py, pw, ph] = e.page!, [lx, ly, lw, lh] = e.launcher!;
        assert.ok(Math.abs(px + pw / 2 - (lx + lw / 2)) <= 1 && Math.abs(py + ph / 2 - (ly + lh / 2)) <= 1 && lw >= pw - 8 && lh >= ph - 8, `the page's box covered: ${e.page} ${e.launcher}`);
        const alpha = /^rgba\(/.test(e.background!) ? Number(e.background!.split(',').at(-1)!.replace(')', '')) : 1;
        assert.ok(/^rgba?\(/.test(e.background!) && alpha === 1, `opaque: ${e.background}`);
        await page.evaluate(() => T.unmountRuntime());
      });

      // Arcadia's own page loader (Margin.app, while an item opens): a calm white card (near-black in Dark Mode), in
      // its middle a soft tile in the space's colour with a thin ring turning in it, Margin's words under it, muted.
      await pageLoaderChecks(t, browser, {
        id: 'arcadia', dir: ARCADIA, script,
        label: '.opening-label', mark: '.opening-mark',
        animations: ['arcadia-spin'],
        icon: { size: 32 },
        skeleton: [['.space-title .title', ''], ['.space-title .emoji', ''], ['.tabs', '::after'], ['.spaces', '::before']],
        starting: ['arcadia-spin', 'arcadia-breathe'],
        look: async (_page, ev) => {
          const read = () => ev(() => ({ card: T.rtLoader()!.background, tile: T.rtComputed('.opening-mark', 'background-color'), mark: T.rtRect('.opening-mark')!, label: T.rtRect('.opening-label')!, slot: T.rtRect('m-page-loader')!,
            size: T.rtComputed('.opening-label', 'font-size'), color: T.rtComputed('.opening-label', 'color'), radius: T.rtComputed('.opening-mark', 'border-top-left-radius'), ring: T.rtPseudo('.opening-mark', '::after') }));
          const personal = await read();
          assert.deepEqual(rgba(personal.card), [255, 255, 255, 1], 'a white card');
          assert.deepEqual([personal.mark.width, personal.mark.height, personal.radius], [56, 56, '16px'], 'a soft rounded tile');
          assert.ok(Math.abs(personal.mark.x - personal.slot.x) <= 1 && Math.abs(personal.mark.y - personal.slot.y) <= 1, 'in the card\'s middle');
          assert.ok(personal.label.top >= personal.mark.bottom + 8 && Math.abs(personal.label.x - personal.mark.x) <= 1, 'the label under it');
          assert.equal(personal.size, '13px');
          assert.ok(rgba(personal.color)[3] <= 0.6, `muted (${personal.color})`);
          assert.deepEqual([personal.ring?.animation, personal.ring?.width], ['arcadia-spin', 24], 'a thin ring turning in the tile');
          // The tile is the space's colour, soft: #ffd23f at 24 % in white; another space, another tile.
          assert.ok(near(rgba(personal.tile), [255, 244, 209], 4), `the tile in the space's colour (${personal.tile})`);
          await ev(() => T.rtApply('switchSpace', 'work'));
          const work = await read();
          assert.ok(near(rgba(work.tile), [224, 237, 255], 4), `… and in another space's (${work.tile})`);
          await ev(() => T.rtApply('switchSpace', 'personal'));
        },
        looks: [
          ['Dark Mode', { colorScheme: 'dark' }, async (_page, ev) => {
            const d = await ev(() => ({ card: T.rtLoader()!.background, color: T.rtComputed('.opening-label', 'color'), tile: T.rtComputed('.opening-mark', 'background-color') }));
            assert.deepEqual(rgba(d.card), [27, 27, 31, 1], 'a near-black card');
            assert.ok(rgba(d.color)[0] > 200 && rgba(d.tile)[0] < 120, `light words, a dark tile (${d.color}, ${d.tile})`);
          }],
          ['more contrast', { contrast: 'more' }, async (_page, ev) => {
            const c = await ev(() => ({ card: T.rtLoader()!.background, color: T.rtComputed('.opening-label', 'color'), edge: T.rtComputed('.opening-mark', 'box-shadow') }));
            assert.deepEqual([rgba(c.card), rgba(c.color)], [[255, 255, 255, 1], [0, 0, 0, 1]], 'black on white');
            assert.match(c.edge ?? '', /inset/, 'the tile outlined');
          }],
        ],
      });

      // Settings › Appearance › Sidebar position (ui/sidebar-side.ts): Arcadia draws its sidebar on the right too, its
      // layout mirrored (nothing in it turned round); the left as it always was.
      await t.test('the sidebar on the right: docked, hidden (in the frame or not) and out over the page, the left\'s layout mirrored; its zone and resize handle by the page; the command bar centred; the Library in from the right', async () => {
        const W = 1280, H = 800;
        const mount = (o: Record<string, unknown>) => page.evaluate((o) => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', container: 'document', ...o } as any), o);
        const box = (s: string) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; }, s);
        const still = () => page.waitForFunction(() => [...document.querySelectorAll('.margin-sidebar, .library')].every((el) => el.getAnimations().length === 0));
        const side = () => page.evaluate(() => document.querySelector('.arcadia')!.getAttribute('data-side'));
        const near1 = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} vs ${b}`);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        try {
          // Docked: the left's insets swapped; the sidebar at the window's right edge, the page's box at its left.
          await mount({});
          assert.equal(await side(), 'left', 'the left by default');
          const left = (await layout())!;
          await mount({ settings: { sidebarSide: 'right' } });
          assert.equal(await side(), 'right');
          const right = (await layout())!;
          assert.deepEqual(right, { ...left, left: left.right, right: left.left }, 'the page card mirrored: its left inset the left\'s right and back');
          const sidebar = (await box('.margin-sidebar'))!;
          assert.deepEqual([sidebar.right, sidebar.width], [W, 260], 'the sidebar at the window\'s right edge');
          const pageBox = (await box('m-page'))!;
          near1(pageBox.left, left.right, 'the page\'s box: its left the left\'s right inset');
          near1(W - pageBox.right, left.left, 'its right the left\'s left inset');
          // The resize handle straddles its left edge (the page's side), its pill just inside it.
          const resizer = (await box('.resizer'))!;
          assert.deepEqual([resizer.left, resizer.right], [sidebar.left - 4, sidebar.left + 8], 'the resize handle on the sidebar\'s left edge');
          assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.resizer')!, '::after').left), '6px', 'its pill 2 px in from the page');
          // A wider sidebar: the page beside it, on the left.
          await mount({ settings: { sidebarSide: 'right', themes: { arcadia: { sidebarWidth: 330 } } } });
          assert.deepEqual([(await layout())!.left, (await layout())!.right], [8, 330]);

          // The command bar: its layer beside the sidebar (on the left), the panel centred on the window.
          await mount({ settings: { sidebarSide: 'right' } });
          await page.evaluate(() => T.rtDispatch('palette.open'));
          await page.waitForFunction(() => !!document.querySelector('.palette'));
          const layer = (await box('.palette-layer'))!;
          assert.deepEqual([layer.left, layer.right], [0, W - 260], 'the layer up to the sidebar');
          const bar = (await box('.palette'))!;
          near1((bar.left + bar.right) / 2, W / 2, 'the panel centred on the window');
          await page.evaluate(() => T.rtDispatch('palette.close'));

          // Hidden in the frame: the page as on the left; the hover zone at the right edge, the sidebar off past it.
          await mount({ settings: { sidebarPinnedOpen: false } });
          const hiddenLeft = (await layout())!;
          await mount({ settings: { sidebarSide: 'right', sidebarPinnedOpen: false } });
          assert.deepEqual(await layout(), hiddenLeft, 'the page in the frame, as on the left');
          const zone = (await box('.peek-zone'))!;
          assert.ok(zone.width > 0 && zone.right === W, `the hover zone at the right edge (${JSON.stringify(zone)})`);
          await still();
          const off = (await box('.margin-sidebar'))!;
          assert.ok(off.left >= W, `hidden: off past the right edge (${off.left})`);
          // Out over the page: from the right edge, in the card's frame.
          await page.mouse.move(2, 400);
          await elapse(50, 'the left edge must bring nothing out');
          assert.equal(await page.evaluate(() => T.rtVm().sidebar), 'hidden', 'the left edge brings nothing out');
          await page.mouse.move(W - 1, 400);
          await page.waitForFunction(() => T.rtVm().sidebar === 'peek');
          await still();
          const out = (await box('.margin-sidebar'))!;
          assert.deepEqual([out.right, out.top, out.bottom, out.width], [W - 8, 8, H - 8, 260], 'out over the page from the right edge, on the page card');
          assert.deepEqual(await layout(), hiddenLeft, 'moving nothing');
          await page.evaluate(() => T.rtSetUi({ sidebar: null }));
          await page.mouse.move(640, 400);
          // No frame: the whole window, as on the left.
          await mount({ settings: { sidebarSide: 'right', sidebarPinnedOpen: false, frameWhenHidden: false } });
          assert.deepEqual([(await layout())!.left, (await layout())!.right, (await layout())!.radius], [0, 0, 0], 'no frame: the whole window');

          // The Library: in from the right (half way: half of it in), the page beside it at the left, room made.
          await mount({ mode: 'windowed', settings: { sidebarSide: 'right' } });
          await page.evaluate(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); T.rtDispatch('library.open'); });
          await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open);
          await still();
          const lib = (await box('.library'))!;
          assert.deepEqual([lib.right, lib.width], [W, 417], 'open: at the window\'s right edge');
          // The first report can still describe the closed sidebar, even with reduced motion.
          await page.waitForFunction(() => T.rtLayouts().at(-1)?.right === 417);
          const beside = (await layout())!;
          assert.deepEqual([beside.left, beside.right], [8, 417], 'the page beside it, room made');
          assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.margin-sidebar')!).transform), 'matrix(0.9, 0, 0, 0.9, -27, 0)', 'the space under it drifted left');
          const rail = (await box('.lib-rail'))!;
          assert.deepEqual([rail.right, (await box('.lib-main'))!.right], [W - 8, W - 112], 'its rail at the right, the section beside it');
          await page.evaluate(() => { const r = document.querySelector('.arcadia') as HTMLElement; r.setAttribute('m-library-swipe', ''); r.style.setProperty('--m-library-progress', '0.5'); });
          near1((await box('.library'))!.left, W - 417 / 2, 'half way in: half of it in from the right');
          await page.evaluate(() => { const r = document.querySelector('.arcadia') as HTMLElement; r.removeAttribute('m-library-swipe'); r.style.removeProperty('--m-library-progress'); T.rtDispatch('library.close'); });
          await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open);
          // Margin's own window (m-page-slides): its own page slides left past the window's edge, its width kept.
          await mount({ mode: 'windowed', settings: { sidebarSide: 'right' } });
          const before = (await layout())!;
          await page.evaluate(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-slides', ''); T.rtDispatch('library.open'); });
          await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open);
          await page.waitForFunction(() => (T.rtLayouts().at(-1)?.right ?? 0) === 417);
          const slid = (await layout())!;
          assert.deepEqual([slid.right, slid.left, W - slid.left - slid.right], [417, before.left - (417 - 260), W - before.left - before.right], 'slid left past the edge, as wide as before');
          await page.evaluate(() => T.rtDispatch('library.close'));
          await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open);
          // A hosted app's window there (m-page-state shown) slides past the display's left edge too, its width kept (its
          // group's gap after Margin's tile, never a left reservation: core host/layout.rs `group`).
          await page.waitForFunction((left) => T.rtLayouts().at(-1)?.left === left, before.left);
          await page.evaluate(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); T.rtDispatch('library.open'); });
          await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open);
          await page.waitForFunction(() => (T.rtLayouts().at(-1)?.right ?? 0) === 417);
          const hostedSlid = (await layout())!;
          assert.deepEqual([hostedSlid.right, hostedSlid.left, W - hostedSlid.left - hostedSlid.right], [417, before.left - (417 - 260), W - before.left - before.right], 'a hosted app: slid left past the edge, as wide as before');
          await page.evaluate(() => T.rtDispatch('library.close'));
          await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open);
        } finally {
          await page.evaluate(() => { const r = document.querySelector('.arcadia'); r?.removeAttribute('m-page-state'); r?.removeAttribute('m-page-slides'); });
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await page.mouse.move(640, 400);
        }
      });

      await t.test('no request was made, no error thrown', () => {
        assert.deepEqual(seen.requests, []);
        assert.deepEqual(seen.errors, []);
      });
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

// Arcadia as Arc's sidebar (M2.10, docs/ARC-SIDEBAR.md: every number below was measured in Arc 1.174.2), in WebKit
// and Chromium through the runtime: the page card (8 pt in, Arc's 6 pt corner, its one shadow, no hairline); the
// sidebar's sizes (32 pt top buttons, the 36 pt address pill and title row, rows 41 pt apart with 36 pt fills, a
// folder's 22 × 16 glyph and its pins 16 pt in, titles 35 pt into their row, the 48 pt bottom bar under its edge, its buttons level with the card's bottom);
// a row's hover (black at 5%, at once); what shows only under the pointer (the space's chevron and •••, the address
// pill's tools, "↓ Clear" while the pointer is anywhere in the sidebar); the inert controls doing nothing; and the
// space's ••• opening the space's own menu under it.
for (const [engineName, engine] of ENGINES) {
  test(`Arcadia as Arc's sidebar in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      const ev = <A, R>(fn: (a: A) => R, a?: A) => page.evaluate(fn as any, a) as Promise<Awaited<R>>;
      assert.equal((await page.evaluate(([p]) => T.loadBuiltin(p, 'arcadia', []), [themeForPage(ARCADIA)] as const)).ok, true);
      await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', hosted: true }));
      await page.waitForFunction(() => T.rtLayouts().length > 0);
      const rect = (s: string, n = 0) => ev(([sel, i]) => T.rtRect(sel, i), [s, n] as const);
      // (How wide the Library's Spaces is: its cards, 240 pt and 24 apart, its rail and the column for a new one; all but 56 pt at most.)
      const spacesWide = () => ev(() => Math.max(417, Math.min(innerWidth - 56, 200 + 264 * (window as any).__rt.runtime.vm.spaces.length)));
      const away = async () => { await page.mouse.move(900, 400); await page.waitForTimeout(40); };
      // The "+"'s popover in: there, not closing, and nothing of its way in (its grow, the "+" turning) still running,
      // on the page's own clock (a virtual Mac's frames come 100-450 ms apart: a fixed wait read it mid-grow).
      const settled = async () => {
        const running = () => ev(() => [...(document.querySelector('m-menu')?.getAnimations({ subtree: true }) ?? []), ...(document.querySelector('.bar .add')?.getAnimations({ subtree: true }) ?? [])].filter((a) => a.playState === 'running').map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty));
        const ok = await page.waitForFunction(() => !!document.querySelector('m-menu .tab-menu') && !document.querySelector('m-menu')!.hasAttribute('m-closing') && ![...document.querySelector('m-menu')!.getAnimations({ subtree: true }), ...(document.querySelector('.bar .add')?.getAnimations({ subtree: true }) ?? [])].some((a) => a.playState === 'running'), null, { timeout: 2000 * SLOW }).then(() => true, () => false);
        assert.ok(ok, `the "+"'s popover in and settled (there: ${await ev(() => !!document.querySelector('m-menu .tab-menu'))}, running: ${JSON.stringify(await running())})`);
      };

      // (8 pt on every side, Tirth's, 2026-12-18; Arc's inset is 10 pt. Arc's 6 pt corner.)
      await t.test('the page card: 8 pt in on every side (its top level with the top row\'s buttons, its left 8 pt past the rows), its 6 pt corner, one shadow and no hairline', async () => {
        const card = (await rect('.card-edge'))!;
        assert.deepEqual([card.top, 1280 - card.right, 800 - card.bottom], [8, 8, 8], 'its top level with the top row\'s buttons, its right and bottom as much');
        const rows = await ev(() => Math.max(...[...document.querySelectorAll('.margin-sidebar .tab')].map((el) => el.getBoundingClientRect().right)));
        assert.equal(card.left - rows!, 8, `the same 8 pt between the sidebar's rows and the card (${card.left - rows!})`);
        // The page-load line: centred in the strip above the card (as far from the window's top as from the card's),
        // and over the card's middle.
        const line = (await rect('.loader'))!;
        assert.deepEqual([line.top, card.top - line.bottom, line.height], [2, 2, 4], `the load line centred in the top strip (${line.top}–${line.bottom})`);
        assert.ok(Math.abs((line.left + line.right) / 2 - (card.left + card.right) / 2) < 0.5, 'over the card\'s middle');
        assert.equal(await ev(() => T.rtComputed('.card-edge', 'border-top-left-radius')), '6px');
        const shadow = await ev(() => T.rtComputed('.card-edge', 'box-shadow'));
        assert.match(shadow!, /^rgba\(0, 0, 0, 0\.25\) 0px 1px 7px( 0px)?$/, `Arc's one shadow (${shadow})`);
      });

      await t.test('the sizes Arc measures: top buttons, the address pill, the title row, rows, folders, the bottom bar', async () => {
        const toggle = (await rect('.keep-open'))!;
        assert.deepEqual([toggle.width, toggle.height, toggle.top], [32, 32, 8], 'the top bar\'s buttons: 32 pt, 8 pt down');
        assert.equal(toggle.top, (await rect('.card-edge'))!.top, 'the page card\'s top level with them');
        // The window's buttons: Arc's 12 pt dots, 20 apart from 17, centred on the bar (each drawn inside its button, 20 by 32).
        const dots = await ev(() => [...document.querySelectorAll('.window-button')].map((b) => { const r = b.querySelector('svg')!.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; }));
        assert.deepEqual(dots, [[23, 24, 12, 12], [43, 24, 12, 12], [63, 24, 12, 12]], 'the window\'s buttons');
        assert.equal(toggle.left, 77, 'the sidebar toggle at 77 pt, as Arc\'s');
        const pill = (await rect('.address'))!;
        assert.deepEqual([pill.left, pill.top, pill.height], [8, 46, 36], 'the address pill');
        const title = (await rect('.space-title'))!;
        assert.deepEqual([title.top, title.height], [90, 36], 'the title row under it');
        const emoji = (await rect('.space-title .emoji'))!;
        assert.deepEqual([emoji.left, emoji.width, emoji.height], [13, 26, 26], 'the space\'s icon in a 26 pt box');
        const folder = (await rect('.folder'))!, glyph = (await rect('.folder .folder-icon'))!;
        assert.deepEqual([folder.left, folder.top, folder.height], [8, 131, 36], 'the first row: its fill at 131, 36 tall');
        assert.deepEqual([glyph.width, glyph.height, glyph.left - folder.left], [22, 16, 8.5], 'a folder\'s glyph');
        const folderTitle = (await rect('.folder .title'))!;
        assert.equal(folderTitle.left - folder.left, 35, 'a folder\'s name 35 pt in');
        const pin = (await rect('.pin.nested'))!, pinTitle = (await rect('.pin.nested .title'))!;
        assert.equal(pin.left - folder.left, 16, 'a folder\'s pins 16 pt in');
        assert.deepEqual([pin.height, pinTitle.left - pin.left], [36, 35], 'a pin: 36 pt, its title 35 pt in');
        const rows = await ev(() => [...document.querySelectorAll('.margin-sidebar :is(.pins > .folder, .pins > .pin)')].slice(0, 6).map((e) => e.getBoundingClientRect().top));
        assert.deepEqual(rows.slice(1).map((y, i) => y - rows[i]), [41, 41, 41, 41, 41], 'rows 41 pt apart');
        assert.equal(await ev(() => T.rtComputed('.margin-sidebar .pin .title', 'font-size')), '13.5px');
        const bar = (await rect('.bar'))!, archive = (await rect('.bar .archive'))!, add = (await rect('.bar .add'))!;
        assert.deepEqual([bar.height, archive.left, archive.width, bar.right - add.right, add.width], [48, 8, 32, 8, 32], 'the bottom bar');
        assert.equal(add.bottom, (await rect('.card-edge'))!.bottom, 'its buttons level with the page card\'s bottom');
        assert.match((await ev(() => T.rtComputed('.bar', 'box-shadow')))!, /rgba\(0, 0, 0, 0\.05\) 0px -1px 0px/, 'its edge');
      });

      await t.test('a row under the pointer: black at 5%, at once', async () => {
        const row = (await rect('.pin.nested', 1))!;
        await page.mouse.move(row.x, row.y);
        await page.waitForTimeout(30);
        assert.equal(await ev(() => getComputedStyle(document.querySelectorAll('.pin.nested')[1]).backgroundColor), 'rgba(0, 0, 0, 0.05)');
        // Its ×: Arc's 24 pt, 6.5 pt in from the fill's right; the title ending before it.
        const x = await ev(() => { const p = document.querySelectorAll('.pin.nested')[1]; const r = p.getBoundingClientRect(), i = p.querySelector('.icon')!.getBoundingClientRect(), t = p.querySelector('.title')!.getBoundingClientRect(); return { w: i.width, inset: Math.round((r.right - i.right) * 10) / 10, mid: Math.round((i.top + i.height / 2 - r.top) * 10) / 10, before: t.right <= i.left }; });
        assert.deepEqual(x, { w: 24, inset: 6.5, mid: 18, before: true }, 'the ×');
        // Dark (Arc's, measured in a dark space): white at 10%.
        await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
        await page.waitForTimeout(30);
        assert.equal(await ev(() => getComputedStyle(document.querySelectorAll('.pin.nested')[1]).backgroundColor), 'rgba(255, 255, 255, 0.1)', 'dark');
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        // (At once: no fade of its fill; its one transition the press's spring on its transform, Arc's 0.992.)
        assert.deepEqual(await ev(() => { const cs = getComputedStyle(document.querySelectorAll('.pin.nested')[1]); return [cs.transitionProperty, cs.transitionDuration]; }), ['transform', '0.4s']);
        await away();
      });

      await t.test('only under the pointer: the title\'s chevron and •••, the address tools, "↓ Clear" anywhere in the sidebar', async () => {
        const visible = (s: string) => ev((sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0; }, s);
        await away();
        assert.deepEqual([await visible('.title-more'), await visible('.title-chevron'), await visible('.space-title .emoji')], [false, false, true]);
        const title = (await rect('.space-title'))!;
        await page.mouse.move(title.x, title.y);
        await page.waitForTimeout(30);
        assert.deepEqual([await visible('.title-more'), await visible('.title-chevron'), await visible('.space-title .emoji')], [true, true, false], 'the chevron in the icon\'s place, ••• at the right');
        await away();
        assert.equal(await visible('.address-tools'), false);
        const pill = (await rect('.address'))!;
        await page.mouse.move(pill.x, pill.y);
        await page.waitForTimeout(30);
        assert.equal(await visible('.address-tools'), true);
        await away();
        assert.equal(await visible('.clear'), false, 'Clear: not while the pointer is over the page');
        const row = (await rect('.pin.nested'))!;
        await page.mouse.move(row.x, row.y);
        await page.waitForTimeout(30);
        assert.equal(await visible('.clear'), true, 'Clear: while it\'s anywhere in the sidebar');
        await away();
      });

      // Clear as Arc's (Tirth's screenshot beside Arcadia's, 2026-11-27: Arcadia's sat on a patch of the space's flat
      // colour, over the grain, the line running under it): no fill; its words 6 pt in from the rows' right edge
      // (Tirth, 2026-12-18: a bit further right than Arc's 10); the
      // line stopping 8 pt before its arrow while it shows, to 10 pt in while it doesn't (the pointer elsewhere, or no
      // tabs today), as Arc's.
      await t.test('"↓ Clear" as Arc\'s: no fill, the line stopping 8 pt before its arrow; hidden or none, the line to 10 pt in', async () => {
        await ev(() => document.querySelector('.today-split')!.scrollIntoView({ block: 'center' }));
        const look = () => ev(() => {
          const rule = document.querySelector('.today-split .rule')!.getBoundingClientRect();
          const c = document.querySelector('.clear') as HTMLElement | null;
          const row = document.querySelector('.new-tab-row')!.getBoundingClientRect();
          if (!c || getComputedStyle(c).display === 'none') return { line: [rule.left, rule.right], rowRight: row.right, clear: null };
          const arrow = c.querySelector('.clear-icon')!.getBoundingClientRect();
          const words = document.createRange();
          words.selectNodeContents(c);
          const end = [...words.getClientRects()].reduce((m, x) => Math.max(m, x.right), 0);
          return { line: [rule.left, rule.right], rowRight: row.right, clear: { fill: getComputedStyle(c).backgroundColor, gap: arrow.left - rule.right, inset: row.right - end, middle: Math.abs(arrow.top + arrow.height / 2 - (rule.top + rule.height / 2)) } };
        });
        await away();
        const hidden = await look();
        const title = (await rect('.space-title'))!;
        await page.mouse.move(title.x, title.y);
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.clear')!).visibility === 'visible', null, { timeout: scaled(2000) });
        const shown = await look();
        assert.equal(hidden.clear, null, 'Clear not shown with the pointer away');
        assert.ok(Math.abs(hidden.rowRight - hidden.line[1] - 10) < 0.5, `hidden: the line to 10 pt in, full width (${hidden.rowRight - hidden.line[1]})`);
        assert.equal(shown.line[0], hidden.line[0], 'its start the same');
        const c = shown.clear!;
        assert.equal(c.fill, 'rgba(0, 0, 0, 0)', 'no fill');
        assert.ok(Math.abs(c.gap - 8) < 0.5, `the line 8 pt before the arrow (${c.gap})`);
        assert.ok(Math.abs(c.inset - 6) < 1, `its words 6 pt in from the rows' right edge (${c.inset})`);
        assert.ok(c.middle < 1, `the arrow on the line (${c.middle})`);
        await away();
        // No tabs today: no Clear, the line to 10 pt in (the space's tabs put back after).
        await ev(() => { (window as any).__clearSaved = structuredClone((window as any).__rt.mock.state); });
        await ev(() => T.rtDispatch('today.clear'));
        await page.waitForFunction(() => !document.querySelector('.clear'), null, { timeout: scaled(2000) });
        const none = await look();
        assert.ok(Math.abs(none.rowRight - none.line[1] - 10) < 0.5, `the line to 10 pt in (${none.rowRight - none.line[1]})`);
        await ev(() => { const r = (window as any).__rt; r.mock.state = (window as any).__clearSaved; r.host.setState(r.mock.state); });
        await page.waitForFunction(() => !!document.querySelector('.clear'), null, { timeout: scaled(2000) });
      });

      // The command bar open, the sidebar stays the person's, as Arc's (Tirth, 2026-11-27: neither its hover nor its
      // scrolling worked under the bar's backdrop): the backdrop starts at its edge; a row there is under the pointer
      // and hovered, the wheel scrolls its list, a press on a tab closes the bar and shows the tab; a press over the
      // page still closes it.
      await t.test('the command bar open: the sidebar hovered, scrolled and pressed (the bar closing, the tab shown); a press over the page closes it', async () => {
        await away();
        await ev(() => T.rtSetScroll('.tabs-section', 0));
        await ev(() => T.rtDispatch('palette.open'));
        await page.waitForFunction(() => !!document.querySelector('.palette'), null, { timeout: scaled(2000) });
        const edge = await ev(() => [document.querySelector('.margin-sidebar')!.getBoundingClientRect().right, document.querySelector('.palette-layer .backdrop')!.getBoundingClientRect().left]);
        assert.equal(edge[1], edge[0], `the backdrop from the sidebar's edge (${edge})`);
        const panel = await ev(() => { const r = document.querySelector('.palette')!.getBoundingClientRect(); return [r.left + r.width / 2, r.width, innerWidth / 2, Math.min(766, innerWidth - 32)]; });
        assert.ok(Math.abs(panel[0] - panel[2]) < 0.5 && Math.abs(panel[1] - panel[3]) < 0.5, `the panel centred on the window, as wide as Arc's (${panel})`);
        const id = (await ev(() => T.rtTodayIds(1)))[0];
        const box = await ev((tid) => { const el = [...document.querySelectorAll<HTMLElement>('.margin-sidebar .tab')].find((t) => (window as any).__rt.runtime.view.subjectOf(t)?.id === tid) ?? document.querySelector<HTMLElement>('.margin-sidebar .tab')!; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
        await page.mouse.move(box.x, box.y);
        await page.waitForTimeout(30);
        const under = await ev(([x, y]) => { const el = document.elementFromPoint(x, y)!; const row = el.closest('.tab'); return { sidebar: !!el.closest('.margin-sidebar'), hovered: !!row && row.matches(':hover') }; }, [box.x, box.y] as const);
        assert.deepEqual(under, { sidebar: true, hovered: true }, 'a row under the pointer, hovered');
        const top = await ev(() => document.querySelector('.tabs-section')!.scrollTop);
        // (The row scrolled into view may have taken the list to its end, by how the Mac's fonts lay it out: the wheel
        // goes the way it can still scroll.)
        const down = await ev(() => { const l = document.querySelector('.tabs-section')!; return l.scrollHeight - l.clientHeight - l.scrollTop > 1; });
        await page.mouse.wheel(0, down ? 120 : -120);
        await page.waitForFunction((t) => document.querySelector('.tabs-section')!.scrollTop !== t, top, { timeout: scaled(2000) }).catch(async (e: Error) => {
          const l = await ev(() => { const el = document.querySelector('.tabs-section')!; return [el.scrollTop, el.scrollHeight, el.clientHeight]; });
          throw new Error(`${e.message}: the list not scrolled (from ${top}, ${down ? 'down' : 'up'}; scrollTop, scrollHeight, clientHeight ${l})`);
        });
        assert.equal((await ev(() => T.rtUi())).palette.open, true, 'scrolling leaves the bar open');
        // A press on a tab: the bar closes, the tab is shown.
        const tab = await ev(() => { const el = document.querySelector<HTMLElement>('.margin-sidebar .tab:not(.active)')!; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: (window as any).__rt.runtime.view.subjectOf(el)?.id as string }; });
        const sent = (await ev(() => T.rtSent())).length;
        await page.mouse.click(tab.x, tab.y);
        await page.waitForTimeout(60);
        assert.equal((await ev(() => T.rtUi())).palette.open, false, 'a press in the sidebar closes the bar');
        assert.ok((await ev(() => T.rtSent())).slice(sent).some(([, p]) => JSON.stringify(p ?? null).includes(tab.id)), 'and shows the tab pressed');
        // Over the page: the backdrop's, the bar closed.
        await ev(() => T.rtDispatch('palette.open'));
        await page.waitForFunction(() => !!document.querySelector('.palette'), null, { timeout: scaled(2000) });
        assert.equal(await ev(() => document.elementFromPoint(innerWidth - 20, innerHeight - 20)!.classList.contains('backdrop')), true, 'over the page: the backdrop');
        await page.mouse.click(1260, 780);
        await page.waitForTimeout(60);
        assert.equal((await ev(() => T.rtUi())).palette.open, false, 'a press over the page closes it');
        await away();
      });

      // Only a press that begins with the bar open closes it at its click (a click outside it): the click that ends a press
      // begun before it opened (the press that opened it, or one still under way as ⌘T opens it) never does (2026-11-27:
      // Margin.app's ⌘T bar closed again at once in the app's end-to-end check, its field never keeping the keys).
      await t.test('the command bar: a click whose press began before the bar opened never closes it; one begun with it open does', async () => {
        await away();
        const spot = await ev(() => {
          const s = document.querySelector('.margin-sidebar')!.getBoundingClientRect();
          for (let y = s.bottom - 70; y > s.top + 40; y -= 6) {
            const el = document.elementFromPoint(s.left + 30, y);
            if (el && el.closest('.margin-sidebar') && !el.closest('[m-action], button, a, input, .tab, .pin, .folder')) return { x: s.left + 30, y };
          }
          return null;
        });
        assert.ok(spot, 'an empty point in the sidebar');
        await page.mouse.move(spot!.x, spot!.y);
        await page.mouse.down();
        await ev(() => T.rtDispatch('palette.open'));
        await page.waitForFunction(() => !!document.querySelector('.palette'), null, { timeout: scaled(2000) });
        await page.mouse.up();
        await page.waitForTimeout(60);
        assert.equal((await ev(() => T.rtUi())).palette.open, true, 'the click of a press begun before it opened: still open');
        await page.mouse.click(spot!.x, spot!.y);
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(2000) });
        await away();
      });

      // The command bar as Arc's (docs/ARC-COMMAND-BAR.md, Arc 1.174 measured in a 1512 × 949 window: its top at 305.5 pt;
      // Cra's readings of Arc 1.178 at 520, 684 and 900 pt tall: 168.5 pt above the window's middle at any height), 766 pt
      // wide, centred on the window; a 64 pt header, the field's text 18 px; rows 46 pt, 4 pt apart, 10 pt in, corner 6;
      // the selected row the space's colour at 86% with contrasting text.
      await t.test('the command bar as Arc\'s: top 168.5 pt above the window\'s middle, 766 wide and centred, a 64 pt header, 46 pt rows 4 apart and 10 in, the selected one the space\'s colour', async () => {
        const was = page.viewportSize();
        await page.setViewportSize({ width: 1512, height: 949 });
        await ev(() => T.mountRuntime({ width: 1512, height: 949, container: 'document', mode: 'windowed' }));
        await ev(() => T.rtDispatch('palette.open'));
        await page.waitForFunction(() => document.querySelectorAll('.palette .result').length >= 3, null, { timeout: scaled(2000) });
        const m = await ev(() => {
          const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
          const p = r('.palette');
          const rows = [...document.querySelectorAll('.palette .result')].slice(0, 3).map((e) => e.getBoundingClientRect());
          const sel = document.querySelector('.palette .result[aria-selected="true"]') as HTMLElement;
          const probe = document.createElement('div');
          probe.style.background = 'color-mix(in srgb, var(--space-color) 86%, transparent)';
          sel.parentElement!.append(probe);
          const space = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const pal = getComputedStyle(document.querySelector('.palette')!);
          return {
            top: p.top, width: p.width, middle: p.left + p.width / 2, header: r('.palette .search').height,
            field: getComputedStyle(document.querySelector('.palette .query')!).fontSize,
            rows: rows.map((x) => x.height), gaps: [rows[1].top - rows[0].bottom, rows[2].top - rows[1].bottom], inset: rows[0].left - p.left,
            firstBelowHeader: rows[0].top - r('.palette .search').bottom, radius: getComputedStyle(sel).borderTopLeftRadius,
            selected: getComputedStyle(sel).backgroundColor, space, text: getComputedStyle(sel).color,
            motion: [pal.animationName, pal.transitionDuration],
          };
        });
        assert.ok(Math.abs(m.top - (949 / 2 - 168.5)) < 1, `its top 168.5 pt above the window's middle (${m.top})`);
        assert.equal(m.width, 766);
        assert.ok(Math.abs(m.middle - 756) < 0.5, `centred on the window (${m.middle})`);
        assert.equal(m.header, 64);
        assert.equal(m.field, '18px');
        assert.deepEqual(m.rows, [46, 46, 46]);
        assert.deepEqual(m.gaps, [4, 4]);
        assert.equal(m.inset, 10);
        assert.equal(m.firstBelowHeader, 6);
        assert.equal(m.radius, '6px');
        assert.equal(m.selected, m.space, 'the selected row in the space\'s colour, at 86%');
        assert.equal(m.text, 'rgb(17, 17, 17)', 'dark ink on the pale yellow selection');
        assert.deepEqual(m.motion, ['none', '0s'], 'no motion');
        await ev(() => T.rtDispatch('palette.close'));
        if (was) await page.setViewportSize(was);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed' }));
      });

      // The field completes what's typed with the selected row's site, selected after it (Arc's); a Backspace takes the
      // completion and none comes back until the next character; → takes it; the field's icon the row's.
      await t.test('the command bar\'s field: what\'s typed completed with the selected row\'s site, a Backspace taking it, → keeping it', async () => {
        await away();
        await ev(() => T.rtDispatch('palette.open'));
        await page.waitForFunction(() => document.activeElement?.classList.contains('query'), null, { timeout: scaled(2000) });
        await page.keyboard.type('thel');
        await page.waitForFunction(() => { const f = document.querySelector<HTMLInputElement>('.palette .query')!; return f.value.length > 4; }, null, { timeout: scaled(2000) });
        const f1 = await ev(() => { const f = document.querySelector<HTMLInputElement>('.palette .query')!; return { value: f.value, start: f.selectionStart, end: f.selectionEnd, icon: !!document.querySelector('.palette .field-icon'), vmIcon: (window as any).__rt.runtime.vm.palette.fieldIcon }; });
        assert.ok(f1.value.toLowerCase().startsWith('thelantern'), `completed (${f1.value})`);
        assert.deepEqual([f1.start, f1.end], [4, f1.value.length], 'the completion selected after what\'s typed');
        assert.equal(f1.icon, !!f1.vmIcon, 'the field\'s icon the selected row\'s');
        await page.keyboard.press('Backspace');
        await page.waitForFunction(() => document.querySelector<HTMLInputElement>('.palette .query')!.value === 'thel', null, { timeout: scaled(2000) });
        assert.equal((await ev(() => (window as any).__rt.runtime.vm.palette.completion)), '', 'none after a Backspace');
        await page.keyboard.type('a');
        await page.waitForFunction(() => { const f = document.querySelector<HTMLInputElement>('.palette .query')!; return f.value.length > 5 && f.selectionStart === 5; }, null, { timeout: scaled(2000) });
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(() => { const r = (window as any).__rt.runtime; return r.ui.palette.query.toLowerCase().startsWith('thelantern') && r.vm.palette.completion === ''; }, null, { timeout: scaled(2000) });
        await ev(() => T.rtDispatch('palette.close'));
        await away();
      });

      await t.test('site search as Arc\'s: what\'s typed naming a site offers it with Tab; Tab puts its pill in, the bar its colour; a Backspace on nothing leaves it (what was typed back), Escape too (the field emptied), Escape then closes', async () => {
        await away();
        await ev(() => T.rtDispatch('palette.open'));
        await page.waitForFunction(() => document.activeElement?.classList.contains('query'), null, { timeout: scaled(2000) });
        const field = () => ev(() => {
          const f = document.querySelector<HTMLInputElement>('.palette .query')!;
          const pill = document.querySelector<HTMLElement>('.palette .site-pill');
          const hint = document.querySelector<HTMLElement>('.palette .site-hint');
          const sel = document.querySelector<HTMLElement>('.palette .result[aria-selected="true"]');
          const r = (window as any).__rt.runtime;
          return { open: !!r.ui.palette.open, query: r.ui.palette.query, value: f.value, placeholder: f.placeholder, pill: pill ? { text: pill.textContent!.trim(), bg: getComputedStyle(pill).backgroundColor, h: pill.getBoundingClientRect().height, left: pill.getBoundingClientRect().left, fieldLeft: f.getBoundingClientRect().left } : null, hint: hint ? hint.textContent!.replace(/\s+/g, ' ').trim() : null, rows: document.querySelectorAll('.palette .result').length, selBg: sel ? getComputedStyle(sel).backgroundColor : null };
        });
        await page.keyboard.type('youtu');
        await page.waitForFunction(() => !!document.querySelector('.palette .site-hint'), null, { timeout: scaled(2000) });
        let f = await field();
        assert.equal(f.hint, 'Search YouTube Tab');
        assert.equal(f.pill, null);
        const placeholder = f.placeholder;
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => !!document.querySelector('.palette .site-pill'), null, { timeout: scaled(2000) });
        f = await field();
        assert.deepEqual([f.open, f.query, f.value, f.placeholder, f.hint, f.rows], [true, '', '', 'Search…', null, 0], 'the field emptied, "Search…", no rows yet (no "No matches")');
        assert.deepEqual([f.pill!.text, f.pill!.bg, f.pill!.h], ['YouTube', 'rgb(255, 0, 0)', 23], 'the pill: its name in its colour, 23 pt');
        assert.ok(f.pill!.left < f.pill!.fieldLeft, 'the pill before the field');
        assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('query')), true, 'the field kept the keys');
        await page.keyboard.type('lofi');
        await page.waitForFunction(() => document.querySelectorAll('.palette .result').length === 1, null, { timeout: scaled(2000) });
        f = await field();
        assert.deepEqual([f.value, f.selBg], ['lofi', 'rgb(255, 0, 0)'], 'one row, selected in the site\'s colour');
        assert.deepEqual(await ev(() => { const r = (window as any).__rt.runtime.vm.palette; return [r.rows[0].title, r.completion]; }), ['lofi', '']);
        for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
        await page.waitForFunction(() => document.querySelector<HTMLInputElement>('.palette .query')!.value === '', null, { timeout: scaled(2000) });
        assert.ok((await field()).pill, 'emptied: still on the site');
        await page.keyboard.press('Backspace');
        await page.waitForFunction(() => !document.querySelector('.palette .site-pill'), null, { timeout: scaled(2000) });
        f = await field();
        assert.deepEqual([f.open, f.query, f.value.slice(0, 5), f.placeholder], [true, 'youtu', 'youtu', placeholder], 'a Backspace on nothing: off the site, what was typed back');
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => !!document.querySelector('.palette .site-pill'), null, { timeout: scaled(2000) });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.palette .site-pill'), null, { timeout: scaled(2000) });
        f = await field();
        assert.deepEqual([f.open, f.query, f.value], [true, '', ''], 'Escape: off the site first, the bar kept, its field emptied (Arc 1.174.3\'s, seen 2026-12-05)');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(2000) });
        // ChatGPT asked, not searched ("Ask ChatGPT", "Ask…"); Ecosia's pill its dark green on its lime.
        for (const [typed, hintText, placeholderText, bg, ink] of [['chat', 'Ask ChatGPT Tab', 'Ask…', 'rgb(16, 163, 127)', 'rgb(255, 255, 255)'], ['eco', 'Search Ecosia Tab', 'Search…', 'rgb(215, 235, 128)', 'rgb(57, 64, 28)']]) {
          await ev(() => T.rtDispatch('palette.open'));
          await page.waitForFunction(() => document.activeElement?.classList.contains('query'), null, { timeout: scaled(2000) });
          await page.keyboard.type(typed);
          await page.waitForFunction(() => !!document.querySelector('.palette .site-hint'), null, { timeout: scaled(2000) });
          assert.equal((await field()).hint, hintText);
          await page.keyboard.press('Tab');
          await page.waitForFunction(() => !!document.querySelector('.palette .site-pill'), null, { timeout: scaled(2000) });
          const g = await field();
          assert.deepEqual([g.placeholder, g.pill!.bg], [placeholderText, bg], typed);
          assert.equal(await ev(() => getComputedStyle(document.querySelector('.palette .site-pill')!).color), ink, `${typed}: the pill's text`);
          await page.keyboard.type('x');
          await page.waitForFunction(() => document.querySelectorAll('.palette .result').length === 1, null, { timeout: scaled(2000) });
          assert.equal(await ev(() => getComputedStyle(document.querySelector('.palette .result[aria-selected="true"]')!).color), ink, `${typed}: the selected row's text`);
          await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(2000) });
        }
        await away();
      });

      // (Seen on Arc 1.174.3's command bar, 2026-12-05: docs/ARC-COMMAND-BAR.md "Step 8"; the rule
      // extension/shared/palette-ways.ts, each way's request ui/actions.ts paletteWayRequest.)
      await t.test('⏎ with modifiers, as Arc\'s: ⌥⏎ a split, ⌘⏎ a tab behind (the bar kept open, what\'s typed too), ⌥⌘⏎ the preview card, ⇧⌘⏎ private where offered', async () => {
        // (The Mac's keys: elsewhere Ctrl is ⌘, tests/command-bar-modifiers.test.ts.)
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', platform: { browser: 'safari', os: 'mac' } }));
        await away();
        const typed = async (text: string) => {
          if (!(await ev(() => (window as any).__rt.runtime.ui.palette.open))) await ev(() => T.rtDispatch('palette.open'));
          await page.waitForFunction(() => document.activeElement?.classList.contains('query'), null, { timeout: scaled(2000) });
          await page.keyboard.press('ControlOrMeta+A');
          await page.keyboard.type(text);
          await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.selected === 'go', null, { timeout: scaled(2000) });
        };
        const isOpen = () => ev(() => !!(window as any).__rt.runtime.ui.palette.open);
        const since = async (n: number) => (await ev(() => T.rtSent())).slice(n);
        // ⌥⏎: the address in a split with the page in front (the core makes the item and the split as one change).
        let n = (await ev(() => T.rtSent())).length;
        await typed('example.org');
        await page.keyboard.press('Alt+Enter');
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(2000) });
        assert.deepEqual((await since(n)).filter(([k]) => k === 'newTab'), [['newTab', { windowId: 1, url: 'https://example.org', split: true }]], '⌥⏎: into a split');
        // ⌘⏎: behind, the bar open with what was typed; again: another.
        n = (await ev(() => T.rtSent())).length;
        await typed('example.org');
        await page.keyboard.press('Meta+Enter');
        await until(async () => (await since(n)).some(([k]) => k === 'newTab'), { timeout: 2000, what: '⌘⏎ asked' });
        assert.deepEqual((await since(n)).filter(([k]) => k === 'newTab'), [['newTab', { windowId: 1, url: 'https://example.org', background: true }]], '⌘⏎: behind');
        assert.equal(await isOpen(), true, '⌘⏎: the bar kept open');
        assert.equal(await ev(() => (window as any).__rt.runtime.ui.palette.query), 'example.org', 'what was typed kept');
        assert.equal(await ev(() => document.activeElement?.classList.contains('query')), true, 'the field kept the keys');
        // This host has no private windows. Neither key should open a page or close the bar.
        n = (await ev(() => T.rtSent())).length;
        const performed = (await ev(() => T.rtPerformedFull())).length;
        await page.keyboard.press('Shift+Meta+Enter');
        await page.keyboard.press('Control+Enter');
        assert.equal(await isOpen(), true, '⇧⌘⏎, ⌃⏎: the bar kept');
        assert.deepEqual((await since(n)).filter(([k]) => k === 'newTab' || k === 'search' || k === 'private.open' || k === 'addToSplit'), [], '⇧⌘⏎, ⌃⏎: nothing asked');
        // ⌥⌘⏎: the preview card at it (Arc's Little Arc: Margin.app's card, `peek.go`), the bar closed.
        await page.keyboard.press('Alt+Meta+Enter');
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(2000) });
        const asked = (await ev(() => T.rtPerformedFull())).slice(performed).filter(([k]) => k === 'peek.go');
        assert.equal(asked.length, 1, `⌥⌘⏎: the card asked once (${JSON.stringify(asked)})`);
        assert.equal(asked[0][1].url, 'https://example.org');
        assert.equal(await ev(() => (window as any).__rt.runtime.ui.peek?.url), 'https://example.org', 'the card drawn at it');
        await ev(() => T.rtDispatch('preview.close'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.peek, null, { timeout: scaled(2000) });
        // A search typed: ⌥⏎ the session's search into a split.
        n = (await ev(() => T.rtSent())).length;
        await typed('cats and dogs');
        await page.keyboard.press('Alt+Enter');
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(2000) });
        assert.deepEqual((await since(n)).filter(([k]) => k === 'search'), [['search', { windowId: 1, query: 'cats and dogs', split: true }]], 'a search, into a split');
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', appWindow: true, platform: { browser: 'safari', os: 'mac', features: { privateWindows: true } } }));
        await typed('example.org');
        n = (await ev(() => T.rtSent())).length;
        await page.keyboard.press('Shift+Meta+Enter');
        assert.deepEqual((await since(n)).filter(([k]) => k === 'private.open' || k === 'newTab'), [['private.open', { windowId: 1, url: 'https://example.org' }]]);
        assert.equal(await isOpen(), false);
        await away();
      });

      await t.test('the space switcher, as Arc\'s with ten spaces: slots, icons while each gets 24 pt, else dots; a dot under the pointer swaps with the front one', async (st) => {
        await ev(() => {
          const rt = (window as any).__rt;
          const extra = Array.from({ length: 10 - rt.mock.state.spaces.length }, (_, i) => ({ id: `extra${i}`, name: `Extra ${i}`, emoji: '😀', color: '#0a84ff' }));
          rt.mock.state = { ...rt.mock.state, spaces: [...rt.mock.state.spaces, ...extra] };
          rt.host.setState(rt.mock.state);
        });
        const at = async (w: number) => {
          await ev((width) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, settings: { ...rt.mock.state.settings, themes: { arcadia: { sidebarWidth: width } } } }; rt.host.setState(rt.mock.state); }, w);
          await page.waitForTimeout(80);
          return ev(() => {
            const nav = document.querySelector('.spaces')!;
            const chips = [...nav.querySelectorAll('.chip')].map((c) => { const b = c.getBoundingClientRect(); return { left: Math.round(b.left * 10) / 10, width: Math.round(b.width * 10) / 10, active: c.classList.contains('active') }; });
            return { crowded: nav.hasAttribute('m-crowded'), chips };
          });
        };
        await away();
        // (Arc, measured: 36 pt slots centred at 500; 33.5 at 400; icons at 310; dots at 300, the front one 24 pt.)
        let d = await at(500);
        assert.deepEqual([d.crowded, d.chips[0].left, d.chips[0].width, d.chips[1].left - d.chips[0].left], [false, 79, 36, 34], 'at 500: 36 pt slots, 2 pt overlap, centred');
        d = await at(400);
        const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.2, `${what}: ${a} (want ${b})`);
        assert.equal(d.crowded, false);
        near(d.chips[0].left, 41, 'at 400: from 41 pt');
        near(d.chips[0].width, 33.6, 'at 400: sharing the room');
        d = await at(310);
        assert.equal(d.crowded, false, 'at 310: every icon (each slot 24.6 pt)');
        d = await at(300);
        const front = d.chips.find((c) => c.active)!, other = d.chips.find((c) => !c.active)!;
        assert.deepEqual([d.crowded, front.width], [true, 24], 'at 300: the front one 24 pt, the others dots');
        near(other.width, 23.6, 'at 300: a dot\'s slot');
        d = await at(260);
        near(d.chips.find((c) => !c.active)!.width, 19.1, 'at 260: 19 pt each, as Arc\'s');
        const look = (i: number) => ev((n) => { const c = document.querySelectorAll('.spaces .chip')[n]; const face = c.querySelector('.chip-face')!; return { icon: getComputedStyle(c.querySelector('.chip-icon')!).opacity, dot: getComputedStyle(face, '::after').opacity, dotSize: getComputedStyle(face, '::after').width }; }, i);
        const frontIndex = d.chips.findIndex((c) => c.active), dotIndex = d.chips.findIndex((c) => !c.active);
        assert.deepEqual([await look(frontIndex), await look(dotIndex)], [{ icon: '1', dot: '0', dotSize: '5px' }, { icon: '0', dot: '1', dotSize: '5px' }], 'the front one\'s icon, the others\' 5 pt dots');
        const dot = (await rect('.spaces .chip', dotIndex))!;
        await page.mouse.move(dot.x, dot.y);
        await page.waitForTimeout(60);
        const swapped = await ev(() => [...document.querySelectorAll('.spaces .chip')].map((c) => Math.round(c.getBoundingClientRect().width * 10) / 10));
        assert.equal(swapped[dotIndex], 24, 'the dot under the pointer: its icon in a 24 pt slot');
        assert.ok(swapped[frontIndex] < 24, 'and the front one\'s gives way');
        assert.deepEqual([await look(dotIndex), await look(frontIndex)], [{ icon: '1', dot: '0', dotSize: '5px' }, { icon: '0', dot: '1', dotSize: '5px' }], 'icon and dot swapped');
        await away();
        assert.deepEqual(await look(frontIndex), { icon: '1', dot: '0', dotSize: '5px' }, 'back once the pointer leaves');
        // Arc's tooltip over a dot: after 470 ms (its declared delay; the real wait read against it is a motion check), at
        // once; its name; none over the icons (roomy).
        // (Above the dots: Arc's tooltip's bottom 3 pt over them, which start 8 pt into the bar.)
        const tip = (i: number) => ev((n) => { const t = document.querySelectorAll('.spaces .chip')[n].querySelector('.chip-tip')!; const b = t.getBoundingClientRect(); return { shown: getComputedStyle(t).visibility === 'visible', name: t.querySelector('.tip-name')!.textContent, keys: [...t.querySelectorAll('.tip-key')].map((k) => k.textContent), left: Math.round(b.left), above: b.bottom <= document.querySelector('.bar')!.getBoundingClientRect().top + 5.5 }; }, i);
        assert.equal(await ev(() => document.querySelector('.spaces .chip')!.hasAttribute('title')), false, 'no title: Arc shows none over its icons');
        await page.mouse.move(dot.x, dot.y);
        assert.equal(await ev((n) => getComputedStyle(document.querySelectorAll('.spaces .chip')[n].querySelector('.chip-tip')!).transitionDelay, dotIndex), '0.47s', 'shown after Arc\'s 470 ms');
        await page.waitForTimeout(300);
        const at300 = (await tip(dotIndex)).shown;
        await page.waitForTimeout(260);
        const at560 = (await tip(dotIndex)).shown;
        const t1 = await until(async () => { const t = await tip(dotIndex); return t.shown && t; }, { what: 'the tooltip shown' });
        assert.deepEqual([t1.shown, t1.above, t1.left], [true, true, 7], `shown over the bar, 7 pt in (${JSON.stringify(t1)})`);
        await motion(st, 'the tooltip not yet at 300 ms, shown by 560 ms', () => assert.deepEqual([at300, at560], [false, true]));
        assert.equal(t1.name, await ev((n) => document.querySelectorAll('.spaces .chip')[n].getAttribute('aria-label'), dotIndex));
        assert.deepEqual(t1.keys, [], 'no keys outside Margin.app');
        // A drawing that leaves the bar as it was (a tab's title, a page loading: Safari's changes come all the time)
        // measures nothing: `m-crowded` never taken off, the tooltip kept shown (2026-11-25: measured after every
        // drawing, each laid the sidebar out twice and restarted the tooltip's delay under the pointer).
        const kept = await ev((n) => new Promise<{ toggles: number, shown: boolean }>((done) => {
          const nav = document.querySelector('.spaces')!;
          let toggles = 0;
          const mo = new MutationObserver((rs) => { toggles += rs.filter((r) => r.attributeName === 'm-crowded').length; });
          mo.observe(nav, { attributes: true });
          const rt = (window as any).__rt;
          const id = Object.keys(rt.mock.state.tabs)[0];
          for (let i = 0; i < 5; i++) {
            rt.mock.state = { ...rt.mock.state, tabs: { ...rt.mock.state.tabs, [id]: { ...rt.mock.state.tabs[id], title: `Retitled ${i}` } } };
            rt.host.setState(rt.mock.state);
          }
          requestAnimationFrame(() => { mo.disconnect(); done({ toggles, shown: getComputedStyle(document.querySelectorAll('.spaces .chip')[n].querySelector('.chip-tip')!).visibility === 'visible' }); });
        }), dotIndex);
        assert.deepEqual(kept, { toggles: 0, shown: true }, 'nothing measured, the tooltip kept');
        await away();
        assert.equal((await tip(dotIndex)).shown, false, 'gone at once');
        await at(500);
        const icon = (await rect('.spaces .chip', dotIndex))!;
        await page.mouse.move(icon.x, icon.y);
        await page.waitForTimeout(600);
        assert.equal((await tip(dotIndex)).shown, false, 'none over the icons');
        await away();
        // Its items changed, its size not: read again (fewer spaces fit, more don't).
        const crowdedNow = () => ev(() => document.querySelector('.spaces')!.hasAttribute('m-crowded'));
        assert.equal((await at(300)).crowded, true);
        const all = await ev(() => (window as any).__rt.mock.state.spaces);
        const withSpaces = (list: unknown[]) => ev((l) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, spaces: l }; rt.host.setState(rt.mock.state); }, list);
        await withSpaces(all.slice(0, 3));
        assert.equal(await crowdedNow(), false, 'three spaces: every icon');
        await withSpaces(all);
        assert.equal(await crowdedNow(), true, 'ten again: dots');
        await at(260);
      });

      await t.test('a space with its icon removed: a dot in the switcher even when the icons fit; No Icon behind "Change Icon…" in its menu', async () => {
        await ev(() => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, spaces: rt.mock.state.spaces.map((sp: any, i: number) => (i === 1 ? { ...sp, emoji: '' } : sp)), settings: { ...rt.mock.state.settings, themes: { arcadia: { sidebarWidth: 500 } } } }; rt.host.setState(rt.mock.state); });
        await page.waitForTimeout(80);
        await away();
        const chip = await ev(() => { const c = document.querySelectorAll('.spaces .chip')[1]; return { iconless: c.classList.contains('iconless'), dot: getComputedStyle(c.querySelector('.chip-face')!, '::after').opacity, icon: getComputedStyle(c.querySelector('.chip-icon')!).display, crowded: c.parentElement!.hasAttribute('m-crowded') }; });
        assert.deepEqual(chip, { iconless: true, dot: '1', icon: 'none', crowded: false }, 'a dot, the others\' icons');
        // No Icon: the space's emoji sent as null (the model stores none). The panel is Margin's own, closed to the page: its
        // button is reached with the keys (tests/theme/space-editor.test.ts).
        const front = (await ev(() => T.rtVmFull())).space;
        const title = (await rect('.space-title'))!;
        await page.mouse.move(title.x, title.y);
        const more = (await rect('.title-more'))!;
        await page.mouse.click(more.x, more.y);
        await page.waitForTimeout(40);
        const item = await ev(() => T.rtBoxText('.menu-item', 'Change Icon…'));
        await page.mouse.click(item!.x, item!.y);
        await page.locator('margin-icon-picker').waitFor();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await page.locator('margin-icon-picker').waitFor({ state: 'detached' });
        const sent = (await ev(() => T.rtSent())).filter(([k]) => k === 'renameSpace').at(-1);
        assert.deepEqual([sent?.[1].spaceId, sent?.[1].emoji], [front, null]);
        await ev(() => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, settings: { ...rt.mock.state.settings, themes: { arcadia: { sidebarWidth: 260 } } } }; rt.host.setState(rt.mock.state); });
      });

      await t.test('a click\'s or a key\'s switch slides the space in as Arc\'s (its spring, 251 ms); a switch mid-slide wins; none with reduced motion', async (st) => {
        // (A host that answers a space's switch, as the swipe's test's does.)
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', replies: { setSpace: { shown: null } } }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await away();
        const ids = await ev(() => [...document.querySelectorAll('.spaces .chip')].map((c) => c.getAttribute('data-space-id')!));
        const front = (await ev(() => T.rtVmFull())).space;
        const next = ids[ids.indexOf(front) + 1] ?? ids[ids.indexOf(front) - 1];
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        const sentBefore = (await ev(() => T.rtSent())).length;
        // (Never told as a swipe's switch (`m-swipe-switch`): Margin's page never holds its theme for a run of swipes:
        // 2026-12-11.)
        await ev(() => { (window as any).__swipeSwitches = []; document.addEventListener('m-swipe-switch', (e) => (window as any).__swipeSwitches.push((e as CustomEvent).detail?.spaceId)); });
        // (What the switch sets, read in the task that dispatches it: the slide under way on any machine. The same read a
        // round trip later, still sliding, is the motion check below.)
        await ev(() => { (window as any).__sliding = () => { const el = document.querySelector('.margin-sidebar') as HTMLElement; return { classes: [...el.classList].filter((c) => c.startsWith('m-')).sort(), settle: el.style.getPropertyValue('--m-swipe-settle'), ghosts: el.querySelectorAll('.m-swipe-ghost').length, offset: el.style.getPropertyValue('--m-swipe-offset'), space: (window as any).__rt.runtime.vm.space.id as string }; }; });
        type Sliding = { classes: string[], settle: string, ghosts: number, offset: string, space: string };
        const during = await ev((id) => { T.rtDispatch('space.switch', id); return (window as any).__sliding() as Sliding; }, next);
        const later = await ev(() => (window as any).__sliding() as Sliding);
        assert.deepEqual(during.classes, ['m-settling', 'm-swiping'], 'sliding');
        assert.match(during.settle, /^251ms cubic-bezier\([\d., ]+\)$/, `Arc's switch spring (${during.settle.slice(0, 60)})`);
        assert.ok(during.ghosts >= 1, 'the space it goes to drawn beside this one');
        assert.ok(parseFloat(during.offset) < -200, `sliding toward it (${during.offset})`);
        assert.equal((await ev(() => T.rtSent())).slice(sentBefore).filter(([k]) => k === 'setSpace').at(0)?.[1].spaceId, next, 'its tab asked for at once');
        assert.equal(during.space, front, 'still drawn while it slides in');
        await motion(st, 'still sliding in one round trip after the switch', () => assert.deepEqual([later.classes, later.space], [['m-settling', 'm-swiping'], front]));
        await page.waitForFunction((id) => (window as any).__rt.runtime.vm.space.id === id, next, { timeout: scaled(2000) });
        await page.waitForFunction(() => !document.querySelector('.margin-sidebar')!.classList.contains('m-swiping'), null, { timeout: scaled(2000) });
        // (Asked once: its landing takes the request its slide sent, never a second show of the same tab, 2026-11-25.)
        assert.deepEqual((await ev(() => T.rtSent())).slice(sentBefore).filter(([k]) => k === 'setSpace').map(([, p]) => p.spaceId), [next], 'asked for once');
        assert.deepEqual(await ev(() => (window as any).__swipeSwitches), [], 'never told as a swipe\'s switch');
        // A second switch while one slides in: drawn at once, never undone by the first one's end (from a fresh start, as
        // the slide's end would otherwise switch back to its own).
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', replies: { setSpace: { shown: null } } }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const third = ids.find((id) => id !== front && id !== next)!;
        // (The second asked for a frame into the first's slide, in the page: mid-slide on any machine, a slow one's frames
        // never let the first land before it.)
        const second = await ev(([a, b]) => new Promise<{ first: boolean, then: boolean }>((done) => {
          const swiping = () => document.querySelector('.margin-sidebar')!.classList.contains('m-swiping');
          T.rtDispatch('space.switch', a);
          const first = swiping();
          requestAnimationFrame(() => { const then = swiping(); T.rtDispatch('space.switch', b); done({ first, then }); });
        }), [next, third] as const);
        assert.deepEqual(second, { first: true, then: true }, 'the first slides, and still is when the second is asked for');
        await page.waitForFunction(() => !document.querySelector('.margin-sidebar')!.classList.contains('m-swiping'), null, { timeout: scaled(2000) });
        await ev(() => T.rtFrames(2));
        assert.equal(await ev(() => (window as any).__rt.runtime.vm.space.id), third, 'the last one asked for, not the slide\'s');
        // Reduced motion: at once.
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        await ev((id) => T.rtDispatch('space.switch', id), front);
        assert.equal(await ev(() => document.querySelector('.margin-sidebar')!.classList.contains('m-swiping')), false, 'no slide');
        await page.waitForFunction((id) => (window as any).__rt.runtime.vm.space.id === id, front, { timeout: scaled(2000) });
      });

      await t.test('the space\'s colour in a slide: the one coming in mixed in as far as it\'s drawn, frame by frame; its own as it lands; its copy in its own; its background too', async (st) => {
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', replies: { setSpace: { shown: null } } }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await away();
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        const ids = await ev(() => [...document.querySelectorAll('.spaces .chip')].map((c) => c.getAttribute('data-space-id')!));
        const front = (await ev(() => T.rtVmFull())).space;
        const next = ids[ids.indexOf(front) + 1] ?? ids[ids.indexOf(front) - 1];
        const colorOf = (id: string) => ev((s) => (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).color as string, id);
        const [fromColor, toColor] = [await colorOf(front), await colorOf(next)];
        assert.notEqual(fromColor, toColor, 'two spaces of different colours');
        // The ground as painted (the page card's spread, --frame), as sRGB bytes (each engine writes color-mix its own way).
        const ground = () => ev(() => {
          const shadow = getComputedStyle(document.querySelector('.page')!).boxShadow;
          const c = document.createElement('canvas'); c.width = c.height = 1;
          const g = c.getContext('2d')!; g.fillStyle = /(rgba?|color|oklab|oklch|lab|lch)\([^)]*\)/.exec(shadow)?.[0] ?? ''; g.fillRect(0, 0, 1, 1);
          return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
        });
        // Each frame of the slide: the blend on the root, where the space is drawn, the ground, the copy's colour; and how
        // long it slid (ms, from the switch to the first frame it's over).
        const slide = (to: string) => ev((id) => new Promise<{ ms: number, frames: { blend: string, color: string, x: number, width: number, ground: number[], copy: string }[] }>((done) => {
          const out: any[] = [];
          const el = document.querySelector('.margin-sidebar') as HTMLElement;
          const root = (window as any).__rt.runtime.view.rootElement() as HTMLElement;
          const c = document.createElement('canvas'); c.width = c.height = 1;
          const g = c.getContext('2d', { willReadFrequently: true })!;
          const t0 = performance.now();
          T.rtDispatch('space.switch', id);
          const tick = () => {
            if (!el.classList.contains('m-swiping')) return done({ ms: performance.now() - t0, frames: out });
            const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el.querySelector('.space-pane:not(.m-swipe-ghost)') ?? el).transform);
            const at = T.rtSlide();
            g.fillStyle = at.ground; g.fillRect(0, 0, 1, 1);
            out.push({ blend: at.p, color: root.style.getPropertyValue('--m-space-blend-color'), x: m ? parseFloat(m[1].split(',')[4]) : NaN, width: el.getBoundingClientRect().width, ground: [...g.getImageData(0, 0, 1, 1).data].slice(0, 3), copy: (el.querySelector('.m-swipe-ghost') as HTMLElement | null)?.style.getPropertyValue('--space-color') ?? '' });
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }), to);
        const landed = (id: string) => page.waitForFunction((s) => (window as any).__rt.runtime.vm.space.id === s && !document.querySelector('.margin-sidebar')!.classList.contains('m-swiping'), id, { timeout: scaled(2000) });
        // (A slide back between tries, the whole slide still to run: a longer bound, never used for a landing checked.)
        const slidBack = (id: string) => page.waitForFunction((s) => (window as any).__rt.runtime.vm.space.id === s && !document.querySelector('.margin-sidebar')!.classList.contains('m-swiping'), id, { timeout: scaled(3000) });
        const off = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
        // The slide is Arc's switch spring in real time (251 ms), most of the way in its first 50 ms: a frame part of the
        // way needs one drawn then, which a slow machine can miss. Each slide is checked frame by frame; one without a
        // frame part of the way is slid back and made again, up to five times. What holds on any frame (0 to 1, never
        // back; the colour coming in) is the behaviour's; what needs frames drawn part of the way, or the blend keeping
        // up with the slide frame by frame (a loaded machine reads it a frame or more behind), is the motion checks'.
        let before: number[] = [], after: number[] = [], frames: Awaited<ReturnType<typeof slide>>['frames'] = [], blends: number[] = [];
        let between: (typeof frames)[number] | undefined;
        const behind: string[] = [];
        for (let attempt = 1; ; attempt++) {
          before = await ground();
          const slid = await slide(next);
          frames = slid.frames;
          assert.ok(slid.ms >= 240, `slid for Arc's 251 ms (${slid.ms.toFixed(1)} ms, ${frames.length} frames)`);
          blends = frames.filter((f) => f.blend !== '').map((f) => parseFloat(f.blend));
          // Given on every frame the space is drawn moved: none where it hasn't moved yet (the colour is where it's drawn;
          // under load Chromium's compositor can hold a transition's start for frames, at 0: a virtual Mac's run
          // 46812522719, 3 of 8), and the first frame it's moved may read it a frame behind.
          const moved = (f: (typeof frames)[number] | undefined) => !!f && Number.isFinite(f.x) && Math.abs(f.x) >= 0.5;
          const unblended = frames.filter((f, i) => f.blend === '' && moved(f) && moved(frames[i - 1]));
          if (unblended.length) behind.push(`try ${attempt}: the blend not given while it slides, where it's drawn moved (${blends.length} of ${frames.length}; [x, blend] ${JSON.stringify(frames.map((f) => [Math.round(f.x * 10) / 10, f.blend]))})`);
          assert.ok(blends.every((b, i) => b >= 0 && b <= 1 && (i === 0 || b >= blends[i - 1] - 0.001)), `0 to 1, never back: ${blends.join(' ')}`);
          // As far as the space is drawn (the colour keeps to the slide's own curve, not one of its own): this frame's place
          // or the one before (a loaded machine can read the blend a frame behind the transform).
          const drawnAt = frames.map((f) => (Number.isFinite(f.x) ? Math.min(1, Math.abs(f.x) / f.width) : NaN));
          frames.forEach((f, i) => {
            if (f.blend === '' || !Number.isFinite(drawnAt[i])) return;
            const lo = Math.min(drawnAt[i], drawnAt[i - 1] ?? 0) - 0.03, hi = Math.max(drawnAt[i], drawnAt[i - 1] ?? 0) + 0.03;
            if (!(parseFloat(f.blend) >= lo && parseFloat(f.blend) <= hi)) behind.push(`try ${attempt}: the blend where it's drawn: ${f.blend} at ${f.x} of ${f.width} (a frame before ${drawnAt[i - 1]})`);
          });
          assert.ok(frames.every((f) => f.blend === '' || f.color === toColor), 'the colour of the space coming in');
          assert.ok(frames.some((f) => f.copy === toColor), 'its copy drawn in its own colour');
          await landed(next);
          after = await ground();
          // The ground between the two along the way: the frame nearest halfway.
          between = frames.find((f) => parseFloat(f.blend) > 0.3 && parseFloat(f.blend) < 0.7)
            ?? frames.filter((f) => f.blend !== '').sort((a, b) => Math.abs(parseFloat(a.blend) - 0.5) - Math.abs(parseFloat(b.blend) - 0.5))[0];
          const partway = blends.length >= 3 && blends.some((b) => b > 0.15 && b < 0.85) && !!between && off(between.ground, before) > 2 && off(between.ground, after) > 2;
          if (partway || attempt === 5) break;
          await ev((id) => T.rtDispatch('space.switch', id), front);
          await slidBack(front);
        }
        assert.ok(off(before, after) > 6, `two grounds (${before} → ${after})`);
        // Landed: the space's own colour, nothing of the blend left.
        assert.deepEqual(await ev(() => { const r = (window as any).__rt.runtime.view.rootElement() as HTMLElement; return [r.style.getPropertyValue('--m-space-blend'), r.style.getPropertyValue('--m-space-blend-color')]; }), ['', ''], 'gone as it lands');
        await motion(st, 'the colour drawn part of the way over the slide\'s frames, in step with the slide, its last frame the landed ground', () => {
          assert.ok(blends.length >= 3, `the blend given over the slide's frames (${blends.length})`);
          assert.ok(blends.some((b) => b > 0.15 && b < 0.85), `part of the way, some frames (${blends.join(' ')})`);
          // The ground between the two along the way: neither the first's nor the last's.
          assert.ok(between && off(between.ground, before) > 2 && off(between.ground, after) > 2, `between them mid-slide (${before} · ${between?.ground} · ${after})`);
          assert.deepEqual(behind, [], 'the blend as far as the space is drawn, every frame');
          assert.ok(off(frames.at(-1)!.ground, after) <= 3, `its last frame the landed ground (${frames.at(-1)!.ground} → ${after})`);
        });

        // Both spaces with a background: the next one's drawn over this one's as far as it's come, and it's the one
        // shown as it lands (no cross-fade after the slide).
        await ev(([a, b]) => { T.rtChange('setBackground', a, { colors: ['#f7c7d3'], intensity: 0.6, appearance: 'light' }); T.rtChange('setBackground', b, { colors: ['#6c5ce7'], intensity: 0.6, appearance: 'light' }); }, [front, next] as const);
        await page.waitForFunction(() => T.rtBackground().sets.length === 1, null, { timeout: scaled(3000) });
        assert.equal((await ev(() => T.rtBackground())).sets.length, 1);
        // (As above: slid again, up to five times, till a frame is drawn part of the way.)
        const slideSets = (to: string) => ev((id) => new Promise<{ n: number, sliding: string | null }[]>((done) => {
          const out: any[] = [];
          const el = document.querySelector('.margin-sidebar') as HTMLElement;
          T.rtDispatch('space.switch', id);
          const tick = () => {
            const d = T.rtBackground() as any;
            out.push({ n: d.sets.length, sliding: d.sets.find((s: any) => s.sliding)?.setOpacity ?? null });
            if (!el.classList.contains('m-swiping')) return done(out);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }), to);
        let opacities: number[] = [];
        for (let attempt = 1; ; attempt++) {
          const sets = await slideSets(front);
          opacities = sets.map((s) => s.sliding).filter((o): o is string => o !== null).map(Number);
          assert.ok(opacities.every((o, i) => i === 0 || o >= opacities[i - 1] - 0.001), `never back (${opacities.join(' ')})`);
          assert.deepEqual(sets.at(-1), { n: 1, sliding: null }, 'landed: its set the one shown, at once');
          if (opacities.some((o) => o > 0.15 && o < 0.85) || attempt === 5) break;
          await landed(front);
          await ev((id) => T.rtDispatch('space.switch', id), next);
          await slidBack(next);
        }
        await motion(st, 'its background drawn part of the way', () => assert.ok(opacities.some((o) => o > 0.15 && o < 0.85), `${opacities.join(' ')}`));
        await ev(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtBackground())).sets.length, 1, 'no cross-fade after it');
      });

      // Tirth, 2026-12-08: a space in dark mode slid in with the light ground's colour, and one with no colour of its own
      // (the theme's default) didn't change the ground at all. The space coming in is drawn as it will be once it lands:
      // its colour (the default for none), its light or dark (its own, else the system's), its background; its copy's
      // text in its own; what doesn't slide takes them past halfway. Held part of the way (the fingers resting), each
      // checked as drawn.
      await t.test('a space sliding in, drawn as it will be: its own light or dark, the default colour for none, its background from none and none from one; its copy in its own', async () => {
        await ev(() => T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', replies: { setSpace: { shown: null } } }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        const ids = await ev(() => [...document.querySelectorAll('.spaces .chip')].map((c) => c.getAttribute('data-space-id')!));
        const front = (await ev(() => T.rtVmFull())).space as string;
        const next = ids[ids.indexOf(front) + 1];
        const width = (await ev(() => T.rtRect('.margin-sidebar')))!.width;
        // A colour as sRGB bytes and alpha (each engine writes color-mix its own way).
        const rgba = (css: string) => ev((c) => {
          const cv = document.createElement('canvas'); cv.width = cv.height = 1;
          const g = cv.getContext('2d', { willReadFrequently: true })!; g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1);
          return [...g.getImageData(0, 0, 1, 1).data];
        }, css);
        const off = (a: number[], b: number[]) => Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - b[i])));
        const read = () => ev(() => {
          const r = (window as any).__rt.runtime.view.rootElement() as HTMLElement;
          const cs = getComputedStyle(r);
          const ghost = document.querySelector('.margin-sidebar .m-swipe-ghost') as HTMLElement | null;
          const own = document.querySelector('.margin-sidebar .space-pane:not(.m-swipe-ghost)') as HTMLElement | null;
          const at = T.rtSlide();
          return {
            p: at.p, color: r.style.getPropertyValue('--m-space-blend-color'),
            appearance: r.getAttribute('m-space-blend-appearance'), past: r.hasAttribute('m-space-blend-past'), bg: r.hasAttribute('m-space-blend-background'),
            frameTo: cs.getPropertyValue('--frame-to').trim(), ground: at.ground,
            ghost: ghost ? getComputedStyle(ghost).color : null, own: own ? getComputedStyle(own).color : null,
            bar: getComputedStyle(document.querySelector('.margin-sidebar .address-bar') ?? r).color,
          };
        });
        // Held as far as `f` of the way (Arcadia's Dia feel: half the fingers' distance), the fingers resting, then let go
        // short of halfway (back to the space it was on) or past it (on to the next).
        // (Held further: the same fingers, on from where they rest.)
        let moved = 0;
        const hold = async (f: number, further = false) => {
          if (!further) { moved = 0; await ev(() => T.rtWheelPhase('began')); }
          const steps = Math.round((f * width * 2) / 20);
          await ev((n) => T.rtTrackpadRun('.space-title .title', Array(n).fill(20)), steps - moved);
          moved = steps;
          await page.waitForFunction(() => (window as any).__rt.runtime.view.rootElement().style.getPropertyValue('--m-space-blend') !== '', null, { timeout: scaled(2000) });
          // (The fingers resting a while, as they would to hold it: let go then, it settles to the nearer space, no flick.)
          await ev(() => T.rtSwipeTrace('.margin-sidebar', 200));
          return read();
        };
        const letGo = async (to: string) => {
          await ev(() => T.rtWheelPhase('ended'));
          await page.waitForFunction((s) => (window as any).__rt.runtime.vm.space.id === s && !document.querySelector('.margin-sidebar')!.classList.contains('m-swiping') && !(window as any).__rt.runtime.view.rootElement().hasAttribute('m-space-blend-appearance'), to, { timeout: scaled(3000) });
        };
        const groundNow = async () => rgba((await read()).ground);
        // Arc's words: in light the space's colour at 13.5% of its brightness (dark, every channel under 40); in dark white
        // at 92% (white, drawn at 92%).
        const darkWords = (c: number[]) => Math.max(...c.slice(0, 3)) <= 40 && c[3] === 255;
        const lightWords = (c: number[]) => Math.min(...c.slice(0, 3)) >= 254 && Math.abs(c[3] - 235) <= 1;

        // 1. A light or dark alone (Dark: no colours drawn): its ground as it'll be drawn in dark, its copy's text light.
        await ev((s) => T.rtChange('setBackground', s, { colors: [], intensity: 0.5, appearance: 'dark' }), next);
        const fromLight = await groundNow();
        let at = await hold(0.3);
        assert.deepEqual([at.appearance, at.past, at.bg], ['dark', false, false], 'its own dark, short of halfway');
        assert.ok(lightWords(await rgba(at.ghost!)) && darkWords(await rgba(at.own!)), `its copy's text light, this one's dark: ${at.ghost} ${at.own}`);
        const darkTo = await rgba(at.frameTo);
        at = await hold(0.6, true);
        assert.ok(at.past && lightWords(await rgba(at.own!)) && lightWords(await rgba(at.bar)), `past halfway, what doesn't slide takes its dark: ${at.own} ${at.bar}`);
        const mid = await rgba(at.ground);
        assert.ok(off(mid, fromLight) > 10 && off(mid, darkTo) > 10, `the ground between them (${fromLight} · ${mid} · ${darkTo})`);
        await letGo(next);
        // (Margin.app's web view takes the space's dark as it lands: the page's own then.)
        await page.emulateMedia({ colorScheme: 'dark' });
        assert.ok(off(await groundNow(), darkTo) <= 2, `the ground it slid toward is the one it lands on (${darkTo} → ${await groundNow()})`);
        await page.emulateMedia({ colorScheme: 'light' });
        await ev((s) => T.rtDispatch('space.switch', s), front);
        await letGo(front);

        // 2. A space with no colour of its own: toward the theme's default, as it lands.
        await ev((s) => { (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).color = ''; T.rtChange('setBackground', s, null); }, next);
        at = await hold(0.6);
        assert.deepEqual([at.color, at.appearance], ['', 'light'], 'no colour given: the theme\'s default');
        const defaultTo = await rgba(at.frameTo);
        assert.ok(off(defaultTo, fromLight) > 6, `the default's ground, not this one's (${defaultTo} vs ${fromLight})`);
        await letGo(next);
        assert.ok(off(await groundNow(), defaultTo) <= 2, `landed on it (${await groundNow()} vs ${defaultTo})`);
        await ev((s) => T.rtDispatch('space.switch', s), front);
        await letGo(front);

        // 3. A space that follows the system, slid in from one whose own light or dark is the window's: the system's
        // (Margin.app says it: `systemAppearance`).
        await ev(() => { (window as any).__systemDark = true; });
        at = await hold(0.3);
        assert.equal(at.appearance, 'dark', 'the system\'s dark, though this window draws light');
        await letGo(front);
        await ev(() => { delete (window as any).__systemDark; });

        // 4. From none to one with a background: over this one's color, which Margin draws meanwhile, as far as it's come; let go
        // short of halfway, gone again.
        await ev((s) => T.rtChange('setBackground', s, { colors: ['#2a6f97'], intensity: 0.6, texture: 'grain', amount: 0.5, appearance: 'dark' }), next);
        at = await hold(0.4);
        assert.ok(at.bg, 'its background drawn');
        let drawn = await ev(() => T.rtBackground());
        const parts = () => drawn.sets.map((x: any) => [x.sliding, x.setOpacity]);
        assert.ok(drawn.shown && drawn.sets.length === 2 && drawn.sets[1].sliding && drawn.sets[1].setOpacity === at.p, `over it: ${JSON.stringify(parts())}`);
        assert.ok(off(await rgba(drawn.sets[0].underlay), fromLight) <= 1, `this one's color under it: ${drawn.sets[0].underlay} (${fromLight})`);
        await letGo(front);
        drawn = await ev(() => T.rtBackground());
        assert.ok(!drawn.shown && drawn.sets.length === 0, 'back: nothing drawn');

        // 5. From one with a background to one without: its color comes in over the background as far as it's come.
        await ev(([a, b]) => { T.rtChange('setBackground', b, null); T.rtChange('setBackground', a, { colors: ['#e9a23b'], intensity: 0.5, appearance: 'light' }); }, [front, next] as const);
        await page.waitForFunction(() => T.rtBackground().sets.length === 1, null, { timeout: scaled(3000) });
        at = await hold(0.4);
        drawn = await ev(() => T.rtBackground());
        assert.ok(!at.bg && drawn.sets.length === 2 && drawn.sets[1].sliding && drawn.sets[1].setOpacity === at.p && off(await rgba(drawn.sets[1].underlay), defaultTo) <= 3, `the default's color ${drawn.sets[1]?.underlay} at ${at.p}: ${JSON.stringify(parts())}`);
        await letGo(front);
        await ev((s) => T.rtChange('setBackground', s, null), front);
        await ev(() => T.unmountRuntime());
      });

      // One list of colours, each both ways (`light-dark()`), said of the root and of the copy alike: a space's own light
      // or dark holds where the window keeps the system's too.
      await t.test('the words and fills, light and dark: one list, the sliding copy\'s the root\'s own', () => {
        const css = readFileSync(new URL('../../app/shared/ui/themes/arcadia/theme.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const lists = [...css.matchAll(/([^{}]*\.m-swipe-ghost[^{}]*)\{([^{}]*--fg:\s*light-dark[^{}]*)\}/g)];
        assert.equal(lists.length, 1);
        assert.match(lists[0][1].trim(), /^\.arcadia, /, 'the root in the same rule');
        const both = [...lists[0][2].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)];
        assert.ok(both.length >= 25 && both.every(([, , v]) => v.includes('light-dark(')), both.map(([, k]) => k).join(' '));
      });

      await t.test('a folder folded and unfolded: Arc\'s curves, its pins out from under it (not faded)', async (st) => {
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        assert.equal((await ev(() => T.rtComputed('.arcadia', '--m-rows-feel')))?.trim(), 'arc');
        const folderId = await ev(() => document.querySelector('.folder')!.getAttribute('data-folder-id')!);
        const setOpen = (open: boolean) => ev(([id, o]) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, folders: rt.mock.state.folders.map((f: any) => (f.id === id ? { ...f, open: o } : f)) }; rt.host.setState(rt.mock.state); }, [folderId, open] as const);
        // Row placement and the folder glyph have separate timelines.
        // (Read in the task that changes the folder, `fold(open)`: what started, on any machine; the state is drawn in the
        // task that sets it.)
        await ev(() => { (window as any).__rowAnims = () => document.getAnimations().filter(a => {
          const el = (a.effect as KeyframeEffect)?.target;
          const property = (a as CSSTransition).transitionProperty ?? '';
          return a.playState !== 'paused' && !property.startsWith('--') && el instanceof Element
            && el.closest('.margin-sidebar') && !el.closest('.folder-icon');
        }).map(a => {
          const e = a.effect as KeyframeEffect;
          const t = e.getTiming();
          const k = e.getKeyframes();
          return { cls: ((e.target as Element).getAttribute('class') ?? '').split(' ')[0], duration: t.duration, easing: t.easing, first: { transform: k[0].transform ?? null, clip: (k[0] as any).clipPath ?? null, opacity: k[0].opacity ?? null }, frames: k.length };
        }); });
        type RowAnim = { cls: string, duration: number | string | CSSNumericValue | undefined, easing: string | undefined, first: { transform: unknown, clip: unknown, opacity: unknown }, frames: number };
        const anims = () => ev(() => (window as any).__rowAnims() as RowAnim[]);
        const fold = (open: boolean) => ev(([id, o]) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, folders: rt.mock.state.folders.map((f: any) => (f.id === id ? { ...f, open: o } : f)) }; rt.host.setState(rt.mock.state); return (window as any).__rowAnims() as RowAnim[]; }, [folderId, open] as const);
        const still = async () => { const from = Date.now(); await until(async () => (await anims()).length === 0, { what: 'the rows\' motion over' }); return Date.now() - from; };
        const closing = await fold(false);
        assert.ok(closing.length > 0 && closing.every((a) => a.duration === 250 && a.easing === 'cubic-bezier(0.25, 0, 0.25, 1)'), `folded: the rows after it close up on Arc's closing curve (${JSON.stringify(closing.slice(0, 2))})`);
        await still();
        const opening = await fold(true);
        assert.ok(opening.length > 0 && opening.every((a) => a.duration === 210 && a.easing === 'cubic-bezier(0.5, 0.8, 0.75, 1)'), `unfolded: Arc's opening curve (${JSON.stringify(opening.slice(0, 2))})`);
        const pins = opening.filter((a) => a.first.clip);
        assert.ok(pins.length >= 1, 'its pins come out from under it');
        assert.ok(pins.every((a) => /^translateY\(-\d/.test(String(a.first.transform)) && /^inset\(\d/.test(String(a.first.clip)) && a.first.opacity == null), `slid and clipped, not faded (${JSON.stringify(pins[0])})`);
        const unfoldedIn = await still();
        assert.deepEqual(await anims(), [], 'nothing left running');
        await motion(st, 'unfolded, nothing left running within 300 ms (its 210 ms curve)', () => assert.ok(unfoldedIn < 300, `${unfoldedIn} ms`));
        // A tab closed: where it was, fading (Arc's closing curve), under the rows closing up over it; gone after.
        const closing2 = await ev(() => {
          const rt = (window as any).__rt;
          const today = rt.runtime.vm.space.today;
          const victim = today[0];
          const rows = [...document.querySelectorAll('.margin-sidebar .tab')];
          const top = Math.round(rows[0].getBoundingClientRect().top);
          const tabs = { ...rt.mock.state.tabs }; delete tabs[victim.id];
          rt.mock.state = { ...rt.mock.state, tabs }; rt.host.setState(rt.mock.state);
          const ghost = document.querySelector('.m-row-ghost') as HTMLElement | null;
          const fade = ghost?.getAnimations()[0];
          return { title: victim.title, ghost: ghost ? { text: ghost.textContent!.trim(), top: Math.round(ghost.getBoundingClientRect().top), inert: ghost.hasAttribute('inert'), z: getComputedStyle(ghost).zIndex } : null, timing: fade ? [fade.effect!.getTiming().duration, fade.effect!.getTiming().easing] : null, top };
        });
        assert.ok(closing2.ghost, 'a copy of the closed row');
        assert.equal(await ev(() => [...document.querySelectorAll('.m-row-ghost, .m-row-ghost *')].some((n) => [...n.attributes].some((a) => a.name.startsWith('data-')))), false, 'none of its ids: nothing takes it for a row');
        assert.deepEqual([closing2.ghost!.text.startsWith(closing2.title.slice(0, 10)), closing2.ghost!.top, closing2.ghost!.inert, closing2.ghost!.z], [true, closing2.top, true, '-1'], 'where it was, inert, under the rest');
        assert.deepEqual(closing2.timing, [250, 'cubic-bezier(0.25, 0, 0.25, 1)'], 'fading on Arc\'s closing curve');
        const fadeFrom = Date.now();
        await until(() => ev(() => document.querySelectorAll('.m-row-ghost').length === 0), { what: 'the copy gone once faded' });
        const faded = Date.now() - fadeFrom;
        await motion(st, 'the closed row\'s copy gone within 350 ms (its 250 ms fade)', () => assert.ok(faded < 350, `${faded} ms`));
        // A folder folding: its rows go at once (no copies).
        await setOpen(false);
        assert.equal(await ev(() => document.querySelectorAll('.m-row-ghost').length), 0, 'no copies for a folder folding');
        await still();
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      });

      await t.test('the tooltip in Margin.app: the space\'s profile as a chip, its key as caps', async () => {
        const features = { profileNames: { names: { safari: { 's-default': 'Personal', 's-work': 'Work' } }, fallback: { safari: 's-default' } } };
        await ev((f) => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', platform: { browser: 'safari', os: 'mac', app: true, features: f } }), features);
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await ev(() => {
          const rt = (window as any).__rt;
          const extra = Array.from({ length: 10 - rt.mock.state.spaces.length }, (_, i) => ({ id: `extra${i}`, name: `Extra ${i}`, emoji: '😀', color: '#0a84ff' }));
          const spaces = [...rt.mock.state.spaces, ...extra].map((sp: any, i: number) => ({ ...sp, browser: 'safari', profile: i === 1 ? 's-work' : null }));
          rt.mock.state = { ...rt.mock.state, spaces, settings: { ...rt.mock.state.settings, themes: { arcadia: { sidebarWidth: 260 } } } };
          rt.host.setState(rt.mock.state);
        });
        await page.waitForTimeout(100);
        await away();
        const tipOf = (i: number) => ev((n) => { const t = document.querySelectorAll('.spaces .chip')[n].querySelector('.chip-tip')!; return { shown: getComputedStyle(t).visibility === 'visible', profile: t.querySelector('.tip-profile')?.textContent ?? null, keys: [...t.querySelectorAll('.tip-key')].map((k) => k.textContent).join(' ') }; }, i);
        const front = await ev(() => [...document.querySelectorAll('.spaces .chip')].findIndex((c) => c.classList.contains('active')));
        const other = front === 1 ? 2 : 1;
        const dot = (await rect('.spaces .chip', other))!;
        await page.mouse.move(dot.x, dot.y);
        await page.waitForTimeout(560);
        const t = await tipOf(other);
        assert.deepEqual(t, { shown: true, profile: other === 1 ? 'Work' : 'Personal', keys: `⌃ ${other + 1}` }, 'its profile and its key');
        await away();
      });

      await t.test('"+" as Arc\'s: its popover over the button, its items; Boost and New Tab open', async () => {
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', platform: { browser: 'safari', os: 'mac', features: { newSplit: true } } }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const add = (await rect('.bar .add'))!;
        await page.mouse.click(add.x, add.y);
        // (Read once it's in: the popover grown from 0.95 (100 ms) and the "+" turned (150 ms), their animations over on the
        // page's own clock. A fixed 220 ms read it mid-grow on a virtual Mac, 200 wide: run 46812522719.)
        await settled();
        const menu = await ev(() => { const m = document.querySelector('.tab-menu')!; const b = m.getBoundingClientRect(); return { arc: m.classList.contains('arc'), labels: [...m.querySelectorAll('.menu-label')].map((l) => l.textContent), keys: [...m.querySelectorAll('.menu-item')].map((i) => i.querySelector('.menu-keys')?.textContent ?? ''), right: Math.round(b.right), bottom: Math.round(b.bottom), width: Math.round(b.width) }; });
        assert.equal(menu.arc, true);
        assert.equal(await page.locator('.bar .add').getAttribute('aria-expanded'), 'true');
        assert.deepEqual(menu.labels, ['New Space', 'New Folder', 'New Easel', 'New Boost', 'New Split', 'New Tab', 'Settings…'], 'Arc\'s items, in its order, and Margin\'s Settings');
        assert.deepEqual(menu.keys, ['', '', '', '', '⌃⇧=', '⌘T', '']);
        assert.deepEqual([menu.width, menu.right], [210, Math.round(add.right)], 'its right edge on the button\'s');
        assert.ok(menu.bottom <= add.top - 10, `over the button, its arrow between (${menu.bottom}, ${add.top})`);
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.bar .add .plus-icon')!).rotate), '45deg', '"+" as ×');
        const inert = await ev(() => [...document.querySelectorAll('.tab-menu .menu-item')].filter((i) => i.getAttribute('aria-disabled') === 'true').map((i) => [i.querySelector('.menu-label')!.textContent, i.getAttribute('title')]));
        assert.deepEqual(inert, []);
        const boost = await ev(() => T.rtBoxText('.tab-menu .menu-label', 'New Boost'));
        await page.mouse.click(boost!.x, boost!.y);
        await ev(() => T.rtFrames(2));
        await page.locator('[data-boosts]').waitFor({ state: 'attached' });
        await page.keyboard.press('Escape');
        await page.locator('[data-boosts]').waitFor({ state: 'detached' });
        await page.mouse.click(add.x, add.y);
        await ev(() => T.rtFrames(4));
        const tab = await ev(() => T.rtBoxText('.tab-menu .menu-label', 'New Tab'));
        await page.mouse.click(tab!.x, tab!.y);
        await page.waitForFunction(() => T.rtUi().menu === null && T.rtUi().palette.open, null, { timeout: 2000 * SLOW }).catch(() => {});
        assert.equal((await ev(() => T.rtUi())).menu, null, 'New Tab: the menu goes');
        assert.equal((await ev(() => T.rtUi())).palette.open, true, 'and the new tab\'s palette opens');
        await page.keyboard.press('Escape');
        // A host that can't make a split: no New Split.
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await page.mouse.click(add.x, add.y);
        await page.waitForFunction(() => document.querySelectorAll('.tab-menu .menu-label').length > 0, null, { timeout: 2000 * SLOW }).catch(() => {});
        assert.deepEqual(await ev(() => [...document.querySelectorAll('.tab-menu .menu-label')].map((l) => l.textContent)), ['New Space', 'New Folder', 'New Easel', 'New Boost', 'New Tab', 'Settings…']);
        await page.keyboard.press('Escape');
      });

      // Arc's motion (docs/ARC-MOTION.md): "+"'s popover in from 0.95 about its arrow and out to it; the right-click menus
      // in at once and faded out (macOS's); the peek on Arc's springyFast both ways.
      await t.test('motion as Arc\'s: "+"\'s popover in and out; the menus faded out, inert meanwhile; the peek\'s spring both ways', async () => {
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        // The menu's slot as it is: marked closing, inert, its part there, the animations running on it.
        await ev(() => {
          (window as any).__menuRead = () => { const m = document.querySelector('m-menu') as HTMLElement; return { closing: m.hasAttribute('m-closing'), inert: m.inert, there: !!m.querySelector('.tab-menu'), names: m.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').map((a) => `${(a as CSSAnimation).animationName} ${a.effect!.getComputedTiming().duration}`).sort() }; };
        });
        type MenuState = { closing: boolean, inert: boolean, there: boolean, names: string[] };
        const anims = () => ev(() => (window as any).__menuRead() as MenuState);
        // Watched on the page from before what opens or closes it: the slot read the moment its part comes in and the
        // moment it's marked closing (a way in of 100 ms or out of 70 ms can be over by the test's next read on a virtual
        // Mac, its frames 100-450 ms apart: run 46812522719 read it already gone), with what happened when on the page's
        // clock (ms from the watch), for a failure to show.
        type Watched = { shown: MenuState | null, closing: (MenuState & { pointer: string }) | null, log: string[] };
        const watch = () => ev(() => {
          const w = window as any;
          w.__menuWatch?.stop();
          const m = document.querySelector('m-menu') as HTMLElement;
          const t0 = performance.now();
          const at = () => Math.round(performance.now() - t0);
          const out: { shown: unknown, closing: unknown, log: string[] } = { shown: null, closing: null, log: [] };
          let there = !!m.querySelector('.tab-menu'), closing = m.hasAttribute('m-closing');
          const mo = new MutationObserver(() => {
            const r = w.__menuRead();
            if (r.there !== there) { there = r.there; out.log.push(`${at()} ${there ? 'in' : 'out'} [${r.names}]`); if (there && !out.shown) out.shown = r; }
            if (r.closing !== closing) { closing = r.closing; out.log.push(`${at()} ${closing ? 'closing' : 'not closing'} [${r.names}]`); if (closing && !out.closing) out.closing = { ...r, pointer: getComputedStyle(m).pointerEvents }; }
          });
          mo.observe(m, { attributes: true, attributeFilter: ['m-closing'], childList: true, subtree: true });
          const stop = new AbortController();
          for (const type of ['animationstart', 'animationend', 'animationcancel']) m.addEventListener(type, (e) => out.log.push(`${at()} ${type} ${(e as AnimationEvent).animationName}`), { signal: stop.signal });
          w.__menuWatch = { out, stop: () => { mo.disconnect(); stop.abort(); } };
        });
        const watched = async (what: 'shown' | 'closing') => {
          await page.waitForFunction((k) => !!(window as any).__menuWatch.out[k], what, { timeout: 2000 * SLOW }).catch(() => {});
          return ev(() => JSON.parse(JSON.stringify((window as any).__menuWatch.out)) as Watched);
        };
        const gone = async (log: string[]) => {
          await page.waitForFunction(() => { const r = (window as any).__menuRead(); return !r.there && !r.closing; }, null, { timeout: 2000 * SLOW }).catch(() => {});
          const now = await ev(() => JSON.parse(JSON.stringify((window as any).__menuWatch.out.log)) as string[]);
          assert.deepEqual(await anims(), { closing: false, inert: false, there: false, names: [] }, `then gone (${now.join('; ') || log.join('; ')})`);
        };
        const add = (await rect('.bar .add'))!;
        await watch();
        await page.mouse.click(add.x, add.y);
        const opened = await watched('shown');
        assert.deepEqual(opened.shown?.names, ['arcadia-pop-grow 100', 'arcadia-pop-show 50'], `"+": grown and shown (${opened.log.join('; ')})`);
        const origin = await ev(() => { const m = document.querySelector('.tab-menu') as HTMLElement; return [getComputedStyle(m).transformOrigin, `${m.offsetWidth - 16}px ${m.offsetHeight + 6}px`]; });
        assert.equal(origin[0], origin[1], 'about its arrow\'s tip (16 px in from its right, 6 px under it)');
        await settled();
        await watch();
        await page.keyboard.press('Escape');
        const closed = await watched('closing');
        const { pointer, ...closing } = closed.closing ?? { pointer: null };
        assert.deepEqual(closing, { closing: true, inert: true, there: true, names: ['arcadia-pop-hide 50', 'arcadia-pop-shrink 70'] }, `out: shrunk and hidden, inert meanwhile (${closed.log.join('; ')})`);
        assert.equal(pointer, 'none', 'taking no pointer');
        await gone(closed.log);
        // A tab's menu: in at once (read in the task that shows it), faded out (read in the task that closes it); shown
        // again while it fades (from its fade's start, on the page: a fade of 120 ms can be over between two of the
        // test's steps), it stays: read once the page's clock is past the fade's end and the slot's own 400 ms cap on a
        // way out (render.ts SLOT_EXIT_MS), the last the old way out could take it.
        const tab = (await ev(() => T.rtTodayIds(1)))[0];
        assert.deepEqual(await ev((id) => { T.rtSetUi({ menu: { kind: 'tab', id, x: 40, y: 400 } }); return (window as any).__menuRead().names; }, tab), [], 'a menu in at once');
        await watch();
        const fade = await ev(([id, ms]) => new Promise<{ out: MenuState, again: MenuState | null, closingThen: boolean }>((done) => {
          const m = document.querySelector('m-menu') as HTMLElement;
          T.rtSetUi({ menu: null });
          const out = (window as any).__menuRead();
          const quit = setTimeout(() => done({ out, again: null, closingThen: false }), ms);
          m.addEventListener('animationstart', () => {
            clearTimeout(quit);
            const closingThen = m.hasAttribute('m-closing') && !!m.querySelector('.tab-menu');
            T.rtSetUi({ menu: { kind: 'tab', id, x: 40, y: 400 } });
            const from = performance.now();
            const past = () => (performance.now() - from > 400 ? requestAnimationFrame(() => done({ out, again: (window as any).__menuRead(), closingThen })) : requestAnimationFrame(past));
            requestAnimationFrame(past);
          }, { once: true });
        }), [tab, 2000 * SLOW] as const);
        const fadeLog = (await watched('closing')).log;
        assert.deepEqual(fade.out, { closing: true, inert: true, there: true, names: ['arcadia-menu-out 120'] }, `faded out (${fadeLog.join('; ')})`);
        assert.equal(fade.closingThen, true, `shown again while it fades: its fade began with it still there and closing (${fadeLog.join('; ')})`);
        assert.deepEqual(fade.again, { closing: false, inert: false, there: true, names: [] }, `shown again while it faded: it stays (${fadeLog.join('; ')})`);
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.tab-menu')!).opacity), '1');
        await watch();
        await ev(() => T.rtSetUi({ menu: null }));
        await gone([]);
        // The peek: Arc's spring out and back in, one cubic-bezier() a little past its end (236 ms); on the page card not past it.
        const feel = () => ev(() => { const s = getComputedStyle(document.querySelector('.margin-sidebar')!); return [s.transitionDuration.split(', ')[0], s.transitionTimingFunction.split(/, (?=[a-z])/)[0]]; });
        for (const [frameWhenHidden, curve] of [[true, 'cubic-bezier(0.3, 0.45, 0.1, 1)'], [false, 'cubic-bezier(0.324, 0.59, 0.09, 1.144)']] as const) {
          await ev((frameWhenHidden) => T.mountRuntime({ width: 1280, height: 800, mode: 'inpage', container: 'document', settings: { sidebarPinnedOpen: false, frameWhenHidden } }), frameWhenHidden);
          const hidden = await feel();
          await ev(() => T.rtSetUi({ sidebar: 'peek' }));
          assert.deepEqual([hidden, await feel()], [['0.236s', curve], ['0.236s', curve]], 'in and out alike');
        }
        await ev(() => T.rtSetUi({ sidebar: null }));
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        // (Mounted again as the "+" test left it: the next test starts there.)
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
      });

      await t.test('the chevron folds pins locally, site controls open Boosts and the space\'s ••• opens its menu under it', async () => {
        const before = [await ev(() => T.rtSent().length), await ev(() => T.rtPerformed().length)];
        const title = (await rect('.space-title'))!;
        await page.mouse.move(title.x, title.y);
        const chevron = (await rect('.title-chevron'))!;
        await page.mouse.click(chevron.x, chevron.y);
        const pill = (await rect('.address'))!;
        await page.mouse.move(pill.x, pill.y);
        const site = (await rect('.address-tool.site'))!;
        await page.mouse.click(site.x, site.y);
        await page.locator('[data-boosts]').waitFor({ state: 'attached' });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(40);
        assert.deepEqual([await ev(() => T.rtSent().length), await ev(() => T.rtPerformed().length)], before, 'nothing asked of the host');
        assert.equal((await ev(() => T.rtUi())).menu, null, 'and no menu');
        assert.equal(await ev(() => T.rtAttr('.title-chevron', 'aria-expanded')), 'false');
        // (The pin in front stays, as in a closed folder.)
        const drawn = await ev(() => [...document.querySelectorAll('.pins :is(.pin, .folder):not(.m-row-ghost, [m-closing] *)')].filter((e) => e.getClientRects().length).map((e) => e.classList.contains('active')));
        assert.ok(drawn.length <= 1 && drawn.every(Boolean), `at most the one in front: ${drawn}`);
        await page.mouse.move(title.x, title.y);
        await page.mouse.click(chevron.x, chevron.y);
        assert.equal(await ev(() => T.rtAttr('.title-chevron', 'aria-expanded')), 'true');
        await page.mouse.move(title.x, title.y);
        const more = (await rect('.title-more'))!;
        await page.mouse.click(more.x, more.y);
        await page.waitForTimeout(40);
        const ui = (await ev(() => T.rtUi())).menu as { kind: string, id: string, y: number } | null;
        assert.equal(ui?.kind, 'space');
        assert.equal(ui?.id, (await ev(() => T.rtVmFull())).space, 'the space in front\'s');
        assert.ok(Math.abs(ui!.y - more.bottom) < 1, `under the button (${ui!.y}, ${more.bottom})`);
        assert.ok((await ev(() => T.rtVmFull())).menu?.includes('Edit Space…'), 'the space\'s own menu');
        await page.keyboard.press('Escape');
      });

      // The ends of the spaces, as Arc's (docs/ARC-SIDEBAR.md "The ends of the spaces": read from Tirth's recordings and
      // Arc's own tree): its Library before the first space, its pull and Create a Space after the last.
      const ends = () => ev(() => {
        const root = document.querySelector('.arcadia') as HTMLElement;
        const sb = document.querySelector('.margin-sidebar') as HTMLElement;
        const vm = (window as any).__rt.runtime.vm;
        return {
          space: vm.space.id as string, library: vm.library.open as boolean, newSpace: !!vm.newSpace,
          swipe: root.hasAttribute('m-library-swipe'), progress: root.style.getPropertyValue('--m-library-progress'), offset: sb.style.getPropertyValue('--m-swipe-offset'),
          drawn: !!document.querySelector('.library'), pull: sb.hasAttribute('m-pull'), armed: sb.hasAttribute('m-pull-armed'), leaving: sb.hasAttribute('m-pull-leaving'),
          left: T.rtLayouts().at(-1)?.left as number,
        };
      });
      // The fingers lifted from a pull past the last space, watched on the page from the lift: whether the "+" was marked
      // going (m-pull-leaving, 160 ms of the page's timer, let go a frame after the lift: over by the test's next read on
      // a virtual Mac, its frames 100-450 ms apart) and Create a Space open as it was, and the pull's marks as they
      // changed (ms from the lift).
      const lift = () => ev((ms) => new Promise<{ leaving: boolean, newSpaceThen: boolean, log: string[] }>((done) => {
        const sb = document.querySelector('.margin-sidebar') as HTMLElement;
        const t0 = performance.now();
        const log: string[] = [];
        const marks = () => ['m-pull', 'm-pull-armed', 'm-pull-leaving'].filter((a) => sb.hasAttribute(a)).join(' ') + (sb.classList.contains('m-swiping') ? ' swiping' : '');
        let last = marks();
        log.push(`0 ${last}`);
        const finish = (leaving: boolean, newSpaceThen: boolean) => { mo.disconnect(); clearTimeout(quit); done({ leaving, newSpaceThen, log }); };
        const mo = new MutationObserver(() => {
          const now = marks();
          if (now !== last) { last = now; log.push(`${Math.round(performance.now() - t0)} ${now}`); }
          if (sb.hasAttribute('m-pull-leaving')) finish(true, !!(window as any).__rt.runtime.vm.newSpace);
        });
        mo.observe(sb, { attributes: true, attributeFilter: ['m-pull', 'm-pull-armed', 'm-pull-leaving', 'class'] });
        const quit = setTimeout(() => finish(false, false), ms);
        T.rtWheelPhase('ended');
      }), 2000 * SLOW);
      const fresh = async (opts: Record<string, unknown> = {}) => {
        await ev((o) => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed', replies: { setSpace: { shown: null }, createSpace: { spaceId: 'sp-made' } }, ...o }), opts);
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await away();
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      };

      await t.test('past the first space, Arc\'s Library: drawn as far as the fingers take it (the space stays, its page beside it to 417 pt), open at the lift past half; back the same way', async () => {
        await fresh();
        const ids = await ev(() => (window as any).__rt.mock.state.spaces.map((s: any) => s.id) as string[]);
        assert.equal((await ends()).space, ids[0], 'the first space in front');
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.margin-sidebar')!).getPropertyValue('--m-swipe-ends').trim()), 'arc', 'Arcadia asks for Arc\'s ends');
        const width = (await rect('.margin-sidebar'))!.width;
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(8).fill(-20)));
        // (Drawn on the frame after the last event, a virtual Mac's frames 100-450 ms apart: read once it's caught up.)
        let held!: Awaited<ReturnType<typeof ends>>;
        await untilOr(async () => { held = await ends(); return Math.abs(parseFloat(held.progress) - 80 / width) < 0.002; }, { timeout: 3000, interval: 25 });
        assert.equal(held.swipe, true, 'the Library coming in');
        assert.ok(held.drawn, 'drawn while it can be seen');
        assert.ok(Math.abs(parseFloat(held.progress) - 80 / width) < 0.002, `as far as it's drawn: half the fingers' 160 px of ${width} (${held.progress})`);
        assert.equal(held.offset, '0px', 'nothing of the space moves with the fingers');
        const cardLeft = (await rect('.card-edge'))!.left;
        assert.ok(Math.abs(cardLeft - (width + (417 - width) * parseFloat(held.progress))) < 0.6, `the page beside it as far as it's come (${cardLeft})`);
        const lib = (await rect('.library'))!;
        assert.ok(Math.abs(lib.right - 417 * parseFloat(held.progress)) < 1, `sliding in from the left (its right edge at ${lib.right})`);
        assert.equal(held.space, ids[0], 'no space asked for');
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(12).fill(-20)));
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(2000) });
        const open = await ends();
        assert.deepEqual([open.swipe, open.progress, open.left], [false, '', 417], 'open: nothing of the swipe left, the page beside its 417 pt');
        assert.equal((await rect('.library'))!.width, 417);
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.margin-sidebar')!).visibility), 'hidden', 'the space under it out of the way');
        assert.ok(!(await ev(() => T.rtSent())).some(([k]) => k === 'setSpace'), 'no switch of space');
        // Back: toward the next space, over the Library.
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.library .lib-main', Array(8).fill(20)));
        let back!: Awaited<ReturnType<typeof ends>>;
        await untilOr(async () => { back = await ends(); return Math.abs(parseFloat(back.progress) - (1 - 80 / 417)) < 0.003; }, { timeout: 3000, interval: 25 });
        assert.ok(back.swipe && Math.abs(parseFloat(back.progress) - (1 - 80 / 417)) < 0.003, `going as far as it's drawn (${back.progress})`);
        await ev(() => T.rtTrackpadRun('.library .lib-main', Array(16).fill(20)));
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open && !document.querySelector('.arcadia')!.hasAttribute('m-library-swipe'), null, { timeout: scaled(2000) });
        await ev(() => T.rtFrames(2));
        const closed = await ends();
        assert.deepEqual([closed.drawn, Math.round((await rect('.card-edge'))!.left), closed.space], [false, width, ids[0]], 'closed: gone, the page back, the same space');
        // Let go short of half: back where it was, never open.
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(4).fill(-20)));
        await page.waitForTimeout(200); // (the fingers resting: no flick at the lift)
        await ev(() => T.rtWheelPhase('ended'));
        // (Its settle back over: on the page's own time, however slow the machine.)
        const back2 = await untilOr(async () => { const e = await ends(); return !e.library && !e.swipe && e.left === width && e; }, { timeout: 2000 });
        assert.ok(back2, `short of half: back (${JSON.stringify(await ends())})`);
      });

      await t.test('one space: its ends still there (the Library before it, Create a Space after it), as Arc\'s', async () => {
        await fresh();
        await ev(() => { const rt = (window as any).__rt; const one = rt.mock.state.spaces[0]; rt.mock.state = { ...rt.mock.state, spaces: [one], activeSpaceByWindow: { 1: one.id } }; rt.host.setState(rt.mock.state); });
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.spaces.length === 1, null, { timeout: scaled(2000) });
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(8).fill(-20)));
        // (Drawn on the frame after the last event: read once it's caught up, as the Library's own test does.)
        assert.ok(await untilOr(async () => (await ends()).swipe, { timeout: 3000 }), 'toward the Library');
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(36).fill(20)));
        let pulled!: Awaited<ReturnType<typeof ends>>;
        await untilOr(async () => { pulled = await ends(); return !pulled.swipe && pulled.pull && pulled.armed; }, { timeout: 3000 });
        assert.deepEqual([pulled.swipe, pulled.pull, pulled.armed], [false, true, true], 'and on past it: the pull, armed');
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => !!(window as any).__rt.runtime.vm.newSpace, null, { timeout: scaled(1000) });
        await ev(() => T.rtDispatch('newSpace.cancel'));
      });

      await t.test('the sidebar on the right: the ends swapped, the Library past the last space coming in from the right with the fingers, the pull past the first at the sidebar\'s left edge', async () => {
        await fresh();
        await ev(() => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, settings: { ...rt.mock.state.settings, sidebarSide: 'right' } }; rt.host.setState(rt.mock.state); });
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.side === 'right', null, { timeout: scaled(2000) });
        const ids = await ev(() => (window as any).__rt.mock.state.spaces.map((s: any) => s.id) as string[]);
        const width = (await rect('.margin-sidebar'))!.width;
        // Past the first space (the fingers going right): no Library; on past it, the pull, its light at the left edge.
        assert.equal((await ends()).space, ids[0]);
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(36).fill(-20)));
        let pulled!: Awaited<ReturnType<typeof ends>>;
        await untilOr(async () => { pulled = await ends(); return pulled.pull && pulled.armed; }, { timeout: 3000 });
        assert.deepEqual([pulled.swipe, pulled.pull, pulled.armed], [false, true, true], 'the pull, armed: no Library that way');
        const sb = (await rect('.margin-sidebar'))!, glow = (await rect('.pull-glow'))!;
        assert.ok(glow.left < sb.left + 84 && glow.right <= sb.left + 84, `its light at the sidebar's left edge (${glow.left}–${glow.right}, the sidebar from ${sb.left})`);
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => !!(window as any).__rt.runtime.vm.newSpace, null, { timeout: scaled(1000) });
        await ev(() => T.rtDispatch('newSpace.cancel'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.newSpace, null, { timeout: scaled(1000) });
        // The last space: past it (the fingers going left), the Library, in from the window's right edge as far as they go.
        await ev((id) => T.rtDispatch('space.switch', id), ids.at(-1)!);
        await page.waitForFunction((id) => (window as any).__rt.runtime.vm.space.id === id && !document.querySelector('.margin-sidebar')!.classList.contains('m-settling'), ids.at(-1)!, { timeout: scaled(3000) });
        await away();
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(8).fill(20)));
        let held!: Awaited<ReturnType<typeof ends>>;
        await untilOr(async () => { held = await ends(); return Math.abs(parseFloat(held.progress) - 80 / width) < 0.002; }, { timeout: 3000, interval: 25 });
        assert.equal(held.swipe, true, 'the Library coming in');
        assert.equal(held.offset, '0px', 'nothing of the space moves with the fingers');
        const lib = (await rect('.library'))!;
        assert.ok(Math.abs(lib.left - (1280 - 417 * parseFloat(held.progress))) < 1, `sliding in from the right (its left edge at ${lib.left})`);
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(12).fill(20)));
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(2000) });
        assert.equal((await ends()).space, ids.at(-1), 'no switch of space');
        // Back: the fingers going right, over the Library.
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.library .lib-main', Array(24).fill(-20)));
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open && !document.querySelector('.arcadia')!.hasAttribute('m-library-swipe'), null, { timeout: scaled(2000) });
        assert.equal((await ends()).space, ids.at(-1), 'closed, the same space');
      });

      await t.test('Margin.app\'s window: the palette\'s View Archive (the core\'s command) opens the Library at its Archive', async () => {
        await fresh({ appWindow: true });
        // (The core's commands, as Margin.app's window's state has them: tests/fixtures/commands.json.)
        await ev((commands) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, commands }; rt.host.setState(rt.mock.state); }, COMMANDS);
        await ev(() => T.rtDispatch('palette.open'));
        await page.keyboard.type('archive');
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows.some((r: any) => r.id === 'cmd:archive'), null, { timeout: scaled(2000) });
        await ev(() => T.rtDispatch('palette.run', 'cmd:archive'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open && (window as any).__rt.runtime.vm.library.section === 'archive', null, { timeout: scaled(2000) });
        assert.equal((await ev(() => T.rtUi())).palette.open, false, 'the palette closed');
        await ev(() => T.rtDispatch('library.close'));
      });

      await t.test('the Library\'s section shown: its icon white inside, its line another colour, in light and dark; the others clear', async () => {
        await fresh();
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => document.querySelector('.lib-section.active .li .s'), null, { timeout: scaled(2000) });
        for (const colorScheme of ['dark', 'light'] as const) {
          await page.emulateMedia({ colorScheme });
          const seen = await ev(() => {
            const fill = (q: string) => [...new Set([...document.querySelectorAll(q)].map((e) => getComputedStyle(e).fill))];
            return { on: fill('.lib-section.active .li .s'), line: getComputedStyle(document.querySelector('.lib-section.active')!).color, off: fill('.lib-section:not(.active) .li .s') };
          });
          assert.deepEqual([seen.on, seen.off], [['rgb(255, 255, 255)'], ['rgba(0, 0, 0, 0)']], `${colorScheme}: ${JSON.stringify(seen)}`);
          assert.notEqual(seen.line, 'rgb(255, 255, 255)', `${colorScheme}: its line shows on the white`);
        }
        await page.emulateMedia({ colorScheme: 'light' });
        await ev(() => T.rtDispatch('library.close'));
      });

      await t.test('a key\'s switch of space while the Library or Create a Space is open: they go, and that space is shown', async () => {
        await fresh();
        const ids = await ev(() => (window as any).__rt.mock.state.spaces.map((s: any) => s.id) as string[]);
        // (Motion allowed: a switch could slide, as the bug did: taken for the Library's settle and lost.)
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open && !document.querySelector('.arcadia')!.hasAttribute('m-library-swipe'), null, { timeout: scaled(2000) });
        await ev((id) => T.rtDispatch('space.switch', id), ids[1]);
        await page.waitForFunction((id) => (window as any).__rt.runtime.vm.space.id === id, ids[1], { timeout: scaled(2000) });
        assert.equal((await ends()).library, false, 'the Library gone');
        await ev(() => T.rtDispatch('newSpace.open'));
        await ev((id) => T.rtDispatch('space.switch', id), ids[0]);
        await page.waitForFunction((id) => (window as any).__rt.runtime.vm.space.id === id, ids[0], { timeout: scaled(2000) });
        assert.equal((await ends()).newSpace, false, 'Create a Space gone, nothing made');
        assert.ok(!(await ev(() => T.rtSent())).some(([k]) => k === 'createSpace'));
      });

      await t.test('a space\'s background cut out where the page card is at every frame of the Library\'s slide, both ways (the card never shown over the background\'s old cut-out)', async (st) => {
        // (2026-11-26, Tirth's recordings: the slide moved the card without resizing it, so the view never reported its
        // place until the slide's end, and the background stayed cut out at the old place: a band of background over
        // the page, its border missing, the page "stuck" until the jump.)
        await fresh();
        await ev(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
        await ev((b) => T.rtChange('setBackground', 'personal', b), { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.6, texture: 'grain', amount: 0, appearance: 'light' });
        await page.waitForTimeout(450);
        // (Every frame from the action till two after the slide is over (no m-library-swipe; at most 600 frames): how many
        // that takes is the machine's pace, a motion check.)
        const slide = (action: string) => ev((a) => new Promise<{ frames: number[][], over: number }>((done) => {
          const out: number[][] = [];
          const cut = () => { const m = /Z\s*M\s*([\d.]+)/.exec(T.rtBackground().clip as string); return m ? Number(m[1]) : -1; };
          let over = -1;
          const tick = () => {
            const card = document.querySelector('.card-edge')!.getBoundingClientRect().left;
            out.push([Math.round(card), Math.round(cut())]);
            if (over < 0 && !document.querySelector('.arcadia')!.hasAttribute('m-library-swipe')) over = out.length;
            if ((over < 0 || out.length < over + 2) && out.length < 600) requestAnimationFrame(tick); else done({ frames: out, over });
          };
          T.rtDispatch(a);
          requestAnimationFrame(tick);
        }), action);
        for (const [action, to] of [['library.open', 417], ['library.close', null]] as const) {
          const { frames, over } = await slide(action);
          assert.ok(frames.some(([c]) => c !== frames[0][0]) || to === null, `${action}: the card moved (${JSON.stringify(frames)})`);
          // (The cut's first point is the card's left plus its top-left radius: 6 pt.)
          const off = frames.filter(([c, x]) => Math.abs(x - (c + 6)) > 1);
          assert.deepEqual(off, [], `${action}: the background cut out where the card is, every frame (${JSON.stringify(frames)})`);
          if (to) assert.equal(frames.at(-1)![0], to);
          await motion(st, `${action}: the slide over within 45 frames`, () => assert.ok(over > 0 && over <= 45, `over at frame ${over} of ${frames.length}`));
        }
        // The Library's Spaces in Margin's window: the page slid out from under the panel, so the panel is see-through over
        // the background itself (its grain, as the other sections), the background cut out only at the page's sliver;
        // in the browsers' overlay (no m-page-state: the page stays under the panel) the background's one colour there.
        const panel = () => ev(() => getComputedStyle(document.querySelector('.library')!).backgroundColor);
        const cutAt = () => ev(() => { const m = /Z\s*M\s*([\d.]+)/.exec(T.rtBackground().clip as string); return m ? Math.round(Number(m[1])) : -1; });
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await page.locator('.lib-section[data-icon="spaces"]').first().click();
        await page.waitForFunction(() => { const r = document.querySelector('.arcadia')!; return r.classList.contains('library-wide') && !r.hasAttribute('m-library-wide-slide'); }, null, { timeout: scaled(2000) });
        await page.waitForTimeout(100);
        assert.equal(await panel(), 'rgba(0, 0, 0, 0)', 'Spaces see-through in Margin\'s window');
        // (No shadow where the panel meets the page slid out beside it: the panel's none, the card's faded out.)
        const shadows = () => ev(() => [getComputedStyle(document.querySelector('.library')!).boxShadow, getComputedStyle(document.querySelector('.card-edge')!).boxShadow]);
        const [panelShadow, cardShadow] = await shadows();
        assert.equal(panelShadow, 'none', 'the panel casts none on the page');
        assert.match(cardShadow, /^rgba\(0, 0, 0, 0\) /, `the card's shadow gone (${cardShadow})`);
        assert.equal(await cutAt(), await spacesWide() + 6, 'the background cut out only where the page is, beside the panel');
        await ev(() => { const r = document.querySelector('.arcadia')!; r.removeAttribute('m-page-state'); r.removeAttribute('m-page-slides'); });
        await page.waitForTimeout(50);
        assert.notEqual(await panel(), 'rgba(0, 0, 0, 0)', 'the overlay: the background\'s one colour over the page');
        assert.notEqual((await shadows())[0], 'none', 'the overlay: the panel over the page casts its shadow');
        // (A hosted window that can't pass the edge (m-page-state without m-page-slides): the panel over the page, as the
        // overlay's.)
        await ev(() => document.querySelector('.arcadia')!.setAttribute('m-page-state', 'shown'));
        await page.waitForTimeout(50);
        assert.notEqual(await panel(), 'rgba(0, 0, 0, 0)', 'a window that can\'t pass the edge: the one colour over the page');
        assert.equal(Math.round((await rect('.card-edge'))!.left), 260 + Math.round((417 - 260)), 'its page beside the Library, not slid past the edge');
        await ev(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
        await page.locator('.lib-section[data-icon="archive"]').first().click();
        await ev(() => T.rtDispatch('library.close'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await ev(() => T.rtChange('setBackground', 'personal', null));
        await ev(() => { const r = document.querySelector('.arcadia')!; r.removeAttribute('m-page-state'); r.removeAttribute('m-page-slides'); });
      });

      await t.test('the Library\'s rail and section apart as Arc\'s: a hairline and a shadow into the section from 112 pt, the rail lighter by the edge (measured on Arc)', async () => {
        await fresh();
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await page.waitForTimeout(100);
        // (A row clear of the rail's sections and the section's rows: below the lowest of them, above the rail's foot.)
        const y = await ev(() => {
          const lowest = Math.max(...[...document.querySelectorAll('.lib-main *, .lib-rail *')].map((e) => e.getBoundingClientRect().bottom).filter((b) => b < innerHeight - 50));
          return Math.round(Math.min(innerHeight - 56, Math.max(lowest + 12, innerHeight / 2)));
        });
        const px = decodePng(await page.screenshot({ animations: 'disabled' }));
        const lum = (x: number) => { const [r, g, b] = px(x, y); return (r + g + b) / 3; };
        // (The section's ground well past the shadow, inside the Library's 417 pt.)
        const base = lum(380);
        assert.ok(Math.abs(lum(300) - base) <= 1 && Math.abs(lum(200) - base) <= 1, `the section's ground past the shadow (${lum(200)} ${lum(300)} ${base})`);
        const dark = (x: number) => 1 - lum(x) / base;
        const light = (x: number) => (lum(x) - base) / (255 - base);
        // (Its half-point hairline is a device pixel on a Retina screen; at this page's 1x it's dropped to the shadow's.)
        assert.ok(dark(112) > 0.042 && dark(112) < 0.075, `the edge at 112 (${dark(112).toFixed(3)})`);
        assert.ok(dark(111) < 0, `the rail's side of the edge lighter (${dark(111).toFixed(3)})`);
        assert.ok(dark(114) > 0.035 && dark(114) < 0.055, `the shadow just inside (${dark(114).toFixed(3)})`);
        assert.ok(dark(130) > 0.015 && dark(130) < 0.032, `fading by 18 pt (${dark(130).toFixed(3)})`);
        assert.ok(Math.abs(dark(152)) < 0.006, `gone by 40 pt (${dark(152).toFixed(3)})`);
        assert.ok(light(110) > 0.03 && light(110) < 0.06, `the rail lighter by the edge (${light(110).toFixed(3)})`);
        assert.ok(light(40) > 0.008 && light(40) < 0.03, `the rail a little lighter than the section (${light(40).toFixed(3)})`);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await ev(() => T.rtDispatch('library.close'));
      });

      await t.test('into Spaces and out, the Library open: the panel and the page slide there together on Arc\'s switch curve (the background cut where the card is, the host told), never at once', async (st) => {
        await fresh();
        await ev(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
        await ev((b) => T.rtChange('setBackground', 'personal', b), { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.6, texture: 'grain', amount: 0, appearance: 'light' });
        await page.waitForTimeout(450);
        const full = await spacesWide();
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open && !document.querySelector('.arcadia')!.hasAttribute('m-library-swipe'), null, { timeout: scaled(3000) });
        await page.waitForTimeout(100);
        // (Every frame from the section's change till two after its slide is over (no m-library-wide-slide; at most 600
        // frames): how many that takes is a motion check.)
        const slide = (section: string) => ev((sec) => new Promise<{ frames: number[][], over: number }>((done) => {
          const out: number[][] = [];
          let over = -1;
          const cut = () => { const m = /Z\s*M\s*([\d.]+)/.exec(T.rtBackground().clip as string); return m ? Number(m[1]) : -1; };
          const tick = () => {
            const card = document.querySelector('.card-edge')!.getBoundingClientRect(), panel = document.querySelector('.library')!.getBoundingClientRect();
            // (The panel's edge as seen: into Spaces it's its whole width from the first frame, cut back by its
            // clip-path to where the slide has come (Library 417 + the rest × the slide's progress).)
            const root = document.querySelector('.arcadia') as HTMLElement;
            const into = root.getAttribute('m-library-wide-slide') === 'in';
            const q = Number(root.style.getPropertyValue('--m-library-wide-progress') || 0);
            const seen = into ? panel.left + 417 + (panel.width - 417) * q : panel.right;
            out.push([Math.round(card.left), Math.round(seen), Math.round(cut()), Math.round(card.width), into ? Math.round(panel.width) : -1]);
            if (over < 0 && !root.hasAttribute('m-library-wide-slide')) over = out.length;
            if ((over < 0 || out.length < over + 2) && out.length < 600) requestAnimationFrame(tick); else done({ frames: out, over });
          };
          (window as any).__told = T.rtResizing().length;
          T.rtDispatch('library.section', sec);
          requestAnimationFrame(tick);
        }), section);
        for (const [section, from, to] of [['spaces', 417, full], ['archive', full, 417]] as const) {
          const { frames, over } = await slide(section);
          const lefts = frames.map(([l]) => l);
          // (Its first frame where it was: the section's own first draw comes before any move, so a hosted window never
          // runs ahead of a panel still drawing the old section.)
          assert.equal(lefts[0], from, `${section}: the first frame where it was (${lefts.slice(0, 4).join(' ')})`);
          assert.ok(lefts.every((l, i) => i === 0 || (to > from ? l >= lefts[i - 1] - 1 : l <= lefts[i - 1] + 1)), `${section}: one way (${lefts.join(' ')})`);
          assert.equal(lefts.at(-1), to, `${section}: lands at ${to}`);
          assert.deepEqual(frames.filter(([l, p]) => Math.abs(l - p) > 1), [], `${section}: the panel's edge where the page's is, every frame`);
          // (Into Spaces, the panel its whole width all the way, so every card is drawn before it's revealed.)
          const sliding = frames.filter((f) => f[4] !== -1);
          if (section === 'spaces') assert.deepEqual([...new Set(sliding.map((f) => f[4]))], [full], 'into Spaces: the panel its whole width while it slides');
          await motion(st, `${section}: slid through the frames between, over within 50 frames`, () => {
            assert.ok(lefts.some((l) => l > Math.min(from, to) + 5 && l < Math.max(from, to) - 5), `slid through the frames between (${lefts.join(' ')})`);
            if (section === 'spaces') assert.ok(sliding.length > 2, `into Spaces: frames of the slide (${sliding.length})`);
            assert.ok(over > 0 && over <= 50, `over at frame ${over} of ${frames.length}`);
          });
          assert.deepEqual(frames.filter(([l, , c]) => Math.abs(c - (l + 6)) > 1), [], `${section}: the background cut where the card is, every frame`);
          assert.ok(frames.every(([, , , w]) => w === frames[0][3]), `${section}: the page's width kept`);
          const told = await ev(() => T.rtResizing().slice((window as any).__told).map(([on]) => on));
          assert.deepEqual(told, [true, false], `${section}: the host told it moves, then that it's over`);
          assert.equal(await ev(() => document.querySelector('.arcadia')!.hasAttribute('m-library-wide-slide')), false, `${section}: the slide's mark gone`);
        }
        // With less motion: at once, nothing told.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await ev(() => { (window as any).__told = T.rtResizing().length; T.rtDispatch('library.section', 'spaces'); });
        assert.equal(Math.round((await rect('.card-edge'))!.left), full, 'less motion: there at once');
        assert.equal(await ev(() => document.querySelector('.arcadia')!.hasAttribute('m-library-wide-slide')), false);
        await ev(() => T.rtDispatch('library.section', 'archive'));
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        // Two slides at once (a trackpad swipe back out of the Library begun as the slide out of Spaces starts): the host
        // told once that the page moves, and once that it's over, as the last of them ends (each told its own before:
        // the first over turned the live follow off while the other still moved the page).
        await ev(() => T.rtDispatch('library.section', 'spaces'));
        await page.waitForFunction(() => { const r = document.querySelector('.arcadia')!; return r.classList.contains('library-wide') && !r.hasAttribute('m-library-wide-slide'); }, null, { timeout: scaled(2000) });
        // (The swipe begun in the task that starts the slide out of Spaces: the two at once on any machine.)
        const overlapped = await ev(async () => {
          (window as any).__told = T.rtResizing().length;
          T.rtDispatch('library.section', 'archive');
          T.rtWheelPhase('began');
          await T.rtTrackpadRun('.library .lib-main', Array(24).fill(20));
          await T.rtFrames(1);
          const swiping = document.querySelector('.arcadia')!.hasAttribute('m-library-swipe');
          T.rtFlickLift(24, 20);
          return swiping;
        });
        const shut = await page.waitForFunction(() => { const r = document.querySelector('.arcadia')!; return !(window as any).__rt.runtime.vm.library.open && !r.hasAttribute('m-library-swipe') && !r.hasAttribute('m-library-wide-slide'); }, null, { timeout: 3000 * SLOW }).then(() => true, () => false);
        assert.ok(shut, `the swipe back out closed the Library, both slides over (${JSON.stringify(await ev(() => { const r = document.querySelector('.arcadia')!; return { open: (window as any).__rt.runtime.vm.library.open, section: (window as any).__rt.runtime.vm.library.section, swipe: r.hasAttribute('m-library-swipe'), wide: r.getAttribute('m-library-wide-slide'), told: T.rtResizing().slice((window as any).__told).map(([on]) => on) }; }))})`);
        assert.equal(overlapped, true, 'the swipe under way');
        const both = await ev(() => T.rtResizing().slice((window as any).__told).map(([on]) => on));
        assert.deepEqual(both, [true, false], `two slides at once: told once, over once as the last ends (${both.join(' ')})`);
        await ev(() => T.rtChange('setBackground', 'personal', null));
        await ev(() => { const r = document.querySelector('.arcadia')!; r.removeAttribute('m-page-state'); r.removeAttribute('m-page-slides'); });
      });

      await t.test('the Library\'s Spaces as Arc\'s: each card on its own space\'s background (Margin draws it), its text in that space\'s colours, Arc\'s shadow; a space with none the theme\'s colour', async () => {
        await fresh();
        const ids = await ev(() => (window as any).__rt.mock.state.spaces.map((sp: any) => sp.id) as string[]);
        const DARK = { colors: ['#1b2a4a', '#3a2b5c'], intensity: 0.8, texture: 'grain', amount: 0.3, appearance: 'dark' };
        await ev(([id, b]) => T.rtChange('setBackground', id, b), [ids[1], DARK] as const);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await ev(() => T.rtDispatch('library.section', 'spaces'));
        await page.waitForFunction(() => document.querySelectorAll('.lib-card').length > 1, null, { timeout: scaled(3000) });
        await page.waitForTimeout(100);
        const cards = await ev(() => [...document.querySelectorAll<HTMLElement>('.lib-card')].map((c) => {
          const r = c.getBoundingClientRect();
          return { id: c.dataset.spaceId, grounded: c.hasAttribute('m-grounded'), drawn: !!c.querySelector(':scope > margin-background'), color: getComputedStyle(c).color, shadow: getComputedStyle(c).boxShadow, x: r.left, y: r.top, w: r.width, h: r.height };
        }));
        const dark = cards.find((c) => c.id === ids[1])!, plain = cards.find((c) => c.id === ids[0])!;
        assert.ok(dark && plain, JSON.stringify(cards.map((c) => c.id)));
        assert.deepEqual([dark.grounded, dark.drawn], [true, true], 'its space\'s background drawn in it by Margin');
        assert.deepEqual([plain.grounded, plain.drawn], [false, false], 'a space with none: the theme\'s colour');
        // (Its colours as the card's own ground under Margin's drawing, a gradient bound in (refused until 2026-11-27:
        // Margin.app's log said "m-style:--card-ground: value refused" for every such card).)
        assert.deepEqual(await ev(([a, b]) => [a, b].map((id) => document.querySelector<HTMLElement>(`.lib-card[data-space-id="${id}"]`)!.style.getPropertyValue('--card-ground')), [ids[1], ids[0]] as const), ['linear-gradient(180deg, #1b2a4a, #3a2b5c)', ''], 'the card\'s ground: its colours');
        assert.deepEqual((await ev(() => T.rtWarnings())).filter((w) => w.includes('--card-ground')), [], 'none refused');
        const bg = backgroundOf(DARK) as SpaceBackground;
        const want = lookOf(bg, appearanceOf(bg, false), { size: { width: dark.w, height: dark.h } }).vars['--m-fg'];
        const hex = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
        assert.equal(hex(dark.color), want.toLowerCase(), 'its text in that space\'s own colour (light on a dark space)');
        const px = decodePng(await page.screenshot({ animations: 'disabled' }));
        // (All over the card, not at one point: a card is as high as its tabs, and a point on it may be a title's letter.)
        const under = (c: typeof dark, limit: number) => {
          let n = 0, all = 0;
          for (let y = Math.ceil(c.y) + 4; y < c.y + c.h - 4; y += 4) for (let x = Math.ceil(c.x) + 4; x < c.x + c.w - 4; x += 4) { const [r, g, b] = px(x, y); all++; if ((r + g + b) / 3 < limit) n++; }
          return n / all;
        };
        assert.ok(under(dark, 110) > 0.85, `the dark space's card drawn dark (${under(dark, 110)} of it)`);
        assert.ok(under(plain, 150) < 0.15, `the plain one light (${under(plain, 150)} of it dark)`);
        // (0.155 as the browser keeps an alpha: in 255ths, 40/255 = 0.157.)
        assert.ok(cards.every((c) => /^rgba\(0, 0, 0, 0\.15[5-7]\d*\) 0px 0\.5px 16px 0px$/.test(c.shadow)), `Arc's shadow (${cards[0].shadow})`);
        // Its background gone: the card the theme's again.
        await ev(([id]) => T.rtChange('setBackground', id, null), [ids[1]] as const);
        await page.waitForTimeout(100);
        assert.deepEqual(await ev((id) => { const c = document.querySelector<HTMLElement>(`.lib-card[data-space-id="${id}"]`)!; return [c.hasAttribute('m-grounded'), !!c.querySelector(':scope > margin-background'), c.style.getPropertyValue('--m-fg')]; }, ids[1]), [false, false, ''], 'let go: nothing of Margin\'s left on it');
        await ev(() => T.rtDispatch('library.section', 'archive'));
        await ev(() => T.rtDispatch('library.close'));
        await page.emulateMedia({ reducedMotion: 'no-preference' });
      });

      await t.test('a hosted window that can\'t pass the window\'s edge (no m-page-slides): the Library makes room, the page\'s right edge where it was', async () => {
        await fresh();
        await ev(() => document.querySelector('.arcadia')!.setAttribute('m-page-state', 'shown'));
        const card0 = (await rect('.card-edge'))!;
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await ev(() => T.rtDispatch('library.open'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await page.waitForTimeout(50);
        const open = (await rect('.card-edge'))!;
        assert.deepEqual([Math.round(open.left), Math.round(open.right)], [417, Math.round(card0.right)], 'beside the Library, its right edge in the window: room made');
        assert.ok((await ev(() => T.rtPlaces())).every(([, r]: number[]) => r >= 0), 'never past the window\'s edge');
        await ev(() => T.rtDispatch('library.close'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await ev(() => document.querySelector('.arcadia')!.removeAttribute('m-page-state'));
      });

      await t.test('a sidebar wider than the Library (500 pt): the Library as wide as it, the page never moved (no gap at the window\'s edge, nothing resized)', async () => {
        await fresh({ settings: { themes: { arcadia: { sidebarWidth: 500 } } } });
        await ev(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
        const card0 = (await rect('.card-edge'))!;
        assert.equal(Math.round(card0.left), 500, 'the sidebar 500 wide');
        await ev(() => { (window as any).__told = T.rtResizing().length; });
        const frames = await ev(() => new Promise<number[][]>((done) => {
          const out: number[][] = [];
          const tick = () => {
            const c = document.querySelector('.card-edge')!.getBoundingClientRect();
            out.push([Math.round(c.left), Math.round(c.right)]);
            if (out.length < 40) requestAnimationFrame(tick); else done(out);
          };
          T.rtDispatch('library.open');
          requestAnimationFrame(tick);
        }));
        assert.ok((await ev(() => (window as any).__rt.runtime.vm.library.open)), 'open');
        assert.deepEqual([...new Set(frames.map((f) => f.join()))], [`${Math.round(card0.left)},${Math.round(card0.right)}`], `the page where it was, every frame (${JSON.stringify(frames)})`);
        assert.equal(Math.round((await rect('.library'))!.width), 500, 'the Library the sidebar\'s width');
        assert.deepEqual(await ev(() => T.rtResizing().slice((window as any).__told)), [], 'the host never told: nothing to follow');
        await ev(() => T.rtDispatch('library.close'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(3000) });
        await ev(() => { const r = document.querySelector('.arcadia')!; r.removeAttribute('m-page-state'); r.removeAttribute('m-page-slides'); });
      });

      await t.test('the box button slides the Library in (Arc\'s switch spring), its back arrow out; while an app is hosted it\'s the sidebar\'s width and the page stays', async (st) => {
        await fresh();
        const box = (await rect('.bar .archive'))!;
        // The slide runs on its own clock (from the click, swipe.ts settleLibrary), so each frame's progress is checked
        // against Arc's switch curve at that frame's own time: a slow machine changes only which times get a frame. Each
        // frame is read with its time from before the click till the Library is open, and the press's time is kept.
        const curve = switchEasing();
        const ease = (ms: number) => { // (swipe.ts easeAt: the linear() points evenly spaced in time)
          const at = Math.max(0, Math.min(1, ms / curve.duration)) * (curve.points.length - 1);
          const i = Math.floor(at), f = at - i;
          return i >= curve.points.length - 1 ? curve.points.at(-1)! : curve.points[i] + (curve.points[i + 1] - curve.points[i]) * f;
        };
        const slideIn = async () => {
          await ev(() => { const w = window as any; w.__pressAt = NaN; addEventListener('pointerdown', () => { w.__pressAt = performance.now(); }, { capture: true, once: true }); });
          const tracing = ev(() => new Promise<{ press: number, open: number, frames: [number, string][] }>((done) => {
            const frames: [number, string][] = [];
            const t0 = performance.now();
            const tick = () => {
              const now = performance.now();
              frames.push([now, (document.querySelector('.arcadia') as HTMLElement).style.getPropertyValue('--m-library-progress')]);
              if ((window as any).__rt.runtime.vm.library.open || now - t0 > 5000) done({ press: (window as any).__pressAt, open: now, frames }); else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }));
          await page.mouse.click(box.x, box.y);
          return tracing;
        };
        // Each frame's progress was worked out by the slide's step after the frame before was read and by the time this one
        // was (both are callbacks of the same frames), so the slide's start lies within [before − b, now − a], where a to b
        // ms into the slide is when the curve is at that progress (to its rounding, 0.001); one start, after the press,
        // must fit every frame.
        const fit = (tr: Awaited<ReturnType<typeof slideIn>>) => {
          let lo = tr.press, hi = Infinity;
          const drawn: [number, number][] = [];
          tr.frames.forEach(([now, v], i) => {
            if (v === '' || i === 0) return;
            const p = Number(v);
            let a = Infinity, b = -Infinity;
            for (let ms = 0; ms <= curve.duration; ms += 0.05) if (Math.abs(ease(ms) - p) <= 0.002) { a = Math.min(a, ms); b = Math.max(b, ms); }
            lo = Math.max(lo, tr.frames[i - 1][0] - b);
            hi = Math.min(hi, now - a);
            drawn.push([+(now - tr.press).toFixed(1), p]);
          });
          return { lo, hi, drawn, ps: drawn.map(([, p]) => p) };
        };
        // (A slide with no frame drawn part of the way, all of it between two of a slow machine's frames: the Library
        // closed and opened again, up to five times.)
        let slid = await slideIn(), got = fit(slid);
        for (let attempt = 1; attempt < 5 && !got.ps.some((p) => p > 0 && p < 1); attempt++) {
          await page.locator('.lib-back').first().click();
          await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open && !document.querySelector('.m-swiping'), null, { timeout: scaled(3000) });
          slid = await slideIn();
          got = fit(slid);
        }
        assert.ok(got.ps.every((p, i) => i === 0 || p >= got.ps[i - 1] - 0.01), `slid in, never back (${got.ps.join(' ')})`);
        assert.ok(slid.open - slid.press >= 240, `over Arc's 251 ms (open ${(slid.open - slid.press).toFixed(1)} ms after the press)`);
        // A frame drawn part of the way, and each frame's time against the curve (the frames' own times: a loaded machine's
        // late callbacks blur them).
        await motion(st, 'the Library slid in part of the way, each frame on Arc\'s switch curve at its own time', () => {
          assert.ok(got.ps.some((p) => p > 0 && p < 1), `a frame part of the way (${got.ps.join(' ')})`);
          assert.ok(got.lo <= got.hi + 2, `from one start after the press (between ${(got.lo - slid.press).toFixed(1)} and ${(got.hi - slid.press).toFixed(1)} ms; [ms from the press, progress] ${JSON.stringify(got.drawn)})`);
        });
        assert.equal((await ends()).left, 417);
        await page.locator('.lib-back').first().click();
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(2000) });
        // (The Library's panel goes as the slide ends, and the page's place is reported then.)
        await page.waitForFunction(() => !document.querySelector('.library') && T.rtLayouts().at(-1)?.left === 260, null, { timeout: scaled(2000) }).catch(() => {});
        assert.deepEqual([(await ends()).drawn, (await ends()).left], [false, 260], 'the back arrow: gone, the page back');
        // Hosted (the host marks the root m-sidebar-fixed): the Library the sidebar's width, the page where it is; the
        // rail's icons only.
        await ev(() => document.querySelector('.arcadia')!.setAttribute('m-sidebar-fixed', ''));
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.locator('.bar .archive').first().click();
        assert.equal((await ends()).library, true, 'at once with reduced motion');
        // (The page was already at 260 before the click, so a wait on that alone could pass before the host's layout
        // report, which is sent from a frame: two frames after the Library's drawn, so a wrong place would have landed.)
        await page.waitForFunction(() => T.rtRect('.library')?.width === 260, null, { timeout: scaled(2000) }).catch(() => {});
        await ev(() => T.rtFrames(2));
        assert.deepEqual([(await rect('.library'))!.width, (await ends()).left], [260, 260], 'the sidebar\'s width, the page where it was');
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.lib-label')!).display), 'none', 'icons only');
        await page.locator('.lib-back').first().click();
        await ev(() => document.querySelector('.arcadia')!.removeAttribute('m-sidebar-fixed'));
        // Margin.app's own window (m-page-state; shown: Safari full screen in its page area): the page slides right as
        // Arc's does, its width kept, the rest past the window's edge, so the hosted window is only moved, followed live
        // (the host told once, before the first moved place); never resized at every frame (each width placed Safari
        // again, out of full screen and back: 2026-11-26). The Library Arc's 417 pt, its labels shown.
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await ev(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
        const card0 = (await rect('.card-edge'))!;
        const vw = await ev(() => innerWidth);
        await ev(() => T.rtSentClear());
        await ev(() => { (window as any).__resized0 = T.rtResizing().length; });
        await ev(() => T.rtWheelPhase('began'));
        const cards: { left: number, width: number }[] = [];
        for (let i = 0; i < 6; i++) {
          await ev(() => T.rtTrackpadRun('.space-title .title', Array(4).fill(-20)));
          const c = (await rect('.card-edge'))!;
          cards.push({ left: c.left, width: c.width });
        }
        assert.equal((await ends()).swipe, true, 'the Library coming in');
        assert.ok(cards.some((c) => c.left > card0.left + 1), `the page slides right (${cards.map((c) => c.left).join(' ')})`);
        assert.ok(cards.every((c) => Math.abs(c.width - card0.width) < 0.5), `its width kept (${cards.map((c) => c.width).join(' ')})`);
        const told = await ev(() => T.rtResizing().slice((window as any).__resized0));
        assert.deepEqual(told.map(([on]) => on), [true], 'the host told once, while it moves');
        assert.equal(told[0][1], null, 'before the first moved place was reported');
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(12).fill(-20)));
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(2000) });
        await page.waitForTimeout(50);
        const open = (await rect('.card-edge'))!;
        assert.deepEqual([Math.round(open.left), Math.round(open.width)], [417, Math.round(card0.width)], 'open: beside the Library\'s 417 pt, as wide as before');
        assert.ok(open.right > vw, `past the window's right edge (${open.right} of ${vw})`);
        assert.equal((await rect('.library'))!.width, 417, 'Arc\'s Library');
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.lib-label')!).display) !== 'none', true, 'its labels');
        assert.equal(await ev(() => document.scrollingElement!.scrollLeft), 0, 'nothing scrolled');
        const places = await ev(() => T.rtPlaces());
        assert.ok(places.length > 1 && places.every(([l, r]: number[]) => l + r === places[0][0] + places[0][1] && Number.isInteger(l) && Number.isInteger(r)), `each place as wide, at whole points (${JSON.stringify(places)})`);
        assert.deepEqual(await ev(() => T.rtResizing().slice((window as any).__resized0)), [[true, null], [false, 417]], 'over once open, after its last place (417) was reported');
        // The Library's Spaces (as wide as its cards need): the page slides on to the panel's edge,
        // its width kept (slid there on Arc's switch curve: the next test).
        await page.locator('.lib-section[data-icon="spaces"]').first().click();
        await page.waitForFunction(() => { const r = document.querySelector('.arcadia')!; return r.classList.contains('library-wide') && !r.hasAttribute('m-library-wide-slide'); }, null, { timeout: scaled(2000) });
        await page.waitForTimeout(50);
        const wide = (await rect('.card-edge'))!;
        assert.deepEqual([Math.round(wide.left), Math.round(wide.width)], [await spacesWide(), Math.round(card0.width)], 'Spaces: the page past the panel, as wide as it was');
        await page.locator('.lib-section[data-icon="archive"]').first().click();
        await page.waitForFunction(() => { const r = document.querySelector('.arcadia')!; return !r.classList.contains('library-wide') && !r.hasAttribute('m-library-wide-slide'); }, null, { timeout: scaled(2000) });
        await page.waitForTimeout(50);
        assert.equal(Math.round((await rect('.card-edge'))!.left), 417, 'back beside the Library');
        // Back out (the box's back arrow slides it): the host told before the page's first move away from 417, over at
        // its old place.
        await ev(() => { (window as any).__resized2 = T.rtResizing().length; });
        await page.locator('.lib-back').first().click();
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open, null, { timeout: scaled(2000) });
        await page.waitForTimeout(50);
        assert.deepEqual([Math.round((await rect('.card-edge'))!.left), Math.round((await rect('.card-edge'))!.width)], [Math.round(card0.left), Math.round(card0.width)], 'back: where it was');
        assert.deepEqual(await ev(() => T.rtResizing().slice((window as any).__resized2)), [[true, 417], [false, Math.round(card0.left)]], 'told before its first move back, over at its old place');
        // A tile beside the app (m-sidebar-fixed): the page stays, so the host is never told (nothing to follow or place).
        await ev(() => document.querySelector('.arcadia')!.setAttribute('m-sidebar-fixed', ''));
        await ev(() => { (window as any).__resized1 = T.rtResizing().length; });
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(16).fill(-20)));
        assert.equal((await ends()).swipe, true);
        assert.equal(Math.round((await rect('.card-edge'))!.left), Math.round(card0.left), 'the page where it is');
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForTimeout(700);
        assert.deepEqual(await ev(() => T.rtResizing().slice((window as any).__resized1)), [], 'not told');
        if ((await ends()).library) await page.locator('.lib-back').first().click();
        await ev(() => document.querySelector('.arcadia')!.removeAttribute('m-sidebar-fixed'));
        await ev(() => { const r = document.querySelector('.arcadia')!; r.removeAttribute('m-page-state'); r.removeAttribute('m-page-slides'); });
      });

      await t.test('the Library\'s rail, as Arc\'s: Archived Tabs Margin\'s archive by day (searched, a row restores it); the sections Margin hasn\'t got say so', async () => {
        await fresh();
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const now = Date.now();
        await ev((t0) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, archive: [
          { id: 'a1', title: 'Today\'s page', url: 'https://www.today.example/a', closedAt: t0 - 60_000 },
          { id: 'a2', title: 'An older page', url: 'https://old.example/b', closedAt: t0 - 10 * 86_400_000 },
        ] }; rt.host.setState(rt.mock.state); }, now);
        await ev(() => T.rtDispatch('library.open'));
        const read = () => ev(() => ({
          sections: [...document.querySelectorAll('.lib-section')].map((b) => [b.textContent!.trim(), b.classList.contains('active')]),
          days: [...document.querySelectorAll('.lib-day')].map((d) => d.textContent!.trim()),
          rows: [...document.querySelectorAll('.lib-row')].map((r) => [r.querySelector('.lib-title')!.textContent!.trim(), r.querySelector('.lib-sub')!.textContent!.trim()]),
          placeholder: (document.querySelector('.lib-search input') as HTMLInputElement | null)?.placeholder ?? null,
          filter: !!document.querySelector('.lib-filter'), empty: document.querySelector('.lib-empty-title')?.textContent?.trim() ?? null,
          line: document.querySelector('.lib-empty-text')?.textContent?.trim() ?? null,
        }));
        const a = await read();
        assert.deepEqual(a.sections.map(([l]) => l), ['Link Rules', 'Media', 'Downloads', 'Easels', 'Spaces', 'Boosts', 'Archived Tabs']);
        assert.deepEqual(a.sections.find(([, on]) => on)?.[0], 'Archived Tabs', 'Archived Tabs first');
        assert.deepEqual([a.placeholder, a.filter], ['Search Archive…', true]);
        assert.deepEqual(a.days, ['Today', '1 week ago']);
        assert.deepEqual(a.rows, [['Today\'s page', 'today.example/a'], ['An older page', 'old.example/b']], 'newest first, the address as Arc writes it');
        await page.locator('.lib-filter').click();
        await page.locator('.lib-range').filter({ hasText: '7 days' }).click();
        assert.deepEqual((await read()).days, ['Today']);
        await page.locator('.lib-filter').click();
        await page.locator('.lib-range').filter({ hasText: 'All time' }).click();
        assert.equal((await read()).rows.length, 2);
        // Search.
        await page.fill('.lib-search input', 'older');
        assert.deepEqual((await read()).rows.map(([t]) => t), ['An older page'], 'searched');
        await page.fill('.lib-search input', 'nothing like it');
        assert.deepEqual([(await read()).empty, (await read()).line], [null, 'No results found for \u201cnothing like it\u201d'], 'Arc\'s words');
        await page.keyboard.press('Escape');
        assert.equal((await read()).rows.length, 2, 'Escape clears the search first');
        // A row restores its tab.
        await page.locator('.lib-row').nth(1).click();
        assert.deepEqual((await ev(() => T.rtSent())).filter(([k]) => k === 'restoreArchive').map(([, p]) => p.archiveId), ['a2'], 'restored');
        // Private sections render in the app's own panel alongside the rail.
        await page.locator('.lib-section[data-icon="boosts"]').click();
        const e = await read();
        assert.deepEqual([e.empty, e.placeholder, e.rows.length], [null, 'Search Boosts…', 0]);
        assert.ok(await page.locator('[data-library-content=boosts]').isVisible());
        // Arc's words for each (read from its app), its icons: the one shown whole, white inside.
        await page.locator('.lib-section').nth(1).click();
        await page.locator('[data-activity]').waitFor({ state: 'attached' });
        await page.keyboard.press('Escape');
        await ev(() => T.rtDispatch('library.open'));
        await page.locator('.lib-section[data-icon="boosts"]').click();
        assert.ok(await page.locator('[data-library-content=boosts]').isVisible());
        const fills = await ev(() => [...document.querySelectorAll('.lib-section:not(:has(.lib-symbol))')].map((b) => getComputedStyle(b.querySelector('.li:not([style*="none"]) .s, .li .s')!).fill));
        assert.ok(fills[3] !== fills[0] && fills[3] === 'rgb(255, 255, 255)', `the one shown white inside (${fills.join(' / ')})`);
        // Spaces: Arc's space manager across the window, a card per space as its sidebar has it.
        await page.locator('.lib-section[data-icon="spaces"]').click();
        assert.equal((await read()).placeholder, null, 'Spaces: no search, as Arc\'s');
        await page.waitForTimeout(300);
        const cards = await ev(() => [...document.querySelectorAll('.lib-card')].map((c) => ({ name: c.querySelector('.lc-name')!.textContent!.trim(), rows: c.querySelectorAll('.lc-row').length, width: c.getBoundingClientRect().width })));
        const names = await ev(() => (window as any).__rt.runtime.vm.spaces.map((s: any) => s.name));
        assert.deepEqual(cards.map((c) => c.name), names, 'every space, in order');
        assert.ok(cards.every((c) => c.width === 240 && c.rows > 0), `240 pt cards with their rows (${JSON.stringify(cards)})`);
        assert.equal((await rect('.library'))!.width, await spacesWide(), 'as wide as its cards need');
        assert.equal(Math.round((await rect('.card-edge'))!.left), 417, 'the page where it was, under it');
        // (Its own controls: tests/theme/library-spaces.test.ts.)
        await page.locator('.lib-card').nth(1).locator('.lc-edit').click();
        assert.equal((await ev(() => T.rtVmFull())).editor?.name, names[1], 'its pencil edits that space');
        assert.ok(await page.locator('.lib-card').nth(1).locator('.editor').isVisible(), 'on its card, where it can be seen');
        await page.keyboard.press('Escape');
        await ev(() => T.rtDispatch('library.close'));
      });

      await t.test('past the last space, Arc\'s pull: the rubber band, its "+" white past 24 pt; let go then, Create a Space at once (nothing made yet); short of it, back', async () => {
        await fresh();
        const ids = await ev(() => (window as any).__rt.mock.state.spaces.map((s: any) => s.id) as string[]);
        await ev((id) => T.rtDispatch('space.switch', id), ids.at(-1)!);
        await page.waitForFunction((id) => (window as any).__rt.runtime.vm.space.id === id && !document.querySelector('.margin-sidebar')!.classList.contains('m-swiping'), ids.at(-1)!, { timeout: scaled(2000) });
        await ev(() => T.rtSentClear());
        // Short of it.
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(5).fill(20)));
        const short = await ends();
        const px = await ev(() => parseFloat((document.querySelector('.margin-sidebar') as HTMLElement).style.getPropertyValue('--m-pull')));
        assert.deepEqual([short.pull, short.armed], [true, false], 'pulling, not armed');
        assert.ok(px > 0 && px < 24 && Math.abs(parseFloat(short.offset) + px) < 0.01, `the space drawn past its end (${px} px)`);
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.pull-button')!).display), 'block', 'its "+"');
        const shortLift = await lift();
        assert.ok(shortLift.leaving, `its "+" going (${shortLift.log.join('; ')})`);
        await page.waitForFunction(() => { const sb = document.querySelector('.margin-sidebar')!; return !sb.hasAttribute('m-pull') && !sb.hasAttribute('m-pull-leaving') && !sb.classList.contains('m-swiping'); }, null, { timeout: 2000 * SLOW }).catch(() => {});
        const back = await ends();
        assert.deepEqual([back.newSpace, back.pull, back.leaving], [false, false, false], `back: nothing opened, nothing left (${shortLift.log.join('; ')})`);
        // Past it.
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.space-title .title', Array(26).fill(20)));
        assert.equal((await ends()).armed, true, 'armed');
        // Arming starts the dot's 110 ms transition. The last wheel event can arrive while it is still shrinking.
        await page.waitForFunction(() => document.querySelector('.margin-sidebar[m-pull-armed] .pull-dot')?.getAnimations().length === 0,
          null, { timeout: scaled(2000) });
        assert.equal(await ev(() => getComputedStyle(document.querySelector('.pull-dot')!).transform), 'matrix(0, 0, 0, 0, 0, 0)', 'white: the blue gone');
        const armedLift = await lift();
        await page.waitForFunction(() => !!(window as any).__rt.runtime.vm.newSpace, null, { timeout: 1000 * SLOW });
        const made = await ends();
        assert.deepEqual([made.newSpace, made.space, armedLift.leaving, armedLift.newSpaceThen], [true, ids.at(-1), true, true], `Create a Space, the space it was opened from still in front, the "+" going as it opens (${armedLift.log.join('; ')})`);
        assert.ok(!(await ev(() => T.rtSent())).some(([k]) => k === 'createSpace' || k === 'setSpace'), 'nothing made, nothing switched');
        assert.equal(await ev(() => document.querySelectorAll('.spaces .chip.making.active').length), 1, 'the space being made in front in the switcher');
        assert.equal(await ev(() => document.querySelectorAll('.spaces .chip.active:not(.making)').length), 0);
        await page.waitForFunction(() => !document.querySelector('.margin-sidebar')!.hasAttribute('m-pull'), null, { timeout: 2000 * SLOW }).catch(() => {});
        assert.equal((await ends()).pull, false, 'the "+" gone');
      });

      await t.test('Create a Space, as Arc\'s: its name focused; Create Space makes it (its name, icon, colour); Cancel and Escape make nothing; a swipe back takes it away; `newSpace.theme` (a theme\'s own button) makes it and opens Edit Theme Color', async () => {
        await fresh({ platform: { browser: 'safari', os: 'mac', app: true, features: { profileNames: { names: { safari: { 's-default': 'Personal', 's-work': 'Work' } }, fallback: { safari: 's-default' } } } } });
        await ev(() => T.rtSentClear());
        await ev(() => T.rtDispatch('newSpace.open'));
        await ev(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtFocus()))?.input, 'new-space-name', 'its name focused');
        const color = await ev(() => (window as any).__rt.runtime.vm.newSpace.color as string);
        assert.equal(await ev(() => (document.querySelector('.arcadia') as HTMLElement).style.getPropertyValue('--space-color')), color, 'drawn in the colour it\'ll get');
        assert.equal(await ev(() => document.querySelector('.ns-create')!.classList.contains('ready')), false, 'no name: Create Space can\'t');
        assert.equal(await ev(() => document.querySelector('.ns-chip')?.textContent?.trim()), 'Personal', 'its profile: the space\'s (the browser\'s default)');
        // The profile from its menu.
        await page.locator('.ns-chip').first().click();
        assert.deepEqual((await ev(() => T.rtVmFull())).menu, ['Personal  ✓', 'Work'], 'the one it has marked');
        await page.locator('m-menu').getByText('Work', { exact: true }).click();
        assert.equal(await ev(() => document.querySelector('.ns-chip')?.textContent?.trim()), 'Work', 'Work chosen');
        await page.fill('.ns-emoji', '🚀');
        assert.equal(await ev(() => (window as any).__rt.runtime.vm.newSpace.emoji), '🚀');
        await page.fill('.ns-input', 'Trips');
        assert.equal(await ev(() => document.querySelector('.ns-create')!.classList.contains('ready')), true);
        await page.locator('.ns-create').first().click();
        const sent = (await ev(() => T.rtSent())).filter(([k]) => k === 'createSpace').map(([, p]) => p);
        assert.equal(sent.length, 1, 'made once');
        assert.deepEqual({ ...sent[0], windowId: undefined }, { windowId: undefined, name: 'Trips', emoji: '🚀', color, profile: 's-work' }, 'its name, icon, colour and profile');
        assert.equal((await ends()).newSpace, false, 'closed');
        // Cancel, Escape: nothing.
        await ev(() => T.rtSentClear());
        await ev(() => T.rtDispatch('newSpace.open'));
        await page.locator('.ns-cancel').first().click();
        assert.equal((await ends()).newSpace, false, 'Cancel');
        await ev(() => T.rtDispatch('newSpace.open'));
        await ev(() => T.rtFrames(2));
        await page.keyboard.press('Escape');
        assert.equal((await ends()).newSpace, false, 'Escape');
        assert.ok(!(await ev(() => T.rtSent())).some(([k]) => k === 'createSpace'), 'nothing made');
        // A swipe toward the previous space: the space it was opened from coming back, Create a Space gone.
        await ev(() => T.rtDispatch('newSpace.open'));
        await ev(() => T.rtWheelPhase('began'));
        await ev(() => T.rtTrackpadRun('.new-space', Array(10).fill(-20)));
        const sliding = await ev(() => ({ moved: (document.querySelector('.margin-sidebar') as HTMLElement).style.getPropertyValue('--m-swipe-offset'), ghost: document.querySelectorAll('.m-swipe-ghost').length }));
        assert.ok(parseFloat(sliding.moved) > 50 && sliding.ghost >= 1, `it moves with the fingers, the space beside it (${JSON.stringify(sliding)})`);
        await ev(() => T.rtTrackpadRun('.new-space', Array(14).fill(-20)));
        await ev(() => T.rtWheelPhase('ended'));
        await page.waitForFunction(() => !(window as any).__rt.runtime.vm.newSpace, null, { timeout: scaled(2000) });
        assert.ok(!(await ev(() => T.rtSent())).some(([k]) => k === 'createSpace' || k === 'setSpace'), 'cancelled: nothing made, no switch');
        // Made by a theme's button for it, then Edit Theme Color for it once it's there; no name, nothing.
        await ev(() => T.rtDispatch('newSpace.open'));
        assert.equal(await ev(() => T.rtDispatch('newSpace.theme')), false);
        await page.fill('.ns-input', 'Themed');
        await ev(() => T.rtDispatch('newSpace.theme'));
        assert.equal((await ev(() => T.rtSent())).filter(([k]) => k === 'createSpace').at(-1)?.[1].name, 'Themed');
        await ev(() => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, spaces: [...rt.mock.state.spaces, { id: 'sp-made', name: 'Themed', emoji: '✨', color: '#00b894' }] }; rt.host.setState(rt.mock.state); });
        await page.waitForFunction(() => T.rtPanel().open, null, { timeout: scaled(2000) }).catch(() => {});
        assert.equal((await ev(() => T.rtPanel())).open, true, 'Edit Theme Color opened for it');
        assert.equal((await ev(() => T.rtUi())).menu, null);
        // Arc's "+" New Space opens it too.
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !T.rtPanel().open, null, { timeout: scaled(2000) }).catch(() => {});
        await ev(() => T.rtDispatch('menu.open', 'add'));
        await page.locator('m-menu').getByText('New Space').click();
        assert.equal((await ends()).newSpace, true, '"+" New Space: Create a Space');
        await ev(() => T.rtDispatch('newSpace.cancel'));
      });

      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}

// Arcadia's split row in the sidebar as Arc draws it (Tirth's picture, 2026-11-29), light and dark: not in front,
// nothing behind it (no pill, no edge) and a tab row's size, corner, type and icon place, a short line between its
// panes; in front, the tab's pill.
const nearPx = (a: number, b: number, e = 1) => Math.abs(a - b) <= e;
const isClear = (c: string) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent';
for (const [name, engine] of ENGINES) {
  test(`arcadia: a split row as Arc's, not in front and in front, light and dark, in ${name}`, { skip: absent(engine) }, async () => {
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
      assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: pkg, i: 'arcadia' })).ok, true);
      await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
      const tabs = (await ev(() => T.rtTodayIds(4))) as number[];
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        // Not in front (another tab is): nothing behind it, a tab row's size and type, its line; its first icon in from
        // the row's edge as Arc's (the part's 4 pt and 6 more; a tab's icon 10 pt, the same place).
        await ev(({ t, f }) => T.rtSplit(t, { front: f }), { t: tabs.slice(0, 2), f: tabs[2] });
        await page.mouse.move(1000, 400);
        await frames(page);
        const off = await ev(() => T.rtSplitRow());
        assert.ok(!off.active && off.row && off.tab, `${scheme}: a split row not in front, and a tab row: ${JSON.stringify(off)}`);
        assert.ok(isClear(off.row!.background) && off.row!.shadow === 'none', `${scheme}: nothing behind it: ${off.row!.background} ${off.row!.shadow}`);
        assert.ok(nearPx(off.row!.height, off.tab!.height) && off.row!.radius === off.tab!.radius, `${scheme}: a tab row's height and corner: ${JSON.stringify([off.row, off.tab])}`);
        assert.equal(off.title, off.tab!.fontSize, `${scheme}: a tab row's type`);
        assert.ok(off.iconLeft != null && off.tabIconLeft != null && nearPx(off.iconLeft, off.tabIconLeft), `${scheme}: its first icon where a tab's is: ${off.iconLeft} ${off.tabIconLeft}`);
        assert.ok(off.line && off.line.content !== 'none' && off.line.width === '1px' && off.line.height > 8 && off.line.height < off.row!.height - 8 && !isClear(off.line.background),
          `${scheme}: a short line between its panes: ${JSON.stringify(off.line)}`);
        // In front: the tab's pill.
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        const on = await ev(() => T.rtSplitRow());
        await ev(({ t, f }) => T.rtSplit(t, { front: f }), { t: tabs.slice(2, 4), f: tabs[0] });
        await frames(page);
        const tabOn = (await ev(() => T.rtSplitRow())).activeTab;
        assert.ok(on.active && on.row && tabOn, `${scheme}: in front: ${JSON.stringify([on, tabOn])}`);
        assert.equal(on.row!.background, tabOn!.background, `${scheme}: the pill a tab in front has`);
        // Each pane a box of its own on it, 28 pt, both alike (the pane in front is the ring's to say: Arc's).
        assert.ok(on.parts.length === 2 && on.parts.every((p) => !isClear(p.background) && nearPx(p.height, 28) && p.radius === '8px') && on.parts[0].background === on.parts[1].background, `${scheme}: a box for each pane: ${JSON.stringify(on.parts)}`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
