// Picture in picture's page (app/shared/ui/pip.ts, its floating panel's: docs/PICTURE-IN-PICTURE.md), in real engines
// (Playwright's WebKit and Chromium, headless, nothing loaded), its panel a stand-in that records where it's put: where
// it opens, a drag thrown to a corner on its spring, onto another display, tucked past an edge and brought back, two
// fingers moving it, a pinch resizing it (the app's magnify as a scale), its size classes, the pointer's place as the
// app says it, its buttons said to the app, its close, and real H.264 frames decoded into its canvas where the engine
// encodes them (WebKit; Playwright's Chromium has no H.264). Its motion's numbers are pip-motion.ts's (tests/pip.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { scaled } from '../support/wait.ts';
import { PIP } from '../../app/shared/ui/pip-motion.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const bundle = buildSync({
  stdin: { contents: `import { createPip } from './pip.ts'; globalThis.createPip = createPip;`, resolveDir: fileURLToPath(new URL('../../app/shared/ui/', import.meta.url)), sourcefile: 'entry.ts', loader: 'ts' },
  bundle: true, format: 'iife', write: false, target: 'es2022',
}).outputFiles[0].text;

// Two displays' visible frames (points from the top left of the main display): the main one under its menu bar and
// above its Dock, and a second to its right.
const MAIN = { left: 0, top: 25, width: 1512, height: 870 };
const SECOND = { left: 1512, top: 0, width: 1920, height: 1050 };
const W = Math.round(Math.min(PIP.defaultMax, Math.max(PIP.defaultMin, MAIN.width * PIP.defaultShare)));
const H = Math.round(W / (16 / 9));

