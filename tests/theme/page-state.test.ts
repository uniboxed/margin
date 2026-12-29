// The page card's state in Margin.app's own window (ui/runtime.ts followPage, ui/host-app.ts pageState; DECISIONS.md
// "Margin's window in front of what it hosts"): Margin's window is in front of the app it hosts, so what each theme
// paints in and around the page's place is what's seen over that app. Checked on each built-in theme's own pixels, in
// Playwright's WebKit and Chromium, headless, every request refused, the page behind see-through (a screenshot with
// no background: its alpha is what the hosted window would show through):
// - `shown`: nothing painted in the page's place (alpha 0 across it, up to each edge and inside each rounded corner),
//   the theme's frame and the corners outside the curve painted (over the app), the rest of the window painted;
// - `loading`: the page card opaque, the theme's own loader in it with Margin's words, taking the pointer; back to
//   `shown` it's gone in at most 150 ms and the place is see-through again (each theme's own look, its motion and its
//   start-up skeleton: its own test file, through page-card.ts);
// - `empty`: the launcher, opaque;
// - a theme with no `page-loader` part gets Margin's default loader: over the page's place exactly, with its words,
//   fading out in at most 150 ms (at once with reduced motion);
// - a theme's own `page-loader` part in its `<m-page-loader>` is drawn instead of the default.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA, EXAMPLE, themesInScope } from './package.ts';
import { decodePng, cardPoints, px, W, H, APPS, ICONS, loaderFaded } from './page-card.ts';
import type { Harness } from './harness.ts';
import { parseColor } from '../../app/shared/ui/space-switch-motion.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = themesInScope([['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const);
const script = harnessScript();

// A built-in theme without its own loader: its `page-loader` part and its `<m-page-loader>` taken out (Margin's default then).
const withoutLoader = (dir: string) => {
  const pkg = themeForPage(dir);
  const html = pkg.html.replace(/<template m-part="page-loader">[\s\S]*?<\/template>/, '').replace(/<m-page-loader[^>]*><\/m-page-loader>/, '');
  assert.ok(html.length < pkg.html.length && !html.includes('m-page-loader') && !html.includes('m-part="page-loader"'), 'the part and its slot taken out');
  return { ...pkg, html };
};

