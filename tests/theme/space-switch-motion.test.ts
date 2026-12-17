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
import { elapse } from '../support/wait.ts';
import { harnessScript, themeForPage, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness } from './harness.ts';
import type { MoveHooks, MotionLayout } from '../../app/shared/ui/space-switch-motion.ts';

declare const T: Harness;
declare const motion: typeof import('../../app/shared/ui/space-switch-motion.ts');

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
// The theme root's own ground cleared from the card in between (render.ts CARD_CUT_CSS, the base sheet every theme has).
const CARD_CUT = /export const CARD_CUT_CSS = '([^']*)'/.exec(readFileSync(new URL('../../app/shared/ui/render.ts', import.meta.url), 'utf8'))![1];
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
  for (const below of [false, true]) test('the live toolbar shares every Space switch frame with the page in ' + name + (below ? ' below pinned controls' : ''), { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><style>body{margin:0}' + RULES + '</style><body></body>');
      await page.addScriptTag({ content: harnessScript() });
      await page.addScriptTag({ content: SCRIPT });
      const themes = [ARCADIA, NEO, GLASS, PIXEL, MATERIAL, ARCADIA].map(dir => ({
        id: dir.split('/').filter(Boolean).at(-1)!, pkg: themeForPage(dir),
      }));
      const result = await page.evaluate(async ({ themes, below }) => {
        const errors: string[] = [], looks: string[] = [];
        const mount = async (i: number) => {
          const { pkg, id } = themes[i];
          if (!(await T.loadBuiltin(pkg, id)).ok) throw Error(id);
          T.mountRuntime({ container: 'document', hosted: true, appWindow: true, platform: { os: 'mac', browser: 'safari', app: true },
            prepare(mock) {
              if (below) Object.assign(mock.state.tabs[1002], { url: 'app://com.example.Notes', title: 'Notes' });
            },
            settings: { pageToolbar: true, sidebarSide: i % 2 ? 'right' : 'left', sidebarPinnedOpen: true } });
          T.rtChange('setBackground', 'personal', { colors: ['#ff9732', '#287abc'], intensity: 0.7, appearance: i === 2 ? 'dark' : 'light' });
          if (below) {
            T.rtApply('activate', 1002);
            T.rtPinnedTitle(true);
            if (!document.querySelector('m-page-toolbar[m-below]')) throw Error('no bottom toolbar in ' + id);
          }
          return document.querySelector<HTMLElement>('m-page')!;
        };
        await mount(0);
        for (let i = 1; i < themes.length; i++) {
          const before = T.rtLayoutNow()!;
          const oldHeight = themes[i - 1].id === 'arcadia' ? 32 : 40;
          const newHeight = themes[i].id === 'arcadia' ? 32 : 40;
          let to: MotionLayout, mid = 0;
          const hooks: MoveHooks = {
            draw: () => mount(i),
            drawn() {
              to = T.rtLayoutNow()!;
              T.rtGroundHoles([motion.holeOf(before)]);
              return true;
            },
            layout: p => motion.mixLayout(before, to, p),
            frame(_, p, now) {
              if (p > 0 && p < 1) mid++;
              T.rtMoveGround(now!, p === 0);
              T.rtGroundHoles([motion.holeOf(before)]);
              const r = document.querySelector('m-page-toolbar')!.getBoundingClientRect();
              const loader = document.querySelector('m-page-loader')!.getBoundingClientRect();
              if (Math.abs(below ? loader.bottom - r.top : loader.top - r.bottom) > 0.5) errors.push(themes[i].id + ' loader seam ' + JSON.stringify([p, loader.top, loader.bottom, r.top, r.bottom]));
              const { left, top, right } = now!.insets;
              const cut = /Z\s*M\s*(-?[\d.]+)/.exec(T.rtBackground().clip);
              // The path starts after the top-left curve when the bar is below the document.
              if (Math.abs(Number(cut?.[1] ?? NaN) - left - now!.radii[0]) > 0.01 || !cut)
                errors.push('delayed native report moved the background');
              if (r.left !== left || r.right !== innerWidth - right || (below ? r.top !== innerHeight - now!.insets.bottom : r.bottom !== top) || r.height !== Math.round(oldHeight + (newHeight - oldHeight) * p))
                errors.push(themes[i].id + ' ' + JSON.stringify([p, r.left, r.right, r.top, r.bottom, left, innerWidth - right, top, innerHeight - now!.insets.bottom]));
              if (JSON.stringify(T.rtLayoutNow()!.insets) !== JSON.stringify(to.insets)) errors.push('feedback into the destination');
            },
          };
          // Exercise both the app's cover and the view transition fallback.
          const run = motion.moveCard(window, document.querySelector('m-page')!, hooks, i === 3 ? null : {
            show: async () => true, cut() {}, reveal: async () => true, end() {},
          })!;
          await run.done;
          T.rtGroundHoles([motion.holeOf(to!)]);
          T.rtMoveGround(null);
          T.rtGroundHoles([]);
          if (T.rtBackground().clip.match(/M/g)?.length !== 1) errors.push('window closure left an open cut');
          if (!mid) errors.push('no intermediate frame');
          const bar = document.querySelector('m-page-toolbar')!;
          const url = getComputedStyle(bar.querySelector('.m-tool-url')!);
          looks.push([url.borderRadius, url.fontFamily, url.borderWidth, url.boxShadow, url.backgroundColor].join('/'));
          if (document.querySelector('[m-card-moving], [style*="--m-tools-"], #m-theme-card')) errors.push('leftover motion');
        }
        return { errors: errors.slice(0, 5), looks };
      }, { themes, below });
      assert.deepEqual(result.errors, []);
      assert.equal(new Set(result.looks).size, 5, 'each installed theme styles the toolbar');
    } finally { await browser.close(); }
  });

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

