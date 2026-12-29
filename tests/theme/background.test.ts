// A space's background in the browsers (M2.9, docs/SPACE-BACKGROUNDS.md Part B §2; ui/background.ts), over Arcadia
// and a theme with a layout of its own in WebKit and Chromium, Margin.app's way (the whole document) and in a shadow root:
// - none: nothing of Margin's drawn, the root unmarked, the theme's own look;
// - one: the root marked (m-background, m-appearance), Margin's variables what ui/background-look.ts says, the page
//   showing through its whole box (the layer cut out of it), the ground on screen the colour Margin computes there, the
//   text on it Margin's (the theme's ground text), the sidebar out over the page a card of the one colour, the page's
//   corners told as Margin draws them;
// - its appearance its own or the system's; each texture; a change of space cross-faded (at once with less motion);
// - gone again: the theme's own look to the pixel;
// - a theme without the contract (the kit's example with its [m-background] rules taken out): its own look, Margin's layer
//   wholly under it.
// Node's side (the colours, the contrast, the cut's path) is tests/ui-background.test.ts's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, readTheme, themeForPage, ARCADIA, EXAMPLE, themeDir, themesInScope } from './package.ts';
import { minifyThemeCss } from '../../scripts/build.ts';
import { decodePng } from './page-card.ts';
import { lookOf } from '../../app/shared/ui/background-look.ts';
import { themeGround } from '../../app/shared/ui/theme-grounds.ts';
import { backgroundOf } from '../../extension/state/model.ts';
import { ARCADIA_LOOKS } from '../../app/shared/ui/themes/packages.ts';
import type { Harness, HarnessRt } from './harness.ts';
import type { SpaceBackground } from '../../types/margin';
import { scaled, until } from '../support/wait.ts';
import { motion } from '../support/motion.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const W = 1280, H = 800;
const PAGE = [255, 0, 255, 255];
const script = harnessScript();

// Each theme: its package, its fonts, the elements of it that lie on the ground with text (drawn in Margin's text
// colour), whether its sidebar out over the page is a card of the background's one colour, and the panel it marks for
// Margin to draw the background in while it's out (`m-ground="float"`: the same background, its grain too).
const THEMES = themesInScope([
  ['arcadia', ARCADIA, [], ['.margin-sidebar'], null, '.margin-sidebar'],
  ['my-theme', EXAMPLE, [], [], null, null],
  // (Mac OS X's sidebar out over the page is a striped window of its own: the space's colors stay on the desktop.)
  ['aqua', themeDir('aqua'), [], ['.margin-sidebar'], null, null],
] as const);

const LIGHT = { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.6, texture: 'grain', amount: 0, appearance: 'light' };
const read = (v: Record<string, unknown>) => backgroundOf(v) as SpaceBackground;
const hex = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
const close = (a: number[], b: number[], d = 2) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= d);