for (const [engineName, engine] of ENGINES) {
  test(`the page card's state in Margin's own window, in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of THEMES) {
        await t.test(`${id}: shown is a hole with the frame and corners drawn around it; loading is opaque with the theme's loader; empty is the launcher`, async () => {
          const context = await browser.newContext({ viewport: { width: W, height: H } });
          const page = await context.newPage();
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          const loaded = await ev(([p, i]) => T.loadBuiltin(p, i, []), [themeForPage(dir), id] as const);
          assert.equal(loaded.ok, true);
          await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
          await page.waitForFunction(() => T.rtLayouts().length > 0);
          await ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.waitForFunction(() => document.querySelector('[m-page-state]') && !document.getAnimations().some((a) => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getTiming().iterations !== Infinity)); // (the card's own transitions, as it settles; what a list's scrolling drives, NeXTSTEP's scroller, always runs)
          await page.mouse.move(40, 450); // (over the sidebar: nothing of the theme's hover over the page's place)
          const l = (await ev(() => T.rtLayouts())).at(-1)!;
          const radii = (await ev(() => T.rtRadii())) ?? [];
          const box = { left: l.left, top: l.top, right: W - l.right, bottom: H - l.bottom };
          const shot = async () => decodePng(await page.screenshot({ omitBackground: true }));
          // Points of the page's place: a grid across it, just inside each edge, and just inside each rounded corner's curve.
          const { inside, onDiagonal } = cardPoints(box, radii);

          // ---- shown: the hole ----
          const first = await ev(() => T.rtPageState('shown'));
          assert.equal(first.attr, 'shown', `${id}: the root says shown`);
          assert.deepEqual(first.loader, { own: true, text: '' }, `${id}: the theme's own slot for its loader, empty (no default loader of Margin's)`);
          let at = await shot();
          const painted = inside.filter((p) => px(at, p)[3] !== 0);
          assert.deepEqual(painted, [], `${id}: shown: nothing painted in the page's place (alpha 0 at ${inside.length} points)`);
          // The frame around it: the nearest point outside each edge that the theme paints is within its frame (a
          // border, a gutter), and the whole window outside the page's place is painted.
          const ring: [number, number][] = [];
          for (const f of [0.25, 0.5, 0.75]) {
            const x = box.left + (box.right - box.left) * f, y = box.top + (box.bottom - box.top) * f;
            if (box.top >= 2) ring.push([x, box.top - 1.5]);
            if (H - box.bottom >= 2) ring.push([x, box.bottom + 0.5]);
            if (box.left >= 2) ring.push([box.left - 1.5, y]);
            if (W - box.right >= 2) ring.push([box.right + 0.5, y]);
          }
          const openRing = ring.filter((p) => px(at, p)[3] < 250);
          assert.deepEqual(openRing, [], `${id}: shown: the frame around the page's place is painted, over the app`);
          for (let i = 0; i < 4; i++) {
            const r = radii[i] ?? 0;
            if (r < 3) continue;
            const outside = px(at, onDiagonal(i, r * Math.SQRT2 - 0.8));
            assert.ok(outside[3] >= 250, `${id}: shown: corner ${i} (radius ${r}): painted outside its curve (alpha ${outside[3]}), over the app's square corner`);
          }
          const outsidePoints: [number, number][] = [];
          for (let x = 4; x < W; x += 61) for (let y = 4; y < H; y += 53) if (x < box.left - 1 || x > box.right + 1 || y < box.top - 1 || y > box.bottom + 1) outsidePoints.push([x, y]);
          const seeThrough = outsidePoints.filter((p) => px(at, p)[3] < 250);
          assert.deepEqual(seeThrough, [], `${id}: shown: nothing of the window see-through outside the page's place (${outsidePoints.length} points)`);
          const paints = await ev(() => T.rtAt(900, 450));
          assert.ok(paints != null, `${id}: the page's place read`);
          // What Margin.app is told its loader draws (the layout's `under`, read while shown): the ground it puts under
          // the page area as an item starts opening, before this page has drawn its loader (2026-12-09: Neubrutalism's
          // ink there a frame or two, black, as a swipe landed on a space whose tab was opening).
          const under = await ev(() => T.rtLoaderColor());

          // ---- loading: the card opaque, the theme's own loader ----
          const loading = await ev(() => T.rtPageState('loading', 'Safari'));
          assert.deepEqual([loading.attr, loading.loader?.own, loading.loader?.text.trim()], ['loading', true, 'Opening Safari…'], `${id}: loading: the root says so, the theme's own loader with Margin's words`);
          const lo = (await ev(() => T.rtLoader()))!;
          assert.ok(Math.abs(lo.left - box.left) <= 0.5 && Math.abs(lo.top - box.top) <= 0.5 && Math.abs(lo.width - (box.right - box.left)) <= 0.5 && Math.abs(lo.height - (box.bottom - box.top)) <= 0.5,
            `${id}: loading: the loader over the page's place exactly (${JSON.stringify(lo)} vs ${JSON.stringify(box)})`);
          assert.deepEqual([lo.opacity, lo.visibility, lo.pointer, parseFloat(lo.radius)], [1, 'visible', 'auto', radii[0] ?? 0], `${id}: loading: drawn at once, taking the pointer, the card's corners`);
          at = await shot();
          const open = inside.filter((p) => px(at, p)[3] < 250);
          assert.deepEqual(open, [], `${id}: loading: the page card opaque everywhere (whatever opens behind it isn't seen)`);
          // ...and that colour is the one its loader draws over most of the page's place, or none is said (the frame's
          // colour kept there, as before): three quarters of the points within 32 of it in each channel (its words and
          // marks aside, and a theme's own light over it: Liquid Glass's glows in the space's colour tint its card up to
          // ~50; the frame's ink this replaced was ~220 away).
          if (under != null) {
            const want = /^rgba?\(([^)]*)\)$/.exec(under)?.[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
            assert.ok(want?.length === 3 && want.every(Number.isFinite), `${id}: the loader's colour said as rgb() (${under})`);
            const same = inside.filter((p) => { const c = px(at, p); return c.slice(0, 3).every((v, i) => Math.abs(v - want![i]) <= 32); });
            assert.ok(same.length >= inside.length * 0.75, `${id}: loading: the loader draws the colour said for it (${under}) at ${same.length} of ${inside.length} points of the page's place`);
          }
          assert.equal(await ev(() => document.elementsFromPoint(900, 450).length > 0), true);
          const renamed = await ev(() => T.rtPageState('loading', 'Notes'));
          assert.equal(renamed.loader?.text.trim(), 'Opening Notes…', `${id}: another item opening: its name`);
          // (The keys an app reads as it starts still held, Margin.app's `keysHeld`: the same loader says to let go of them.)
          const held = await ev(() => T.rtPageState('loading', 'Music', null, { keys: ['⌥', '⌘'], app: 'Music' }));
          assert.equal(held.loader?.text.trim(), 'Let go of ⌥ ⌘ to open Music', `${id}: keys held as its app starts: the loader says to let go of them`);
          const heldBox = (await ev(() => T.rtLoader()))!;
          assert.deepEqual([heldBox.opacity, heldBox.visibility], [1, 'visible'], `${id}: keys held: the loader still drawn`);
          const letGo = await ev(() => T.rtPageState('loading', 'Music'));
          assert.equal(letGo.loader?.text.trim(), 'Opening Music…', `${id}: let go: its usual words again`);

          // ---- back to shown: faded out within 150 ms, the hole again ----
          await ev(() => T.rtPageState('shown'));
          const fading = (await ev(() => T.rtLoader()))!;
          // (BeOS, MS-DOS and Macintosh drew nothing part of the way: their card may go in one frame.)
          assert.ok(fading.pointer === 'none' && parseFloat(fading.transition) <= 0.15 && (parseFloat(fading.transition) > 0 || !['arcadia', 'my-theme'].includes(id)), `${id}: shown again: the card lets the pointer through at once and fades in at most 150 ms (${fading.transition})`);
          await loaderFaded(page, `${id}: shown again`);
          const gone = (await ev(() => T.rtLoader()))!;
          assert.deepEqual([gone.opacity, gone.visibility], [0, 'hidden'], `${id}: … and it's gone`);
          at = await shot();
          assert.deepEqual(inside.filter((p) => px(at, p)[3] !== 0), [], `${id}: shown again: nothing painted in the page's place`);

          // ---- loading again (a placing again, the next first open): opaque again at once, no fade in ----
          await ev(() => T.rtPageState('loading', 'Safari'));
          const back = (await ev(() => T.rtLoader()))!;
          assert.deepEqual([back.opacity, back.visibility, back.pointer], [1, 'visible', 'auto'], `${id}: loading again: the loader back at once`);
          await page.waitForTimeout(60);
          at = await shot();
          assert.deepEqual(inside.filter((p) => px(at, p)[3] < 250), [], `${id}: loading again: the page card opaque again`);
          await ev(() => T.rtPageState('shown'));
          await loaderFaded(page, `${id}: shown once more`);

          // ---- empty: the launcher, opaque ----
          const empty = await ev(() => T.rtPageState('empty'));
          assert.equal(empty.attr, 'empty');
          await page.waitForTimeout(300);
          at = await shot();
          assert.deepEqual(inside.filter((p) => px(at, p)[3] < 250), [], `${id}: empty: the launcher over the page's place, opaque`);
          assert.equal(await ev(() => T.rtShown('.launcher') || T.rtShown('.no-tabs')), true, `${id}: empty: the launcher drawn`); // (Ubuntu's says there's no tab)
          for (const mode of ['fullscreen', 'windowed'] as const) {
            await ev(mode => T.mountRuntime({ width: 1440, height: 900, container: 'document', mode,
              platform: { browser: 'safari', os: 'mac' }, hosted: true }), mode);
            await page.waitForFunction(() => T.rtLayouts().length > 0);
            await ev(() => T.rtPageState('outside', 'TextEdit', 'com.apple.TextEdit'));
            assert.equal(await page.locator('m-page-restore [m-restore-action]').textContent({ timeout: 2500 }),
              'Open in Margin', `what it does, in a ${mode} window too`);
          }
          await context.close();
        });
      }

      await t.test("a theme with no page-loader part: Margin's default loader, over the page's place exactly with its words, fading out in at most 150 ms", async () => {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const loaded = await ev(([p, i]) => T.loadBuiltin(p, i, []), [withoutLoader(ARCADIA), 'arcadia'] as const);
        assert.equal(loaded.ok, true);
        await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.waitForTimeout(350);
        await page.mouse.move(40, 450);
        const l = (await ev(() => T.rtLayouts())).at(-1)!;
        const radii = (await ev(() => T.rtRadii())) ?? [];
        const box = { left: l.left, top: l.top, right: W - l.right, bottom: H - l.bottom };
        const { inside } = cardPoints(box, radii);
        const shot = async () => decodePng(await page.screenshot({ omitBackground: true }));
        const first = await ev(() => T.rtPageState('shown'));
        assert.deepEqual([first.attr, first.loader], ['shown', null], 'shown: no loader in the tree until one is needed');
        const loading = await ev(() => T.rtPageState('loading', 'Safari'));
        assert.deepEqual([loading.attr, loading.loader], ['loading', { own: false, text: 'Opening Safari…' }], "loading: Margin's default loader with its words");
        const lo = (await ev(() => T.rtLoader()))!;
        assert.ok(Math.abs(lo.left - box.left) <= 0.5 && Math.abs(lo.top - box.top) <= 0.5 && Math.abs(lo.width - (box.right - box.left)) <= 0.5 && Math.abs(lo.height - (box.bottom - box.top)) <= 0.5,
          `loading: the loader over the page's place exactly (${JSON.stringify(lo)} vs ${JSON.stringify(box)})`);
        assert.deepEqual([lo.opacity, lo.visibility, lo.pointer, parseFloat(lo.radius)], [1, 'visible', 'auto', radii[0] ?? 0], "loading: drawn at once, taking the pointer, the card's corners");
        let at = await shot();
        assert.deepEqual(inside.filter((p) => px(at, p)[3] < 250), [], 'loading: the page card opaque everywhere');
        assert.equal((await ev(() => T.rtPageState('loading', 'Notes'))).loader?.text, 'Opening Notes…', 'another item opening: its name');
        await ev((apps) => T.rtApps(apps), APPS);
        await ev(() => T.rtPageState('loading', 'Notes', 'com.apple.Notes'));
        const icons = (await ev(() => T.rtLoaderIcons())).filter((i) => i.visible);
        assert.deepEqual(icons.map((i) => [i.src === ICONS.notes, i.complete, i.natural, i.size]), [[true, true, [64, 64], [32, 32]]], "the opening app's icon over the spinner, 32 px");
        await ev(() => T.rtPageState('loading', 'Example', 'com.apple.Safari'));
        assert.deepEqual((await ev(() => T.rtLoaderIcons())).filter((i) => i.visible).map((i) => i.src === ICONS.safari), [true], "a web item: Safari's icon");
        await ev(() => T.rtPageState('loading', 'Something', 'com.example.Gone'));
        assert.deepEqual((await ev(() => T.rtLoaderIcons())).filter((i) => i.visible), [], 'an app not installed: no icon, the spinner and the words');
        await ev(() => T.rtPageState('shown'));
        const fading = (await ev(() => T.rtLoader()))!;
        assert.ok(fading.pointer === 'none' && parseFloat(fading.transition) <= 0.15 && parseFloat(fading.transition) > 0, `shown again: the loader lets the pointer through at once and fades in at most 150 ms (${fading.transition})`);
        await loaderFaded(page, 'shown again');
        const gone = (await ev(() => T.rtLoader()))!;
        assert.deepEqual([gone.opacity, gone.visibility], [0, 'hidden'], "… and it's gone");
        at = await shot();
        assert.deepEqual(inside.filter((p) => px(at, p)[3] !== 0), [], "shown again: nothing painted in the page's place");
        await ev(() => T.rtPageState('loading', 'Safari'));
        const back = (await ev(() => T.rtLoader()))!;
        assert.deepEqual([back.opacity, back.visibility, back.pointer], [1, 'visible', 'auto'], 'loading again: the loader back at once');
        await page.waitForTimeout(60);
        at = await shot();
        assert.deepEqual(inside.filter((p) => px(at, p)[3] < 250), [], 'loading again: the page card opaque again');
        await ev(() => T.rtPageState('elsewhere', 'Notes', 'com.apple.Notes'));
        const away = (await ev(() => T.rtLoader()))!;
        assert.deepEqual([away.opacity, away.visibility, away.pointer, away.text.trim()], [1, 'visible', 'none', 'Notes is in another window. Click to show it here.'], 'in another window: the card and its words, the click the window\'s');
        await page.waitForTimeout(60);
        at = await shot();
        assert.deepEqual(inside.filter((p) => px(at, p)[3] < 250), [], 'in another window: opaque too, nothing behind it seen through its words');
        await context.close();
      });

      await t.test("reduced motion: Margin's default loader goes at once, and its spinner stands still", async () => {
        const context = await browser.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' });
        const page = await context.newPage();
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        await ev(([p, i]) => T.loadBuiltin(p, i, []), [withoutLoader(ARCADIA), 'arcadia'] as const);
        await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
        await ev(() => T.rtPageState('loading', 'Safari'));
        const spin = await ev(() => getComputedStyle((window as any).__rt.runtime.view.rootElement().querySelector('[m-loader-spin]')).animationName);
        assert.equal(spin, 'none');
        await ev(() => T.rtPageState('shown'));
        const lo = (await ev(() => T.rtLoader()))!;
        assert.deepEqual([lo.opacity, lo.visibility, parseFloat(lo.transition)], [0, 'hidden', 0]);
        await context.close();
      });

      await t.test("a theme's own page-loader part, in its <m-page-loader>: drawn instead of Margin's default, with Margin's words only", async () => {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const pkg = themeForPage(EXAMPLE);
        // (The example's own part, with words of the theme's own written into it.)
        const own = '<template m-part="page-loader"><div class="own-card"><span class="own-dot"></span><b class="own-words">{{pageLoader.label}}</b><i>Not the theme\'s to say</i></div></template>';
        const html = pkg.html.replace(/<template m-part="page-loader">[\s\S]*?<\/template>/, own);
        assert.ok(html.includes(own) && html.split('<m-page-loader').length === 2, 'one slot, the part swapped');
        pkg.html = html;
        const loaded = await ev(([p]) => T.loadBuiltin(p, 'my-theme', []), [pkg] as const);
        assert.equal(loaded.ok, true);
        await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
        const shown = await ev(() => T.rtPageState('shown'));
        assert.deepEqual([shown.attr, shown.loader], ['shown', { own: true, text: '' }], 'shown: its slot there, empty');
        const loading = await ev(() => T.rtPageState('loading', 'Maps'));
        assert.deepEqual(loading.loader, { own: true, text: 'Opening Maps…' }, "loading: the theme's part with Margin's label; the theme's own words dropped");
        assert.equal(await ev(() => (window as any).__rt.runtime.view.rootElement().querySelectorAll('m-page-loader').length), 1, "no default loader beside the theme's");
        await context.close();
      });

      await t.test('m-starting: on the root from its first frame until the state\'s data is drawn; never when the data is there at the first draw', async () => {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        await ev(([p, i]) => T.loadBuiltin(p, i, []), [themeForPage(ARCADIA), 'arcadia'] as const);
        await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, appWindow: true }));
        assert.equal(await ev(() => (window as any).__rt.runtime.view.rootElement().hasAttribute('m-starting')), false, 'the data there at the first draw: never starting');
        const late = await ev(() => T.rtStartLate());
        assert.deepEqual(late, { before: true, drawn: true, after: false }, 'no data at the first draw: starting until a frame after it is drawn');
        await context.close();
      });
    } finally {
      await browser.close();
    }
  });
}

