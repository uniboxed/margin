// The looks on Arcadia's window (ui/themes/packages.ts ARCADIA_LOOKS), each one, in real engines (Playwright's WebKit
// and Chromium, headless, every network request refused): what a look can get wrong that Arcadia can't. It loads with
// nothing taken out and all its fonts; the sidebar's button is in the window's corner, windowed or full screen, on
// either side; every button of its top can be pressed, none of them where a drag moves the window; the page starts
// under its bar, and with the sidebar hidden or Margin's toolbar on it's where a page is without one; the space's name
// clears the address, with favorites and with none; Liquid Glass' capsule is as wide as the buttons on it; all of it from the narrowest sidebar the look allows to the widest; Copy has one sign.
// A look is held to the rest of what Arcadia is by the theme tests that take each theme in turn, when it's named
// (tests/theme/package.ts themesInScope: MARGIN_TEST_THEMES=looks, or one's id). `npm run test:theme`. One look alone, while
// working on it: MARGIN_TEST_LOOK=<id>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { ARCADIA_LOOKS, OWN_TOOLBAR } from '../../app/shared/ui/themes/packages.ts';
import { eventually } from '../support/wait.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const W = 1280, H = 800;
const ONE = process.env.MARGIN_TEST_LOOK;
if (ONE && !Object.hasOwn(ARCADIA_LOOKS, ONE)) throw new Error(`MARGIN_TEST_LOOK: ${ONE} isn't a look (${Object.keys(ARCADIA_LOOKS).join(', ')})`);
const LOOKS = ONE ? Object.entries(ARCADIA_LOOKS).filter(([id]) => id === ONE) : process.env.MARGIN_TEST_THEMES ? themesInScope(Object.entries(ARCADIA_LOOKS)) : Object.entries(ARCADIA_LOOKS);

