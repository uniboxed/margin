// A space sliding in (the themes README, "A space sliding in") in Neubrutalism, Pixel, Liquid Glass and Material, as
// Arcadia's own test checks it there (arcadia.test.ts): in real engines, Playwright's WebKit and Chromium, headless,
// every network request refused. Held part of the way (the fingers resting), each case checked as drawn: the ground
// round the page card goes from this space's toward the one coming in as far as it's come (its colour, the theme's
// default for none, its own light or dark), and lands on the one it slid toward; to a background from none the ground
// gives way to it, from one to none it comes in over it; the copy of the space coming in is in its own light or dark
// from the start. And the copies of a theme's light and dark the copy uses (Pixel's, Material's) are the root's own.
// `npm run test:theme`.
// (Tirth, 2026-12-08: the ground changed sliding from Arcadia to Neubrutalism, never between the other themes: only
// Arcadia drew the slide's colours.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, NEO, PIXEL, GLASS, MATERIAL } from './package.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

// What the harness puts on the page's window (harness.ts), as the page functions below read it.
declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
// Each theme: its package, the element a sideways swipe drags (Margin's m-swipe: the copy goes in it), where the fingers
// go, the space's name in the part that slides (its copy's and this one's), and the panel out over the page (null: not
// the ground's colour, Liquid Glass's glass), and the sidebar's own panel when it's beside the page (null: none, on the
// window's ground).
const THEMES = [
  { id: 'neubrutalism', dir: NEO, side: '.column', grip: '.space-name', name: '.space-name', float: '.sidebar', panel: null },
  { id: 'pixel', dir: PIXEL, side: '.column', grip: '.space-name', name: '.space-name', float: '.sidebar', panel: null },
  { id: 'liquid-glass', dir: GLASS, side: '.column', grip: '.space-name', name: '.space-name', float: null, panel: '.panel' },
  { id: 'material', dir: MATERIAL, side: '.margin-sidebar', grip: '.space-title .title', name: null, float: '.margin-sidebar', panel: null },
] as const;

