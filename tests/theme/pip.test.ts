// Picture in picture's page (app/shared/ui/pip.ts, its floating panel's: docs/PICTURE-IN-PICTURE.md), in real engines
// (Playwright's WebKit and Chromium, headless, nothing loaded), its panel a stand-in that records where it's put: where
// it opens, a drag thrown to a corner on its spring, a drag let go anywhere staying there, onto another display, tucked
// past an edge and brought back, two fingers moving it and leaving it where they lift, a pinch resizing it (the app's
// magnify as a scale: about the fingers, or out of its corner), its size classes, the pointer's place as the app says
// it, its buttons said to the app, its close, its place kept for the next one, and real H.264 frames decoded into its canvas where the engine
// encodes them (WebKit; Playwright's Chromium has no H.264). Its motion's numbers are pip-motion.ts's (tests/pip.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { scaled } from '../support/wait.ts';
import { PIP, sizeClass } from '../../app/shared/ui/pip-motion.ts';
import { themePackage } from '../../scripts/build.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const bundle = buildSync({
  stdin: { contents: `import { createPip } from './pip.ts'; globalThis.createPip = createPip;`, resolveDir: fileURLToPath(new URL('../../app/shared/ui/', import.meta.url)), sourcefile: 'entry.ts', loader: 'ts' },
  bundle: true, format: 'iife', write: false, target: 'es2022',
}).outputFiles[0].text;

const hostPage = buildSync({ entryPoints: [fileURLToPath(new URL('../../app/shared/host/pip.ts', import.meta.url))], bundle: true, format: 'iife', write: false, target: 'es2022' }).outputFiles[0].text;

// Two displays' visible frames (points from the top left of the main display): the main one under its menu bar and
// above its Dock, and a second to its right.
const MAIN = { left: 0, top: 25, width: 1512, height: 870 };
const SECOND = { left: 1512, top: 0, width: 1920, height: 1050 };
const W = Math.round(Math.min(PIP.defaultMax, Math.max(PIP.defaultMin, MAIN.width * PIP.defaultShare)));
const H = Math.round(W / (16 / 9));

