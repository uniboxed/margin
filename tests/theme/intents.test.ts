// What a click on the sidebar draws before the state comes back (ui/intents.ts, shared/switching.ts) and how rows
// leave (ui/row-motion.ts), in every built-in theme, in real engines (Playwright's WebKit and Chromium, headless,
// every network request refused), with Margin.app's host answering late (the state, then the answer, as Margin.app
// does): a tab's row and a pin with no tab are in front on the next frame; a closed row is gone on the next frame and
// the rows after it slide up, all while the host holds its answer (an order of events, so a slow machine's late frame
// can't race a timer); the state then agrees with no flicker; a failed request goes back to the
// state; the newest of two clicks wins; reduced motion draws the change at once; a close over 50 rows stays inside a
// frame. How many frames a click takes to be drawn, a slide caught mid-way and frame pacing are motion checks, apart
// from the behaviour (tests/support/motion.ts: judged on a fast machine, only logged under CI). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import type { Page } from 'playwright';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import type { Harness } from './harness.ts';
import { scaled, until } from '../support/wait.ts';
import { frames } from '../support/frames.ts';
import { motion } from '../support/motion.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const SLOW = 400;
const script = harnessScript();

async function open(engine: typeof webkit, dir: string, id: string) {
  const browser = await engine.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await context.route('**/*', (route) => route.abort());
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
  await page.addScriptTag({ content: script });
  const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
  assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
  // Margin.app's own window hosting an app: the sidebar docked; the UI stays on screen through a switch.
  await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, hosted: true, staysOnScreen: true }));
  return { browser, page, ev, errors };
}

// A row's close button pressed: the pointer over the row first (a theme may show it only then).
async function overClose(page: Page, id: number | string) {
  const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
  const box = (await ev((i) => T.rtRowBox(i), id))!;
  await page.mouse.move(box.x, box.y);
  await frames(page, 2);
  const again = (await ev((i) => T.rtRowBox(i), id))!;
  await page.mouse.move(again.close.x, again.close.y);
  return again;
}

async function pressClose(page: Page, id: number | string) {
  await overClose(page, id);
  await page.mouse.down();
  await page.mouse.up();
}

