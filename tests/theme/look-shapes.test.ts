// The other shapes of window a look can take (scripts/look-parts.ts LOOK_SHAPES, looks/shapes/): a bar across the bottom, one
// across the top with the window's buttons at either end, a row of menus, the sidebar's parts in another order, a rail of
// favorites. Each as it's handed out (node scripts/look-part.ts --shape), on a look with nothing else of its own, in real
// engines (Playwright's WebKit and Chromium, headless, every network request refused): with the sidebar on either side, at
// its narrowest and widest, in a window and full screen; hidden and out over the page; with Margin's toolbar over the page;
// while a space slides in, with the Library open, while a space is made. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, shapesForPage } from './package.ts';
import { LOOK_SHAPES } from '../../scripts/look-parts.ts';
import { sampleState } from '../../app/shared/ui/theme-store/sample.ts';
import type { Look } from '../../app/shared/ui/themes/packages.ts';
import { eventually } from '../support/wait.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const W = 1280, H = 800, HOME = sampleState('material');
// Each alone, and the bar at the bottom with each kind at the top.
const SHAPES: [string[], Look?][] = [...Object.keys(LOOK_SHAPES).map((s): [string[]] => [[s]]), [['title-bar', 'taskbar']], [['taskbar'], { bar: true }]];

type Box = { left: number, top: number, right: number, bottom: number };
const within = (a: Box, b: Box, by = 1) => a.left >= b.left - by && a.right <= b.right + by && a.top >= b.top - by && a.bottom <= b.bottom + by;
// (The spaces' slots reach 2 px into each other: Arcadia's.)
const apart = (a: Box, b: Box) => a.right <= b.left + 2 || b.right <= a.left + 2 || a.bottom <= b.top + 2 || b.bottom <= a.top + 2;

// The window as it's drawn: its bars, the page, and everything there is to press, with whether a press gets there.
const read = (page: Page) => page.evaluate(async () => {
  await T.rtFrames(2);
  const side = document.querySelector('.margin-sidebar')!;
  const box = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; };
  const drags = T.rtDrags().map(([x, y, w, h]) => ({ left: x, top: y, right: x + w, bottom: y + h }));
  const seen = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // (A row's end wrapped out of sight in a narrow sidebar, a list scrolled on: nothing to press there.)
  const cut = (el: Element, x: number, y: number) => {
    for (let p = el.parentElement; p && p !== side; p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (getComputedStyle(p).overflow !== 'visible' && r.width && (x < r.left || x > r.right || y < r.top || y > r.bottom)) return true;
    }
    return false;
  };
  const press = [...side.querySelectorAll('button:enabled, .favorite-tile, .tab, .pin, .space-title')].filter(seen).flatMap((el) => {
    const b = box(el);
    if (!b) return [];
    const x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
    if (cut(el, x, y)) return [];
    const at = document.elementFromPoint(x, y);
    return [{ what: el.getAttribute('aria-label') ?? (el.textContent!.trim() || el.className), b, inside: el.parentElement!.closest('button, .tab, .pin, .space-title') !== null || (!!el.closest('.address-bar') && !el.matches('.address')),
      hit: el.contains(at), at: at ? `${at.localName}.${at.className}` : null, dragged: drags.some((d) => x > d.left && x < d.right && y > d.top && y < d.bottom) }];
  });
  // (The page itself, under Margin's toolbar in its card.)
  const m = document.querySelector('m-page')!, r = m.getBoundingClientRect(), under = parseFloat(getComputedStyle(m).paddingTop), told = T.rtLayouts().at(-1)!;
  return { press, side: box(side)!, top: box(side.querySelector('.top')), strip: box(side.querySelector('.strip')), foot: box(side.querySelector('.bar'))!, controls: box(side.querySelector('.window-controls')), toggle: box(side.querySelector('.keep-open')),
    address: box(side.querySelector('.address')), title: box(side.querySelector('.space-title')), favorites: box(side.querySelector('.favorites')), rail: box(side.querySelector('.rail')), list: box(side.querySelector('.space-pane:not(.m-swipe-ghost)')),
    words: [...side.querySelectorAll('.docked-only')].filter(seen).length, library: box(document.querySelector('.library')),
    page: { left: r.left, top: r.top + under, right: r.right, bottom: r.bottom }, told: { left: told.left, top: told.top, right: innerWidth - told.right, bottom: innerHeight - told.bottom }, drags };
});
type Seen = Awaited<ReturnType<typeof read>>;