// Margin's start screen (Tirth, 2026-11-19; ui/runtime.ts followStartup, HostedSession.swift resumeLast): while
// Margin's default browser gets ready, `<m-startup>` covers the whole window, opaque, above everything (the sidebar
// can't be pressed), each theme's own loader marks in it with no app's icon and no words; held up, what's wrong is said
// with Try Again and Continue Without Safari, each the host's to run, the marks standing still; gone once the start is over.
for (const [engineName, engine] of ENGINES) {
  test(`Margin's start screen, in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of THEMES) {
        await t.test(`${id}: the whole window, opaque, nothing under it pressable, its marks alone; held up: what's wrong and two choices; gone after`, async () => {
          const context = await browser.newContext({ viewport: { width: W, height: H } });
          const page = await context.newPage();
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          assert.equal((await ev(([p, i]) => T.loadBuiltin(p, i, []), [themeForPage(dir), id] as const)).ok, true);
          await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
          await page.waitForFunction(() => T.rtLayouts().length > 0);

          const on = await ev(() => T.rtStartup(null));
          assert.ok(on.el, `${id}: the start screen is there`);
          assert.deepEqual(on.el, { left: 0, top: 0, width: W, height: H }, `${id}: it covers the whole window`);
          assert.equal(on.attr, true, `${id}: the root says m-startup`);
          assert.deepEqual(on.onTop, [true, true, true, true, true], `${id}: it's on top everywhere (the sidebar, the page, each corner): nothing under it can be pressed`);
          assert.equal(on.allText, '', `${id}: no words, no app's name`);
          assert.equal(on.spin, 'none', `${id}: the theme's own marks, not Margin's default spinner`);
          assert.ok(['arcadia', 'my-theme'].includes(id) ? on.before && on.after : on.before || on.after, `${id}: the theme's loader marks drawn (::before and ::after)`);
          await page.waitForTimeout(150);
          const shot = decodePng(await page.screenshot({ omitBackground: true }));
          const clear = [[40, 450], [W / 2, 120], [W - 6, 6], [6, H - 6], [W - 6, H - 6], [W / 2, H - 40]].filter((p) => px(shot, p as [number, number])[3] !== 255);
          assert.deepEqual(clear, [], `${id}: opaque across the whole window`);

          const why = 'Safari is taking longer than usual to start.';
          const held = await ev((w) => T.rtStartup(w), why);
          assert.equal(held.text, why, `${id}: held up: what's wrong, said`);
          assert.deepEqual(held.buttons!.map((b) => [b.label, b.action]), [['Try Again', 'retry'], ['Continue Without Safari', 'skip']], `${id}: the two choices`);
          const moving = await page.locator('m-startup').evaluate((e) => [getComputedStyle(e), getComputedStyle(e, '::before'), getComputedStyle(e, '::after'), ...[...e.children].map((c) => getComputedStyle(c))].map((s) => s.animationName).filter((n) => n !== 'none'));
          assert.deepEqual(moving, [], `${id}: held up: nothing turns as if it were still getting ready`);
          assert.ok(held.buttons!.every((b) => b.inside), `${id}: both in the window`);
          for (const b of held.buttons!) await page.mouse.click(b.x, b.y);
          assert.deepEqual((await ev(() => T.rtPerformed())).filter((n) => n.startsWith('startup.')), ['startup.retry', 'startup.skip'], `${id}: each choice asked of the host`);

          // (Its default browser waiting for the keys an app reads as it starts: Margin's words under the marks.)
          const keys = await ev(() => T.rtStartup(null, { keys: ['⌥', '⌘'], app: 'Safari' }));
          assert.equal(keys.keys?.text, 'Let go of ⌥ ⌘ to open Safari', `${id}: keys held at the start: to let go of them`);
          assert.ok(keys.keys?.inside && keys.keys.onTop && keys.keys.visible, `${id}: those words in the window, seen (${JSON.stringify(keys.keys)})`);
          const both = await ev((w) => T.rtStartup(w, { keys: ['⌘'], app: 'Safari' }), why);
          assert.ok(both.keys?.apartFromStuck && both.text === why, `${id}: held up as well: the two never over each other (${JSON.stringify(both.keys)})`);

          const again = await ev(() => T.rtStartup(null));
          assert.equal(again.text, '', `${id}: no longer held up: the words and choices gone`);
          assert.equal(again.keys, null, `${id}: let go: those words gone`);
          assert.equal(again.buttons!.length, 0);
          const after = await ev(() => T.rtPageState('shown'));
          assert.equal(after.attr, 'shown');
          assert.equal(await ev(() => !!(window as any).__rt.runtime.view.rootElement().querySelector(':scope > m-startup') || (window as any).__rt.runtime.view.rootElement().hasAttribute('m-startup')), false, `${id}: the start over: the screen gone, the root's attribute too`);
          await context.close();
        });
      }
    } finally {
      await browser.close();
    }
  });
}

