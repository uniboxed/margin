// The sidebar out over the page, in every theme: on the page card, as high as it and with its corners, or a panel of its
// own the same way in on all three sides (themes/README.md "Out over the page", decisions/2026-12-29-the-panel-on-the-page-card.md).
// Measured on 2026-12-29: the panel and the card under it differed in 20 of 31 themes. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

/** Part of how the window is built: from its top to its bottom, square, at its very edge, frame or not. */
const FLUSH = new Set(['adwaita', 'beos', 'dos', 'ubuntu']);
/** The page's window has a frame of its own round the card, and the panel's lies on that: this much further out. */
const RIM: Record<string, number> = { omarchy: 2, platinum: 6 };
/** Docked, the box of its sidebar holds the gap between the window's edge and the tile too. */
const TILE = new Set(['omarchy']);
const [W, H, WIDE, NARROW] = [1440, 900, 264, 160];

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();

type Seen = { left: number, top: number, right: number, bottom: number, width: number, corners: number[] };
/** A box of the page's, from the sidebar's side: how far in it is there, at the top and at the bottom, how wide, its corners there and by the page. */
const seen = (page: Page, what: string, side: 'left' | 'right'): Promise<Seen> => page.evaluate(([what, side]) => {
  const el = document.querySelector(what)!, b = el.getBoundingClientRect(), c = getComputedStyle(el);
  const near = side === 'left' ? [c.borderTopLeftRadius, c.borderBottomLeftRadius] : [c.borderTopRightRadius, c.borderBottomRightRadius];
  const px = (n: number) => Math.round(n * 10) / 10;
  return { left: px(side === 'left' ? b.left : innerWidth - b.right), top: px(b.top), right: px(side === 'left' ? b.right : innerWidth - b.left), bottom: px(innerHeight - b.bottom), width: px(b.width), corners: near.map(parseFloat) };
}, [what, side] as const);

for (const [name, engine] of ENGINES) test(`the sidebar out over the page fits the page card, or is a panel of its own all round, in every theme, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  const all = themesInScope(PACKAGE_THEMES, (id) => id);
  await Promise.all([0, 1, 2, 3].map(async (part) => {
    for (const id of all.filter((_, i) => i % 4 === part)) await t.test(id, async (t) => {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      t.after(() => page.close());
      page.setDefaultTimeout(scaled(10_000));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const);
      const mount = async (side: 'left' | 'right', frame: boolean, pinned: boolean, wide = WIDE) => {
        await page.evaluate(([theme, side, frame, pinned, W, H, wide]) => T.mountRuntime({ container: 'document', width: W, height: H, mode: 'fullscreen', appWindow: true,
          settings: { sidebarPinnedOpen: pinned, sidebarSide: side, frameWhenHidden: frame, sharedSidebarWidth: wide, theme },
          platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, importThemes: true } } } as any), [id, side, frame, pinned, W, H, wide] as const);
        await page.evaluate(() => T.rtFrames(2));
      };
      /** Its way in, step by step: how far past where it comes to rest it goes, from the window's edge. */
      const past = (side: 'left' | 'right') => page.evaluate((side) => {
        const el = document.querySelector<HTMLElement>('.margin-sidebar')!, at = () => { const b = el.getBoundingClientRect(); return side === 'left' ? b.left : innerWidth - b.right; };
        const moves = el.getAnimations().filter((a) => (a as CSSTransition).transitionProperty === 'transform');
        const places: number[] = [];
        for (const a of moves) { a.pause(); for (let ms = 0; ms < Number(a.effect!.getComputedTiming().endTime); ms += 8) { a.currentTime = ms; places.push(at()); } }
        for (const a of moves) a.finish();
        const rest = at();
        return { most: Math.max(0, ...places.map((p) => p - rest)), first: places[0] ?? null, wide: el.getBoundingClientRect().width };
      }, side);

      for (const side of ['left', 'right'] as const) {
        await mount(side, true, true);
        const docked = (await seen(page, '.margin-sidebar', side)).width;
        for (const frame of [true, false]) {
          const what = `${frame ? 'with' : 'without'} a frame, on the ${side}`;
          await mount(side, frame, false);
          const card = await seen(page, '.page', side);
          // (Nothing of it at the window's edge while it's hidden: the same picture with no sidebar at all.)
          const strip = side === 'left' ? { x: 0, y: 0, width: 24, height: H } : { x: W - 24, y: 0, width: 24, height: H };
          const hide = (on: boolean) => page.evaluate((on) => { document.querySelector<HTMLElement>('.margin-sidebar')!.style.display = on ? 'none' : ''; }, on);
          const hidden = await page.screenshot({ clip: strip, animations: 'disabled' });
          await hide(true);
          assert.ok(hidden.equals(await page.screenshot({ clip: strip, animations: 'disabled' })), `${what}: something of the hidden sidebar shows at the window's edge`);
          await hide(false);
          await page.evaluate(() => { T.rtSidebarKey(); });
          const move = await past(side);
          const panel = await seen(page, '.margin-sidebar', side);
          const said = `${what}: the panel ${JSON.stringify(panel)}, the card ${JSON.stringify(card)}`;
          assert.equal(TILE.has(id) ? panel.right : panel.width, docked, `${said}: as wide as docked`);
          const on = card.left > 0 && !FLUSH.has(id);
          if (on) {
            const rim = RIM[id] ?? 0;
            assert.deepEqual([panel.left, panel.top, panel.bottom], [card.left - rim, card.top - rim, card.bottom - rim], `${said}: on the card`);
            // (A point less: at the very same curve the white card is seen in the panel's softened edge.)
            assert.deepEqual(panel.corners, card.corners.map((r) => Math.max(0, r - 1)), `${said}: the card's corners`);
            assert.ok(move.most < 1, `${what}: ${move.most.toFixed(1)}px past the card's edge on its way in, the card seen beside it`);
          } else {
            assert.ok(panel.left === panel.top && panel.left === panel.bottom, `${said}: the same way in on all three sides`);
            if (FLUSH.has(id)) assert.equal(panel.left, 0, said);
            if (!panel.left) assert.deepEqual(panel.corners, [0, 0], `${said}: square at the window's edge`);
          }
          if (move.first !== null) assert.ok(move.first <= -move.wide + 1, `${what}: it comes in from out of sight, not from ${move.first}`);
        }
      }
      // (As narrow as it goes its buttons close up: none stands out over the page.)
      await mount('left', true, false, NARROW);
      await page.evaluate(() => { T.rtSidebarKey(); });
      await past('left');
      const out = await page.evaluate(() => {
        const x = document.querySelector('.margin-sidebar')!.getBoundingClientRect().right + 2, found = new Set<string>();
        for (let y = 2; y < innerHeight; y += 4) { const b = document.elementFromPoint(x, y)?.closest('.margin-sidebar button'); if (b) found.add(b.getAttribute('aria-label') || b.className); }
        return [...found];
      });
      assert.deepEqual(out, [], 'at its narrowest something of it stands out over the page');
    });
  }));
});