// Every frame from the first one that had it, still had it (no flicker back).
const steady = (seen: boolean[]) => { const at = seen.indexOf(true); return at >= 0 && seen.slice(at).every(Boolean); };

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: clicks drawn at once, rows sliding, in ${name}`, { skip: absent(engine) }, async (t) => {
      const { browser, page, ev, errors } = await open(engine, dir, id);
      try {
        await ev((ms) => T.rtSlowHost(ms), SLOW);
        // (A sub-test that fails before its release still answers what the host holds, and waits out the watcher, so
        // no request is left pending and no frame watch runs on into the next sub-test.)
        const letGo = async () => { await ev(() => T.rtRelease()); await ev(() => T.rtWatchedHeld()); };

        await t.test('a tab\'s row: active long before the answer, and it stays', async (st) => {
          await ev(() => T.rtHeldHost());
          try {
            const target = (await ev(() => T.rtTodayIds(6)))[4];
            const box = (await ev((i) => T.rtRowBox(i), target))!;
            await ev((i) => T.rtWatchHeld('pointerdown', i, 'active'), target);
            await page.mouse.click(box.x, box.y);
            const lit = await ev(() => T.rtWatchedFirst());
            assert.ok(lit.frames >= 1, `drawn active (frame ${lit.frames}, ${Math.round(lit.ms)} ms)`);
            assert.ok(lit.asked.includes('activateTab') && lit.answered === 0, `before the state came back (asked ${lit.asked.join(', ')}, ${lit.answered} answered)`);
            await motion(st, 'active on the next frame', () => assert.ok(lit.frames <= 2, `frame ${lit.frames}, ${Math.round(lit.ms)} ms`));
            await ev((ms) => T.rtRelease(ms), SLOW); // (the answer as late as a slow host's, and after the frame above)
            const r = await ev(() => T.rtWatchedHeld());
            assert.ok(!r.capped, 'the state came back');
            assert.ok(steady(r.seen), 'no flicker when the state agrees');
            assert.ok((await ev(() => T.rtSlowSent())).some((s) => s.type === 'activateTab'));
          } finally {
            await letGo();
          }
        });

        await t.test('a pin with no tab: in front before the answer (the switch has no tab to light), then the state agrees', async (st) => {
          await ev(() => T.rtHeldHost());
          try {
            const pin = await ev(() => T.rtUnopenPin(3));
            await page.waitForTimeout(50);
            const box = (await ev((i) => T.rtRowBox(i), pin))!;
            await ev((i) => T.rtWatchHeld('click', i, 'active', { after: 600 }), pin);
            await page.mouse.click(box.x, box.y);
            const lit = await ev(() => T.rtWatchedFirst());
            assert.ok(lit.frames >= 1, `drawn in front (frame ${lit.frames}, ${Math.round(lit.ms)} ms)`);
            assert.ok(lit.asked.includes('openPin') && lit.answered === 0, `before the state came back (asked ${lit.asked.join(', ')}, ${lit.answered} answered)`);
            await motion(st, 'in front on the next frame', () => assert.ok(lit.frames <= 2, `frame ${lit.frames}, ${Math.round(lit.ms)} ms`));
            await ev((ms) => T.rtRelease(ms), SLOW); // (the answer as late as a slow host's, and after the frame above)
            const r = await ev(() => T.rtWatchedHeld());
            assert.ok(!r.capped, 'the state came back');
            assert.ok(steady(r.seen), 'no flicker when the state agrees');
            assert.equal(await ev((i) => T.rtRowActive(i), pin), true, 'the state has it in front');
            const others = await ev(() => T.rtTodayIds(30));
            for (const o of others) assert.notEqual(await ev((i) => T.rtRowActive(i), o), true, `only the pin is lit (${o})`);
          } finally {
            await letGo();
          }
        });

        // Scrolling a row into view for the press may also save the scroll position.
        const actionsSince = (start: number) => ev((i) => T.rtSlowSent().slice(i).map((s) => s.type).filter((type) => type !== 'setSidebarScroll'), start);

        await t.test('dragging off the close button cancels without activating the row', async () => {
          const victim = (await ev(() => T.rtTodayIds(6)))[2];
          const { x, y } = await overClose(page, victim);
          const start = (await ev(() => T.rtSlowSent())).length;
          await page.mouse.down();
          await page.mouse.move(x, y);
          await page.mouse.up();
          assert.deepEqual(await actionsSince(start), []);
          assert.ok(await ev((i) => T.rtRowBox(i), victim));
        });

        await t.test('a close: the row gone before the answer, the rows after it slide up, the state agrees, no flicker', async (st) => {
          await ev(() => T.rtHeldHost());
          try {
            const ids = await ev(() => T.rtTodayIds(8));
            const victim = ids[2];
            await ev((i) => T.rtRowBox(i), victim); // (scrolled to it first: the tops are where it's pressed)
            const tops = new Map(await ev(() => T.rtTodayTops()));
            await ev((i) => T.rtWatchHeld('click', i, 'gone'), victim);
            await ev((i) => T.rtWatchSlide(i), ids[3]);
            await pressClose(page, victim);
            const sliding = await ev(() => T.rtTodayTransforms(2, 3));
            const fills = await ev((i) => T.rtRowFills(i), ids[3]);
            const lit = await ev(() => T.rtWatchedFirst());
            assert.ok(lit.frames >= 1, `gone (frame ${lit.frames}, ${Math.round(lit.ms)} ms)`);
            assert.ok(lit.asked.includes('closeTab') && lit.answered === 0, `before the state came back (asked ${lit.asked.join(', ')}, ${lit.answered} answered)`);
            await ev((ms) => T.rtRelease(ms), SLOW); // (the answer as late as a slow host's, and after the frame above)
            const r = await ev(() => T.rtWatchedHeld());
            assert.ok(!r.capped, 'the state came back');
            assert.ok(steady(r.seen), 'it never comes back (the state agreed)');
            // (Every one of its slide's fills, whenever read: `forwards`, its end held till it's finished: WebKit's last
            // millisecond. That one was read mid-slide is the motion check's below.)
            assert.ok(fills.every((f) => f === 'forwards'), `its end held till it's finished (WebKit's last millisecond: ${fills.join(', ')})`);
            await until(() => ev(() => !T.rtSliding()), { what: 'the slide over' });
            assert.deepEqual(await ev(() => T.rtTodayTransforms(2, 3)), ['none', 'none', 'none'], 'the slide is over');
            const after = new Map(await ev(() => T.rtTodayTops()));
            assert.ok(Math.abs(after.get(ids[3])! - tops.get(victim)!) < 1, 'the next row took its place');
            // From where it was up to its place, never the other way (a lone keyframe is an animation's end: the rows
            // once went to their places at once, slid back down and jumped again, 2026-12-02).
            const slid = await ev(() => T.rtSlideTops());
            const [was, now] = [tops.get(ids[3])!, after.get(ids[3])!];
            // (A row once went back down 15 px for one frame at the slide's end (…396.5, 396.1, 410.7, 396): WebKit's
            // last millisecond of an animation that just ends; its end held since: DECISIONS.md "An animation's last
            // millisecond in WebKit".)
            // (Each frame drawn is at or above the one before: a frame dropped can't break that, so it's behaviour.)
            assert.ok(slid.every((y, n) => y <= was + 0.5 && y >= now - 0.5 && (n === 0 || y <= slid[n - 1] + 0.5)),
              `the next row slid up from ${was} to ${now}, each frame higher (${slid.join(', ')})`);
            assert.equal((await ev(() => T.rtSlowSent())).filter((s) => s.type === 'closeTab').length, 1);
            // Caught mid-slide one round trip after the click, and seen over two frames or more: the machine's pace.
            await motion(st, 'gone on the next frame', () => assert.ok(lit.frames <= 2, `frame ${lit.frames}, ${Math.round(lit.ms)} ms`));
            await motion(st, 'the rows after it still sliding one round trip after the click, their fills read then', () => {
              assert.ok(sliding.some((v) => v && v !== 'none'), `the rows after it slide (${sliding.join(' | ')})`);
              assert.ok(fills.length > 0, 'its slide read while running');
            });
            await motion(st, 'the next row seen sliding over two frames or more', () => assert.ok(slid.length >= 2, `${slid.length} frames (${slid.join(', ')})`));
          } finally {
            await letGo();
          }
        });

        await t.test('a space\'s switch: the row Margin\'s core picks for it lit at once, a closed item too', async (st) => {
          // (The core shows the space's item used last, open or not: library/picks.rs, the state's `picks.spaces`. The
          // page's old guess looked only at the window's open tabs, so it lit one of those, then the state moved it.)
          await ev((ms) => T.rtSlowHost(ms), SLOW);
          const open = await ev(() => T.rtSpacePick('work'));
          const from = Date.now();
          await ev(() => T.rtDispatch('space.switch', 'work'));
          // (The answer never moves the state here: lit, it's the page's drawing of the core's pick. Within the slow
          // host's 400 ms, before its answer: a motion check.)
          await page.waitForFunction(() => T.rtRowActive('t-picked') === true, null, { timeout: scaled(3000) });
          const litIn = Date.now() - from;
          await motion(st, 'lit within the slow host\'s 400 ms', () => assert.ok(litIn < SLOW, `${litIn} ms`));
          for (const o of open) assert.notEqual(await ev((i) => T.rtRowActive(i), o), true, `no open tab lit (${o})`);
          await ev(() => T.rtDispatch('space.switch', 'personal'));
          await page.waitForFunction(() => T.rtVm().space === 'personal', null, { timeout: scaled(3000) });
        });

        await t.test('a close that fails: the row comes back', async () => {
          await ev((ms) => T.rtSlowHost(ms, { fail: ['closeTab'] }), 150);
          const victim = (await ev(() => T.rtTodayIds(3)))[0];
          await ev((i) => T.rtDispatch('tab.close', i), victim);
          assert.equal(await ev((i) => T.rtRow(i) != null, victim), false, 'gone at once');
          await page.waitForFunction((i) => T.rtRow(i) != null, victim, { timeout: scaled(3000) });
        });

        await t.test('a pin\'s open that fails: back to the row in front', async () => {
          // (Read in the page right after the click's drawing: on a busy Mac the test's next look can come after the answer.)
          await ev((ms) => T.rtSlowHost(ms, { fail: ['openPin'] }), 300);
          const pin = await ev(() => T.rtUnopenPin(5));
          await page.waitForTimeout(50);
          assert.equal(await ev(async (i) => { T.rtDispatch('pin.open', i); const at = T.rtRowActive(i); if (at) return at; await T.rtFrames(1); return T.rtRowActive(i); }, pin), true, 'in front at once');
          await page.waitForFunction((i) => T.rtRowActive(i) === false, pin, { timeout: scaled(2000) });
        });

        await t.test('a second click while the first is pending: the newest wins, and stays', async () => {
          await ev((ms) => T.rtSlowHost(ms), SLOW);
          const pin = await ev(() => T.rtUnopenPin(7));
          await page.waitForTimeout(50);
          const tab = (await ev(() => T.rtTodayIds(8)))[6];
          await ev((i) => T.rtDispatch('pin.open', i), pin);
          await ev((i) => T.rtDispatch('tab.activate', i), tab);
          assert.equal(await ev((i) => T.rtRowActive(i), tab), true, 'the tab, at once');
          assert.equal(await ev((i) => T.rtRowActive(i), pin), false, 'not the pin');
          // (Both answers in, and what they drew on screen: a frame or two after the last.)
          await until(() => ev(() => T.rtSlowAnswered() >= 2), { timeout: SLOW * 2 + 3000, what: 'both answers' });
          await frames(page);
          assert.equal(await ev((i) => T.rtRowActive(i), tab), true, 'the tab, once both have come back');
          assert.equal(await ev((i) => T.rtRowActive(i), pin), false);
        });

        // (A slide still running when a change is drawn with no slide (reduced motion, a hidden page, a drag): stopped at
        // once, the rows at their own places. Before, it ran on toward the old places: the reduced-motion check below
        // read a row still mid-slide whenever the step before's slide outlasted its wait, 2026-11-21.)
        await t.test('a slide still running when a change is drawn with reduced motion: stopped at once, the rows at their places', async () => {
          await until(() => ev(() => !T.rtSliding()), { what: 'any slide of the last step over' });
          const ids = await ev(() => T.rtTodayIds(8));
          await ev((i) => T.rtDispatch('tab.close', i), ids[1]); // (a slide starts)
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await ev((i) => T.rtDispatch('tab.close', i), ids[3]);
          // (By the next frame, what's drawn: WebKit's computed style shows a cancelled slide's last value until then.)
          await ev(() => new Promise((r) => requestAnimationFrame(() => r(null))));
          assert.deepEqual(still(await ev(() => T.rtTodayTransforms(1, 4))), ['none', 'none', 'none', 'none']);
          await page.emulateMedia({ reducedMotion: 'no-preference' });
        });

        await t.test('reduced motion: a close is drawn at once, nothing slides', async () => {
          await until(() => ev(() => !T.rtSliding()), { what: 'any slide of the last step over' });
          await page.emulateMedia({ reducedMotion: 'reduce' });
          const ids = await ev(() => T.rtTodayIds(6));
          await ev((i) => T.rtDispatch('tab.close', i), ids[1]);
          assert.equal(await ev((i) => T.rtRow(i) != null, ids[1]), false);
          await ev(() => new Promise((r) => requestAnimationFrame(() => r(null))));
          assert.deepEqual(still(await ev(() => T.rtTodayTransforms(1, 3))), ['none', 'none', 'none']);
          await page.emulateMedia({ reducedMotion: 'no-preference' });
        });

        await t.test('a tab closed during a press on × does not close its replacement on release', async () => {
          await until(() => ev(() => !T.rtSliding() && T.rtSlowAnswered() === T.rtSlowSent().length), { what: 'previous closes answered' });
          const [, victim, next] = await ev(() => T.rtTodayIds(4));
          await overClose(page, victim);
          const start = (await ev(() => T.rtSlowSent())).length;
          await page.mouse.down();
          await ev((i) => T.rtDispatch('tab.close', i), victim);
          await until(() => ev(() => !T.rtSliding()), { what: 'the next row in its place' });
          await page.mouse.up();
          assert.deepEqual(await actionsSince(start), ['closeTab']);
          assert.ok(await ev((i) => T.rtRowBox(i), next));
        });

        await t.test('a space switched: drawn whole, nothing slides', async () => {
          await until(() => ev(() => !T.rtSliding()), { what: 'any slide of the last step over' });
          const spaces = await ev(() => T.rtState().spaces.map((s) => s.id));
          await ev((s) => T.rtDispatch('space.switch', s), spaces[1]);
          assert.deepEqual(await ev(() => T.rtTodayTransforms(0, 3)), ['none', 'none', 'none']);
          await ev((s) => T.rtDispatch('space.switch', s), spaces[0]);
          assert.deepEqual(await ev(() => T.rtTodayTransforms(0, 3)), ['none', 'none', 'none']);
        });

        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}

// The frame budget: a close over 50 rows (its click's work, the slide set up included) and the frames while the rows
// slide. Arcadia, the reference theme.
// A row not moved: no transform, or the identity matrix (WebKit's computed style can read a just-cancelled slide's row
// as `matrix(1, 0, 0, 1, 0, 0)` for that moment: the same place). Any offset still shows.
function still(list: (string | null)[]) { return list.map((v) => (v === 'matrix(1, 0, 0, 1, 0, 0)' ? 'none' : v)); }

for (const [name, engine] of ENGINES) {
  test(`a close over 50 rows: each row gone, its work and the slide within a frame, in ${name}`, { skip: absent(engine) }, async (t) => {
    const { browser, page, ev, errors } = await open(engine, ARCADIA, 'arcadia');
    try {
      await ev(() => T.rtSlowHost(400));
      // 50 of today's rows, beside the pinned area's.
      await ev(() => T.rtApply('removeTabs', 120));
      assert.equal((await ev(() => T.rtVm())).today, 50);
      const times: number[] = [];
      const gaps: number[] = [];
      for (let k = 0; k < 5; k++) {
        const victim = (await ev(() => T.rtTodayIds(8)))[3];
        times.push(await ev((i) => T.rtTimed('tab.close', i), victim));
        assert.equal(await ev((i) => T.rtRow(i) != null, victim), false, 'the row gone at once');
        gaps.push(...await ev(() => T.rtFrameGaps(260)));
        // (The slide over and the host's answer in before the next one.)
        await until(() => ev(() => !T.rtSliding() && T.rtSlowAnswered() === T.rtSlowSent().length), { what: 'the slide over and the close answered' });
      }
      times.sort((a, b) => a - b);
      const median = times[2];
      console.log(`# ${name}: a close over 50 rows: ${times.map((v) => v.toFixed(1)).join(', ')} ms (median ${median.toFixed(1)}); frames while sliding: longest ${Math.max(...gaps).toFixed(1)} ms`);
      assert.deepEqual(errors, []);
      // The budgets: a fast machine's to judge (a CI virtual Mac's idle Chromium already has 133 ms between frames).
      await motion(t, 'the close\'s work fits a frame (median under 16 ms)', () => assert.ok(median < 16, `median ${median.toFixed(1)} ms (${times.map((v) => v.toFixed(1)).join(', ')})`));
      await motion(t, 'no frame dropped badly while sliding (every gap under 50 ms)', () => assert.ok(Math.max(...gaps) < 50, `longest ${Math.max(...gaps).toFixed(1)} ms`));
    } finally {
      await browser.close();
    }
  });
}