// The browser's copy slow while an item opens (docs/LINK-RESILIENCE.md §1 rule 8; ui/runtime.ts followSlow,
// ui/host-app.ts pageSlow): Margin's own `<m-page-slow>` over the page's place says "Safari is taking a while…", above whatever
// loader the theme draws, the same in every theme; gone once it's no longer slow, and never at Margin's start.
for (const [engineName, engine] of ENGINES) {
  test(`"Safari is taking a while…" over the loader, in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of THEMES) {
        await t.test(`${id}: said over the page's place, on top, while the copy is slow; gone after; never at the start`, async () => {
          const context = await browser.newContext({ viewport: { width: W, height: H } });
          const page = await context.newPage();
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          assert.equal((await ev(([p, i]) => T.loadBuiltin(p, i, []), [themeForPage(dir), id] as const)).ok, true);
          await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
          await page.waitForFunction(() => T.rtLayouts().length > 0);
          const l = (await ev(() => T.rtLayouts())).at(-1)!;

          const quiet = await ev(() => T.rtPageSlow(false));
          assert.equal(quiet.el, null, `${id}: loading, its copy not slow: nothing said`);
          const slow = await ev(() => T.rtPageSlow(true));
          assert.ok(slow.el, `${id}: said`);
          assert.equal(slow.text, 'Safari is taking a while…', `${id}: Margin's words`);
          assert.equal(slow.attr, true, `${id}: the root says m-page-slow`);
          assert.equal(slow.role, 'status', `${id}: read out as a status`);
          assert.ok(slow.shown && slow.onTop, `${id}: its words drawn, on top of the theme's loader`);
          assert.equal(slow.pointer, 'none', `${id}: it never takes the pointer`);
          const box = slow.el!;
          assert.ok(Math.abs(box.left - l.left) <= 1 && Math.abs(box.top - l.top) <= 1 && Math.abs(box.left + box.width - (W - l.right)) <= 1 && Math.abs(box.top + box.height - (H - l.bottom)) <= 1,
            `${id}: over the page's place (${JSON.stringify(box)} vs ${JSON.stringify(l)})`);
          const after = await ev(() => T.rtPageSlow(false));
          assert.equal(after.el, null, `${id}: no longer slow: gone`);
          assert.equal(after.attr, false, `${id}: the root's attribute too`);
          const start = await ev(() => T.rtPageSlow(true, true));
          assert.equal(start.el, null, `${id}: Margin's start: never the copy's slowness`);
          await context.close();
        });
      }
    } finally {
      await browser.close();
    }
  });
}

