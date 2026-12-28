// Arcadia's Library drawn windowed (`<m-for … window>`, ui/render.ts ListWindow; themes README "Long lists"), in real
// engines: with 600 archived tabs only the rows near the view are made, and what's on screen is the same, pixel for
// pixel, as the same list drawn whole, at the top, through the middle, at the end, after a search and after the
// window's height changes. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import type { Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { frames } from '../support/frames.ts';
import { until } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const windowed = themeForPage(ARCADIA);
const WINDOWED = 'as="r" window>';
assert.ok(windowed.html.includes(WINDOWED), 'Arcadia draws the Library windowed');
// The reference: the same theme with the list drawn whole.
const whole = { ...windowed, html: windowed.html.replace(WINDOWED, 'as="r">') };
const COUNT = 600;

type Shot = { y: number, top: number, height: number, png: Buffer };

for (const [name, engine] of ENGINES) {
  test(`the Library drawn windowed in ${name}: the rows near the view only, the same on screen as drawn whole`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);

      // The Library open over `pkg`'s Arcadia with COUNT archived tabs, from now back about 75 days (a heading a day).
      const open = async (pkg: typeof windowed) => {
        assert.equal((await ev(({ p }) => T.loadBuiltin(p, 'arcadia', []), { p: pkg })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'windowed' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        await page.mouse.move(1270, 790);
        await ev(({ n }) => {
          const now = Date.UTC(2026, 11, 6, 18);
          Date.now = () => now + 60_000; // (the days' headings fixed: "Today", "Yesterday"…, whenever it runs)
          const rt = __rt as any;
          const archive = Array.from({ length: n }, (_, i) => ({
            id: `a${i}`, title: `Archived page ${i} ${'of a longer title '.repeat(i % 3)}`.trim(),
            url: `https://site${i % 37}.example/path/${i}`, closedAt: now - i * 3 * 3_600_000,
          }));
          rt.mock.state = { ...rt.mock.state, archive };
          rt.host.setState(rt.mock.state);
        }, { n: COUNT });
        await ev(() => T.rtDispatch('library.open'));
        await until(() => ev(() => document.querySelectorAll('.lib-row').length > 0), { what: 'the Library\'s rows' });
        await settle();
      };
      // Laid out and painted, nothing moving: the list's box the same two frames running.
      const settle = async () => {
        let last = '';
        await until(async () => {
          await frames(page, 2);
          const now = await ev(() => JSON.stringify(document.querySelector('.lib-list')?.getBoundingClientRect()));
          const same = now === last;
          last = now;
          return same;
        }, { what: 'the Library settled' });
      };
      const list = () => ev(() => {
        const el = document.querySelector('.lib-list') as HTMLElement;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, rows: el.querySelectorAll('.lib-row').length, days: el.querySelectorAll('.lib-day').length };
      });
      // The list scrolled to `y` (its scroll event, as a wheel's), then a picture of it.
      const shotAt = async (y: number): Promise<Shot> => {
        await ev(({ y }) => { (document.querySelector('.lib-list') as HTMLElement).scrollTop = y; }, { y });
        await settle();
        const l = await list();
        const top = await ev(() => (document.querySelector('.lib-list') as HTMLElement).scrollTop);
        const png = await page.screenshot({ clip: { x: l.x, y: l.y, width: l.width, height: l.height } });
        return { y, top, height: l.scrollHeight, png };
      };
      const positions = (max: number) => [0, 100, 1337, Math.round(max / 3), Math.round(max / 2) + 13, max - 400, max];
      const run = async (pkg: typeof windowed) => {
        await open(pkg);
        const l = await list();
        const max = l.scrollHeight - l.clientHeight;
        const shots: Shot[] = [];
        for (const y of positions(max)) shots.push(await shotAt(y));
        // Back up to the top again, after the end: drawn again on the way.
        shots.push(await shotAt(250));
        // A search: fewer rows, from the top.
        await ev(() => { (document.querySelector('.lib-list') as HTMLElement).scrollTop = 0; });
        await page.fill('.lib-search input', 'site3.example');
        await settle();
        shots.push(await shotAt(0));
        shots.push(await shotAt(900));
        await page.fill('.lib-search input', '');
        await settle();
        // The window shorter, then taller: the list's view another size (its ResizeObserver).
        await page.setViewportSize({ width: 1280, height: 560 });
        shots.push(await shotAt(Math.round(max / 2)));
        await page.setViewportSize({ width: 1280, height: 800 });
        shots.push(await shotAt(Math.round(max / 4)));
        return { list: l, shots };
      };

      await t.test('only the rows near the view are made', async () => {
        await open(windowed);
        const l = await list();
        assert.ok(l.rows > 0 && l.rows < 120, `${l.rows} of ${COUNT} rows made`);
        assert.equal(await ev(() => document.querySelectorAll('.lib-list > m-spacer').length), 2, 'its two spacers');
        await shotAt(Math.round((l.scrollHeight - l.clientHeight) / 2));
        const mid = await list();
        assert.ok(mid.rows > 0 && mid.rows < 160, `${mid.rows} of ${COUNT} rows made in the middle`);
        assert.equal(await ev(() => !!document.querySelector('.lib-list .lib-link[title="https://site0.example/path/0"]')), false, 'the first row not made in the middle');
      });

      await t.test('the same on screen as drawn whole: the list\'s height, and pixel for pixel at every place', async () => {
        const a = await run(windowed);
        const b = await run(whole);
        assert.equal(b.list.rows, COUNT, 'the reference draws every row');
        assert.equal(a.list.scrollHeight, b.list.scrollHeight, 'the list as tall');
        assert.equal(a.shots.length, b.shots.length);
        for (let i = 0; i < a.shots.length; i++) {
          assert.equal(a.shots[i].top, b.shots[i].top, `scrolled to ${a.shots[i].y}: the same place`);
          assert.equal(a.shots[i].height, b.shots[i].height, `scrolled to ${a.shots[i].y}: as tall`);
          assert.ok(a.shots[i].png.equals(b.shots[i].png), `shot ${i}, scrolled to ${a.shots[i].y}: the same pixels`);
        }
      });

      await t.test('a row drawn after a scroll restores its tab', async () => {
        await open(windowed);
        const l = await list();
        await shotAt(l.scrollHeight - l.clientHeight);
        const last = await ev(({ n }) => {
          const el = document.querySelector(`.lib-link[title="https://site${(n - 1) % 37}.example/path/${n - 1}"]`) as HTMLElement | null;
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }, { n: COUNT });
        assert.ok(last, 'the last row drawn at the end');
        await page.mouse.click(last.x, last.y);
        const sent = (await ev(() => T.rtSent())) as [string, { archiveId?: string }][];
        assert.equal(sent.filter(([k]) => k === 'restoreArchive').map(([, p]) => p.archiveId).at(-1), `a${COUNT - 1}`, 'restored');
      });

      assert.deepEqual(errors, [], 'no page errors');
    } finally {
      await browser.close();
    }
  });
}
