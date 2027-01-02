// The sidebar out over the page, in every theme: on the page card, as high as it and with its corners, or a panel of its
// own the same way in on all three sides (themes/README.md "Out over the page", decisions/2026-12-29-the-panel-on-the-page-card.md).
// Measured on 2026-12-29: the panel and the card under it differed in 20 of 31 themes. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { themeOptions } from '../../app/shared/ui/theme-options.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';
import type { Harness } from './harness.ts';
import { decodePng } from './page-card.ts';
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

/** The space with a background of its own, and as many beside it. */
const BACK = backgroundOf({ colors: ['#9fe3b4', '#f3a6c8'], intensity: 0.8, texture: 'none', amount: 0, appearance: 'light' });

/** The same picture to the eye: a gradient or a dot drawn in another layer is a few levels off (up to 7 of 255 measured, 2026-12-30). */
const alike = (a: Buffer, b: Buffer, far = 8) => {
  if (a.equals(b)) return true;
  const [w, h] = [16, 20].map((at) => a.readUInt32BE(at)), [p, q] = [decodePng(a), decodePng(b)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = p(x, y), n = q(x, y); for (let i = 0; i < 3; i++) if (Math.abs(m[i] - n[i]) > far) return false; }
  return true;
};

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
      const mount = async (side: 'left' | 'right', frame: boolean, pinned: boolean, { wide = WIDE, own = {}, back = null, spaces = 0 }: { wide?: number, own?: Record<string, unknown>, back?: typeof BACK | null, spaces?: number } = {}) => {
        await page.evaluate(([theme, side, frame, pinned, W, H, wide, own, back, spaces]) => T.mountRuntime({ container: 'document', width: W, height: H, mode: 'fullscreen', appWindow: true,
          settings: { sidebarPinnedOpen: pinned, sidebarSide: side, frameWhenHidden: frame, sharedSidebarWidth: wide, theme, themes: { [theme]: own } },
          prepare: (mock: { state: any }) => { const s = mock.state; if (back) s.spaces[0].background = back; for (let i = s.spaces.length; i < spaces; i++) s.spaces.push({ ...s.spaces[1], id: `more${i}`, name: `Space ${i}` }); },
          platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, importThemes: true } } } as any), [id, side, frame, pinned, W, H, wide, own, back, spaces] as const);
        await page.evaluate(() => T.rtFrames(2));
      };
      /** Out over the page, at rest. */
      const out = async (side: 'left' | 'right' = 'left') => { await page.evaluate(() => { T.rtSidebarKey(); }); return past(side); };
      /** A part of the window once it's drawn: the same twice (icons and grounds come a frame or more after the mount on a busy machine). */
      const drawn = async (clip: { x: number, y: number, width: number, height: number }) => {
        let last = await page.screenshot({ clip, animations: 'disabled' });
        for (let i = 0; i < 12; i++) { const now = await page.screenshot({ clip, animations: 'disabled' }); if (now.equals(last)) break; last = now; }
        return last;
      };
      /** The frame beside the card (its own line left out), as it's drawn: the same with the sidebar out. */
      const around = (side: 'left' | 'right', card: Seen, rim: number) => { const width = Math.max(1, Math.floor(card.left - rim - 2)); return drawn({ x: side === 'left' ? 0 : W - width, y: 0, width, height: H }); };
      /** What it's dressed as: what differs between one on the card and one of its own. */
      const dress = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector('.margin-sidebar')!); return [c.boxShadow, c.outlineStyle, c.outlineWidth, c.borderWidth, c.borderRadius]; });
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
          const hidden = await drawn(strip);
          await hide(true);
          assert.ok(alike(hidden, await drawn(strip)), `${what}: something of the hidden sidebar shows at the window's edge`);
          await hide(false);
          const on = card.left > 0 && !FLUSH.has(id), rim = RIM[id] ?? 0, before = on ? await around(side, card, rim) : null;
          const move = await out(side);
          const panel = await seen(page, '.margin-sidebar', side);
          const said = `${what}: the panel ${JSON.stringify(panel)}, the card ${JSON.stringify(card)}`;
          assert.equal(TILE.has(id) ? panel.right : panel.width, docked, `${said}: as wide as docked`);
          if (!FLUSH.has(id)) assert.equal(await page.evaluate(() => !!document.querySelector('.framed')), card.left > 0, `${said}: the theme is told of a frame where there is one, and nowhere else`);
          if (on) {
            assert.ok(alike(before!, await around(side, card, rim)), `${what}: something of it falls on the frame round the card`);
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
      // (With no room left round the page it's as with the frame off; with room given, on the card, whatever the theme's own.)
      const gap = themeOptions(id).find((o) => o.id === 'gap');
      if (gap && !FLUSH.has(id)) {
        await mount('left', false, false); await out();
        const bare = [await seen(page, '.margin-sidebar', 'left'), await dress()];
        if (!gap.min && id !== 'omarchy') {
          await mount('left', true, false, { own: { [gap.key]: 0 } }); await out();
          assert.deepEqual([await seen(page, '.margin-sidebar', 'left'), await dress()], bare, 'no room round the page: a panel of its own, as with no frame');
        }
        await mount('left', true, false, { own: { [gap.key]: 20 } });
        const card = await seen(page, '.page', 'left'), rim = RIM[id] ?? 0, frame = await around('left', card, rim); await out();
        const panel = await seen(page, '.margin-sidebar', 'left');
        assert.deepEqual([panel.left, panel.top, panel.bottom], [card.left - rim, card.top - rim, card.bottom - rim], '20 px round the page: on the card');
        assert.ok(alike(frame, await around('left', card, rim)), '20 px round the page: something of it falls on the frame');
      }

      // The command bar's layer beside it begins where it ends: no strip of the page between, and it's not under it.
      for (const side of ['left', 'right'] as const) {
        await mount(side, true, false); await out(side);
        await page.evaluate(() => { (window as any).__rt.runtime.openPalette({ newTab: true }); return T.rtFrames(3); });
        const at = await page.evaluate(() => {
          const p = document.querySelector('.margin-sidebar')!.getBoundingClientRect(), l = document.querySelector('.palette-layer')?.getBoundingClientRect(), shade = getComputedStyle(document.querySelector('.palette-layer .backdrop') ?? document.body, '::before');
          return { panel: [p.left, p.right], layer: l ? [l.left, l.right] : null, before: shade.content === 'none' ? null : [parseFloat(shade.left), parseFloat(shade.right)] };
        });
        assert.ok(at.layer, 'the command bar is open');
        const between = side === 'left' ? at.layer[0] - at.panel[1] : at.panel[0] - at.layer[1];
        assert.ok(between <= 0.5, `on the ${side}: ${between}px of the page between it and the command bar's layer`);
        // (A shade of the layer's own: not over a part of it. One UI's is over the whole window.)
        if (at.before) { const over = -at.before[side === 'left' ? 0 : 1], from = side === 'left' ? at.layer[0] : W - at.layer[1]; assert.ok(over <= 0 || Math.abs(over - from) < 1, `on the ${side}: the layer's shade reaches ${over}px over it`); }
      }

      // Nothing of it stands out over the page: as narrow as it goes, and with more spaces than there's room for.
      for (const [wide, spaces] of [[NARROW, 0], [NARROW, 15], [WIDE, 10], [WIDE, 15]] as const) {
        await mount('left', true, false, { wide, spaces }); await out();
        const past = await page.evaluate(() => {
          const right = document.querySelector('.margin-sidebar')!.getBoundingClientRect().right, found = new Set<string>();
          for (const x of [right + 2, right + 24]) for (let y = 2; y < innerHeight; y += 4) { const b = document.elementFromPoint(x, y)?.closest('.margin-sidebar button'); if (b) found.add(b.getAttribute('aria-label') || b.className); }
          return [...found];
        });
        assert.deepEqual(past, [], `${wide}px wide${spaces ? `, ${spaces} spaces` : ''}: something of it stands out over the page`);
      }

      // (Blocks' frame is the lines' own black: over a space's background the panel has that round it all the same.)
      if (id === 'blocks') for (const side of ['left', 'right'] as const) {
        const round = async (back: typeof BACK | null) => {
          await mount(side, true, false, { back }); await out(side);
          const x = side === 'left' ? 0 : W - 6 - WIDE, at = side === 'left' ? 0 : W - 6;
          return Promise.all([{ x: at, y: 0, width: 6, height: H }, { x, y: 0, width: 6 + WIDE, height: 6 }, { x, y: H - 6, width: 6 + WIDE, height: 6 }].map(drawn));
        };
        const plain = await round(null), over = await round(BACK);
        assert.ok(plain.every((p, i) => p.equals(over[i])), `on the ${side}: over a space's background, no line round the panel`);
      }
      // (Its tools fill their row: what's left beside them is a cell of its own, never a strip like a button cut off.)
      if (id === 'blocks') for (const marginToolbar of ['shown', 'hidden']) for (const wide of [250, WIDE, 280, 288, 292, 330]) {
        await mount('left', true, false, { wide, own: { marginToolbar } }); await out();
        const [last, left] = await page.evaluate(() => { const at = (q: string) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()).filter((r) => r.width).pop() ?? new DOMRect(), row = at('.margin-sidebar .top'); return [row.right - at('.margin-sidebar .top :is(.keep-open, .nav)').right, at('.margin-sidebar .top .spacer').width]; });
        assert.ok(Math.abs(last) < 0.5 || left >= 24, `${wide}px wide, the toolbar ${marginToolbar}: ${last}px beside its last tool`);
      }
    });
  }));
});