for (const [name, engine] of ENGINES) {
  test(`picture in picture in ${name}: its panel opens in its display's bottom right corner, thrown to a corner, left anywhere, onto another display, tucked, two fingers, pinched, its size classes, its buttons and close, its place kept`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      // (Wide enough for a drag's every move to stay in the page: only the pointer's moves matter, the panel being a stand-in.)
      const context = await browser.newContext({ viewport: { width: 3600, height: 1200 } });
      await context.route('**/*', (route) => route.abort());
      const page = await context.newPage();
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: bundle });
      await page.evaluate((screens) => {
        const w = window as any;
        w.performed = [];
        w.frames = [];
        w.shownSaid = [];
        w.kept = [];
        const clock = w.dragClock = { sample: null as number | null, offset: 0 };
        w.pip = w.createPip({ doc: document, perform: (n: string, a: unknown) => w.performed.push([n, a ?? null]), screens: () => screens,
          now: () => clock.sample ?? performance.now() + clock.offset,
          moveTo: (b: any) => w.frames.push(b), shown: (on: boolean) => w.shownSaid.push(on), keep: (p: unknown) => w.kept.push(JSON.parse(JSON.stringify(p))) });
        w.pip.show({ id: 3, title: 'A film', host: 'video.example', manual: false, playing: true, time: 12, duration: 300, aspect: 16 / 9 });
      }, [MAIN, SECOND]);
      const box = () => page.evaluate(() => { const b = (window as any).pip.state().box; return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; });
      const state = () => page.evaluate(() => (window as any).pip.state());
      const frames = (n: number) => page.evaluate((k) => new Promise<void>((done) => { const step = (i: number) => (i <= 0 ? done() : requestAnimationFrame(() => step(i - 1))); step(k); }), n);
      // (The test's predicate read in the page, with the displays and the motion's numbers it names.)
      const settled = (want: (b: { x: number, y: number, w: number, h: number }) => boolean) => page.waitForFunction(({ src, MAIN, SECOND, PIP }) => {
        const b = (window as any).pip.state().box;
        // eslint-disable-next-line no-new-func
        return new Function('b', 'MAIN', 'SECOND', 'PIP', `return ${src}`)({ x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }, MAIN, SECOND, PIP);
      }, { src: want.toString().replace(/^\(?b\)?\s*=>\s*/, ''), MAIN, SECOND, PIP: { ...PIP } }, { timeout: scaled(3000) }).catch(async (e) => {
        throw new Error(`not settled as ${want}: ${JSON.stringify(await state())} (${e.message.split('\n')[0]})`);
      });
      // Give the pointer a steady 60 Hz sample clock. A late frame on a busy runner can otherwise put all
      // but the last sample outside the 100 ms velocity window. Real frames still draw each throw and glide.
      const drag = async (from: { x: number, y: number }, by: { x: number, y: number }, steps = 10, thrown = false) => {
        await page.evaluate(async ({ from, by, steps, thrown }) => {
          const { pip, dragClock: clock } = window as any;
          clock.sample = performance.now() + clock.offset;
          pip.drag('began', from, { x: 30, y: 30 });
          for (let i = 1; i <= steps; i++) {
            if (thrown) await new Promise((r) => requestAnimationFrame(r));
            clock.sample += 1000 / 60;
            pip.drag('moved', { x: from.x + (by.x * i) / steps, y: from.y + (by.y * i) / steps });
          }
          if (!thrown) clock.sample += 150; // Held still before release.
          pip.drag('ended', { x: from.x + by.x, y: from.y + by.y });
          // Resume real time from the release, including the spring that just started.
          clock.offset = clock.sample - performance.now();
          clock.sample = null;
        }, { from, by, steps, thrown });
      };
      const kept = () => page.evaluate(() => (window as any).kept.at(-1));

      // Opens in the bottom right corner of the first display's visible frame, inset; the panel put there and shown; its
      // frames' size said once (its pixels).
      await page.waitForFunction(() => !!document.querySelector('m-pip'));
      const right = MAIN.left + MAIN.width - PIP.inset, bottom = MAIN.top + MAIN.height - PIP.inset;
      assert.deepEqual(await box(), { x: right - W, y: bottom - H, w: W, h: H });
      assert.deepEqual(await page.evaluate(() => { const f = (window as any).frames.at(-1); return [f.left, f.top, f.width, f.height].map(Math.round); }), [right - W, bottom - H, W, H], 'the panel put at its box');
      assert.deepEqual(await page.evaluate(() => (window as any).shownSaid), [true]);
      const said = await page.evaluate(() => (window as any).performed.splice(0));
      assert.equal(said[0][0], 'pip.size');
      assert.ok(said[0][1].width >= W && said[0][1].height >= H, JSON.stringify(said));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-size')), 'normal');
      assert.equal(await page.evaluate(() => document.querySelector('[m-pip-time]')!.textContent), '0:12 / 5:00');

      // Thrown up and left (let go moving): glides on its spring (the panel put at each frame of it) to the top left corner.
      const before = await page.evaluate(() => (window as any).frames.length);
      await drag({ x: 1200, y: 800 }, { x: -700, y: -400 }, 30, true);
      await settled((b) => b.x === PIP.inset && b.y === MAIN.top + PIP.inset);
      assert.ok((await page.evaluate(() => (window as any).frames.length)) - before > 12, 'dragged and glided: the panel moved each frame');
      assert.deepEqual((await state()).rest, { corner: 'tl', tucked: null });

      // Dragged to the middle and let go still: it stays exactly where it was left (Tirth: anywhere, not only the four
      // corners), and that place is kept for the next one.
      await drag({ x: 100, y: 100 }, { x: 500, y: 300 });
      await settled((b) => b.x === PIP.inset + 500 && b.y === MAIN.top + PIP.inset + 300);
      await frames(5);
      assert.deepEqual(await box(), { x: PIP.inset + 500, y: MAIN.top + PIP.inset + 300, w: W, h: H }, 'still there');
      const left = await kept();
      assert.deepEqual([left.area, left.at, left.width], [MAIN, { x: PIP.inset + 500, y: PIP.inset + 300 }, null]);
      // Let go partly past the bottom edge: kept inside the visible frame, flush with it.
      await drag({ x: 700, y: 500 }, { x: 0, y: 500 });
      await settled((b) => b.y === MAIN.top + MAIN.height - b.h && b.x === PIP.inset + 500);

      // Dragged onto the second display and let go there: it stays where it was left on that display.
      await drag({ x: 700, y: 700 }, { x: 1500, y: -300 });
      await settled((b) => b.x === PIP.inset + 500 + 1500 && b.y >= SECOND.top && b.w === Math.round(Math.min(PIP.defaultMax, SECOND.width * PIP.defaultShare)));
      const onSecond = await box();
      assert.ok(onSecond.x >= SECOND.left, `on the second display: ${JSON.stringify(onSecond)}`);
      assert.equal(onSecond.w, Math.round(Math.min(PIP.defaultMax, SECOND.width * PIP.defaultShare)), 'not resized by the person: the default for that display');
      assert.deepEqual((await kept()).area, SECOND, 'kept on that display');

      // Dragged mostly past that display's right edge: tucked there, a strip showing; a click brings it out.
      const at = await box();
      await drag({ x: 300, y: 200 }, { x: SECOND.left + SECOND.width - at.x - 60, y: 0 }, 8);
      await settled((b) => b.x === SECOND.left + SECOND.width - 28);
      assert.equal((await state()).rest.tucked, 'right');
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-tucked')), 'right');
      await page.evaluate(() => { const pip = (window as any).pip; pip.drag('began', { x: 3400, y: 300 }, { x: 10, y: 100 }); pip.drag('ended', { x: 3400, y: 300 }); });
      await settled((b) => b.x === SECOND.left + SECOND.width - PIP.inset - b.w);
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-tucked')), false);

      // Two fingers on it (wheel), let go (the app's phase): moved with them, and it stays exactly where they left it.
      const was = await box();
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 60, deltaY: -20, bubbles: true, cancelable: true }));
      });
      const during = await box();
      assert.deepEqual([during.x - was.x, during.y - was.y], [-600, 200], 'with the fingers');
      await page.evaluate(() => (window as any).pip.wheelPhase('ended'));
      // (The momentum's wheel after the lift moves nothing.)
      await page.evaluate(() => document.querySelector('m-pip')!.dispatchEvent(new WheelEvent('wheel', { deltaX: 30, deltaY: 30, bubbles: true, cancelable: true })));
      await frames(30);
      assert.deepEqual(await box(), during, 'where the fingers left it, no glide to a corner');
      assert.deepEqual((await state()).rest.at, { x: during.x - SECOND.left, y: during.y - SECOND.top });
      // Two fingers past the display's edge, lifted: back inside its visible frame (a quarter past a side: tucked).
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        (window as any).pip.wheelPhase('began');
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 0, deltaY: -80, bubbles: true, cancelable: true }));
        (window as any).pip.wheelPhase('ended');
      });
      await settled((b) => b.y === SECOND.top + SECOND.height - b.h && b.x === SECOND.left + SECOND.width - PIP.inset - b.w - 600);
      // A wheel whose lift no phase says (a mouse's, a phase lost): it stays once the wheel is quiet.
      const wheelFrom = await box();
      const keptBefore = await page.evaluate(() => (window as any).kept.length);
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        (window as any).pip.wheelPhase('began');
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 30, deltaY: 30, bubbles: true, cancelable: true }));
      });
      await page.waitForFunction((n) => (window as any).kept.length > n, keptBefore, { timeout: scaled(2000) });
      assert.deepEqual(await box(), { ...wheelFrom, x: wheelFrom.x - 300, y: wheelFrom.y - 300 });

      // The trackpad's pinch (the app's magnify, as a scale since it began) where it was left: bigger about the fingers,
      // its shape kept, and it stays there; its size class follows; as large as 90% of the display, never below 200.
      const p0 = await box();
      const fingers = { x: p0.x + p0.w / 2, y: p0.y + p0.h / 2 };
      await page.evaluate((f) => { const pip = (window as any).pip; pip.pinch('began', 1, f); pip.pinch('changed', 1.4, f); pip.pinch('changed', 1.8, f); pip.pinch('ended', 1.8, f); }, fingers);
      await settled((b) => b.w > 1000);
      await frames(5);
      const grown = await box();
      assert.ok(Math.abs(grown.x + grown.w / 2 - fingers.x) <= 1 && Math.abs(grown.y + grown.h / 2 - fingers.y) <= 1, `about the fingers, and it stays there: ${JSON.stringify(grown)}`);
      assert.equal(grown.w, Math.round(p0.w * 1.8), 'grown by the scale');
      assert.ok(Math.abs(grown.w / grown.h - 16 / 9) < 0.02, 'its shape kept');
      assert.equal((await state()).width, grown.w, 'its width kept for the next');
      assert.equal((await kept()).width, grown.w, 'and kept by the app');
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-size')), 'large');
      await page.evaluate(() => { const pip = (window as any).pip; pip.pinch('began', 1, null); pip.pinch('changed', 20, null); pip.pinch('ended', 20, null); });
      await settled((b) => (b.h === Math.round(SECOND.height * PIP.maxShare) || b.w === Math.round(SECOND.width * PIP.maxShare)) && b.x === SECOND.left);
      const huge = await box();
      assert.ok(huge.x >= SECOND.left && huge.y >= SECOND.top && huge.x + huge.w <= SECOND.left + SECOND.width && huge.y + huge.h <= SECOND.top + SECOND.height, `kept inside: ${JSON.stringify(huge)}`);
      await page.evaluate(() => { const pip = (window as any).pip; pip.pinch('began', 1, null); pip.pinch('ended', 0.05, null); });
      await settled((b) => b.w === 200);
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-size')), 'tiny');
      assert.equal((await state()).rest.tucked, null, 'a pinch never tucks it');
      // Thrown to the bottom right corner, then pinched: it grows out of that corner and stays in it.
      const small = await box();
      await drag({ x: small.x + 20, y: small.y + 20 }, { x: 2400 - small.x, y: 500 - small.y });
      await settled((b) => b.x === 2400 && b.y === 500);
      await drag({ x: 2420, y: 520 }, { x: 150, y: 150 }, 6, true);
      await settled((b) => b.x === SECOND.left + SECOND.width - PIP.inset - b.w && b.y === SECOND.top + SECOND.height - PIP.inset - b.h);
      await page.evaluate(() => { const pip = (window as any).pip; pip.pinch('began', 1, { x: 2000, y: 300 }); pip.pinch('changed', 1.5, null); });
      const mid = await box();
      assert.deepEqual([mid.x + mid.w, mid.y + mid.h], [SECOND.left + SECOND.width - PIP.inset, SECOND.top + SECOND.height - PIP.inset], 'its corner stays put while it grows');
      assert.equal(mid.w, 300);
      const beforeEnd = await page.evaluate(() => {
        const { pip, performed } = window as any;
        const count = performed.length;
        pip.pinch('ended', 2, null);
        return count;
      });
      await settled((b) => b.w === 400 && b.x === SECOND.left + SECOND.width - PIP.inset - 400);
      assert.deepEqual((await state()).rest, { corner: 'br', tucked: null });
      // (Its new size said to its page once the pinch's motion is over: a frame or more after its box, later on a slow
      // runner; waited for here so it isn't counted with the buttons below.)
      await page.waitForFunction((start) => (window as any).performed.slice(start)
        .some((p: any) => p[0] === 'pip.size' && p[1]?.width === Math.round(400 * window.devicePixelRatio)), beforeEnd);

      // The pointer over it, as the app says (WebKit's :hover follows nothing in a panel that isn't key): its buttons show.
      await page.evaluate(() => (window as any).pip.hoverAt(20, 20));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-hover')), true);
      await page.evaluate(() => (window as any).pip.hoverAt(null, null));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-hover')), false);

      // Its buttons, said to the app; paused, its controls show and its play button says Play.
      await page.evaluate(() => (window as any).performed.splice(0));
      // (Each click comes after its press, as the app says it: the press that ended the throw above is over.)
      await page.evaluate(() => { const pip = (window as any).pip; pip.drag('began', { x: 3000, y: 900 }, { x: 200, y: 100 }); pip.drag('ended', { x: 3000, y: 900 }); });
      await page.evaluate(() => { for (const sel of ['[m-pip-play]', '[m-pip-skip="10"]', '[m-pip-skip="-10"]', '[m-pip-mute]', '[m-pip-rate]', '[m-pip-back]']) (document.querySelector(sel) as HTMLElement).click(); });
      assert.deepEqual((await page.evaluate(() => (window as any).performed.splice(0))).map((p: any) => p[0] + (p[1]?.arg != null ? ` ${p[1].arg}` : '')),
        ['pip.toggle', 'pip.skip 10', 'pip.skip -10', 'pip.mute', 'pip.rate 1.25', 'pip.back']);
      await page.evaluate(() => (window as any).pip.show({ id: 3, title: 'A film', host: 'video.example', manual: false, playing: false, time: 30, duration: 300, aspect: 16 / 9 }));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-paused')), true);
      await page.waitForFunction(() => getComputedStyle(document.querySelector('[m-pip-controls]')!).opacity === '1', null, { timeout: scaled(2000) });
      assert.equal(await page.evaluate(() => document.querySelector('[m-pip-play]')!.getAttribute('title')), 'Play');

      assert.equal(await page.locator('[m-pip-back] span').textContent(), 'A film');
      await page.evaluate(() => {
        const pip = (window as any).pip;
        const r = document.querySelector('[m-pip-scrub]')!.getBoundingClientRect();
        const at = (f: number) => ({ x: r.x + f * r.width, y: r.y + r.height / 2 });
        pip.drag('began', at(.1), at(.1));
        pip.drag('moved', at(.5), at(.5));
      });
      assert.equal(await page.locator('[m-pip-time]').textContent(), '2:30 / 5:00');
      await page.evaluate(() => {
        const pip = (window as any).pip;
        const r = document.querySelector('[m-pip-scrub]')!.getBoundingClientRect();
        pip.drag('ended', { x: 0, y: 0 }, { x: r.right + 80, y: r.top });
        (document.querySelector('[m-pip-scrub]') as HTMLElement).click();
        (document.querySelector('[m-pip-minimize]') as HTMLElement).click();
      });
      assert.deepEqual(await page.evaluate(() => (window as any).performed.splice(0)), [['pip.seek', { arg: 300 }]]);
      assert.ok(await page.locator('m-pip').getAttribute('m-tucked'));
      await page.evaluate(() => {
        const pip = (window as any).pip;
        pip.drag('began', { x: 0, y: 0 });
        pip.drag('ended', { x: 0, y: 0 });
      });
      assert.equal(await page.locator('m-pip').getAttribute('m-tucked'), null);

      // Its close: said, faded out, gone, the panel taken away.
      await page.evaluate(() => (document.querySelector('[m-pip-close]') as HTMLElement).click());
      assert.deepEqual((await page.evaluate(() => (window as any).performed.splice(0))).map((p: any) => p[0]), ['pip.close']);
      await page.waitForFunction(() => !document.querySelector('m-pip') && (window as any).shownSaid.at(-1) === false, null, { timeout: scaled(2000) });

      // The next one opens where the last one rested, on that display, at its width (Arc's `LastPiPPosition`); one left
      // somewhere opens there.
      const reopened = await page.evaluate((screens) => {
        const w = window as any;
        const last = w.kept.at(-1);
        const next = w.createPip({ doc: document, perform: () => {}, screens: () => screens, moveTo: () => {}, place: () => last });
        next.show({ id: 4, title: 'Another', host: 'video.example', manual: false, playing: true, aspect: 16 / 9 });
        const b = next.state().box;
        const free = { ...last, at: { x: 123, y: 45 } };
        const third = w.createPip({ doc: document, perform: () => {}, screens: () => screens, moveTo: () => {}, place: () => free });
        document.querySelector('m-pip')?.remove();
        third.show({ id: 5, title: 'Third', host: 'video.example', manual: false, playing: true, aspect: 16 / 9 });
        return { b: [b.left, b.top, b.width, b.height].map(Math.round), c: (({ left, top }) => [left, top])(third.state().box) };
      }, [MAIN, SECOND]);
      assert.deepEqual(reopened.b, [SECOND.left + SECOND.width - PIP.inset - 400, SECOND.top + SECOND.height - PIP.inset - 225, 400, 225]);
      assert.deepEqual(reopened.c, [SECOND.left + 123, SECOND.top + 45]);
    } finally {
      await browser.close();
    }
  });

  test(`picture in picture in ${name}: a video that can't be shown there: the words clear of the buttons at every size`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: bundle });
      await page.evaluate((screens) => {
        const pip = (window as any).createPip({ doc: document, perform: () => {}, screens: () => screens, moveTo: () => {} });
        pip.show({ id: 9, title: 'Making of a wooden kayak, part three', host: 'video.example', manual: false, playing: false, time: 12, duration: 300, aspect: 16 / 9, unavailable: 'protected' });
      }, [MAIN]);
      for (const [width, size] of [[200, sizeClass(200)], [300, sizeClass(300)], [400, sizeClass(400)], [720, sizeClass(720)]] as const) {
        await page.setViewportSize({ width, height: Math.round(width * 9 / 16) });
        const over = await page.evaluate((size) => {
          const el = document.querySelector('m-pip')!;
          el.setAttribute('m-size', size);
          const words = el.querySelector('[m-pip-poster] span')!, range = document.createRange();
          range.selectNodeContents(words);
          const w = range.getBoundingClientRect(), shown = [...el.querySelectorAll('button')].map((b) => [b.title || b.getAttribute('aria-label'), b.getBoundingClientRect()] as const).filter(([, r]) => r.width > 0);
          return { words: [w.x, w.y, w.right, w.bottom].map(Math.round), buttons: shown.length, over: shown.filter(([, r]) => r.x < w.right && r.right > w.x && r.y < w.bottom && r.bottom > w.y).map(([t]) => t), inside: w.x >= 0 && w.right <= innerWidth && w.y >= 0 && w.bottom <= innerHeight };
        }, size);
        assert.deepEqual([over.over, over.inside, over.buttons > 0], [[], true, true], `${width} (${size}): ${JSON.stringify(over)}`);
      }
    } finally { await browser.close(); }
  });

  test(`picture in picture's page in ${name}: in the theme's look and its own font, from the package the app answers with`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      // (As Margin.app answers `themePackage`: the package's text, its theme.json text in that.)
      const pkg = JSON.stringify(themePackage('ubuntu')), family = JSON.parse(JSON.parse(pkg).manifest).fonts[0].family as string;
      const shade = { paper: '#ffffff', ink: '#111111', muted: '#444444', line: '#cccccc', surface: '#ffffff', key: '#1144aa', onKey: '#ffffff', button: '#eeeeee', onButton: '#111111', main: '#1144aa', onMain: '#ffffff', rim: '#cccccc', buttonRim: '#cccccc' };
      const look = { theme: 'ubuntu', mode: 'light', r: 12, buttonR: 6, rim: 1, buttonRim: 0, font: [family, 'system-ui'], light: shade, dark: shade };
      await page.evaluate((text) => {
        (window as any).asked = [];
        (window as any).webkit = { messageHandlers: { margin: { postMessage: async (m: any) => { (window as any).asked.push(m.op); return m.op === 'themePackage' && m.id === 'ubuntu' ? text : null; } } } };
      }, pkg);
      await page.addScriptTag({ content: hostPage });
      await page.evaluate((l) => (window as any).marginPip.receive(JSON.stringify({ type: 'pipLook', look: l })), look);
      await page.waitForFunction((f) => [...document.fonts].some((x) => x.family.replace(/["']/g, '') === f), family, { timeout: scaled(4000) });
      assert.ok(await page.evaluate((f) => document.fonts.load(`500 13px "${f}"`, 'Back').then((all) => all.length > 0), family), 'the file that has those letters');
    } finally { await browser.close(); }
  });

  test(`picture in picture in ${name}: real H.264 frames from the page's encoder drawn in its canvas, a key frame asked when one is missing`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1300, height: 800 } });
      await context.route('**/*', (route) => route.abort());
      const page = await context.newPage();
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: bundle });
      const supported = await page.evaluate(async () => {
        const E = (window as any).VideoEncoder;
        if (!E) return false;
        try { return (await E.isConfigSupported({ codec: 'avc1.42e028', width: 320, height: 180, bitrate: 500_000, framerate: 30, avc: { format: 'annexb' } })).supported === true; } catch { return false; }
      });
      if (!supported) { t.skip(`${name} here encodes no H.264 (Playwright's Chromium has none): the decode is checked in WebKit`); return; }
      const drawn = await page.evaluate(async () => {
        const w = window as any;
        const performed: string[] = [];
        const pip = w.createPip({ doc: document, perform: (n: string) => performed.push(n), screens: () => [{ left: 0, top: 25, width: 1512, height: 870 }], moveTo: () => {} });
        pip.show({ id: 1, title: 'A film', host: 'video.example', manual: false, playing: true, aspect: 16 / 9 });
        // A delta frame before any key frame: a key frame asked, nothing drawn.
        pip.frame({ key: false, ts: 1, seq: 1, width: 320, height: 180, codec: 'avc1.42e028', data: 'AAAAAQ==' });
        const asked = performed.includes('pip.keyframe');
        // The page's encoder: a red picture, a key frame, then a green one.
        const chunks: any[] = [];
        const enc = new w.VideoEncoder({ output: (c: any) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); let s = ''; for (const x of b) s += String.fromCharCode(x); chunks.push({ key: c.type === 'key', ts: c.timestamp, data: btoa(s) }); }, error: () => {} });
        enc.configure({ codec: 'avc1.42e028', width: 320, height: 180, bitrate: 500_000, framerate: 30, latencyMode: 'realtime', avc: { format: 'annexb' } });
        const canvas = new OffscreenCanvas(320, 180);
        const ctx = canvas.getContext('2d')!;
        for (const [i, color] of ['#ff0000', ...Array(9).fill('#00ff00')].entries()) {
          ctx.fillStyle = color; ctx.fillRect(0, 0, 320, 180);
          const f = new w.VideoFrame(canvas, { timestamp: i * 33_333 });
          enc.encode(f, { keyFrame: i === 0 });
          f.close();
        }
        await enc.flush();
        for (const [i, c] of chunks.entries()) pip.frame({ key: c.key, ts: c.ts / 1000, seq: i + 2, width: 320, height: 180, codec: 'avc1.42e028', data: c.data });
        // (Paused: its decoder's last frame let out.)
        pip.show({ id: 1, title: 'A film', host: 'video.example', manual: false, playing: false, aspect: 16 / 9 });
        const el = document.querySelector('m-pip') as HTMLElement;
        const cv = el.querySelector('canvas') as HTMLCanvasElement;
        const until = Date.now() + 3000;
        let px = [0, 0, 0];
        while (Date.now() < until) {
          await new Promise((r) => requestAnimationFrame(r));
          const d = cv.getContext('2d')!.getImageData(cv.width / 2, cv.height / 2, 1, 1).data;
          px = [d[0], d[1], d[2]];
          if (px[1] > 150 && px[0] < 100) break;
        }
        return { asked, chunks: chunks.length, key: chunks[0]?.key, px, waiting: el.hasAttribute('m-waiting') };
      });
      assert.equal(drawn.asked, true, 'a delta frame first: a key frame asked');
      assert.equal(drawn.chunks, 10);
      assert.equal(drawn.key, true);
      assert.ok(drawn.px[1] > 150 && drawn.px[0] < 100, `the last frame (green) drawn: ${drawn.px}`);
      assert.equal(drawn.waiting, false, 'its poster gone once a frame is drawn');
    } finally {
      await browser.close();
    }
  });
}