// The quiet loader (issue #43; margin-core session/quiet_loader.rs, ui/runtime.ts followQuiet, ui/host-app.ts
// pageQuiet): while a browser brings an open tab in front, Margin's own `<m-page-quiet>` covers the page's place in the
// page's colour, over whatever loader the theme draws, the same in every theme; its loader through after `after`
// seconds; gone at once when the loader isn't quiet any more; shown, it fades out and the theme's loader under it
// never fades; a split's panes each their own colour in their boxes.
for (const [engineName, engine] of ENGINES) {
  test(`the quiet loader over the theme's loader, in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of THEMES) {
        await t.test(`${id}: the page's colour over the page's place, on top; the loader through after its time; gone with the page shown`, async () => {
          const context = await browser.newContext({ viewport: { width: W, height: H } });
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (e) => errors.push(e.message));
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          assert.equal((await ev(([p, i]) => T.loadBuiltin(p, i, []), [themeForPage(dir), id] as const)).ok, true);
          await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true }));
          await page.waitForFunction(() => T.rtLayouts().length > 0);
          const l = (await ev(() => T.rtLayouts())).at(-1)!;
          const one = { after: 1, fills: [{ item: 't-x', color: '#123456' }] };

          const loud = await ev(() => T.rtPageQuiet('loading', null));
          assert.equal(loud.el, null, `${id}: a loader not quiet: none`);
          const q = await ev((v) => T.rtPageQuiet('loading', v), one);
          assert.ok(q.el, `${id}: drawn`);
          const box = q.el!;
          assert.ok(Math.abs(box.left - l.left) <= 1 && Math.abs(box.top - l.top) <= 1 && Math.abs(box.left + box.width - (W - l.right)) <= 1 && Math.abs(box.top + box.height - (H - l.bottom)) <= 1,
            `${id}: over the page's place (${JSON.stringify(box)} vs ${JSON.stringify(l)})`);
          assert.equal(q.color, 'rgb(18, 52, 86)', `${id}: the page's colour`);
          assert.deepEqual(q.onTop, [true, true, true, true, true], `${id}: on top of the theme's loader across the place`);
          assert.equal(q.pointer, 'none', `${id}: it never takes the pointer`);
          assert.equal(q.attr, true, `${id}: the root says m-page-quiet`);
          assert.equal(q.delay, 1000, `${id}: the loader let through after its time`);
          const unknown = await ev(() => T.rtPageQuiet('loading', { after: 1, fills: [{ item: 't-x', color: null }] }));
          assert.ok(unknown.el && unknown.color !== 'rgb(18, 52, 86)' && !/rgba\(.*, 0\)$/.test(unknown.color!), `${id}: a colour not known: the theme's loader's, opaque (${unknown.color})`);
          // (Whatever way it's written back: Material's and NeXTSTEP's `color(srgb …)` was taken for none, 2026-12-28.)
          const card = await ev(() => getComputedStyle(document.querySelector('m-page-loader')!).backgroundColor), [ca, cb] = [card, unknown.color!].map(parseColor);
          assert.ok(ca && cb && ca.every((v, i) => Math.abs(v - cb[i]) <= 1), `${id}: the loader's own (${card}, ${unknown.color})`);
          const off = await ev(() => T.rtPageQuiet('loading', null));
          assert.equal(off.el, null, `${id}: not quiet any more while loading: gone at once`);
          assert.equal(off.attr, false, `${id}: the root's attribute too`);

          // Shown meanwhile: it fades out over the page, the theme's loader under it never fading; then gone.
          await ev((v) => T.rtPageQuiet('loading', v), one);
          const shown = await ev(() => T.rtPageQuiet('shown', null));
          assert.ok(shown.el && shown.leaving, `${id}: fading out`);
          assert.equal(shown.loaderFade, 0, `${id}: the theme's loader gone at once under it`);
          await page.waitForFunction(() => T.rtPageQuiet('shown', null).el === null); // (its fade over: gone)
          const gone = await ev(() => T.rtPageQuiet('shown', null));
          assert.equal(gone.el, null, `${id}: gone after its fade`);
          assert.equal(gone.attr, false, `${id}: the root's attribute too`);
          assert.ok(gone.loaderFade >= 0, `${id}: the theme's own fades back`);

          // Its time over while still loading: faded, gone, the loader through; drawn again (anything else changing), never
          // again for that wait; a new wait's fills (new ones from the app): a new one.
          await ev((v) => T.rtPageQuiet('loading', v), { after: 0.2, fills: one.fills });
          await page.waitForFunction(() => T.rtPageQuiet('loading', 'same').el === null); // (its time over: faded, gone)
          const over = await ev(() => T.rtPageQuiet('loading', 'same'));
          assert.equal(over.el, null, `${id}: its time over: gone, the loader through`);
          assert.equal(over.attr, false, `${id}: the root's attribute too`);
          const again = await ev(() => T.rtPageQuiet('loading', 'same'));
          assert.equal(again.el, null, `${id}: drawn again: never again for that wait`);
          const next = await ev((v) => T.rtPageQuiet('loading', v), one);
          assert.ok(next.el, `${id}: a new wait's fills: drawn`);

          // A split's panes: each its item's colour in its pane's box (the page's own pane ids), the rest the theme's.
          await ev(() => T.rtPageQuiet('shown', null));
          await page.waitForFunction(() => T.rtPageQuiet('shown', null).el === null); // (its fade over: gone)
          const tabs = (await ev(() => T.rtTodayIds(2))) as number[];
          await ev((tb) => T.rtSplit(tb), tabs);
          await page.waitForFunction(() => T.rtSplitTree().panes.length === 2); // (the split laid out)
          const tree = await ev(() => T.rtSplitTree());
          if (tree.panes.length === 2) {
            const two: { after: number, fills: { item: string, color: string | null }[] } = { after: 1, fills: [{ item: String(tabs[0]), color: '#ff0000' }, { item: String(tabs[1]), color: '#0000ff' }] };
            const split = await ev((v) => T.rtPageQuiet('loading', v), two);
            assert.equal(split.fills?.length, 2, `${id}: a fill for each pane`);
            const byId = new Map(tree.panes.map((p) => [p.id, p]));
            for (const [i, color] of [[0, 'rgb(255, 0, 0)'], [1, 'rgb(0, 0, 255)']] as const) {
              const f: { left: number, top: number, width: number, height: number, color: string } = split.fills![i];
              const p = byId.get(String(tabs[i]))!;
              assert.ok(Math.abs(f.left - p.left) <= 1 && Math.abs(f.top - p.top) <= 1 && Math.abs(f.width - p.width) <= 1 && Math.abs(f.height - p.height) <= 1,
                `${id}: pane ${i}'s fill in its box (${JSON.stringify(f)} vs ${JSON.stringify(p)})`);
              assert.equal(f.color, color, `${id}: pane ${i}'s colour`);
            }
          } else {
            assert.fail(`${id}: the split's two panes laid out (${tree.panes.length})`);
          }

          // Margin's start: never.
          await ev(() => T.rtPageQuiet('shown', null));
          await page.waitForFunction(() => T.rtPageQuiet('shown', null).el === null); // (its fade over: gone)
          const start = await ev((v) => T.rtPageQuiet('loading', v, true), one);
          assert.equal(start.el, null, `${id}: Margin's start: its own screen, never the fill`);
          assert.deepEqual(errors, [], `${id}: no page errors`);
          await context.close();
        });
      }
    } finally {
      await browser.close();
    }
  });
}