for (const [engineName, engine] of ENGINES) {
  test(`a space's background in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir, fonts, onGround, peekCard, floatGround] of THEMES) {
        const isLook = Object.hasOwn(ARCADIA_LOOKS, id);
        await t.test(id, async (tt) => {
          const context = await browser.newContext({ viewport: { width: W, height: H } });
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (e) => errors.push(e.message));
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const pkg = themeForPage(dir);
          const ev = <A, R>(fn: (a: A) => R, a?: A) => page.evaluate(fn as any, a) as Promise<Awaited<R>>;
          const mount = async (container: 'document' | 'shadow' = 'document', settings: Record<string, unknown> | null = null) => {
            assert.equal((await page.evaluate(([p, i, f]) => T.loadBuiltin(p, i, [...f]), [pkg, id, fonts] as const)).ok, true);
            await ev(([c, st]) => T.mountRuntime({ width: 1280, height: 800, container: c, mode: 'fullscreen', settings: st }), [container, settings] as const);
            await ev(() => { document.body.style.background = 'rgb(255, 0, 255)'; });
            await page.waitForFunction(() => T.rtLayouts().length > 0);
          };
          const set = async (bg: Record<string, unknown> | null, space = 'personal') => {
            await ev(([s, b]) => T.rtChange('setBackground', s, b), [space, bg] as const);
            await page.waitForTimeout(450); // (a cross-fade's 0.3 s, the themes' own transitions)
          };
          const attrs = () => ev(() => { const r = __rt.runtime!.view.rootElement()!; return [r.getAttribute('m-background'), r.getAttribute('m-appearance')]; });
          const shot = async () => decodePng(await page.screenshot({ animations: 'disabled' }));
          const layout = async () => (await ev(() => T.rtLayouts())).at(-1)!;

          // A look whose sidebar is a solid window of its own (Mac OS 9's, KDE Plasma's …): the background is the desktop
          // round it, its words are on the window's own gray (their contrast is theme-audit's). Told by what's drawn.
          let solid = false;
          // Liquid Glass has silk under its glass in every space (ui/ground-art.ts): with no background too, in one's colours.
          const silk = String(id) === 'liquid-glass';

          await mount();
          await page.emulateMedia({ colorScheme: 'light', reducedMotion: null, contrast: null });

          const none = [await attrs(), await ev(() => T.rtBackground())] as const;
          await tt.test('none: nothing of Margin\'s drawn, the root unmarked', async () => {
            const drawn = await ev(() => T.rtBackground());
            if (silk) return void assert.deepEqual([await attrs(), drawn.shown, drawn.sets.map((s) => s.art.length)], [['', 'light'], true, [7]], 'its silk');
            assert.equal(drawn.shown, false);
            assert.deepEqual([drawn.sets.length, drawn.css], [0, '']);
            assert.deepEqual(await attrs(), [null, null]);
            assert.deepEqual(await ev(() => T.rtVars(['--m-bg', '--m-fg'])), { '--m-bg': '', '--m-fg': '' });
          });
          const before = await shot();

          await tt.test('one: the root marked, Margin\'s variables, the page showing through its box, the ground Margin\'s colour', async () => {
            await set(LIGHT);
            assert.deepEqual(await attrs(), ['', 'light']);
            const art = silk ? { art: { colors: LIGHT.colors, much: themeGround(id, null, 'light')!.art!.much * (0.4 + 1.2 * LIGHT.intensity) } } : {};
            const want = lookOf({ ...read(LIGHT), ...art }, 'light', { size: { width: W, height: H } }).vars;
            const vars = await ev((names) => T.rtVars(names), Object.keys(want));
            assert.deepEqual(vars, want, 'the variables on the theme\'s root');
            const drawn = await ev(() => T.rtBackground());
            assert.equal(drawn.shown, true);
            assert.equal(drawn.sets.length, 1);
            assert.match(drawn.clip, /^path\(evenodd/, 'cut out of the page card');
            // Margin's own page (the whole document): absolute over the window, painted with the page, never a layer of its
            // own (fixed, WebKit composites it and splits the content above it into another: two window-sized stores).
            assert.deepEqual([drawn.position, drawn.box], ['absolute', [0, 0, W, H]], 'over the whole window, absolute');
            const l = await layout();
            const px = await shot();
            const r = l.radius + 2;
            // (Duolingo's page is square under its head, which is the radius said, and round at its foot: not in those two corners.)
            const foot = String(id) === 'duolingo' ? 16 : 0;
            const atFoot = (x: number, y: number) => y > H - l.bottom - foot && (x < l.left + foot || x > W - l.right - foot);
            const bad: unknown[] = [];
            for (let y = l.top + r; y < H - l.bottom - r; y += 23) for (let x = l.left + r; x < W - l.right - r; x += 23) if (!atFoot(x, y) && !close(px(x, y), PAGE, 0)) bad.push([x, y, px(x, y)]);
            assert.deepEqual(bad.slice(0, 5), [], 'the page shows through its whole box');
            // The window's corner farthest from the sidebar: the ground there (no texture: amount 0). (A look on Arcadia's
            // window has its own frame there, or the page to its edge: the sidebar's edge, beside its rows.)
            // (MS-DOS draws its frame's line there: beside it.)
            const at = isLook ? [String(id) === 'dos' ? 9 : 2, H - 260] : [W - 2, H - 2];
            const ground = await ev(([x, y]) => T.rtBackgroundAt(x, y), at);
            if (isLook && id !== 'arcadia') {
              const shows = async (points: number[][]) => {
                const want = await ev((ps) => ps.map(([x, y]) => T.rtBackgroundAt(x, y)), points);
                return points.filter(([x, y], i) => want[i] && close(px(x, y), (want[i]!.match(/\d+/g) ?? []).map(Number))).length / points.length;
              };
              const bar = (await ev(() => T.rtRect('.margin-sidebar')))!;
              const grid = (x0: number, y0: number, x1: number, y1: number, d: number) => { const out: number[][] = []; for (let y = y0; y < y1; y += d) for (let x = x0; x < x1; x += d) out.push([Math.round(x), Math.round(y)]); return out; };
              solid = await shows(grid(bar.left + 2, bar.top + 2, bar.right - 2, bar.bottom - 2, 9)) < 0.2;
              // (Then it shows round the windows: at the window's rim, or between them.)
              if (solid) {
                const out = grid(1, 1, W - 1, H - 1, 4).filter(([x, y]) => x < l.left || x > W - l.right || y < l.top || y > H - l.bottom);
                // (Or through glass, as Ubuntu's dock: each channel moved the same part of the way from what was there to it.)
                const grounds = await ev((ps) => ps.map(([x, y]) => T.rtBackgroundAt(x, y)), out);
                const tinted = out.filter(([x, y], i) => {
                  const to = (grounds[i]?.match(/\d+/g) ?? []).map(Number), was = before(x, y), now = px(x, y);
                  const part = to.slice(0, 3).map((c, j) => (now[j] - was[j]) / (c - was[j]));
                  return part.length === 3 && Math.min(...part) > 0.2 && Math.max(...part) - Math.min(...part) < 0.05;
                }).length / out.length;
                // (Or in a soft shadow, as round KDE Plasma's panel: darker by the same part in every channel.)
                const shaded = out.filter(([x, y], i) => {
                  const now = px(x, y), part = (grounds[i]?.match(/\d+/g) ?? []).map(Number).slice(0, 3).map((c, j) => now[j] / c);
                  return part.length === 3 && Math.min(...part) > 0.7 && Math.max(...part) <= 1.01 && Math.max(...part) - Math.min(...part) < 0.015;
                }).length / out.length;
                const seen = Math.max(await shows(out), tinted, shaded);
                assert.ok(seen > 0.02, `the background seen round its windows: ${seen} of what isn't the page`);
                return;
              }
            }
            assert.ok(ground && close(px(at[0], at[1]), (ground.match(/\d+/g) ?? []).map(Number)), `the ground at ${at}: ${px(at[0], at[1])} vs ${ground}`);
          });

          await tt.test('Margin.app\'s holes: the ground drawn in the page card everywhere but there (a window-mode app\'s window, an empty card)', async () => {
            const l = await layout();
            // A window smaller than the page area, centred, its corners rounded 16 (VoiceOver Utility's, 2026-12-06).
            const pw = W - l.left - l.right, ph = H - l.top - l.bottom;
            const hole = { left: l.left + Math.round(pw / 4), top: l.top + Math.round(ph / 4), width: 2 * Math.round(pw / 4), height: 2 * Math.round(ph / 4), radii: [16, 16, 16, 16] };
            await ev((list) => T.rtGroundHoles(list), [hole]);
            let px = await shot();
            const inside = (x: number, y: number) => close(px(x, y), PAGE, 0);
            assert.ok(inside(hole.left + hole.width / 2, hole.top + hole.height / 2), 'the window shows through its hole');
            assert.ok(inside(hole.left + 17, hole.top + 3) && inside(hole.left + 3, hole.top + 17), 'up to its edges');
            assert.ok(!inside(hole.left + 1, hole.top + 1), 'not in its rounded corner: the ground there');
            const around = [[l.left + 12, l.top + 12], [W - l.right - 12, H - l.bottom - 12], [hole.left - 4, hole.top + hole.height / 2]];
            for (const [x, y] of around) assert.ok(!inside(x, y), `the ground in the page card around it at ${x},${y}: ${px(x, y)}`);
            // None: the whole card the ground (an empty card, a loader's), nothing of the page.
            await ev(() => T.rtGroundHoles([]));
            px = await shot();
            assert.ok(!inside(hole.left + hole.width / 2, hole.top + hole.height / 2), 'no hole: the ground over the page card too');
            // Not said (a browser's page): the page card cut out again, the page through its whole box.
            await ev(() => T.rtGroundHoles(null));
            px = await shot();
            assert.ok(inside(hole.left + hole.width / 2, hole.top + hole.height / 2) && inside(l.left + 12, l.top + 12), 'the page card cut out again');
          });

          await tt.test('the text on the ground is Margin\'s', async () => {
            for (const sel of solid ? [] : onGround) {
              const color = await ev((s) => { const el = __rt.target.querySelector(s); return el ? getComputedStyle(el).color : null; }, sel);
              assert.equal(color && hex(color), (await ev(() => T.rtVars(['--m-fg'])))!['--m-fg'], `${sel}: --m-fg`);
            }
          });

          await tt.test('the page\'s corners, as Margin.app is told them: Margin\'s ground outside the card where the theme paints nothing sharper', async () => {
            const l = await layout();
            const fills = (await ev(() => T.rtCornerFillGround()))?.fills ?? [];
            const plain = (await ev(() => T.rtCornerFill()))?.fills ?? [];
            const points = [[l.left + 0.5, l.top + 0.5], [W - l.right - 0.5, l.top + 0.5], [W - l.right - 0.5, H - l.bottom - 0.5], [l.left + 0.5, H - l.bottom - 0.5]];
            const grounds = await ev((ps) => ps.map(([x, y]) => T.rtBackgroundAt(x, y)), points);
            if (id === 'my-theme') assert.deepEqual(fills, plain, 'a square card: its corner points are inside it, as before');
            else if (isLook) {
              // (Square corners, all or some: those points are inside the card, as the example's.)
              const radii = (await ev(() => T.rtRadii()))!;
              assert.deepEqual(fills.map((f, i) => (radii[i] > 0 ? f : null)), grounds.map((g, i) => (radii[i] > 0 ? g : null)));
              assert.deepEqual(fills.map((f, i) => (radii[i] > 0 ? null : f)), plain.map((p, i) => (radii[i] > 0 ? null : p)));
            } else assert.deepEqual(fills, grounds);
          });

          await tt.test('its appearance: its own, or the system\'s (automatic)', async () => {
            await set({ ...LIGHT, appearance: 'dark' });
            assert.deepEqual(await attrs(), ['', 'dark']);
            assert.deepEqual(await ev(() => T.rtVars(['--m-fg'])), { '--m-fg': lookOf(read({ ...LIGHT, appearance: 'dark' }), 'dark', { size: { width: W, height: H } }).vars['--m-fg'] });
            await set({ ...LIGHT, appearance: 'auto' });
            assert.deepEqual(await attrs(), ['', 'light']);
            // (The engine tells the page of a change of scheme as it next draws a frame, which a slow machine draws late:
            // waited for, as long as it takes. Put back to light whatever happens, so the checks after it see light.)
            const appearance = (want: string) => page.waitForFunction((w) => __rt.runtime!.view.rootElement()!.getAttribute('m-appearance') === w, want, { timeout: scaled(2000) }).then(() => {}, () => {});
            try {
              await page.emulateMedia({ colorScheme: 'dark' });
              await appearance('dark');
              assert.deepEqual(await attrs(), ['', 'dark'], 'the system turned dark: followed');
              await page.emulateMedia({ colorScheme: 'light' });
              await appearance('light');
              assert.deepEqual(await attrs(), ['', 'light'], 'and light again: followed');
            } finally {
              await page.emulateMedia({ colorScheme: 'light' });
            }
          });

          await tt.test('each texture drawn: the tiles as images, dots and grid as lines, none at amount 0', async () => {
            for (const [texture, kind] of [['grain', 'url("data:image/png'], ['sand', 'url("data:image/png'], ['denim', 'url("data:image/png'], ['tweed', 'url("data:image/png'], ['dots', 'radial-gradient'], ['grid', 'linear-gradient']] as const) {
              await set({ ...LIGHT, texture, amount: 0.5 });
              const s = (await ev(() => T.rtBackground())).sets[0];
              assert.ok(s.texture.includes(kind), `${texture}: ${s.texture.slice(0, 60)}`);
              assert.ok(Number(s.textureOpacity) > 0, texture);
            }
            await set({ ...LIGHT, amount: 0 });
            assert.equal((await ev(() => T.rtBackground())).sets[0].textureOpacity, '0');
          });

          await tt.test('another space with one: cross-faded; at once with less motion', async (st) => {
            await ev(() => T.rtChange('setBackground', 'work', { colors: ['#6c5ce7'], appearance: 'light' }));
            try {
              // (Its sets counted from the switch on (the first in the switch's own task), each frame, until one is left
              // or 3 s went by: the fade's 0.3 s by the page's clock, a lower bound a slow machine only lengthens.)
              const seen = await ev(() => T.rtSwitchSampled('work'));
              assert.equal(seen[0].sets, 2, 'both while it fades');
              assert.deepEqual(seen.filter((s) => s.at < 300 && s.sets !== 2), [], 'both for the whole fade');
              await until(() => ev(() => T.rtBackground().sets.length === 1), { what: 'the new one alone' });
              await motion(st, 'the cross-fade over within the 3 s it is sampled for', () => assert.equal(seen.at(-1)!.sets, 1, JSON.stringify(seen.slice(-3))));
              await page.emulateMedia({ reducedMotion: 'reduce' });
              await ev(() => T.rtChange('switchSpace', 'personal'));
              await ev(() => T.rtFrames(2));
              assert.equal((await ev(() => T.rtBackground())).sets.length, 1, 'at once');
            } finally {
              // (As it was whatever happens: this space (the one the picture the check after compares with was taken
              // on), switched back to at once, and more motion.)
              if (await ev(() => __rt.runtime!.vm.space.id) !== 'personal') {
                await page.emulateMedia({ reducedMotion: 'reduce' });
                await ev(() => T.rtChange('switchSpace', 'personal'));
              }
              await page.emulateMedia({ reducedMotion: null });
            }
          });

          await tt.test('gone again: the theme\'s own look, to the pixel', async () => {
            // (In the media the picture before was taken in, whatever a check before this one left.)
            await page.emulateMedia({ colorScheme: 'light', reducedMotion: null });
            await set(null);
            await set(null, 'work');
            const drawn = await ev(() => T.rtBackground());
            if (!silk) assert.deepEqual([drawn.shown, drawn.sets.length, drawn.css], [false, 0, '']);
            // (Its layer stays in the page once it was needed, hidden: how it's clipped and placed is nothing on screen.)
            const seen = (d: typeof drawn) => silk ? d : { ...d, clip: '', position: '' };
            assert.deepEqual([await attrs(), seen(drawn)], none);
            const after = await shot();
            const diff: unknown[] = [];
            // (By one of 255: an engine's rounding of a sign that moves, stopped for the picture.)
            // (A look's own clock, NeXTSTEP's and Windows XP's, has gone on meanwhile.)
            const clocks = await ev(() => [...document.querySelectorAll('time')].map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }));
            const clock = (x: number, y: number) => clocks.some(([l, t, r, b]) => x >= l - 3 && x <= r + 3 && y >= t - 3 && y <= b + 3);
            for (let y = 0; y < H; y += 5) for (let x = 0; x < W; x += 5) if (!clock(x, y) && !close(after(x, y), before(x, y), 1)) diff.push([x, y]);
            assert.deepEqual(diff.slice(0, 5), [], 'as before any background');
          });

          await tt.test('in a shadow root (the extension\'s overlay): drawn and cut the same', async () => {
            await mount('shadow');
            await set(LIGHT);
            const drawn = await ev(() => T.rtBackground());
            assert.deepEqual([drawn.shown, drawn.sets.length], [true, 1]);
            assert.equal(drawn.position, 'fixed', 'fixed in a shadow root, as before');
            const l = await layout();
            const px = await shot();
            assert.ok(close(px(Math.round((l.left + W - l.right) / 2), Math.round(H / 2)), PAGE, 0), 'the page shows through');
          });

          if (peekCard) {
            await tt.test('the sidebar out over the page: a card of the background\'s one colour', async () => {
              await mount('document', { sidebarPinnedOpen: false });
              await set(LIGHT);
              await ev(() => __rt.runtime!.sidebar.show('toggle'));
              await page.waitForTimeout(300);
              assert.equal(await ev(() => __rt.runtime!.sidebar.out()), true);
              const bg = await ev((s) => { const el = __rt.target.querySelector(s); return el ? getComputedStyle(el).backgroundColor : null; }, peekCard);
              assert.equal(bg && hex(bg), (await ev(() => T.rtVars(['--m-bg'])))!['--m-bg'], `${peekCard}: --m-bg`);
            });
          }

          if (floatGround) {
            // Tirth, 2026-11-25: a hidden sidebar brought out showed a flat colour, not the space's background and its grain.
            await tt.test('the sidebar out over the page: the same background drawn in it, its grain too, lined up with the window\'s', async () => {
              const GRAINY = { ...LIGHT, amount: 0.6 };
              const settled = () => page.waitForFunction((sel) => document.querySelector(sel)!.getAnimations().length === 0, floatGround);
              await mount('document', { sidebarPinnedOpen: false });
              await set(GRAINY);
              const hidden = await ev(() => T.rtBackground());
              if (solid) return; // (nothing of it in a window with a ground of its own)
              assert.ok(hidden.float, 'drawn in the panel while it\'s hidden (ready as it comes out)');
              assert.equal(await ev((sel) => getComputedStyle(document.querySelector(sel)!.querySelector('margin-background')!).visibility, floatGround), 'hidden', 'hidden with it');
              await ev(() => __rt.runtime!.sidebar.show('toggle'));
              await settled();
              assert.equal(await ev(() => __rt.runtime!.sidebar.out()), true);
              const d = await ev(() => T.rtBackground());
              const box = await ev((sel) => { const el = document.querySelector(sel) as HTMLElement; const r = el.getBoundingClientRect(); return { left: r.left + el.clientLeft, top: r.top + el.clientTop, right: r.right, bottom: r.bottom, isPanel: el.matches(`.${String(T.rtBackground().float?.in ?? '').trim().split(/\s+/).join('.')}`) }; }, floatGround);
              assert.equal(box.isPanel, true, 'in the theme\'s panel');
              assert.deepEqual([d.float!.left, d.float!.top, d.float!.width, d.float!.height], [`${-box.left}px`, `${-box.top}px`, `${W}px`, `${H}px`], 'the window\'s size, at the window\'s place');
              assert.deepEqual(d.float!.sets, d.sets, 'the window\'s parts, texture and all');
              assert.match(d.sets[0].texture, /^url\(/, 'the grain');
              // Another space with one swiped in over the panel (the fingers held part of the way): its background over
              // this one's in the panel as in the window, the same way along (ui/background.ts blend).
              await ev(() => T.rtChange('setBackground', 'work', { colors: ['#6c5ce7'], intensity: 0.6, appearance: 'light' }));
              await ev(() => T.rtWheelPhase('began'));
              await ev(() => T.rtTrackpadRun('.space-title .title', [20, 20, 20, 20, 20, 20]));
              const mid = await ev(() => T.rtBackground());
              const slidingIn = (sets: { sliding: boolean, setOpacity: string }[]) => sets.filter((x) => x.sliding).map((x) => x.setOpacity);
              const inWindow = slidingIn(mid.sets), inPanel = slidingIn(mid.float!.sets);
              assert.ok(inWindow.length === 1 && Number(inWindow[0]) > 0 && Number(inWindow[0]) < 1, `the next space's part of the way in the window (${inWindow})`);
              assert.deepEqual(inPanel, inWindow, 'and in the panel, the same way along');
              const layered = (sets: { sliding: boolean, willChange: string }[]) => sets.map((x) => [x.sliding, x.willChange]);
              assert.deepEqual(layered(mid.sets), [[false, ''], [true, 'opacity']], 'the one sliding in a layer of its own while it slides (no repaint of the page each frame)');
              await ev((sel) => T.rtSwipeTrace(sel, 400), floatGround); // (the fingers resting before they lift: it goes back)
              await ev(() => T.rtWheelPhase('ended'));
              // (Let go: wherever it settles (Arcadia's goes back; Material's plain feel goes on, the test's host refusing the
              // switch, so it comes back with a cross-fade), once it has, nothing of the slide's left in either.)
              await page.waitForFunction(() => !document.querySelector('.m-swiping') && (T.rtBackground() as any).sets.length === 1 && (T.rtBackground() as any).float?.sets.length === 1, null, { timeout: scaled(3000) }).catch(() => {});
              await settled();
              const back = await ev(() => T.rtBackground());
              assert.deepEqual([back.sets.length, back.float!.sets.length, back.sets.some((x) => x.sliding), await ev(() => (window as any).__rt.runtime.vm.space.id)], [1, 1, false, 'personal'], 'settled: each its own set only, this space\'s');
              assert.deepEqual(back.sets.map((x) => x.willChange), [''], 'settled: no layer kept for it');
              await ev(() => T.rtChange('setBackground', 'work', null));
              // Its pixels the window's ground's: the panel's content hidden, the same place drawn with the sidebar docked
              // (clear, the window's background under it).
              await page.addStyleTag({ content: `${floatGround} > :not(margin-background) { visibility: hidden !important; } ${floatGround} { outline: none !important; box-shadow: none !important; } .card-edge { box-shadow: none !important; }` });
              const floated = await shot();
              await mount('document', { sidebarPinnedOpen: true });
              await set(GRAINY);
              assert.equal((await ev(() => T.rtBackground())).float, null, 'docked: none in it');
              const docked = await shot();
              const bad: unknown[] = [];
              for (let y = Math.ceil(box.top) + 14; y < box.bottom - 14; y += 9) for (let x = Math.ceil(box.left) + 14; x < Math.min(box.right, (await layout()).left) - 24; x += 9) if (!close(floated(x, y), docked(x, y), 1)) bad.push([x, y, floated(x, y), docked(x, y)]);
              assert.deepEqual(bad.slice(0, 5), [], 'the panel\'s ground, pixel for pixel, the window\'s');
            });
          }

          assert.deepEqual(errors, []);
          await context.close();
        });
      }

      await t.test('a theme without the contract keeps its own look: Margin\'s layer wholly under its ground', async () => {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const pkg = themeForPage(EXAMPLE);
        // The example with every rule that reads m-background taken out (whole lines of its source, as written), then
        // minified as Margin ships it.
        const source = readTheme(EXAMPLE).css;
        const bare = { ...pkg, css: minifyThemeCss(source.split('\n').filter((line) => !line.includes('[m-background]')).join('\n')) };
        assert.ok(source.includes('[m-background]') && pkg.css.includes('[m-background]') && !bare.css.includes('[m-background]'));
        assert.equal((await page.evaluate((p) => T.loadBuiltin(p, 'my-theme', []), bare)).ok, true);
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const shoot = async () => decodePng(await page.screenshot({ animations: 'disabled' }));
        const own = await shoot();
        await page.evaluate((b) => T.rtChange('setBackground', 'personal', b), { ...LIGHT, amount: 0.5, texture: 'dots' });
        await page.waitForTimeout(450);
        assert.equal((await page.evaluate(() => T.rtBackground())).shown, true, 'drawn (under the theme)');
        const withOne = await shoot();
        // (Every pixel but the page card's rounded corners' edge: there the layer's cut and the theme's spread are each
        // smoothed over part of a pixel, so a little of the background mixes in: the themes README says so.)
        const l = (await page.evaluate(() => T.rtLayouts())).at(-1)!;
        const r = l.radius + 6; // its outer corner (its border) and a pixel of smoothing round it
        const nearCorner = (x: number, y: number) => (x < l.left + r || x >= W - l.right - r) && (y < l.top + r || y >= H - l.bottom - r)
          && x > l.left - 8 && x < W - l.right + 8 && y > l.top - 8 && y < H - l.bottom + 8;
        const diff: unknown[] = [];
        for (let y = 0; y < H; y += 5) for (let x = 0; x < W; x += 5) if (!nearCorner(x, y) && !close(withOne(x, y), own(x, y), 0)) diff.push([x, y]);
        assert.deepEqual(diff.slice(0, 5), [], 'its own look, unchanged');
        await context.close();
      });
    } finally {
      await browser.close();
    }
  });
}