for (const [name, engine] of ENGINES) {
  test(`the looks on Arcadia's window in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    t.after(() => browser.close());
    for (const [id, look] of LOOKS) await t.test(id, async () => {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const pkg = themeForPage(themeDir(id));
      const width = JSON.parse(pkg.manifest).settings.sidebarWidth as { min: number, max: number, default: number };
      const loaded = await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [pkg, id] as const);
      assert.deepEqual([loaded.ok, loaded.fontErrors], [true, []], 'loaded, nothing taken out, every font');

      const read = () => page.evaluate(async () => {
        await T.rtFrames(2);
        const box = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; };
        const side = document.querySelector('.margin-sidebar')!, top = side.querySelector('.top')!; // (Macintosh has two: the page is a window by itself, with a title bar)
        const drags = T.rtDrags().map(([x, y, w, h]) => ({ left: x, top: y, right: x + w, bottom: y + h }));
        const over = (a: { left: number, top: number, right: number, bottom: number }) => drags.some((d) => Math.min(a.right, d.right) - Math.max(a.left, d.left) > 1 && Math.min(a.bottom, d.bottom) - Math.max(a.top, d.top) > 1);
        // (Each once: with a bar across the top the address is one of its buttons. Macintosh and NeXTSTEP have two bars: the page is a window by itself.)
        const pressed = [...new Set([...side.querySelectorAll('.top button, .lid :is(.nav, .window-button)'), ...side.querySelectorAll('.address, .space-title')])].flatMap((el) => {
          const b = box(el);
          // (The space's line: what's in it. Ubuntu's leaves room at its end for the window's own buttons, over it with the sidebar on the right.)
          if (b && el.matches('.space-title')) { const c = getComputedStyle(el); b.left += parseFloat(c.paddingLeft); b.right -= parseFloat(c.paddingRight); }
          return b ? [{ what: el.getAttribute('aria-label') ?? el.className, b, dragged: over(b), hit: el.contains(document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)) }] : [];
        });
        // (Liquid Glass' capsule, behind back, forward and reload.)
        // (Reload may stand in the address, as Files has it; MS-DOS has the three in the page's frame.)
        const three = [...side.querySelectorAll('.top .nav, .address-bar .nav, .lid .nav')].map(box).filter((b) => b);
        return { pressed, three, lid: box(side.querySelector('.lid')), capsule: box(top.querySelector('.look-group')), toggle: box(side.querySelector('.keep-open')), address: box(side.querySelector('.address')), title: box(side.querySelector('.space-title')), side: box(side), page: T.rtLayouts().at(-1)! };
      });
      const apart = (a: { left: number, top: number, right: number, bottom: number }, b: typeof a) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;

      for (const side of ['left', 'right'] as const) for (const mode of ['fullscreen', 'windowed'] as const) for (const [size, wide] of [['usual', width.default], ['narrowest', width.min], ['widest', width.max]] as const) {
        const at = `${side}, ${mode}, the ${size} sidebar`;
        await page.evaluate(([side, mode, wide]) => T.mountRuntime({ container: 'document', width: 1280, height: 800, mode, appWindow: true, settings: { sidebarSide: side, sidebarPinnedOpen: true, sharedSidebarWidth: wide } } as any), [side, mode, wide] as const);
        const now = await read();
        assert.ok(Math.abs(now.side!.right - now.side!.left - wide) <= 1, `${at}: as wide as asked`);
        assert.equal(now.pressed.filter((p) => ['Close Window', 'Minimize'].includes(p.what) || /(Full Screen|Full Page)$/.test(p.what)).length, 3, `${at}: the window's three buttons`);
        assert.equal(now.three.length, 3, `${at}: back, forward and reload all there`);
        if (id === 'liquid-glass') assert.ok(now.capsule, `${at}: a capsule`);
        if (now.capsule) assert.ok(Math.abs(now.capsule.left - Math.min(...now.three.map((b) => b!.left))) < 1 && Math.abs(now.capsule.right - Math.max(...now.three.map((b) => b!.right))) < 1, `${at}: the capsule as wide as its buttons: ${JSON.stringify([now.capsule, now.three])}`);
        for (const p of now.pressed) {
          assert.equal(p.dragged, false, `${at}: ${p.what} where a drag moves the window`);
          assert.equal(p.hit, true, `${at}: ${p.what} can be pressed ${JSON.stringify(p.b)}`);
        }
        for (const [i, a] of now.pressed.entries()) for (const b of now.pressed.slice(i + 1)) assert.ok(apart(a.b, b.b), `${at}: ${a.what} and ${b.what} apart ${JSON.stringify([a.b, b.b])}`);
        // (Beside the window's buttons, or under them where the look has a title bar. The corner is the title bar's own, which
        // starts beside the sidebar where the page is a window by itself; with a strip on the page's box, at its end by the sidebar.)
        const bar = await page.evaluate(() => { const r = document.querySelector('.look-strip .strip')?.getBoundingClientRect(); return r?.width && r.height ? [Math.max(0, r.left), Math.min(innerWidth, r.right)] : [0, innerWidth]; });
        const corner = (side === 'left' ? now.toggle!.left - bar[0] : bar[1] - now.toggle!.right) - (look.lid ? wide : 0);
        const lead = await page.evaluate((side) => {
          const [c, t] = ['.window-controls', '.keep-open'].map((q) => document.querySelector(`.margin-sidebar ${q}`)?.getBoundingClientRect());
          return !c?.width || c.bottom <= t!.top || c.top >= t!.bottom ? 0 : side === 'left' ? (c.left < t!.left ? c.right : 0) : c.right > t!.right ? innerWidth - c.left : 0;
        }, side);
        // (MS-DOS has it in its panel's own frame, at the end of the line its name is in.)
        if (id === 'dos') assert.ok(now.toggle!.left > now.side!.left + wide / 2 && now.toggle!.right <= now.side!.right && now.toggle!.top < 48, `${at}: the sidebar's button in its own frame ${JSON.stringify([now.toggle, now.side])}`);
        // (NeXTSTEP's sidebar is a window by itself: it's in that one's title bar.)
        else if (id === 'nextstep') assert.ok(now.title && now.toggle!.left >= now.title.left && now.toggle!.right <= now.title.right && now.toggle!.top >= now.title.top && now.toggle!.bottom <= now.title.bottom, `${at}: the sidebar's button in its own title ${JSON.stringify([now.toggle, now.title])}`);
        // (Linear's is in the window's corner, over its list: the header on the page's box says where you are, and nothing else.)
        else if (id === 'linear') assert.ok(corner + wide >= lead && corner + wide <= lead + 20 && now.toggle!.top < 48, `${at}: the sidebar's button in the window's corner, over its list ${JSON.stringify([now.toggle, lead])}`);
        // (Duolingo's page has a head of its own, and the sidebar's button stays with the window's three, at the sidebar's far end.)
        else if (id === 'duolingo') assert.ok(now.toggle!.left >= now.side!.left && now.toggle!.right <= now.side!.right && now.toggle!.top < 48 && now.toggle!.left > now.side!.left + wide / 2, `${at}: the sidebar's button at the end of its own top row ${JSON.stringify([now.toggle, now.side])}`);
        else if (look.lid) assert.ok(now.lid && now.toggle!.left >= now.lid.left - 1 && now.toggle!.right <= now.lid.right + 1 && now.toggle!.bottom <= now.lid.bottom + 1, `${at}: the sidebar's button in the header on the page's box ${JSON.stringify([now.toggle, now.lid])}`);
        else assert.ok(corner >= lead && corner <= lead + 20 && now.toggle!.top < 48, `${at}: the sidebar's button in the window's corner ${JSON.stringify([now.toggle, lead])}`);
        assert.ok(side === 'left' ? now.page.left >= wide - 1 : now.page.right >= wide - 1, `${at}: the page beside the sidebar`);
        if (look.bar) assert.ok(now.address!.bottom <= now.page.top + 1 && now.address!.right - now.address!.left > 300, `${at}: the address in the bar over the page ${JSON.stringify([now.address, now.page.top])}`);
      }

      // The bar gone: the sidebar hidden (the page to the window's edges), then Margin's toolbar over the page.
      if (look.bar || look.strip || look.foot) {
        await page.evaluate(() => { T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'fullscreen', settings: { sidebarPinnedOpen: false } } as any); T.rtSetUi({ sidebarDocked: false, sidebar: 'hidden' } as any); });
        await read();
        const hidden = await page.evaluate(() => { const r = document.querySelector('m-page')!.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
        // (MS-DOS's page keeps its frame, a column wide and a row high, with its title in it; Omarchy's its tile's gap and line; One UI's its window's, over the taskbar.)
        const [beside, over, under] = id === 'dos' ? [9, 20, 15] : id === 'omarchy' ? [12, 12, 12] : [8, 8, 8];
        assert.ok(hidden[0] <= beside && hidden[1] <= over && hidden[2] >= W - 2 * beside && hidden[3] >= H - over - under, `hidden: no bar, the page all of the window (${hidden})`);
        await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' } as any));
        // (It slides out: looked at again until it's there, as its address is measured a moment after it.)
        await eventually(async () => {
          const peek = await read();
          assert.ok(peek.address && peek.address.left >= peek.side!.left - 1 && peek.address.right <= peek.side!.right + 1, `out over the page: the address in the sidebar ${JSON.stringify([peek.address, peek.side])}`);
        });
        const toolbar = (shown: boolean) => page.evaluate(([id, shown]) => { T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'fullscreen', hosted: true, platform: { browser: 'safari', os: 'mac', app: true }, settings: { sidebarPinnedOpen: true, themes: { [id as string]: { marginToolbar: shown ? 'shown' : 'hidden' } } } } as any); }, [id, shown] as const);
        const margins = () => page.evaluate(() => document.querySelector('m-page-toolbar')?.getBoundingClientRect().bottom ?? null);
        await toolbar(true);
        const barred = await read(), bar = await margins();
        if (OWN_TOOLBAR.includes(id)) {
          // Its own bar is the toolbar: Margin adds none. Hidden, the bar goes: its address is in the sidebar, the page all of the room.
          assert.ok(bar === null && barred.page.top >= 28 && barred.address!.bottom <= barred.page.top + 1, `shown: the theme's own bar over the page, no other (${JSON.stringify([bar, barred.page, barred.address])})`);
          await toolbar(false);
          const now = await read();
          assert.ok(await margins() === null && now.address && now.address.left >= now.side!.left - 1 && now.address.right <= now.side!.right + 1, `hidden: the address in the sidebar ${JSON.stringify([now.address, now.side])}`);
          assert.ok(now.page.top <= (id === 'one-ui' ? 12 : over), `hidden: the page up to the window's top (${now.page.top})`);
        } else {
          const strip = await page.evaluate(() => ['.look-strip .strip', '.look-lid .lid'].reduce((all, q) => all + (document.querySelector(q)?.getBoundingClientRect().height ?? 0), 0));
          // (Omarchy's bar is a tile: 58 and the gap under it.)
          assert.ok(Math.abs(barred.page.top - bar!) <= 1 && bar! <= 60 + strip + (id === 'omarchy' ? 12 : 0), `the toolbar on: the page right under it (${barred.page.top}, ${bar})`);
        }
      }
      // Copy, in the address and in Margin's toolbar: the link alone (or its word, in MS-DOS), its checkmark not drawn over it before it's copied.
      // (The address's found by its name: a drawn button keeps no m-action.)
      // (Margin's bar is there in every theme with the sidebar hidden.)
      for (const [where, pageToolbar] of [['.address-tool[aria-label="Copy URL"]', false], ['m-page-toolbar [data-tool=copy]', true]] as const) {
        await page.evaluate((pageToolbar) => { T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'fullscreen', hosted: true, platform: { browser: 'safari', os: 'mac', app: true }, settings: { sidebarPinnedOpen: !pageToolbar, pageToolbar } } as any); if (pageToolbar) { Object.assign((window as any).__rt.host, { sidebarDocked: false }); T.rtSettings({ sidebarPinnedOpen: false }); } }, pageToolbar);
        await read();
        const drawn = await page.locator(where).first().evaluate((el) => [...el.querySelectorAll('svg, svg > g[class^=mark], :scope > b')].filter((mark) => !mark.querySelector('g[class^=mark]') && getComputedStyle(mark).display !== 'none' && Number(getComputedStyle(mark).opacity) > 0).length);
        assert.equal(drawn, 1, `${where}: one sign (${drawn})`);
      }
      assert.deepEqual(errors, []);
      await page.close();
    });
  });
}