// With Margin.app's cover (the Mac's, ThemeCover.swift: WebKit keeps every view transition's pictures for good, so the
// page asks the app for its own picture first): no view transition at all; the cover up before the new theme is drawn,
// cut out at the card as it moves (from the old card to the new), its circle from the new card's centre (at first the
// biggest inside the old card) once the card is drawn, and ended every way the switch can end (its motion over, finished
// at once, the circle alone). None now (the Mac's "none"): drawn as it is, never a view transition. A cover that isn't
// given at all (Margin for Windows): the view transition, as before.
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`a switch with the app's cover, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
      await page.setContent(PAGE);
      await page.addScriptTag({ content: SCRIPT });
      const styleBefore = await page.evaluate(() => [...document.querySelectorAll('.page,.card-edge')].map((e) => e.getAttribute('style') || null));
      await page.evaluate(() => {
        const w = globalThis as any;
        w.transitions = 0;
        const start = (document as any).startViewTransition?.bind(document);
        (document as any).startViewTransition = (cb: any) => { w.transitions++; return start(cb); };
        w.draw = async () => {
          w.log.push(['draw', w.up]);
          document.querySelector('main')!.innerHTML = '<div class="page"></div><div class="card-edge"></div>';
          document.body.className = document.body.className === 'new' ? '' : 'new';
          return document.querySelector('.page');
        };
        // The app's cover, as the page sees it: its steps logged; the circle grown when the test says (`grow`).
        // (`style`: what it says the next reveal is (`pick`); none: a cover that doesn't say, the circle.)
        w.fake = (give: boolean | 'none', style?: string) => ({
          show: async () => { w.log.push(['show']); w.up = give === true; return give; },
          cut: (box: any) => { w.log.push(['cut', box && [box.left, box.top, box.width, box.height, ...box.radii]]); },
          ...(style ? { pick: () => style, underway: () => { w.log.push(['underway']); return new Promise<boolean>((r) => { w.under = r; }); } } : {}),
          reveal: (c: any, ms: number, as?: string) => { w.log.push(['reveal', c, ms, as ?? null]); return new Promise<boolean>((r) => { w.grow = r; }); },
          end: () => { w.log.push(['end']); w.up = false; },
        });
        w.begin = (give: boolean | 'none', hooks: any = {}, style?: string) => {
          w.log = []; w.frames = []; w.grow = null; w.under = null;
          w.run = w.motion.moveCard(window, document.querySelector('.page'), {
            draw: async () => w.draw(),
            frame: (look: any, p: number) => w.frames.push([p, look.box.left, look.box.width]),
            ...hooks,
          }, w.fake(give, style));
          return !!w.run;
        };
      });

      // ---- its motion to its end ----
      assert.equal(await page.evaluate(() => (globalThis as any).begin(true)), true);
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1) && (globalThis as any).grow, null, { timeout: 5000 });
      const mid = await page.evaluate(() => {
        const w = globalThis as any;
        const frame = document.querySelector('#m-theme-card > div')?.getBoundingClientRect();
        return { log: w.log, frame: frame ? [frame.left, frame.top, frame.width, frame.height] : null, motion: document.documentElement.hasAttribute('m-theme-motion'), transitions: w.transitions };
      });
      const steps = mid.log.map((s: any[]) => s[0]);
      assert.deepEqual(steps.slice(0, 3), ['show', 'cut', 'draw'], JSON.stringify(mid.log));
      assert.equal(mid.log[2][1], true, 'the new theme drawn once the cover is up');
      assert.deepEqual(mid.log[1][1], [300, 120, 500, 300, 10, 10, 10, 10], 'cut at the old card first');
      const cuts = mid.log.filter((s: any[]) => s[0] === 'cut').map((s: any[]) => s[1]);
      assert.deepEqual(cuts.at(-1), [240, 80, 620, 400, 4, 4, 4, 4], 'cut at the new card last');
      const lefts = cuts.map((c: number[]) => c[0]);
      assert.ok(lefts.every((l: number, i: number) => i === 0 || l <= lefts[i - 1] + 1e-6), `the cut only toward the new card: ${lefts}`);
      assert.ok(cuts.length >= 4, `cuts ${cuts.length}`);
      const reveal = mid.log.find((s: any[]) => s[0] === 'reveal');
      assert.deepEqual(reveal?.[1], { x: 550, y: 280, r0: 140, r1: Math.ceil(Math.hypot(550, 320) + 2) }, JSON.stringify(reveal));
      assert.equal(reveal?.[2], await page.evaluate(() => (globalThis as any).motion.REVEAL_MS));
      assert.ok(steps.indexOf('reveal') > steps.indexOf('draw'), 'the circle once the new theme is drawn');
      assert.deepEqual(mid.frame, [240, 80, 620, 400], 'our frame at the new card');
      assert.equal(mid.motion, false, 'no view transition rules marked');
      assert.equal(mid.transitions, 0, 'no view transition');
      assert.ok(!steps.includes('end'), 'the cover up until its circle has grown');
      const out = await page.evaluate(async () => { const w = globalThis as any; w.grow(true); return w.run.done; });
      assert.deepEqual({ moved: out.moved, picture: out.picture }, { moved: true, picture: 'cover' });
      const after = await page.evaluate(() => {
        const w = globalThis as any;
        return { ends: w.log.filter((s: any[]) => s[0] === 'end').length, frame: !!document.getElementById('m-theme-card'), vars: document.documentElement.getAttribute('style') || '', transitions: w.transitions };
      });
      assert.deepEqual(after, { ends: 1, frame: false, vars: '', transitions: 0 });

      // A new swipe or selection while a fade is waiting for the native
      // window must finish immediately, even if neither reply comes back.
      for (const started of [false, true]) {
        await page.evaluate(() => (globalThis as any).begin(true, {}, 'fade'));
        await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
        if (started) {
          await page.evaluate(() => (globalThis as any).under(true));
          await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p > 0));
        }
        const interrupted = await page.evaluate(async () => {
          const w = globalThis as any;
          const duration = w.log.find(([op]: string[]) => op === 'reveal')[2];
          w.run.finish();
          const done = await Promise.race([w.run.done.then(() => true), new Promise((r) => setTimeout(() => r(false), 1000))]);
          return { done, duration, up: w.up, last: w.frames.at(-1)[0], frame: !!document.getElementById('m-theme-card') };
        });
        assert.deepEqual(interrupted, { done: true, duration: 180, up: false, last: 1, frame: false });
      }

      // ---- the old theme taken apart (an effect, longer than the card moves): the card kept at the picture's own until
      // the effect is under way, then moved while it goes on, over before it ends; the circle said as the circle, moving
      // meanwhile as above ----
      await page.evaluate(() => (globalThis as any).begin(true, {}, 'cloth'));
      await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
      // (Frames the card would have moved in by now, were it moving.)
      await elapse(await page.evaluate(() => (globalThis as any).motion.CARD_MS + 150), 'nothing moves within the time the card would have taken');
      const held = await page.evaluate(() => {
        const w = globalThis as any;
        const frame = document.querySelector('#m-theme-card > div')?.getBoundingClientRect();
        return { reveal: w.log.find((s: any[]) => s[0] === 'reveal')?.[3], asked: w.log.map((s: any[]) => s[0]).indexOf('underway') > w.log.map((s: any[]) => s[0]).indexOf('reveal'), moved: w.frames.filter(([p]: number[]) => p > 0).length, cuts: w.log.filter((s: any[]) => s[0] === 'cut').map((s: any[]) => s[1]), frame: frame ? [frame.left, frame.top, frame.width, frame.height] : null };
      });
      assert.equal(held.reveal, 'cloth', 'the reveal told the effect picked');
      assert.ok(held.asked, 'asked when it\'s under way, after the reveal');
      assert.equal(held.moved, 0, 'the card not moved before the effect is under way');
      // (The page's two cards, each draw the other: this run's old one is where it was cut first.)
      const CARDS = [[300, 120, 500, 300, 10, 10, 10, 10], [240, 80, 620, 400, 4, 4, 4, 4]];
      const [old, now] = JSON.stringify(held.cuts[0]) === JSON.stringify(CARDS[0]) ? CARDS : [CARDS[1], CARDS[0]];
      assert.deepEqual(held.cuts[0], old, `cut at one of the cards first: ${JSON.stringify(held.cuts)}`);
      assert.ok(held.cuts.every((c: number[]) => JSON.stringify(c) === JSON.stringify(old)), `cut at the old card only: ${JSON.stringify(held.cuts)}`);
      assert.deepEqual(held.frame, old.slice(0, 4), 'our frame at the old card');
      // Under way: it moves to the new card, the effect still going (its end not told yet), the cover still up.
      await page.evaluate(() => (globalThis as any).under(true));
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1), null, { timeout: 5000 });
      const moved = await page.evaluate(() => { const w = globalThis as any; return { last: w.frames.at(-1), cut: w.log.filter((s: any[]) => s[0] === 'cut').at(-1)[1], ends: w.log.filter((s: any[]) => s[0] === 'end').length }; });
      assert.deepEqual(moved, { last: [1, now[0], now[2]], cut: now, ends: 0 }, 'moved to the new card while the effect goes on');
      await page.evaluate(() => (globalThis as any).grow(true));
      const gone = await page.evaluate(async () => { const w = globalThis as any; const out = await w.run.done; return { out: { moved: out.moved, picture: out.picture }, ends: w.log.filter((s: any[]) => s[0] === 'end').length }; });
      assert.deepEqual(gone, { out: { moved: true, picture: 'cover' }, ends: 1 });
      await page.evaluate(() => (globalThis as any).begin(true, {}, 'circle'));
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1) && (globalThis as any).grow, null, { timeout: 5000 });
      assert.equal(await page.evaluate(() => (globalThis as any).log.find((s: any[]) => s[0] === 'reveal')?.[3]), 'circle');
      assert.ok(!(await page.evaluate(() => (globalThis as any).log.some((s: any[]) => s[0] === 'underway'))), 'the circle: moving at once, nothing waited for');
      await page.evaluate(async () => { const w = globalThis as any; w.grow(true); await w.run.done; });
      // (Finished while the picture's taken apart: the cover ended, the card at its end at once.)
      await page.evaluate(() => (globalThis as any).begin(true, {}, 'snap'));
      await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
      const cut = await page.evaluate(async () => { const w = globalThis as any; w.run.finish(); w.under(false); w.grow(false); const out = await w.run.done; return { ended: w.log.some((s: any[]) => s[0] === 'end'), last: w.frames.at(-1)?.[0], moved: out.moved }; });
      assert.deepEqual(cut, { ended: true, last: 1, moved: true });

      // ---- the card waits at its first frame for what its page asks (`settle`: the hosted window at the size it keeps
      // while the card moves, drawn at it), no circle meanwhile; then as above. A settle that fails holds nothing ----
      await page.evaluate(() => (globalThis as any).begin(true, {
        settle: () => { const w = globalThis as any; w.log.push(['settle']); return new Promise<void>((r) => { w.settled = r; }); },
      }));
      await page.waitForFunction(() => (globalThis as any).settled, null, { timeout: 5000 });
      await elapse(await page.evaluate(() => (globalThis as any).motion.CARD_MS + 150), 'nothing moves while it settles');
      const settling = await page.evaluate(() => {
        const w = globalThis as any;
        return { steps: w.log.map((s: any[]) => s[0]).filter((s: string) => s !== 'cut'), moved: w.frames.filter(([p]: number[]) => p > 0).length, first: w.frames.map(([p]: number[]) => p) };
      });
      assert.deepEqual(settling, { steps: ['show', 'draw', 'settle'], moved: 0, first: [0] }, 'its first frame only, the circle not begun');
      await page.evaluate(() => { const w = globalThis as any; w.settled(); w.settled = null; });
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1) && (globalThis as any).grow, null, { timeout: 5000 });
      const settled = await page.evaluate(async () => { const w = globalThis as any; w.grow(true); const out = await w.run.done; return { moved: out.moved, reveal: w.log.map((s: any[]) => s[0]).indexOf('reveal') > w.log.map((s: any[]) => s[0]).indexOf('settle') }; });
      assert.deepEqual(settled, { moved: true, reveal: true });
      await page.evaluate(() => (globalThis as any).begin(true, { settle: () => Promise.reject(new Error('gone')) }));
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1) && (globalThis as any).grow, null, { timeout: 5000 });
      assert.equal(await page.evaluate(async () => { const w = globalThis as any; w.grow(true); return (await w.run.done).moved; }), true);
      // (Finished while it settles (a swipe begun): over at once, its settle never answered, no circle asked, the card
      // at its end. It waited for the settle before: two frames' turns, each up to 100 ms on a page given no frames.)
      await page.evaluate(() => (globalThis as any).begin(true, {
        settle: () => { const w = globalThis as any; w.log.push(['settle']); return new Promise<void>((r) => { w.settled = r; }); },
      }));
      await page.waitForFunction(() => (globalThis as any).settled, null, { timeout: 5000 });
      const unsettled = await page.evaluate(async () => {
        const w = globalThis as any;
        w.run.finish();
        const out = await Promise.race([w.run.done.then((o: any) => o.moved), new Promise((r) => setTimeout(() => r('waited'), 1000))]);
        w.settled = null;
        const steps = w.log.map((s: any[]) => s[0]);
        return { out, steps: steps.filter((s: string) => s !== 'cut' && s !== 'end'), ended: steps.includes('end'), last: w.frames.at(-1)?.[0], frame: !!document.getElementById('m-theme-card') };
      });
      assert.deepEqual(unsettled, { out: true, steps: ['show', 'draw', 'settle'], ended: true, last: 1, frame: false });

      // ---- finished at once while it moves (another switch, the window resized): the cover ended at once ----
      await page.evaluate(() => (globalThis as any).begin(true));
      await page.waitForFunction(() => (globalThis as any).log.some((s: any[]) => s[0] === 'reveal'), null, { timeout: 5000 });
      const finished = await page.evaluate(async () => {
        const w = globalThis as any;
        w.run.finish();
        const ended = w.log.some((s: any[]) => s[0] === 'end');
        // (The app answers a circle the cover went before as not grown.)
        w.grow(false);
        const out = await w.run.done;
        return { ended, out: { moved: out.moved, picture: out.picture }, frame: !!document.getElementById('m-theme-card'), last: w.frames.at(-1)[0] };
      });
      assert.deepEqual(finished, { ended: true, out: { moved: true, picture: 'cover' }, frame: false, last: 1 });

      // ---- no card to move to: the circle alone, the cover not cut, from the window's centre ----
      await page.evaluate(() => (globalThis as any).begin(true, { drawn: () => false }));
      await page.waitForFunction(() => (globalThis as any).grow, null, { timeout: 5000 });
      const alone = await page.evaluate(async () => {
        const w = globalThis as any;
        const cutNone = w.log.some((s: any[]) => s[0] === 'cut' && s[1] === null);
        const frame = !!document.getElementById('m-theme-card');
        w.grow(true);
        const out = await w.run.done;
        return { cutNone, frame, out: { moved: out.moved, picture: out.picture }, ends: w.log.filter((s: any[]) => s[0] === 'end').length };
      });
      assert.deepEqual(alone, { cutNone: true, frame: false, out: { moved: false, picture: 'cover' }, ends: 1 });

      // ---- the app has no picture now (the Mac's "none"): drawn as it is, never with a view transition ----
      await page.evaluate(() => (globalThis as any).begin('none'));
      const none = await page.evaluate(async () => {
        const w = globalThis as any;
        const out = await w.run.done;
        return { out: { moved: out.moved, picture: out.picture }, transitions: w.transitions, steps: w.log.map((s: any[]) => s[0]), frame: !!document.getElementById('m-theme-card'), motion: document.documentElement.hasAttribute('m-theme-motion') };
      });
      assert.deepEqual(none, { out: { moved: false, picture: 'none' }, transitions: 0, steps: ['show', 'draw'], frame: false, motion: false });

      // ---- no cover given: the view transition, as before ----
      await page.evaluate(() => (globalThis as any).begin(false));
      const fallback = await page.evaluate(async () => {
        const w = globalThis as any;
        w.run.finish();
        const out = await w.run.done;
        return { out: { moved: out.moved, picture: out.picture }, transitions: w.transitions, ends: w.log.filter((s: any[]) => s[0] === 'end').length };
      });
      assert.equal(fallback.out.picture, 'transition');
      assert.equal(fallback.transitions, 1);
      assert.equal(fallback.ends, 0, 'nothing of the app\'s to end');
      const clean = await page.evaluate(() => ({ frame: !!document.getElementById('m-theme-card'), motion: document.documentElement.hasAttribute('m-theme-motion') }));
      assert.deepEqual(clean, { frame: false, motion: false });
      assert.ok(styleBefore.every((s) => s === null));
    } finally {
      await browser.close();
    }
  });

  test(`a page of Margin's own in the card laid out with it while it moves, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
      // (The card as before; a page of Margin's own in it, 6 px in, its text at its left edge; a sidebar beside it and a
      // layer bigger than the card, neither inside it: not moved. The new card bigger on every side.)
      await page.setContent(`<!doctype html><style>
html,body{margin:0;background:transparent}
${RULES}
.page,.slot,.side,.wide{position:absolute;box-sizing:border-box}
.page{left:300px;top:120px;width:500px;height:300px;border-radius:22px;box-shadow:0 0 0 100vmax rgb(${OLD_FILL})}
.slot{left:306px;top:126px;width:488px;height:288px;background:rgb(${CANVAS});padding:0;transition:left .5s;border-radius:16px}
${CARD_CUT}
body:not(.new) main::before{content:"";position:absolute;left:250px;top:200px;width:40px;height:40px;background:rgb(255,0,255);z-index:9}
.slot b{display:block;width:40px;height:40px;background:rgb(${INK})}
.side{left:0;top:0;width:290px;height:600px;background:rgb(0,128,0)}
.wide{left:0;top:0;right:0;bottom:0;pointer-events:none}
.kid{position:absolute;left:0;top:0;width:40px;height:40px;background:rgb(${INK})}
.float{position:absolute;left:250px;top:200px;width:100px;height:50px;background:rgb(0,0,255)}
.new .page{left:240px;top:80px;width:620px;height:400px;border-radius:4px;box-shadow:0 0 0 100vmax rgb(${NEW_FILL})}
.new .slot{left:246px;top:86px;width:608px;height:388px;border-radius:0}
.new .side{width:230px}
</style><body><main><div class="side"></div><div class="page"></div><div class="slot"><b></b></div><div class="wide"></div></main></body>`);
      await page.addScriptTag({ content: SCRIPT });
      await page.evaluate(() => {
        const w = globalThis as any;
        w.box = (sel: string) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100); };
        w.draw = async () => {
          document.querySelector('main')!.innerHTML = '<div class="side"></div><div class="page"></div><div class="slot"><b></b></div><div class="wide"></div>';
          document.body.className = document.body.className === 'new' ? '' : 'new';
          return document.querySelector('.page');
        };
        w.begin = (style: string) => {
          w.log = []; w.frames = []; w.grow = null; w.under = null;
          w.run = w.motion.moveCard(window, document.querySelector('.page'), {
            draw: async () => w.draw(),
            frame: (look: any, p: number) => { const s = document.querySelector('.slot'); w.frames.push([p, look.box.left, w.box('.slot'), w.box('.side'), w.box('.wide'), look.radii[0], s && getComputedStyle(s).borderTopLeftRadius]); },
          }, {
            show: async () => true,
            cut: (box: any) => { w.log.push(['cut', box && [box.left, box.top, box.width, box.height]]); },
            pick: () => style,
            underway: () => new Promise<boolean>((r) => { w.under = r; }),
            reveal: () => new Promise<boolean>((r) => { w.grow = r; }),
            end: () => { w.log.push(['end']); },
          });
          return !!w.run;
        };
      });

      // ---- the picture taken apart: until it's under way, the new page laid out at the old card (6 px in), where the
      // picture is cut, its left edge in the cut, not under the picture ----
      assert.equal(await page.evaluate(() => (globalThis as any).begin('cloth')), true);
      await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
      const held = await page.evaluate(() => { const w = globalThis as any; return { slot: w.box('.slot'), mark: w.box('.slot b'), side: w.box('.side'), wide: w.box('.wide'), cut: w.log.filter((s: any[]) => s[0] === 'cut').at(-1)[1], cls: document.body.className }; });
      assert.equal(held.cls, 'new', 'the new theme drawn');
      assert.deepEqual(held.cut, [300, 120, 500, 300], 'cut at the old card');
      assert.deepEqual(held.slot, [306, 126, 488, 288], 'the new page at the old card, its own 6 px in');
      // (Its corners the old card's, less its inset, not the new theme's square ones from the start: Tirth, 2026-12-10,
      // Material's rounded page in Pixel's square card, black between the two.)
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.slot')!).borderTopLeftRadius), '16px', 'its corners the old card\'s, less its inset');
      assert.deepEqual(held.mark.slice(0, 2), [306, 126], 'its left edge where the cut shows it');
      assert.deepEqual(held.side, [0, 0, 230, 600], 'the sidebar as the new theme draws it (not in the card)');
      assert.deepEqual(held.wide, [0, 0, 1100, 600], 'a layer bigger than the card as it is');
      const pix = await pixels(page, [[310, 130], [303, 200]]);
      assert.ok(close(pix[0], INK), `its mark drawn in the cut: ${pix[0]}`);

      // ---- under way: the page with the card each frame, its insets kept, at the new card at the end ----
      await page.evaluate(() => (globalThis as any).under(true));
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1), null, { timeout: 5000 });
      const frames = await page.evaluate(() => (globalThis as any).frames);
      const moving = frames.filter(([p]: number[]) => p > 0 && p < 1);
      assert.ok(moving.length >= 2, `frames in between: ${moving.length}`);
      for (const [p, left, slot, side, , radius, corner] of frames) {
        assert.ok(Math.abs(slot[0] - (left + 6)) < 0.02, `p ${p}: the page 6 px in from the card's left (${left}): ${slot}`);
        assert.ok(Math.abs(parseFloat(corner) - Math.max(0, radius - 6)) < 0.02, `p ${p}: its corner the card in between's (${radius}) less its inset: ${corner}`);
        assert.deepEqual(side, [0, 0, 230, 600], `p ${p}: the sidebar not moved`);
      }
      assert.deepEqual(frames.at(-1)[2], [246, 86, 608, 388], 'at the new card at the end, its own 6 px in');
      await page.evaluate(() => (globalThis as any).grow(true));
      const after = await page.evaluate(async () => { const w = globalThis as any; await w.run.done; const s = document.querySelector('.slot') as HTMLElement; return { slot: w.box('.slot'), style: s.getAttribute('style'), transition: getComputedStyle(s).transitionProperty }; });
      assert.deepEqual(after, { slot: [246, 86, 608, 388], style: null, transition: 'left' }, 'as the theme draws it again, nothing of ours left');

      // ---- the other way (the new card smaller): from the old card in, its insets kept; finished at once: at its end ----
      assert.equal(await page.evaluate(() => (globalThis as any).begin('cloth')), true);
      await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
      assert.deepEqual(await page.evaluate(() => (globalThis as any).box('.slot')), [246, 86, 608, 388], 'the smaller new page at the bigger old card');
      // (The new theme's own ground, drawn by its root outside its own card only, not drawn in the card in between: Tirth,
      // 2026-12-10, Pixel's dots over the left of the page before the card had moved.)
      const [ground] = await pixels(page, [[270, 220]]);
      assert.ok(!close(ground, [255, 0, 255], 40), `the root's ground not drawn in the card in between: ${ground}`);
      const done = await page.evaluate(async () => { const w = globalThis as any; w.run.finish(); w.under(false); w.grow(false); await w.run.done; return { slot: w.box('.slot'), style: document.querySelector('.slot')!.getAttribute('style') }; });
      assert.deepEqual(done, { slot: [306, 126, 488, 288], style: null });
      const [groundAfter] = await pixels(page, [[270, 220]]);
      const mainAfter = await page.evaluate(() => [document.querySelector('main')!.getAttribute('style'), document.querySelector('main')!.hasAttribute('m-card-moving')]);
      assert.ok(close(groundAfter, [255, 0, 255], 40), `drawn again at the end, outside its card: ${groundAfter}`);
      assert.deepEqual(mainAfter, [null, false], 'nothing of ours left on the root');

      // ---- a hosted window's card (nothing of Margin's in it), the new card to the right of the old one: the new sidebar
      // cleared from the card in between, drawn as it is outside it; nothing of ours left after ----
      await page.evaluate(() => {
        const w = globalThis as any;
        document.body.className = 'new';
        document.querySelector('main')!.innerHTML = '<div class="side"></div><div class="page"></div>';
        // (The new card with something of its own in it, and a part floating over it: neither cleared.)
        w.draw = async () => { document.querySelector('main')!.innerHTML = '<div class="side"></div><div class="page"><i class="kid"></i></div><div class="float"></div>'; document.body.className = ''; return document.querySelector('.page'); };
      });
      assert.equal(await page.evaluate(() => (globalThis as any).begin('cloth')), true);
      await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
      const GREEN = [0, 128, 0];
      const [inCard] = await pixels(page, [[265, 300]]);
      assert.ok(!close(inCard, GREEN, 40), `the new sidebar not drawn in the card in between (the old card's place): ${inCard}`);
      // (Outside it the old picture still covers it: there, it's there to be hit, so drawn.)
      const hits = await page.evaluate(() => [[265, 300], [265, 40], [150, 300]].map(([x, y]) => document.elementsFromPoint(x, y).some((e) => e.classList.contains('side'))));
      assert.deepEqual(hits, [false, true, true], 'the sidebar cleared from the card in between only');
      const [fill] = await pixels(page, [[265, 450]]);
      assert.ok(!close(fill, OLD_FILL, 40) && !close(fill, NEW_FILL, 40), `the new card's fill not drawn in the card in between either: ${fill}`);
      // (Nor in its own box's corners, outside its rounded ones (22 px), where its fill is drawn too: those stood in the
      // card in between as the new card's corners, over the page, until it had moved. Tirth, 2026-12-11: Arcadia to
      // Liquid Glass, "border radius coming through".)
      const wedges = await pixels(page, [[301, 419], [799, 419], [799, 121]]);
      for (const w of wedges) assert.ok(!close(w, OLD_FILL, 40) && !close(w, NEW_FILL, 40), `the new card's fill not drawn in its corners in the card in between: ${w}`);
      const kept = await page.evaluate(() => [[310, 130, 'kid'], [265, 225, 'float']].map(([x, y, c]) => document.elementsFromPoint(x as number, y as number).some((e) => e.classList.contains(c as string))));
      assert.deepEqual(kept, [true, true], 'what\'s in the new card and what floats over it left whole');
      await page.evaluate(() => (globalThis as any).under(true));
      await page.waitForFunction(() => (globalThis as any).frames.some(([p]: number[]) => p === 1), null, { timeout: 5000 });
      const landed = await page.evaluate(() => document.elementsFromPoint(265, 300).some((e) => e.classList.contains('side')));
      assert.equal(landed, true, 'at the new card: the sidebar whole again');
      const cleanSide = await page.evaluate(async () => { const w = globalThis as any; w.grow(true); await w.run.done; return [document.querySelector('.side')!.getAttribute('style'), (document.querySelector('.page') as HTMLElement).style.clipPath]; });
      assert.deepEqual(cleanSide, [null, ''], 'nothing of ours left');
    } finally {
      await browser.close();
    }
  });

  test(`a theme whose card is in a wrapper of its own: the card in between as clear as when it's the root's own, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
      // (The old theme's card the root's own; the new theme's in a wrapper (`<section>`), its sidebar beside the wrapper,
      // not the card, and a ground drawn by the root's ::before and the wrapper's ::after. The new card to the right of the
      // old one: what's left of it in the old card's place is where the new theme is cleared.)
      const GREEN = [0, 128, 0], BLUE = [0, 0, 255], MAGENTA = [255, 0, 255];
      await page.setContent(`<!doctype html><style>
html,body{margin:0;background:transparent}
${RULES}
${CARD_CUT}
.root,.wrap{position:absolute;left:0;top:0;right:0;bottom:0}
.page,.side{position:absolute;box-sizing:border-box}
.page{left:300px;top:120px;width:500px;height:300px;border-radius:22px;box-shadow:0 0 0 100vmax rgb(${OLD_FILL})}
.nested .page{left:400px;top:80px;width:600px;height:400px;border-radius:4px;box-shadow:0 0 0 100vmax rgb(${NEW_FILL})}
.side{left:0;top:0;width:395px;height:250px;background:rgb(${GREEN});z-index:2}
.nested::before{content:"";position:absolute;left:310px;top:260px;width:85px;height:70px;background:rgb(${BLUE});z-index:5}
.wrap::after{content:"";position:absolute;left:310px;top:340px;width:85px;height:70px;background:rgb(${MAGENTA});z-index:5}
</style><body><div class="root"><div class="page"></div></div></body>`);
      await page.addScriptTag({ content: SCRIPT });
      await page.evaluate(() => {
        const w = globalThis as any;
        w.begin = () => {
          w.grow = null; w.under = null; w.frames = [];
          w.run = w.motion.moveCard(window, document.querySelector('.page'), {
            draw: async () => {
              const root = document.querySelector('.root')!;
              root.className = 'root nested';
              root.innerHTML = '<div class="side"></div><section class="wrap"><div class="page"></div></section>';
              return document.querySelector('.page');
            },
            frame: (_look: any, p: number) => { w.frames.push(p); },
          }, {
            show: async () => true,
            cut: () => {},
            pick: () => 'cloth',
            underway: () => new Promise<boolean>((r) => { w.under = r; }),
            reveal: () => new Promise<boolean>((r) => { w.grow = r; }),
            end: () => {},
          });
          return !!w.run;
        };
      });
      assert.equal(await page.evaluate(() => (globalThis as any).begin()), true);
      await page.waitForFunction(() => (globalThis as any).grow && (globalThis as any).under, null, { timeout: 5000 });
      // ---- in the card in between (the old card's place, left of the new card): nothing of the new theme ----
      const [side, rootGround, wrapGround] = await pixels(page, [[350, 230], [350, 300], [350, 380]]);
      assert.ok(!close(side, GREEN, 40), `the sidebar beside the wrapper not drawn in the card in between: ${side}`);
      assert.ok(!close(rootGround, BLUE, 40), `the root's ::before not drawn in the card in between: ${rootGround}`);
      assert.ok(!close(wrapGround, MAGENTA, 40), `the wrapper's ::after not drawn in the card in between: ${wrapGround}`);
      // (Outside it, there to be hit: the sidebar left whole.)
      const hits = await page.evaluate(() => [[350, 230], [150, 230]].map(([x, y]) => document.elementsFromPoint(x, y).some((e) => e.classList.contains('side'))));
      assert.deepEqual(hits, [false, true], 'the sidebar cleared from the card in between only');
      // ---- at the end: as the new theme draws it, nothing of ours left at any level ----
      await page.evaluate(() => (globalThis as any).under(true));
      await page.waitForFunction(() => (globalThis as any).frames.includes(1), null, { timeout: 5000 });
      const left = await page.evaluate(async () => {
        const w = globalThis as any; w.grow(true); await w.run.done;
        return [...document.querySelectorAll('.root, .wrap, .side, .page')].map((e) => [e.className, e.getAttribute('style'), e.hasAttribute('m-card-moving')]);
      });
      assert.deepEqual(left, [['root nested', null, false], ['side', null, false], ['wrap', null, false], ['page', null, false]], 'nothing of ours left');
      const [sideAfter, rootAfter, wrapAfter] = await pixels(page, [[350, 230], [350, 300], [350, 380]]);
      assert.ok(close(sideAfter, GREEN, 40) && close(rootAfter, BLUE, 40) && close(wrapAfter, MAGENTA, 40), `all drawn again: ${sideAfter} ${rootAfter} ${wrapAfter}`);
    } finally {
      await browser.close();
    }
  });
}
