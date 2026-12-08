// A switch to a space with another theme, the page's side (app/shared/ui/space-switch-motion.ts `moveCard`, with the
// view transition rules overlay.html ships), in real engines: the card handed to our frame changes nothing on screen;
// while the card moves, our frame is drawn over both pictures, both are cut out at the card (the hosted window's place:
// the page's own canvas here), and the new theme shows in a circle growing from the new card's centre, the old one
// still around it; at the end the page is as the new theme draws it, nothing of ours left. Its circle slowed here (4 s,
// a test's stylesheet), so what's drawn while it's under way is read without a race.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';

const overlay = readFileSync(new URL('../../app/shared/host/overlay.html', import.meta.url), 'utf8');
const RULES = overlay.split('\n').filter((l) => /view-transition|m-theme/.test(l)).join('\n');
const SCRIPT = buildSync({
  stdin: { contents: `import * as m from ${JSON.stringify(fileURLToPath(new URL('../../app/shared/ui/space-switch-motion.ts', import.meta.url)))}; globalThis.motion = m;`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'iife', write: false, target: 'es2022', logLevel: 'silent',
}).outputFiles[0].text;

const OLD_FILL = [40, 60, 120], NEW_FILL = [240, 200, 80], INK = [200, 30, 30], CANVAS = [255, 255, 255];
// The old theme: Arcadia's kind (no border, a soft shadow on a card edge beside the page, its colour around the card a
// fill shadow); the new one Neubrutalism's (a border, a hard shadow, its fill), its card bigger on every side.
const PAGE = `<!doctype html><style>
html,body{margin:0;background:transparent}
${RULES}
.page,.card-edge{box-sizing:border-box;position:absolute;left:300px;top:120px;width:500px;height:300px;border-radius:10px}
.page{box-shadow:0 0 0 100vmax rgb(${OLD_FILL})}
.card-edge{pointer-events:none;box-shadow:0 1px 7px rgba(0,0,0,.25)}
.new .page,.new .card-edge{left:240px;top:80px;width:620px;height:400px;border-radius:4px}
.new .page{border:4px solid rgb(${INK});box-shadow:8px 8px 0 rgb(${INK}),0 0 0 100vmax rgb(${NEW_FILL});transition:box-shadow .3s}
.new .card-edge{box-shadow:none}
</style><body><main><div class="page"></div><div class="card-edge"></div></main></body>`;
const SLOW = 'html[m-theme-motion]::view-transition-new(root),html[m-theme-motion]::view-transition-old(root){animation-duration:4s!important}';

async function pixels(page: Page, points: [number, number][]): Promise<number[][]> {
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async ({ shot, points }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${shot}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const scale = img.width / innerWidth;
    return points.map(([x, y]) => [...g.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data.slice(0, 3)]);
  }, { shot, points });
}
const close = (got: number[], want: number[], eps = 10) => got.every((v, i) => Math.abs(v - want[i]) <= eps);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`a switch's card motion and circle, as drawn in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
      await page.setContent(PAGE);
      await page.addScriptTag({ content: SCRIPT });
      assert.ok(RULES.includes('::view-transition-image-pair(root)') && RULES.includes('#m-theme-card'), RULES);

      // ---- the card handed over to our frame: nothing changes on screen (its soft shadow, its corners, its fill) ----
      const probe: [number, number][] = [[50, 50], [550, 270], [550, 424], [300.5, 120.5], [801, 270], [550, 116]];
      const before = await pixels(page, probe);
      const styleBefore = await page.evaluate(() => [...document.querySelectorAll('.page,.card-edge')].map((e) => e.getAttribute('style') || null));
      await page.evaluate(() => { (globalThis as any).handed = (globalThis as any).motion.handOver(document.querySelector('.page')); });
      const handed = await pixels(page, probe);
      for (const [i, p] of probe.entries()) assert.ok(close(handed[i], before[i], 3), `${p}: ${handed[i]} handed over, ${before[i]} before`);
      assert.deepEqual(await page.evaluate(() => { const h = (globalThis as any).handed; h.undo(); h.frame.remove(); return [...document.querySelectorAll('.page,.card-edge')].map((e) => e.getAttribute('style') || null); }), styleBefore);

      // ---- the switch, its circle slowed: the card moved to the new one's, the hosted window's place cut out ----
      await page.addStyleTag({ content: SLOW });
      await page.evaluate(() => {
        const w = globalThis as any;
        w.frames = [];
        // (The new theme drawn as the runtime draws one: its elements new.)
        w.draw = async () => { document.querySelector('main')!.innerHTML = '<div class="page"></div><div class="card-edge"></div>'; document.body.className = 'new'; return document.querySelector('.page'); };
        w.run = w.motion.moveCard(window, document.querySelector('.page'), {
          draw: async () => w.draw(),
          frame: (look: any, p: number) => w.frames.push([p, look.box.left, look.box.width]),
        });
        w.ran = w.run ? 'started' : 'null';
      });
      assert.equal(await page.evaluate(() => (globalThis as any).ran), 'started');
      // (The card at its end, CARD_MS on; then the circle well past the new card's top and far from the window's corner:
      // from 13% to 90% of its way, 0.6 to 3 s of its 4: read at 1.6 s of its own time.)
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1), null, { timeout: 5000 });
      await page.waitForFunction(() => {
        const a = document.getAnimations().find((x) => (x.effect as KeyframeEffect | null)?.pseudoElement === '::view-transition-new(root)');
        return Number(a?.currentTime ?? 0) >= 1600;
      }, null, { timeout: 5000 });
      const state = await page.evaluate(() => {
        const frame = document.querySelector('#m-theme-card > div');
        const r = frame?.getBoundingClientRect();
        const cut = document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement === '::view-transition-image-pair(root)');
        return { frame: r ? [r.left, r.top, r.width, r.height] : null, border: frame ? getComputedStyle(frame).borderTopColor : null, cut, motion: document.documentElement.hasAttribute('m-theme-motion'), frames: (globalThis as any).frames };
      });
      assert.deepEqual(state.frame, [240, 80, 620, 400], JSON.stringify(state));
      assert.ok(state.motion, 'the page marked while it moves');
      const lefts = state.frames.map((f: number[]) => f[1]);
      assert.equal(state.frames[0][0], 0, 'its first frame at the old card');
      assert.equal(lefts[0], 300);
      assert.ok(lefts.every((l: number, i: number) => i === 0 || l <= lefts[i - 1] + 1e-6) && lefts.at(-1) === 240, `left only toward the new card: ${lefts}`);
      assert.ok(state.frames.length >= 4, `frames ${state.frames.length}`);
      const mid = await pixels(page, [
        [20, 20], // a far corner: outside the circle, the old theme
        [550, 76], // just above the new card's top, by its centre: inside the circle, the new theme's fill
        [270, 300], // inside the new card, outside the old one and the circle: cut out (the hosted window's place)
        [550, 300], // inside both cards: cut out
        [242, 300], // the new card's border, outside the circle: our frame, over the old picture
        [864, 300], // the new card's hard shadow on its right, outside the circle: our frame's
      ]);
      assert.ok(close(mid[0], OLD_FILL), `far corner ${mid[0]}: the old theme`);
      assert.ok(close(mid[1], NEW_FILL), `above the new card ${mid[1]}: the new theme in its circle`);
      assert.ok(close(mid[2], CANVAS), `inside the new card past the old ${mid[2]}: cut out (cut by ${state.cut ? 'the pair\'s animation' : 'the variable'})`);
      assert.ok(close(mid[3], CANVAS), `inside both cards ${mid[3]}: cut out`);
      assert.ok(close(mid[4], INK), `the new card's border ${mid[4]}: our frame over the old picture`);
      // (Playwright's WebKit pictures a page by painting it, an element with a view transition name without what it
      // draws past its own box: our frame's shadow is left out of its screenshot. WebKit itself draws it, seen in the
      // window server's own picture of a WKWebView, tools/glass-shots's shot --capture, 2026-12-08.)
      if (name === 'chromium') assert.ok(close(mid[5], INK), `the new card's shadow ${mid[5]}: our frame's`);

      // ---- at once to its end (another switch, the window resized): the page as the new theme draws it ----
      const out = await page.evaluate(async () => { const w = globalThis as any; w.run.finish(); return w.run.done; });
      assert.equal(out.moved, true);
      const after = await page.evaluate(() => ({
        frame: !!document.getElementById('m-theme-card'), motion: document.documentElement.hasAttribute('m-theme-motion'),
        vars: document.documentElement.getAttribute('style') || '', styles: [...document.querySelectorAll('.page,.card-edge')].map((e) => e.getAttribute('style') || null),
        transition: !!document.getAnimations().length,
      }));
      assert.deepEqual(after, { frame: false, motion: false, vars: '', styles: styleBefore, transition: false });
      const end = await pixels(page, [[20, 20], [242, 300], [864, 300], [550, 300]]);
      const plain = await (async () => {
        const p2 = await browser.newPage({ viewport: { width: 1100, height: 600 } });
        await p2.setContent(PAGE.replace('<body>', '<body class="new">'));
        const px = await pixels(p2, [[20, 20], [242, 300], [864, 300], [550, 300]]);
        await p2.close();
        return px;
      })();
      for (const [i, px] of end.entries()) assert.ok(close(px, plain[i], 3), `${i}: ${px} after, ${plain[i]} as the new theme draws it`);

      // ---- no card to move to (a split by now): the circle alone, our frame gone at once ----
      await page.evaluate(() => {
        const w = globalThis as any;
        document.body.className = '';
        w.unmoved = 0;
        // (Its circle alone said: `unmoved` called, in the transition's update.)
        w.said = new Promise<void>((r) => { w.wake = r; });
        w.run = w.motion.moveCard(window, document.querySelector('.page'), {
          draw: async () => w.draw(),
          drawn: () => false,
          unmoved: async () => { w.unmoved++; w.wake(); },
        });
      });
      const alone = await page.evaluate(async () => {
        const w = globalThis as any;
        await w.said;
        const during = { frame: !!document.getElementById('m-theme-card'), unmoved: w.unmoved };
        w.run.finish();
        const out = await w.run.done;
        return { during, out, after: !!document.getElementById('m-theme-card') || document.documentElement.hasAttribute('m-theme-motion') };
      });
      assert.deepEqual(alone.during, { frame: false, unmoved: 1 });
      assert.equal(alone.out.moved, false);
      assert.equal(alone.after, false);
    } finally {
      await browser.close();
    }
  });
}
