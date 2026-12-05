// Picture in picture's element in Margin's window (app/shared/ui/pip.ts; docs/PICTURE-IN-PICTURE.md), in real engines
// (Playwright's WebKit and Chromium, headless, nothing loaded): where it opens, a drag thrown to a corner on its spring,
// tucked past an edge and brought back, two fingers moving it, a pinch resizing it, its buttons said to the app, its
// close, and real H.264 frames decoded into its canvas where the engine encodes them (WebKit; Playwright's Chromium has
// no H.264). Its motion's numbers are pip-motion.ts's (tests/pip.test.ts).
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

const AREA = { left: 100, top: 20, width: 1100, height: 760 };
const W = Math.round(Math.min(PIP.defaultMax, Math.max(PIP.defaultMin, AREA.width * PIP.defaultShare)));
const H = Math.round(W / (16 / 9));

for (const [name, engine] of ENGINES) {
  test(`picture in picture in ${name}: opens in the bottom right corner, thrown to a corner, tucked, moved by two fingers, pinched, its buttons and close`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1300, height: 800 } });
      await context.route('**/*', (route) => route.abort());
      const page = await context.newPage();
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: bundle });
      await page.evaluate((area) => {
        const w = window as any;
        w.performed = [];
        w.moves = 0;
        w.pip = w.createPip({ doc: document, perform: (n: string, a: unknown) => w.performed.push([n, a ?? null]), area: () => area, moved: () => { w.moves++; } });
        w.pip.show({ id: 3, title: 'A film', host: 'video.example', manual: false, playing: true, time: 12, duration: 300, aspect: 16 / 9 });
      }, AREA);
      // (Its box as placed: its own open animation scales it a moment, which a client rect would read.)
      const box = () => page.evaluate(() => { const b = (window as any).pip.state().box; return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; });
      const state = () => page.evaluate(() => (window as any).pip.state());
      const frames = (n: number) => page.evaluate((k) => new Promise<void>((done) => { const step = (i: number) => (i <= 0 ? done() : requestAnimationFrame(() => step(i - 1))); step(k); }), n);
      const settled = (want: (b: { x: number, y: number, w: number, h: number }) => boolean) => page.waitForFunction((src) => {
        const b = (window as any).pip.state().box;
        // eslint-disable-next-line no-new-func
        return new Function('b', `return ${src}`)({ x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) });
      }, want.toString().replace(/^\(?b\)?\s*=>\s*/, ''), { timeout: scaled(3000) }).catch(async (e) => {
        throw new Error(`not settled as ${want}: ${JSON.stringify(await state())} (${e.message.split('\n')[0]})`);
      });

      // Opens at the bottom right, inset; its frames' size said once (its pixels).
      await page.waitForFunction(() => !!document.querySelector('m-pip'));
      const right = AREA.left + AREA.width - PIP.inset, bottom = AREA.top + AREA.height - PIP.inset;
      assert.deepEqual(await box(), { x: right - W, y: bottom - H, w: W, h: H });
      const said = await page.evaluate(() => (window as any).performed.splice(0));
      assert.equal(said[0][0], 'pip.size');
      assert.ok(said[0][1].width >= W && said[0][1].height >= H, JSON.stringify(said));
      assert.deepEqual((await page.evaluate(() => (window as any).pip.rect())), [right - W, bottom - H, W, H], 'its box: the overlay\'s hits');
      assert.equal(await page.evaluate(() => document.querySelector('[m-pip-time]')!.textContent), '0:12 / 5:00');

      // Thrown up and left from the middle: glides on its spring to the top left corner (frames between, not a jump).
      const start = await box();
      await page.mouse.move(start.x + W / 2, start.y + H / 2);
      await page.mouse.down();
      const steps = 12;
      for (let i = 1; i <= steps; i++) await page.mouse.move(start.x + W / 2 - i * 45, start.y + H / 2 - i * 30);
      // (Held still a moment before the release: a throw's speed is the pointer's last 100 ms, and synthetic moves
      // come all at once. Thrown, it's pip-motion's projection: tests/pip.test.ts.)
      await frames(10);
      const moves = await page.evaluate(() => (window as any).moves);
      await page.mouse.up();
      await settled((b) => b.x === 116 && b.y === 36);
      assert.ok((await page.evaluate(() => (window as any).moves)) - moves > 3, 'glided: its box said along the way');
      assert.deepEqual((await state()).rest, { corner: 'tl', tucked: null });

      // Dragged mostly past the left edge: tucked there, a strip showing; a click brings it out.
      const at = await box();
      await page.mouse.move(at.x + 20, at.y + 20);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(at.x + 20 - i * 40, at.y + 20);
      await frames(10);
      await page.mouse.up();
      await settled((b) => b.x === 100 - b.w + 28);
      assert.deepEqual((await state()).rest, { corner: 'tl', tucked: 'left' });
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.getAttribute('m-tucked')), 'left');
      const strip = await box();
      await page.mouse.click(strip.x + strip.w - 10, strip.y + 20);
      await settled((b) => b.x === 116);
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-tucked')), false);

      // Two fingers on it (wheel), let go (the app's phase): moved with them, then to the corner nearest.
      const before = await box();
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: -60, deltaY: -40, bubbles: true, cancelable: true }));
      });
      const during = await box();
      assert.deepEqual([during.x - before.x, during.y - before.y], [600, 400], 'with the fingers');
      await frames(10); // (resting before they lift: no throw)
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase: 'ended' } })));
      // (The momentum's wheel after the lift moves nothing: the spring has it.)
      await page.evaluate(() => document.querySelector('m-pip')!.dispatchEvent(new WheelEvent('wheel', { deltaX: 30, deltaY: 30, bubbles: true, cancelable: true })));
      await settled((b) => b.x === 1200 - 16 - b.w && b.y === 780 - 16 - b.h);
      assert.deepEqual((await state()).rest, { corner: 'br', tucked: null });
      // A wheel whose lift no phase says (a mouse's, a phase lost): it rests once the wheel is quiet.
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase: 'began' } }));
        for (let i = 0; i < 10; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 40, deltaY: 30, bubbles: true, cancelable: true }));
      });
      await settled((b) => b.x === 116 && b.y === 36);

      // A pinch (⌃ and two fingers, as the wheel says it): bigger about the fingers, then at rest in its corner.
      await page.evaluate(() => {
        const el = document.querySelector('m-pip')!;
        const r = el.getBoundingClientRect();
        for (let i = 0; i < 5; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: -10, ctrlKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
      });
      await settled((b) => b.w > 360 && b.x === 116 && b.y === 36);
      const grown = await box();
      assert.ok(Math.abs(grown.w / grown.h - 16 / 9) < 0.02, 'its shape kept');
      assert.ok((await state()).width === grown.w, 'its width kept for the next');
      await page.evaluate(() => { const el = document.querySelector('m-pip')!; for (let i = 0; i < 200; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: 20, ctrlKey: true, bubbles: true, cancelable: true })); });
      await settled((b) => b.w === 200 && b.x === 116);
      assert.equal((await state()).rest.tucked, null, 'a pinch never tucks it');

      // Its buttons, said to the app; paused, its controls show and its play button says Play.
      await page.evaluate(() => (window as any).performed.splice(0));
      await page.evaluate(() => { for (const sel of ['[m-pip-play]', '[m-pip-skip="10"]', '[m-pip-skip="-10"]', '[m-pip-mute]', '[m-pip-back]']) (document.querySelector(sel) as HTMLElement).click(); });
      assert.deepEqual((await page.evaluate(() => (window as any).performed.splice(0))).map((p: any) => p[0] + (p[1]?.arg != null ? ` ${p[1].arg}` : '')),
        ['pip.toggle', 'pip.skip 10', 'pip.skip -10', 'pip.mute', 'pip.back']);
      await page.evaluate(() => (window as any).pip.show({ id: 3, title: 'A film', host: 'video.example', manual: false, playing: false, time: 30, duration: 300, aspect: 16 / 9 }));
      assert.equal(await page.evaluate(() => document.querySelector('m-pip')!.hasAttribute('m-paused')), true);
      await page.waitForFunction(() => getComputedStyle(document.querySelector('[m-pip-controls]')!).opacity === '1', null, { timeout: scaled(2000) });
      assert.equal(await page.evaluate(() => document.querySelector('[m-pip-play]')!.getAttribute('title')), 'Play');

      // Its close: said, faded out, gone; the box no longer the pointer's.
      await page.evaluate(() => (document.querySelector('[m-pip-close]') as HTMLElement).click());
      assert.deepEqual((await page.evaluate(() => (window as any).performed.splice(0))).map((p: any) => p[0]), ['pip.close']);
      assert.equal(await page.evaluate(() => (window as any).pip.rect()), null);
      await page.waitForFunction(() => !document.querySelector('m-pip'), null, { timeout: scaled(2000) });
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
        const pip = w.createPip({ doc: document, perform: (n: string) => performed.push(n), area: () => ({ left: 0, top: 0, width: 1200, height: 760 }), moved: () => {} });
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