for (const theme of THEMES) {
  for (const [name, engine] of ENGINES) {
    test(`${theme.id}: a space sliding in, in ${name}`, { skip: absent(engine) }, async (t) => {
      const browser = await engine.launch();
      t.after(() => browser.close());
      const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
      await page.route('**/*', (r) => r.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, A = undefined>(fn: (a: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as any, arg) as Promise<R>;
      await ev(([p, id]) => T.loadBuiltin(p, id), [themeForPage(theme.dir), theme.id] as const);
      // (Fingers resting mid-swipe are held 2 s before it's taken as a lift: on a loaded Mac one step here can take longer,
      // and the swipe let itself go mid-check (CI, 2026-12-09: past halfway at "0.3", nothing blended at "0.6"). Held for
      // the whole test: these steps say when the fingers lift.)
      await ev((ms) => T.rtSwipeHeldMax(ms), scaled(120_000));

      // A colour as sRGB bytes and alpha (each engine writes color-mix its own way).
      const rgba = (css: string) => ev((c) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1;
        const g = cv.getContext('2d', { willReadFrequently: true })!; g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1);
        return [...g.getImageData(0, 0, 1, 1).data];
      }, css);
      const off = (a: number[], b: number[]) => Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - b[i])));
      const lum = (c: number[]) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
      // The colour p of the way from a to b (sRGB, as the themes mix it).
      const between = (a: number[], b: number[], p: number) => a.slice(0, 3).map((v, i) => v + (b[i] - v) * p);
      const read = () => ev(([side, nameSel, float]) => {
        const r = (window as any).__rt.runtime.view.rootElement() as HTMLElement;
        // (The page card's spread, its last shadow: the ground round it.)
        const shadows = getComputedStyle(document.querySelector('.page')!).boxShadow.split(/,(?![^(]*\))/);
        const spread = shadows[shadows.length - 1] ?? '';
        const ghost = document.querySelector(`${side} .m-swipe-ghost`) as HTMLElement | null;
        const ghostName = nameSel ? ghost?.querySelector(nameSel) ?? (ghost?.matches(nameSel) ? ghost : null) : ghost;
        const own = nameSel ? [...document.querySelectorAll(`${side} ${nameSel}`)].find((e) => !e.closest('.m-swipe-ghost')) : document.querySelector(`${side} .space-pane:not(.m-swipe-ghost)`);
        const panel = float ? document.querySelector(float) : null;
        return {
          p: r.style.getPropertyValue('--m-space-blend'), color: r.style.getPropertyValue('--m-space-blend-color'),
          appearance: r.getAttribute('m-space-blend-appearance'), past: r.hasAttribute('m-space-blend-past'), bg: r.hasAttribute('m-space-blend-background'),
          ground: /(rgba?|color|oklab|oklch|lab|lch)\([^)]*\)|transparent/.exec(spread)?.[0] ?? '',
          ghost: ghostName ? getComputedStyle(ghostName).color : null, own: own ? getComputedStyle(own).color : null,
          panel: panel ? getComputedStyle(panel).backgroundColor : null,
        };
      }, [theme.side, theme.name, theme.float] as const);
      // Held as far as `f` of the way, the fingers resting (let go then, it settles to the nearer space, no flick).
      // (Held further: the same fingers, on from where they rest.)
      const hold = async (f: number, further = false) => {
        if (!further) await ev(() => T.rtWheelPhase('began'));
        // (A little at a time until it's come that far: how far the fingers take it is each theme's.)
        const blend = () => ev(() => Number((window as any).__rt.runtime.view.rootElement().style.getPropertyValue('--m-space-blend') || '0'));
        for (let i = 0; i < 400 && await blend() < f; i++) await ev((g) => T.rtTrackpadRun(g, [10]), theme.grip);
        assert.ok(await blend() >= f, `came ${f} of the way: ${await blend()} ${await ev((side) => JSON.stringify([(window as any).__rt.runtime.vm.space.id, document.querySelector(side)!.className, T.rtBackground().sets.length, document.querySelector('.m-swipe-ghost') ? 1 : 0]), theme.side)}`);
        await ev((s) => T.rtSwipeTrace(s, 200), theme.side);
        return read();
      };
      // (Settled, as a letting go or a switch ends: the space it's on, nothing sliding, no copy, nothing blended.)
      const settled = async (to: string) => {
        await page.waitForFunction(([s, side]) => { const el = document.querySelector(side)!; return (window as any).__rt.runtime.vm.space.id === s && !T.rtUi().switchingTo && !el.classList.contains('m-swiping') && !el.classList.contains('m-settling') && !document.querySelector('.m-swipe-ghost') && !(window as any).__rt.runtime.view.rootElement().hasAttribute('m-space-blend-appearance'); }, [to, theme.side] as const, { timeout: scaled(3000) })
          .catch(async (e) => { throw new Error(`not settled on ${to}: ${await ev((side) => JSON.stringify([(window as any).__rt.runtime.vm.space.id, document.querySelector(side)!.className, (window as any).__rt.runtime.view.rootElement().getAttribute('m-space-blend-appearance')]), theme.side)} (${e.message})`); });
      };
      // (Let go: the fingers lift. A lift is told only after a swipe: one told after a switch reaches the next swipe's
      // first moves a frame late, and lets that one go.)
      const letGo = async (to: string) => { await ev(() => T.rtWheelPhase('ended')); await settled(to); };
      const back = async (front: string) => { await ev((s) => T.rtDispatch('space.switch', s), front); await settled(front); };
      // (A landed ground or panel read once it's drawn: their colours change with a transition as the space lands or the
      // light and dark change, read mid-way otherwise.)
      const still = (sel: string | null) => page.waitForFunction((sel) => !(sel ? document.querySelector(sel) : null)?.getAnimations().some((a) => a.playState === 'running'), sel, { timeout: scaled(3000) });
      const groundNow = async () => { await still('.page'); return rgba((await read()).ground); };
      // What the docked sidebar draws of its own (itself and what holds it, up to the root): a fill there lies over the
      // card's spread, the ground, painted twice where the ground is see-through (a slide to or from a background), the
      // sidebar a different colour from the card's other edges (Tirth, 2026-12-10, Material). Each one drawing, named.
      const ownFill = () => ev((side) => {
        const root = (window as any).__rt.runtime.view.rootElement() as HTMLElement;
        const out: string[] = [];
        for (let el = document.querySelector(side) as HTMLElement | null; el && el !== root; el = el.parentElement) {
          const cs = getComputedStyle(el);
          // (Its alpha: `rgba(r, g, b, a)`, or `… / a)` as an engine writes color-mix's; none written: opaque.)
          const c = cs.backgroundColor.trim();
          const a = c === 'transparent' ? '0' : /\/\s*([\d.]+%?)\s*\)$/.exec(c)?.[1] ?? /^rgba\((?:[^,]+,){3}\s*([\d.]+)\s*\)$/.exec(c)?.[1] ?? '1';
          if ((a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a)) > 0 || cs.backgroundImage !== 'none') out.push(`${el.tagName.toLowerCase()}.${el.className}: ${cs.backgroundColor} ${cs.backgroundImage}`);
        }
        return out;
      }, theme.side);
      const panelNow = async () => { await still(theme.float); return rgba((await read()).panel!); };
      const mount = async (settings: unknown = null) => {
        await ev((s) => T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', settings: s as any, replies: { setSpace: { shown: null } } }), settings);
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        const ids = await ev(() => [...(window as any).__rt.mock.state.spaces].map((s: any) => s.id as string));
        const front = (await ev(() => T.rtVmFull())).space as string;
        return { front, next: ids[ids.indexOf(front) + 1] };
      };

      await t.test('toward a space of its own dark, its default colour, a background from none and none from one', async () => {
        const { front, next } = await mount();
        // 1. Dark alone (no colours drawn): its copy's words in its dark from the start, the ground on its way there.
        await ev((s) => T.rtChange('setBackground', s, { colors: [], intensity: 0.5, appearance: 'dark' }), next);
        const fromLight = await groundNow();
        let at = await hold(0.3);
        assert.deepEqual([at.appearance, at.past, at.bg], ['dark', false, false], `its own dark, short of halfway ${JSON.stringify(at)}`);
        assert.ok(at.ghost && at.own && lum(await rgba(at.ghost)) - lum(await rgba(at.own)) > 0.35, `its copy's words light, this one's dark: ${at.ghost} ${at.own}`);
        at = await hold(0.6, true);
        assert.ok(at.past, 'past halfway');
        const mid = await rgba(at.ground), p = parseFloat(at.p);
        await letGo(next);
        // (Margin.app's web view takes the space's dark as it lands: the page's own then.)
        await page.emulateMedia({ colorScheme: 'dark' });
        const darkLanded = await groundNow();
        assert.ok(off(darkLanded, fromLight) > 40, `a dark ground to land on (${fromLight} → ${darkLanded})`);
        assert.ok(off(mid, between(fromLight, darkLanded, p)) <= 3, `the ground ${p} of the way to the one it lands on (${fromLight} · ${mid} · ${darkLanded})`);
        await page.emulateMedia({ colorScheme: 'light' });
        await back(front);

        // 2. No colour of its own: toward the theme's default, as it lands.
        await ev((s) => { (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).color = ''; T.rtChange('setBackground', s, null); }, next);
        at = await hold(0.6);
        assert.deepEqual([at.color, at.appearance], ['', 'light'], `no colour given: the theme's default ${JSON.stringify(at)}`);
        const mid2 = await rgba(at.ground), p2 = parseFloat(at.p);
        await letGo(next);
        const defaultLanded = await groundNow();
        assert.ok(off(mid2, between(fromLight, defaultLanded, p2)) <= 3, `the ground ${p2} of the way to the default's (${fromLight} · ${mid2} · ${defaultLanded})`);
        await back(front);

        // 3. From none to one with a background: the ground gives way to it as far as it's come; let go a little way in, back.
        // (These themes' swipe goes on to the next space from 30% of the way: shared/space-swipe.ts COMMIT_FRACTION.)
        await ev((s) => T.rtChange('setBackground', s, { colors: ['#2a6f97'], intensity: 0.6, texture: 'grain', amount: 0.5, appearance: 'dark' }), next);
        at = await hold(0.2);
        assert.ok(at.bg, `its background drawn ${JSON.stringify(at)}`);
        if (!theme.panel) assert.deepEqual(await ownFill(), [], 'beside the page, the sidebar draws no fill over the ground going to a background');
        const alpha = (await rgba(at.ground))[3] / 255;
        assert.ok(Math.abs(alpha - (1 - parseFloat(at.p))) < 0.03, `the ground ${alpha} of the way there at ${at.p}`);
        await letGo(front);
        assert.ok(!(await ev(() => T.rtBackground())).shown, 'back: nothing drawn');

        // 4. From one with a background to one without: its ground comes in over the background as far as it's come.
        await ev(([a, b]) => { T.rtChange('setBackground', b, null); T.rtChange('setBackground', a, { colors: ['#e9a23b'], intensity: 0.5, appearance: 'light' }); }, [front, next] as const);
        await page.waitForFunction(() => T.rtBackground().sets.length === 1, null, { timeout: scaled(3000) });
        at = await hold(0.2);
        const over = await rgba(at.ground);
        if (!theme.panel) assert.deepEqual(await ownFill(), [], 'beside the page, the sidebar draws no fill over the ground coming from a background');
        // (Its colour as stored, times its alpha: read back at a low alpha one stored level is 255 / alpha apart.)
        const premul = (c: number[], a: number) => c.slice(0, 3).map((v) => v * a / 255);
        const offAt = Math.max(...premul(over, over[3]).map((v, i) => Math.abs(v - premul(defaultLanded, over[3])[i])));
        assert.ok(!at.bg && Math.abs(over[3] / 255 - parseFloat(at.p)) < 0.03 && offAt <= 1.5, `the default's ground ${over} at ${at.p} (${defaultLanded})`);
        await letGo(front);
        await ev((s) => T.rtChange('setBackground', s, null), front);
        await ev(() => T.unmountRuntime());
      });

      // (Tirth, 2026-12-09: swiping in Neubrutalism, the rows cut short of the window's edge and the page card, an empty
      // strip each side: the slide was cut at its column's edges, inside the sidebar's slot.)
      await t.test('the slide shown across the sidebar\'s whole slot: out to the window\'s edge and the page card, or its own panel', async () => {
        // Where the moving part is cut, left and right (its clip-path's inset, else its overflow's padding box), and
        // where it should be: beside the page, its own panel's edges or the window's edge and the page card; out over
        // the page, its panel's inside (its padding box).
        const reach = (out: boolean) => ev(([side, panel, float, out]) => {
          const el = document.querySelector(side) as HTMLElement, r = el.getBoundingClientRect(), cs = getComputedStyle(el);
          const inset = /^inset\(([^)]*)\)/.exec(cs.clipPath);
          let cut: number[] | null = null;
          if (inset) { const [t, right = t, , left = right] = inset[1].trim().split(/\s+/).map(parseFloat); cut = [r.left + left, r.right - right]; }
          else if (cs.overflowX === 'clip' || cs.overflowX === 'hidden') cut = [r.left + el.clientLeft, r.left + el.clientLeft + el.clientWidth];
          const box = (sel: string, inner: boolean) => { const n = document.querySelector(sel) as HTMLElement, b = n.getBoundingClientRect(); return inner ? [b.left + n.clientLeft, b.left + n.clientLeft + n.clientWidth] : [b.left, b.right]; };
          const want = out ? box(float!, true) : panel ? box(panel, false) : [0, (window as any).__rt.runtime.view.measurePageOuter().left];
          return { cut, want };
        }, [theme.side, theme.panel, theme.float, out] as const);
        const near = (a: number[] | null, b: number[]) => !!a && Math.abs(a[0] - b[0]) <= 0.5 && Math.abs(a[1] - b[1]) <= 0.5;
        // (Tirth, 2026-12-09, after: the space coming in drawn right against this one, its tab count against this
        // one's name, its Clear button against this one's.) Each space its own page: the copy coming in a whole slot
        // further on, part for part, and at least 16 px clear of this space's parts.
        const apart = () => ev((side) => {
          const all = [...document.querySelectorAll(`${side} [data-swipe-pane], ${side} .space-pane, ${side} .swipes`)] as HTMLElement[];
          const own = all.filter((n) => !n.classList.contains('m-swipe-ghost')).map((n) => n.getBoundingClientRect());
          const copy = all.filter((n) => n.classList.contains('m-swipe-ghost')).map((n) => n.getBoundingClientRect());
          // (And each copy laid out as its part: the same box, the same room inside it. Tirth, 2026-12-09, after: the
          // copy's Clear button nearer the page card than this space's, then jumping back as it landed: a padded
          // part, sized by its content box, drawn wider by its padding.)
          const ownEl = all.filter((n) => !n.classList.contains('m-swipe-ghost')), copyEl = all.filter((n) => n.classList.contains('m-swipe-ghost'));
          const sizes = copyEl.map((c, i) => [c.offsetWidth - ownEl[i].offsetWidth, c.offsetHeight - ownEl[i].offsetHeight, c.clientWidth - ownEl[i].clientWidth, c.clientHeight - ownEl[i].clientHeight]);
          return { by: copy.map((c, i) => c.left - own[i].left), gap: Math.min(...copy.map((c) => c.left)) - Math.max(...own.map((o) => o.right)), n: [own.length, copy.length], sizes };
        }, theme.side);
        const { front } = await mount();
        await hold(0.2);
        const docked = await reach(false);
        assert.ok(near(docked.cut, docked.want), `beside the page: cut at ${JSON.stringify(docked.cut)}, its slot ${JSON.stringify(docked.want)}`);
        const room = await apart();
        assert.ok(room.n[0] > 0 && room.n[0] === room.n[1], `this space's parts and the copy's: ${room.n}`);
        assert.ok(room.by.every((d) => Math.abs(d - room.by[0]) < 0.5) && room.by[0] >= docked.want[1] - docked.want[0] - 0.5, `the copy a whole slot on (${docked.want[1] - docked.want[0]} px): ${room.by}`);
        assert.ok(room.gap >= 16 - 0.5, `the copy clear of this space: ${room.gap} px`);
        assert.ok(room.sizes.every((d) => d.every((v) => v === 0)), `each copy laid out as its part (width, height, inside width, inside height apart): ${JSON.stringify(room.sizes)}`);
        await letGo(front);
        assert.ok(!(await ev((side) => (document.querySelector(side) as HTMLElement).style.clipPath, theme.side)), 'nothing cut once it\'s settled');
        await ev(() => T.unmountRuntime());
        if (!theme.float) return;
        await mount({ sidebarPinnedOpen: false });
        await ev(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForFunction((f) => getComputedStyle(document.querySelector(f)!).visibility === 'visible', theme.float);
        await hold(0.2);
        const over = await reach(true);
        assert.ok(near(over.cut, over.want), `out over the page: cut at ${JSON.stringify(over.cut)}, its panel's inside ${JSON.stringify(over.want)}`);
        await letGo(front);
        await ev(() => T.unmountRuntime());
      });

      if (theme.float) {
        await t.test('the sidebar out over the page: its panel toward the dark one\'s as far as it\'s come', async () => {
          const { front, next } = await mount({ sidebarPinnedOpen: false });
          await ev(() => T.rtSetUi({ sidebar: 'peek' }));
          await ev((s) => T.rtChange('setBackground', s, { colors: [], intensity: 0.5, appearance: 'dark' }), next);
          await page.waitForFunction((f) => getComputedStyle(document.querySelector(f)!).visibility === 'visible', theme.float);
          const from = await panelNow();
          const at = await hold(0.5);
          const mid = await rgba(at.panel!), p = parseFloat(at.p);
          await letGo(next);
          await page.emulateMedia({ colorScheme: 'dark' });
          await ev(() => T.rtSetUi({ sidebar: 'peek' }));
          const landed = await panelNow();
          assert.ok(off(landed, from) > 40 && off(mid, between(from, landed, p)) <= 3, `the panel ${p} of the way (${from} · ${mid} · ${landed})`);
          await page.emulateMedia({ colorScheme: 'light' });
          await back(front);
          await ev(() => T.unmountRuntime());
        });
      }
    });
  }
}

