// A split's panes each with their own toolbar (behaviors/toolbar.ts; Tirth, 2026-12-19: "if the toolbar is on, every
// split window should have its own toolbar on top; if the toolbar is off, whichever is in focus should be shown" in the
// sidebar), in
// Arcadia (the compact bar) and Material (the full one), in real engines (Playwright's WebKit and Chromium):
// - the toolbar on: one bar over each pane's column, from the page area's top down past Margin's strip over Safari's
//   toolbar (Margin.app's covered route), the focused pane's the live one, the others' (`m-face`) their own pages';
//   a press on one focuses its pane, then does what was pressed;
// - the toolbar off (Tirth: "we are showing it on the sidebar"): no bar over the panes, the sidebar's address and site
//   controls the focused pane's, following the focus;
// - stacked: the lower pane's over the band above it (the band's title and grip gone, the pointer through to the
//   divider but on a button).
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { until } from '../support/wait.ts';
import { frames } from '../support/frames.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 1.5) => Math.abs(a - b) <= e;

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: each pane of a split has its own toolbar, the sidebar the focused one's with the toolbar off, in ${name}`, { skip: absent(engine) }, async () => {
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
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true,
          platform: { os: 'mac', browser: 'safari', app: true }, settings: { pageToolbar: true } }));
        const tabs = (await ev(() => T.rtTodayIds(2))) as number[];
        assert.ok(await ev((t) => T.rtSplit(t), tabs), 'a split of two');
        await frames(page);
        const read = () => ev(() => T.rtPaneToolbars());

        // Each pane and its bar one card: its theme's edge, ring and shadow drawn round both (`m-pane-card`), none on the
        // pane's own box (no shadow over the bar, none missing beside it), the pane drawn above its bar (its ring and
        // corners over the bar too, a stacked pane's as a top one's).
        const cards = () => ev(() => T.rtPaneCards());
        const checkCards = async (what: string) => {
          const list = await cards();
          assert.equal(list.length, 2, `${what}: both panes with a bar: ${JSON.stringify(list)}`);
          for (const c of list) {
            assert.ok(c.card && c.bar != null && near(c.card.top, c.bar), `${what}: its card from its bar's top to its page's bottom: ${JSON.stringify(c)}`);
            assert.equal(c.own, 'none', `${what}: nothing drawn on the pane's own box`);
            assert.equal(c.card!.radius, c.radius, `${what}: the card's corners the pane's`);
            assert.ok(c.above, `${what}: the pane drawn above its bar`);
          }
          const mine = list.find((c) => c.focused);
          // (MS-DOS has neither: a frame of lines round each pane, double round the focused one.)
          const double = String(id) === 'dos' && (await ev(() => T.rtPanes())).panes.every((p) => p.lines === (p.focused ? 8 : 4));
          // (IBM Carbon's: a line of the accent along its top, over the page. Vercel's: one of ink, its panes cells of one grid too.)
          assert.ok(mine && (double || ['carbon', 'vercel'].includes(String(id)) || mine.card!.shadow !== 'none'), `${what}: the focused pane's card has its theme's ring or shadow: ${JSON.stringify(mine)}`);
        };

        // The gap between the panes goes on up between their bars, in its own ground (it was open there: a pale strip).
        const gap = await ev(() => {
          const d = document.querySelector('m-page m-divider[m-axis="row"]') ?? [...document.querySelectorAll('*')].map((e) => e.shadowRoot?.querySelector('m-page m-divider[m-axis="row"]')).find(Boolean)!;
          const up = getComputedStyle(d, '::before'), bar = d.closest('m-page')!.querySelector('m-page-toolbar')!.getBoundingClientRect();
          return { ground: getComputedStyle(d).backgroundColor, up: up.backgroundColor, top: d.getBoundingClientRect().top + parseFloat(up.top), bar: bar.top, width: parseFloat(up.width), of: d.getBoundingClientRect().width };
        });
        // (Liquid Glass's is Margin's to draw, its silk seen through the gap: clear there all the way up.)
        const drawn = await ev(() => T.rtBackground().shown);
        assert.equal(drawn, String(id) === 'liquid-glass');
        assert.ok(gap.up === gap.ground && (gap.ground === 'rgba(0, 0, 0, 0)') === drawn && near(gap.top, gap.bar) && near(gap.width, gap.of, 0.5), `the gap painted up to the bars' top: ${JSON.stringify(gap)}`);

        // During a drag the bar and its shadow move with the real opening.
        const initial = await read();
        const grip = (await ev(() => T.rtPanes())).dividers[0];
        await ev(panes => T.rtGroundHoles(panes.map(({ left, top, width, height }) =>
          ({ left, top, width, height, radii: [0, 0, 0, 0] }))), initial.panes);
        await page.mouse.move(grip.x, grip.y);
        await page.mouse.down();
        await page.mouse.move(grip.x + 50, grip.y);
        await frames(page);
        const moving = await read();
        assert.ok(moving.panes[0].width > initial.panes[0].width + 40);
        // (The larger pane's bar as wide as its window still is, the smaller one's as its pane is now: its window's covered.)
        for (const [i, bar] of moving.bars.entries()) {
          const was = initial.bars[i], pane = moving.panes[initial.panes.findIndex((p) => near(p.left, was.left))];
          assert.ok(near(bar.left, Math.max(was.left, pane.left)) && near(bar.right, Math.min(was.right, pane.right)),
            'each bar over what is shown of its window, never past its pane ' + JSON.stringify({ bar, was, pane }));
        }
        await page.mouse.move(grip.x, grip.y);
        await frames(page);
        await page.mouse.up();
        await ev(() => T.rtGroundHoles(null));
        await frames(page);

        // The toolbar on, no strip: a bar over each pane's column, from the page area's top to the pane's.
        let s = await read();
        assert.equal(s.panes.length, 2);
        assert.equal(s.bars.length, 2, `a bar for each pane: ${JSON.stringify(s.bars)}`);
        const focused = s.panes.find((p) => p.focused)!, other = s.panes.find((p) => !p.focused)!;
        const live = s.bars.find((b) => !b.face)!, face = s.bars.find((b) => b.face)!;
        assert.ok(live && face);
        for (const [bar, pane] of [[live, focused], [face, other]] as const) {
          assert.equal(bar.room, 'top');
          assert.ok(near(bar.left, pane.left) && near(bar.width, pane.width), `over its pane's column: ${JSON.stringify({ bar, pane })}`);
          assert.ok(near(bar.top, s.page!.top) && near(bar.bottom, pane.top), `from the page area's top to its pane's: ${JSON.stringify({ bar, pane, page: s.page })}`);
          assert.ok(pane.tools);
        }
        assert.ok(live.tools.includes('controls'), 'the live bar has the site controls');
        for (const tool of ['back', 'forward', 'reload']) assert.ok(face.tools.includes(tool), `the other pane's bar has ${tool}`);
        assert.ok(face.address, 'its page named');
        assert.ok(face.right <= live.left + 0.5 || face.left >= live.right - 0.5, 'side by side, not over each other');
        await checkCards('side by side');

        // Margin's strip along the top panes (12 pt, Arcadia's): each bar down past it, the strip's own cover under it.
        const strip = (h: number) => ev((m) => T.rtHostChrome(m), Object.fromEntries(s.panes.map((p) => [p.id!, { bar: h }])));
        await strip(12);
        await frames(page);
        s = await read();
        for (const bar of s.bars) {
          const pane = s.panes.find((p) => near(p.left, bar.left))!;
          assert.ok(near(bar.bottom, pane.top + 12), `down past the strip: ${JSON.stringify({ bar, pane })}`);
          assert.equal(pane.strip, 'hidden', 'the strip\'s own cover under the bar');
        }

        // A press on the other pane's reload: its pane focused, then reloaded once it's the focused one.
        const before = (await ev(() => T.rtPerformed())).length;
        await page.locator('m-page > m-page-toolbar[m-face] [data-tool=reload]').click();
        const asked = (await ev(() => T.rtSent())).filter(([type]) => type === 'activateTab').map(([, p]) => String(p.tabId));
        assert.deepEqual(asked.slice(-1), [other.id], 'the pane focused first');
        await ev((t) => T.rtApply('activate', Number(t)), other.id);
        await frames(page);
        await until(async () => (await ev(() => T.rtPerformed())).slice(before).includes('nav.reload'), { what: 'the focused pane reload' });
        assert.deepEqual((await ev(() => T.rtPerformed())).slice(before).filter((n) => n.startsWith('nav.')), ['nav.reload'], 'then reloaded');
        s = await read();
        const now = s.bars.find((b) => !b.face)!;
        assert.ok(near(now.left, other.left), 'the live bar moved to the pane focused');

        // The toolbar off: no bar over the panes, whatever the strip; the sidebar's address and site controls are the
        // focused pane's, and follow the focus to the other pane.
        await ev(() => T.rtSettings({ pageToolbar: false }));
        await frames(page);
        const flat = (await read()).panes[0].top;
        for (const h of [12, 44]) {
          await strip(h);
          await frames(page);
          s = await read();
          assert.equal(s.bars.length, 0, `no bar over the panes (a ${h} pt strip): ${JSON.stringify(s.bars)}`);
          assert.equal(s.pageToolbar, null, 'no room kept above the page area');
          assert.ok(s.panes.every((p) => !p.tools && p.strip === 'visible'), 'each pane keeps its strip');
          assert.ok(near(s.panes[0].top, flat), 'the panes where they were');
        }
        const sidebarOf = async (pane: string) => {
          s = await read();
          const mine = s.panes.find((p) => p.focused)!;
          assert.equal(mine.id, pane);
          assert.equal(s.front, pane, 'its tab the one in front');
          assert.ok(s.sidebar.siteTools, 'the sidebar has the site controls');
          assert.ok(mine.host && s.sidebar.address?.includes(mine.host.replace(/^www\./, '')), `the sidebar's address is the focused pane's: ${JSON.stringify({ sidebar: s.sidebar, mine })}`);
          return s.sidebar.address;
        };
        const first = await sidebarOf(other.id!);
        await ev((t) => T.rtApply('activate', Number(t)), focused.id);
        await frames(page);
        const second = await sidebarOf(focused.id!);
        assert.notEqual(first, second, 'the address follows the focus');

        // Stacked, the toolbar on: the lower pane's bar over the band above it.
        await ev(() => T.rtSettings({ pageToolbar: true }));
        await strip(0);
        await ev((t) => T.rtSplit(t, { axis: 'vertical' }), tabs);
        await frames(page);
        s = await read();
        assert.equal(s.bands.length, 1, 'a band above the lower pane');
        const lower = s.panes.reduce((a, b) => (b.top > a.top ? b : a));
        const overBand = s.bars.find((b) => b.room === 'band');
        assert.ok(overBand, `a bar over the band: ${JSON.stringify(s.bars)}`);
        assert.ok(near(overBand.bottom, lower.top) && overBand.height >= 28 && overBand.top >= s.bands[0].top - 0.5, `over the band: ${JSON.stringify({ overBand, band: s.bands[0], lower })}`);
        assert.equal(overBand.pointer, 'none', 'the pointer through to the divider but on a button');
        // (Above the band's own ground whichever is drawn first: the split draws its dividers again after the bar at
        // times, the real Mac 2026-12-19.)
        assert.equal(overBand.z, '1', 'above the band');
        assert.ok(s.bands[0].under);
        assert.equal(s.bars.filter((b) => b.room === 'top').length, 1, 'and the top pane\'s');

        await checkCards('stacked');

        // Safari's windows with no toolbar (Margin.app's `hostBare`): the band stays for the lower pane's bar, as tall
        // as the top pane's bar and a gap, and the bar over it as tall as the top one; the toolbar off, the gap alone.
        await ev(() => T.rtSafariBare(true));
        await frames(page);
        s = await read();
        const topBar = s.bars.find((b) => b.room === 'top')!, bareBand = s.bars.find((b) => b.room === 'band');
        assert.equal(s.bands.length, 1, `a band above the lower pane still: ${JSON.stringify(s.bands)}`);
        assert.ok(topBar && bareBand, `a bar for each pane: ${JSON.stringify(s.bars)}`);
        const lowerBare = s.panes.reduce((a, b) => (b.top > a.top ? b : a));
        assert.ok(near(bareBand.height, topBar.height) && near(bareBand.bottom, lowerBare.top), `the lower pane's bar as tall as the top one's, down to its pane: ${JSON.stringify({ topBar, bareBand, lowerBare })}`);
        const over = s.bands[0].height - bareBand.height;
        // (MS-DOS's gap is one frame's last line and the next one's first, with its name in it: 15 and 20.)
        assert.ok(over > 0.5 && over <= (String(id) === 'dos' ? 35 : 24), `the band the bar's and a gap, not Safari's toolbar's: ${JSON.stringify({ band: s.bands[0], bareBand })}`);
        assert.ok(s.bands[0].under, 'the band under the bar');
        await checkCards('stacked, bare');

        // A developer site in front: no bar of its own in a split (40 tall, in Arcadia; its page shorter for it, so every window moved
        // as the keys went from pane to pane): the same bars, its tools in site controls.
        const was = s, dev = await ev(() => T.rtFrontHost());
        assert.ok(dev, 'the tab in front has a host');
        await ev((h) => T.rtSettings({ developerSites: [h] }), dev);
        await frames(page);
        s = await read();
        const boxes = (l: typeof s.bars) => l.map((b) => [b.top, b.left, b.width, b.height, ...b.tools].join(' ')).sort();
        assert.deepEqual(boxes(s.bars), boxes(was.bars), 'the bars as they were');
        assert.equal(s.pageToolbar, was.pageToolbar);
        await page.locator('m-page > m-page-toolbar:not([m-face]) [data-tool=controls]').click();
        assert.equal(await page.locator('m-site-panel [data-tool=inspector]').count(), 1, 'the inspector in site controls');
        await page.keyboard.press('Escape');
        await ev(() => T.rtSettings({ pageToolbar: false }));
        await frames(page);
        assert.equal((await read()).bars.length, 0, 'the toolbar off: no bar over the split for it');
        await ev(() => T.rtSettings({ pageToolbar: true }));
        await ev(() => T.rtSettings({ developerSites: [] }));
        await frames(page);

        // A value the cards hang on changed with no render (a space's slide, the system's appearance): the cards
        // restyled at once, and back.
        const red = 'rgb(255, 0, 0)';
        const shadowVar = arcadiaBuilt(id) ? '--pane-shadow' : '--accent';
        await ev(({ n, v }) => T.rtRootStyle(n, v), { n: shadowVar, v: arcadiaBuilt(id) ? `0 0 0 3px ${red}` : red });
        await frames(page);
        let restyled = await cards();
        assert.ok(restyled.some((c) => c.card?.shadow.includes(red)), `the cards restyled with no render: ${JSON.stringify(restyled)}`);
        await ev(({ n }) => T.rtRootStyle(n, null), { n: shadowVar });
        await frames(page);
        restyled = await cards();
        assert.ok(restyled.every((c) => !c.card?.shadow.includes(red)), `and back: ${JSON.stringify(restyled)}`);
        await checkCards('stacked, bare, restyled and back');
        await ev(() => T.rtSettings({ pageToolbar: false }));
        await frames(page);
        s = await read();
        assert.equal(s.bands.length, 0, `the toolbar off: no band, the gap alone: ${JSON.stringify(s.bands)}`);
        assert.equal(s.bars.length, 0, 'and no bar');
        assert.deepEqual(await ev(() => T.rtPaneCardCount()), { cards: 0, off: 0 }, 'the toolbar off: no card, each pane\'s own edge and shadow back');
        await ev(() => T.rtSettings({ pageToolbar: true }));
        await ev(() => T.rtSafariBare(false));
        await frames(page);

        // Not hosted: no pane bars, the page's one bar.
        await ev(() => T.rtPageState('empty'));
        await frames(page);
        s = await read();
        assert.ok(s.bars.every((b) => !b.face && b.room == null), `the page's own bar only: ${JSON.stringify(s.bars)}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  }
}