for (const [name, engine] of ENGINES) {
  test(`other shapes of window in ${name}`, { skip: absent(engine), concurrency: 4 }, async (t) => {
    const browser = await engine.launch({ headless: true });
    t.after(() => browser.close());
    await Promise.all(SHAPES.map(([shapes, more]) => t.test([...shapes, ...Object.keys(more ?? {})].join(' + '), async () => {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const pkg = shapesForPage(shapes, more);
      const width = JSON.parse(pkg.manifest).settings.sidebarWidth as { min: number, max: number, default: number };
      const loaded = await page.evaluate((p) => T.loadBuiltin(p, 'material'), pkg);
      assert.equal(loaded.ok, true, 'loaded, nothing taken out');
      const look = Object.assign({}, ...shapes.map((s) => LOOK_SHAPES[s].look), more) as Look;
      const strip = !!look.strip, foot = !!look.foot, top = strip || !!look.bar;
      const mount = (opts: Record<string, unknown>, settings: Record<string, unknown> = {}) => page.evaluate(([o, state, s]) => T.mountRuntime({
        container: 'document', width: innerWidth, height: innerHeight, platform: { browser: 'safari', os: 'mac', app: true }, hosted: true, ...o,
        prepare: (mock: { state: any }) => { mock.state = { ...state, settings: { ...state.settings, sidebarPinnedOpen: true, ...s } }; },
      } as never), [opts, HOME as any, settings] as const);

      // The bars are across the window and the page is between them, as the host is told; everything can be pressed.
      const held = (now: Seen, at: string, { bars = true, rows = true } = {}) => {
        for (const p of now.press) {
          assert.equal(p.hit, true, `${at}: ${p.what} can be pressed, not ${p.at} ${JSON.stringify(p.b)}`);
          assert.equal(p.dragged, false, `${at}: ${p.what} where a drag moves the window`);
          assert.ok(within(p.b, { left: 0, top: 0, right: W, bottom: H }), `${at}: ${p.what} in the window ${JSON.stringify(p.b)}`);
        }
        const apartFrom = now.press.filter((p) => !p.inside);
        for (const [i, a] of apartFrom.entries()) for (const b of apartFrom.slice(i + 1)) assert.ok(apart(a.b, b.b), `${at}: ${a.what} and ${b.what} apart ${JSON.stringify([a.b, b.b])}`);
        if (rows) assert.ok(['Library', 'Home', 'New folder, space or Easel'].every((w) => now.press.some((p) => p.what.startsWith(w))), `${at}: the Library, the spaces and + are there ${JSON.stringify(now.press.map((p) => p.what))}`);
        if (!bars) return;
        if (strip) assert.ok(now.strip!.left === 0 && now.strip!.top === 0 && now.strip!.right === W && now.page.top >= now.strip!.bottom - 1, `${at}: the strip across the window, the page under it ${JSON.stringify([now.strip, now.page])}`);
        if (foot) assert.ok(now.foot.left === 0 && now.foot.bottom === H && now.foot.right === W && now.page.bottom <= now.foot.top + 1, `${at}: the bar across its bottom, the page over it ${JSON.stringify([now.foot, now.page])}`);
        for (const [i, p] of (['left', 'top', 'right', 'bottom'] as const).entries()) assert.ok(Math.abs(now.page[p] - now.told[p]) <= 1, `${at}: the host is told where the page is (${i}) ${JSON.stringify([now.page, now.told])}`);
      };

      for (const side of ['left', 'right'] as const) for (const mode of ['fullscreen', 'windowed'] as const) for (const [size, wide] of [['usual', width.default], ['narrowest', width.min], ['widest', width.max]] as const) {
        const at = `${side}, ${mode}, the ${size} sidebar`;
        await mount({ mode }, { sidebarSide: side, sharedSidebarWidth: wide });
        const now = await read(page);
        held(now, at);
        assert.ok(side === 'left' ? now.page.left >= wide - 1 : now.page.right <= W - wide + 1, `${at}: the page beside the sidebar`);
        // The sidebar's button in the window's corner on its side, past the window's own buttons where they're there too.
        const c = now.controls, beside = c && c.bottom > now.toggle!.top && c.top < now.toggle!.bottom ? c : null;
        const corner = side === 'left' ? now.toggle!.left - (beside && beside.left < now.toggle!.left ? beside.right : 0) : W - now.toggle!.right - (beside && beside.right > now.toggle!.right ? W - beside.left : 0);
        assert.ok(corner >= 0 && corner <= 20 && now.toggle!.top < 48, `${at}: the sidebar's button in the window's corner ${JSON.stringify([now.toggle, c])}`);
        assert.equal(!!c, mode === 'windowed', `${at}: room for the window's buttons`);
        if (c) {
          assert.ok(now.press.every((p) => apart(p.b, c)) && now.drags.every((d) => apart(d, c)), `${at}: nothing over the window's buttons ${JSON.stringify(c)}`);
          if (shapes.includes('title-bar')) assert.ok(c.right >= W - 20 && within(c, now.strip!), `${at}: they're at the title bar's right end ${JSON.stringify(c)}`);
        }
        if (strip) assert.ok(now.drags.some((d) => within(d, now.strip!) && d.right - d.left >= 24 && d.bottom - d.top >= 24), `${at}: the strip has a place that moves the window ${JSON.stringify(now.drags)}`);
        if (shapes.includes('menu-strip')) assert.ok(within(now.address!, now.strip!), `${at}: the address in the strip`);
        if (shapes.includes('address-low')) assert.ok(now.foot.bottom <= now.title!.top + 1 && now.title!.bottom <= now.favorites!.top + 1 && now.favorites!.bottom <= now.list!.top + 1 && now.list!.bottom <= now.address!.top + 1, `${at}: the spaces, the name, the favorites, the list, the address, in that order`);
        if (now.rail) assert.ok(side === 'left' ? now.rail.left === 0 && now.rail.right <= now.list!.left + 1 : now.rail.right === W && now.rail.left >= now.list!.right - 1, `${at}: the rail at the window's edge, the list beside it ${JSON.stringify([now.rail, now.list])}`);
        assert.equal(now.words > 0, shapes.some((s) => ['taskbar', 'title-bar', 'menu-strip'].includes(s)), `${at}: the words only a bar has`);
      }

      // Hidden, the page has the whole window; out over it, every part is a row of the sidebar.
      for (const side of ['left', 'right'] as const) {
        await mount({ hosted: false, mode: 'fullscreen' }, { sidebarSide: side, sidebarPinnedOpen: false });
        await page.evaluate(() => T.rtSetUi({ sidebarDocked: false, sidebar: 'hidden' } as never));
        const hidden = await read(page);
        assert.ok(within({ left: 8, top: 8, right: W - 8, bottom: H - 8 }, hidden.page) && hidden.press.length === 0, `${side}, hidden: no bars, the page all of the window ${JSON.stringify([hidden.page, hidden.press])}`);
        await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' } as never));
        await eventually(async () => {
          const out = await read(page), at = `${side}, out over the page`;
          held(out, at, { bars: false });
          assert.ok(out.press.length > 12 && out.address && out.press.every((p) => within(p.b, out.side)), `${at}: all of it in the sidebar ${JSON.stringify([out.side, out.press.filter((p) => !within(p.b, out.side))])}`);
          assert.equal(out.words, 0, `${at}: a bar's own words gone with it`);
        });
      }

      // Margin's toolbar over the page: it takes the address, and the bars stay.
      for (const side of ['left', 'right'] as const) {
        await mount({ mode: 'windowed' }, { sidebarSide: side, pageToolbar: true });
        const barred = await read(page), at = `${side}, Margin's toolbar on`;
        held(barred, at);
        assert.equal(barred.address, null, `${at}: the address is there`);
        assert.ok(barred.toggle && barred.toggle.top < 48, `${at}: the sidebar's button where it was`);
      }

      // A space slides in: the bars, and what's beside the list, stay whole; the space's own parts move in their place.
      for (const side of ['left', 'right'] as const) {
        const at = `${side}, a space sliding in`;
        await mount({ mode: 'windowed' }, { sidebarSide: side });
        const still = await read(page);
        await page.evaluate(() => T.rtWheelPhase('began'));
        await page.evaluate(() => T.rtTrackpad('.margin-sidebar', 14, 6));
        const slid = await read(page);
        const ghosts = await page.evaluate(() => [...document.querySelectorAll('.m-swipe-ghost')].map((g) => { const r = g.getBoundingClientRect(), b = g.parentElement!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, in: b.right, box: g.parentElement!.className, cut: getComputedStyle(g.parentElement!).overflow }; }));
        assert.equal(ghosts.length, shapes.includes('address-low') ? 2 : 1, `${at}: the next space beside it ${JSON.stringify(ghosts)}`);
        assert.ok(slid.list!.left < still.list!.left - 10 && ghosts.every((g) => g.left > slid.list!.left + 40), `${at}: moving with it`);
        const still1 = (now: Seen) => now.press.filter((p) => (strip && within(p.b, now.strip!)) || (foot && within(p.b, now.foot)) || (now.rail && within(p.b, now.rail)) || (look.bar && p.b.bottom <= now.page.top)).map((p) => [p.what, p.b, p.hit]);
        assert.deepEqual(still1(slid), still1(still), `${at}: the bars and the rail as they were, to press`);
        assert.ok(!(top || foot || still.rail) || still1(still).length > 2, `${at}: something in them`);
        if (still.rail) {
          assert.ok(ghosts[0].cut === 'clip' && /\blist\b/.test(ghosts[0].box), `${at}: in the list's own box ${JSON.stringify(ghosts)}`);
          const over = await page.evaluate((r) => { const out = []; for (let y = r.top + 4; y < r.bottom; y += 12) for (const x of [r.left + 6, r.right - 6]) out.push(document.elementFromPoint(x, y)?.closest('.space-pane') ? y : null); return out.filter(Boolean); }, still.rail);
          assert.deepEqual(over, [], `${at}: nothing of the list over the rail`);
        }
        await page.evaluate(() => T.rtFlickLift(8, 90));
        await eventually(async () => {
          assert.equal(await page.evaluate(() => document.querySelectorAll('.m-swiping, .m-swipe-ghost').length), 0, `${at}: over`);
          held(await read(page), `${at}, at its end`);
        });
      }

      // The Library between the bars; a space being made in the list's place.
      for (const side of ['left', 'right'] as const) {
        await mount({ mode: 'windowed' }, { sidebarSide: side });
        const before = await read(page);
        await page.evaluate(() => T.rtDispatch('library.open'));
        await eventually(async () => {
          const open = await read(page), at = `${side}, the Library open`;
          assert.ok(open.library && open.library.top >= (strip ? open.strip!.bottom : 0) - 1 && open.library.bottom <= (foot ? open.foot.top : H) + 1, `${at}: between the bars ${JSON.stringify([open.library, open.strip, open.foot])}`);
          const kept = before.press.filter((p) => (strip && within(p.b, before.strip!)) || (foot && within(p.b, before.foot)));
          for (const p of kept) assert.ok(open.press.some((q) => q.what === p.what && q.hit && within(q.b, p.b)), `${at}: ${p.what} still there to press`);
          assert.equal(open.press.some((q) => /^(This week|Ten-day forecast)/.test(q.what)), false, `${at}: the space's rows gone`);
        });
        await mount({ mode: 'windowed' }, { sidebarSide: side });
        await page.evaluate(() => T.rtDispatch('newSpace.open'));
        await eventually(async () => {
          const made = await read(page), at = `${side}, Create a Space`;
          held(made, at, { rows: false });
          assert.ok(made.press.some((p) => p.what === 'Create Space') && !made.address && !made.title, `${at}: in the space's place ${JSON.stringify([made.press.map((p) => p.what), made.address, made.title])}`);
        });
      }

      // "+" opens its menu into the window, clear of the button; a space's tooltip and its name are in the window too.
      await mount({ mode: 'windowed' });
      const plus = page.locator('.margin-sidebar .bar .add');
      const button = (await plus.boundingBox())!;
      await plus.click();
      const menu = await eventually(async () => {
        const m = await page.evaluate(() => { const el = document.querySelector('m-menu[m-creation] .tab-menu'), r = el?.getBoundingClientRect(); return r && r.height > 100 && el!.getAnimations().every((a) => a.playState === 'finished') ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, below: el!.closest('m-menu')!.hasAttribute('m-below') } : null; });
        assert.ok(m, 'the menu is there');
        return m;
      });
      assert.ok(within(menu, { left: 0, top: 0, right: W, bottom: H }) && apart(menu, { left: button.x, top: button.y, right: button.x + button.width, bottom: button.y + button.height }), `+'s menu clear of it ${JSON.stringify([menu, button])}`);
      assert.equal(menu.below, button.y < H / 2, 'under the button in the window\'s upper half, else over it');
      assert.deepEqual(errors, []);
      await page.close();
    })));
  });

  test(`the sidebar dragged wider and narrower: the bars stay across the window, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      for (const [shapes, more] of [[['title-bar', 'taskbar']], [['taskbar'], { bar: true }]] as [string[], Look?][]) {
        await page.evaluate((p) => T.loadBuiltin(p, 'material'), shapesForPage(shapes, more));
        for (const side of ['left', 'right'] as const) {
          await page.evaluate(([state, side]) => T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, mode: 'windowed', hosted: true, appWindow: true, platform: { browser: 'safari', os: 'mac', app: true },
            prepare: (mock: { state: any }) => { mock.state = { ...state, settings: { ...state.settings, sidebarSide: side, sidebarPinnedOpen: true } }; } } as never), [HOME as any, side] as const);
          const before = await read(page), edge = side === 'left' ? before.side.right : before.side.left;
          await page.mouse.move(edge + (side === 'left' ? -1 : 1), H / 2);
          await page.mouse.down();
          for (const by of [40, -20]) {
            const at = `${shapes.join(' + ')}, ${side}, dragged ${by} px`;
            await page.mouse.move(edge + (side === 'left' ? by : -by), H / 2, { steps: 3 });
            const now = await read(page);
            assert.ok(await page.evaluate(() => (document.querySelector('.margin-sidebar') as HTMLElement).style.width !== ''), `${at}: only the boxes are sized while it's dragged`);
            assert.ok(Math.abs((now.side.right - now.side.left) - (before.side.right - before.side.left) - by) <= 2, `${at}: the sidebar follows`);
            for (const [what, bar] of [['the bar at the top', more?.bar ? now.top : now.strip], ['the bar at the bottom', now.foot.bottom === H ? now.foot : null]] as const) {
              if (bar) assert.ok(Math.abs(bar.left) <= 1 && Math.abs(bar.right - W) <= 1, `${at}: ${what} across the window ${JSON.stringify(bar)}`);
            }
          }
          await page.mouse.up();
        }
      }
    } finally {
      await browser.close();
    }
  });

  test(`favorites in one column: dropped over or under a tile, by which half of it the pointer is in, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await page.evaluate((p) => T.loadBuiltin(p, 'material'), shapesForPage(['rail']));
      const ids = (HOME as { favorites: { id: string }[] }).favorites.map((f) => f.id);
      for (const [half, x, y, before] of [['upper', 0.8, 0.2, ids[2]], ['lower', 0.2, 0.8, ids[3]]] as const) {
        await page.evaluate(([state]) => T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, hosted: true, platform: { browser: 'safari', os: 'mac', app: true }, prepare: (mock: { state: any }) => { mock.state = state; } } as never), [HOME as any] as const);
        await page.evaluate(() => T.rtFrames(2));
        const tiles = await page.evaluate(() => [...document.querySelectorAll('.rail .favorite-tile')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }));
        assert.equal(tiles.length, 4);
        await page.mouse.move(tiles[0].x + tiles[0].w / 2, tiles[0].y + tiles[0].h / 2);
        await page.mouse.down();
        await page.mouse.move(tiles[1].x + tiles[1].w / 2, tiles[1].y + tiles[1].h / 2, { steps: 4 });
        await page.mouse.move(tiles[2].x + tiles[2].w * x, tiles[2].y + tiles[2].h * y, { steps: 6 });
        await page.mouse.up();
        await eventually(async () => {
          const sent = (await page.evaluate(() => T.rtSent())).filter(([type]) => /favorite/i.test(type));
          assert.deepEqual(sent.map(([, p]) => p.beforeId), [before], `on the ${half} half of the third: ${JSON.stringify(sent)}`);
        });
      }
    } finally {
      await browser.close();
    }
  });

  test(`the address low in the window: its site's card opens over it, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await page.evaluate((p) => T.loadBuiltin(p, 'material'), shapesForPage(['address-low']));
      for (const side of ['left', 'right'] as const) {
        await page.evaluate(([state, side]) => T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, hosted: true, platform: { browser: 'safari', os: 'mac', app: true }, prepare: (mock: { state: any }) => { mock.state = { ...state, settings: { ...state.settings, sidebarSide: side } }; } } as never), [HOME as any, side] as const);
        await page.locator('.margin-sidebar .address-bar [data-tool=controls]').click();
        await eventually(async () => {
          const [card, bar] = await page.evaluate(() => ['m-site-panel', '.margin-sidebar .address-bar'].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }));
          assert.ok(card.bottom - card.top > 100 && card.top >= 0 && card.left >= 0 && card.right <= W && card.bottom <= bar.top + 4, `${side}: over the address, all of it ${JSON.stringify([card, bar])}`);
        });
      }
    } finally {
      await browser.close();
    }
  });
}