// The copy's light and dark (.m-swipe-ghost) where a theme keeps its dark in a media query: the root's own, value for value.
test('Pixel and Material: the copy of a space sliding in, the same light and dark as the root\'s own', () => {
  const decls = (block: string) => new Map([...block.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().replace(/\s+/g, ' ')]));
  const blockIn = (css: string) => (start: string, from = 0) => { const i = css.indexOf(start, from); assert.ok(i >= 0, start); const open = css.indexOf('{', i); return css.slice(open + 1, css.indexOf('}', open)); };
  const same = (copy: Map<string, string>, of: Map<string, string>, what: string, min: number) => {
    assert.ok(copy.size >= min, `${what}: ${copy.size}`);
    for (const [k, v] of copy) assert.equal(v, of.get(k), `${what} ${k}`);
  };
  const pixel = readFileSync(new URL('../../app/shared/ui/themes/pixel/theme.css', import.meta.url), 'utf8');
  const px = blockIn(pixel);
  const pxLight = decls(px('.pixel {\n')), pxDark = decls(px('@media (prefers-color-scheme: dark) {\n  .pixel {'));
  const pxGhostLight = decls(px('.pixel[m-space-blend-appearance="light"] .m-swipe-ghost, .pixel[m-space-blend-past][m-space-blend-appearance="light"] .sidebar {'));
  const pxGhostDark = decls(px('.pixel[m-space-blend-appearance="dark"] .m-swipe-ghost, .pixel[m-space-blend-past][m-space-blend-appearance="dark"] .sidebar {'));
  same(pxGhostLight, pxLight, 'Pixel light', 25);
  same(pxGhostDark, pxDark, 'Pixel dark', 25);
  for (const k of pxDark.keys()) if (!['--ground', '--dots'].includes(k)) assert.ok(pxGhostDark.has(k), `Pixel's copy's dark has ${k}`);
  for (const k of pxLight.keys()) if (pxDark.has(k) && !['--ground', '--dots'].includes(k)) assert.ok(pxGhostLight.has(k), `Pixel's copy's light has ${k}`);

  const material = readFileSync(new URL('../../app/shared/ui/themes/material/theme.css', import.meta.url), 'utf8');
  const m3 = blockIn(material);
  const media = material.indexOf('@media (prefers-color-scheme: dark) {\n  .m3 {');
  const mDark = decls(m3('.m3 {', media));
  const sup = material.indexOf('@supports (color: oklch(from red l c h)) {\n  .m3, ');
  const mSupDark = decls(m3('.m3 {', material.indexOf('@media (prefers-color-scheme: dark)', sup)));
  const GD = '.m3[m-space-blend-appearance="dark"] .margin-sidebar .m-swipe-ghost, .m3[m-space-blend-past][m-space-blend-appearance="dark"] .margin-sidebar {';
  const first = material.indexOf(GD), second = material.indexOf(GD, first + 1);
  assert.ok(first > 0 && second > first, 'Material\'s dark copies');
  same(decls(m3(GD, first)), mDark, 'Material dark', 20);
  same(decls(m3(GD, second)), mSupDark, 'Material dark (relative colours)', 7);
  for (const k of mDark.keys()) assert.ok(decls(m3(GD, first)).has(k), `Material's copy's dark has ${k}`);
});