for (const [name, engine] of ENGINES) {
  test(`picture in picture in ${name}: its panel opens in its display's bottom right corner, thrown to a corner, onto another display, tucked, two fingers, pinched, its size classes, its buttons and close`, { skip: absent(engine) }, async () => {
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
        w.pip = w.createPip({ doc: document, perform: (n: string, a: unknown) => w.performed.push([n, a ?? null]), screens: () => screens,
          moveTo: (b: any) => w.frames.push(b), shown: (on: boolean) => w.shownSaid.push(on) });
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
      // A drag as the app says it (the pointer's place on screen: the panel moves under it), held still a moment before
      // the release (a throw's speed is the pointer's last 100 ms, and these moves come all at once).
      const drag = async (from: { x: number, y: number }, by: { x: number, y: number }, steps = 10) => {
        await page.evaluate(({ from, by, steps }) => {
          const pip = (window as any).pip;
          pip.drag('began', from, { x: 30, y: 30 });
          for (let i = 1; i <= steps; i++) pip.drag('moved', { x: from.x + (by.x * i) / steps, y: from.y + (by.y * i) / steps });
        }, { from, by, steps });
        await frames(10);
        await page.evaluate(({ from, by }) => (window as any).pip.drag('ended', { x: from.x + by.x, y: from.y + by.y }), { from, by });
      };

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

      // Thrown up and left: glides on its spring (the panel put at each frame of it) to the top left corner.
      const before = await page.evaluate(() => (window as any).frames.length);
      await drag({ x: 1200, y: 800 }, { x: -900, y: -500 });
      await settled((b) => b.x === PIP.inset && b.y === MAIN.top + PIP.inset);
      assert.ok((await page.evaluate(() => (window as any).frames.length)) - before > 12, 'dragged and glided: the panel moved each frame');
      assert.deepEqual((await state()).rest, { corner: 'tl', tucked: null });

      // Dragged onto the second display: it rests in that display's corner nearest.
      await drag({ x: 300, y: 200 }, { x: 1900, y: 700 });
      await settled((b) => b.x === SECOND.left + SECOND.width - PIP.inset - b.w && b.y === SECOND.top + SECOND.height - PIP.inset - b.h || (b.x === SECOND.left + PIP.inset));
      const onSecond = await box();
      assert.ok(onSecond.x >= SECOND.left, `on the second display: ${JSON.stringify(onSecond)}`);
      assert.equal(onSecond.w, Math.round(Math.min(PIP.defaultMax, SECOND.width * PIP.defaultShare)), 'not resized by the person: the default for that display');

      // Dragged mostly past that display's right edge: tucked there, a strip showing; a click brings it out.
      const at = await box();
      await drag({ x: 300, y: 200 }, { x: SECOND.left + SECOND.width - at.x - 60, y: 0 }, 8);
      await settled((b) => b.x === SECOND.left + SECOND.width - 28);
      assert.equal((await state()).rest.tucked, 'right');
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-tucked')), 'right');
      await page.evaluate(() => { const pip = (window as any).pip; pip.drag('began', { x: 3400, y: 300 }, { x: 10, y: 100 }); pip.drag('ended', { x: 3400, y: 300 }); });
      await settled((b) => b.x === SECOND.left + SECOND.width - PIP.inset - b.w);
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-tucked')), false);

      // Two fingers on it (wheel), let go (the app's phase): moved with them, then to the corner nearest.
      const was = await box();
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 60, deltaY: 40, bubbles: true, cancelable: true }));
      });
      const during = await box();
      assert.deepEqual([during.x - was.x, during.y - was.y], [-600, -400], 'with the fingers');
      await frames(10); // (resting before they lift: no throw)
      await page.evaluate(() => (window as any).pip.wheelPhase('ended'));
      // (The momentum's wheel after the lift moves nothing: the spring has it.)
      await page.evaluate(() => document.querySelector('m-pip')!.dispatchEvent(new WheelEvent('wheel', { deltaX: 30, deltaY: 30, bubbles: true, cancelable: true })));
      await settled((b) => b.x === SECOND.left + SECOND.width - PIP.inset - b.w && b.y === SECOND.top + PIP.inset);
      // A wheel whose lift no phase says (a mouse's, a phase lost): it rests once the wheel is quiet.
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        (window as any).pip.wheelPhase('began');
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 120, deltaY: -60, bubbles: true, cancelable: true }));
      });
      await settled((b) => b.x === SECOND.left + PIP.inset && b.y === SECOND.top + SECOND.height - PIP.inset - b.h);

      // The trackpad's pinch (the app's magnify, as a scale since it began): bigger about the fingers, its shape kept,
      // then at rest in its corner; its size class follows; as large as 90% of the display, never below 200.
      const p0 = await box();
      await page.evaluate((b) => { const pip = (window as any).pip; pip.pinch('began', 1, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); pip.pinch('changed', 1.4, null); pip.pinch('changed', 1.8, null); pip.pinch('ended', 1.8, null); }, p0);
      await settled((b) => b.w > 1000 && b.x === SECOND.left + PIP.inset && b.y === SECOND.top + SECOND.height - PIP.inset - b.h);
      const grown = await box();
      assert.equal(grown.w, Math.round(p0.w * 1.8), 'grown by the scale');
      assert.ok(Math.abs(grown.w / grown.h - 16 / 9) < 0.02, 'its shape kept');
      assert.equal((await state()).width, grown.w, 'its width kept for the next');
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-size')), 'large');
      await page.evaluate(() => { const pip = (window as any).pip; pip.pinch('began', 1, null); pip.pinch('changed', 20, null); pip.pinch('ended', 20, null); });
      await settled((b) => b.h === Math.round(SECOND.height * PIP.maxShare) || b.w === Math.round(SECOND.width * PIP.maxShare));
      await page.evaluate(() => { const pip = (window as any).pip; pip.pinch('began', 1, null); pip.pinch('ended', 0.05, null); });
      await settled((b) => b.w === 200);
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-size')), 'tiny');
      assert.equal((await state()).rest.tucked, null, 'a pinch never tucks it');
      await page.evaluate(() => { const pip = (window as any).pip; pip.pinch('began', 1, null); pip.pinch('ended', 2, null); });
      await settled((b) => b.w === 400);

      // The pointer over it, as the app says (WebKit's :hover follows nothing in a panel that isn't key): its buttons show.
      await page.evaluate(() => (window as any).pip.hoverAt(20, 20));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-hover')), true);
      await page.evaluate(() => (window as any).pip.hoverAt(null, null));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-hover')), false);

      // Its buttons, said to the app; paused, its controls show and its play button says Play.
      await page.evaluate(() => (window as any).performed.splice(0));
      await page.evaluate(() => { for (const sel of ['[m-pip-play]', '[m-pip-skip="10"]', '[m-pip-skip="-10"]', '[m-pip-mute]', '[m-pip-back]']) (document.querySelector(sel) as HTMLElement).click(); });
      assert.deepEqual((await page.evaluate(() => (window as any).performed.splice(0))).map((p: any) => p[0] + (p[1]?.arg != null ? ` ${p[1].arg}` : '')),
        ['pip.toggle', 'pip.skip 10', 'pip.skip -10', 'pip.mute', 'pip.back']);
      await page.evaluate(() => (window as any).pip.show({ id: 3, title: 'A film', host: 'video.example', manual: false, playing: false, time: 30, duration: 300, aspect: 16 / 9 }));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-paused')), true);
      await page.waitForFunction(() => getComputedStyle(document.querySelector('[m-pip-controls]')!).opacity === '1', null, { timeout: scaled(2000) });
      assert.equal(await page.evaluate(() => document.querySelector('[m-pip-play]')!.getAttribute('title')), 'Play');

      // Its close: said, faded out, gone, the panel taken away.
      await page.evaluate(() => (document.querySelector('[m-pip-close]') as HTMLElement).click());
      assert.deepEqual((await page.evaluate(() => (window as any).performed.splice(0))).map((p: any) => p[0]), ['pip.close']);
      await page.waitForFunction(() => !document.querySelector('m-pip') && (window as any).shownSaid.at(-1) === false, null, { timeout: scaled(2000) });
    } finally {
      await browser.close();
    }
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
