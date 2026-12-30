// The window's three buttons (themes README "The window's buttons"), in every built-in theme and in one that says only
// where they are, in real engines (Playwright's WebKit and Chromium, headless, every network request refused): all three
// there in a window and over the display alike, on either side, from the narrowest sidebar to the widest and with it out
// over the page; each named, pressed where it's drawn and never where a drag moves the window; the signs all shown with
// the pointer on any; quieter with the window not in front; the third by what it does now. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { EXAMPLE, harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { eventually } from '../support/wait.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const NAMES = ['window.close', 'window.minimize', 'window.fullscreen'];
// (Found as VoiceOver finds them; the third by any of its names, which one is checked after.)
const LABELS = [['Close Window'], ['Minimize'], ['Enter Full Screen', 'Exit Full Screen', 'Enter Full Page', 'Exit Full Page']];

// (A theme with only their place, as one made before 2026-12-28 has it.)
const example = themeForPage(EXAMPLE);
const PLAIN = {
  manifest: example.manifest, files: example.files,
  html: '<div class="plain" m-attr:data-mode="{{window.mode}}"><nav class="side"><m-window-controls class="box"></m-window-controls><m-drag-region class="drag"></m-drag-region></nav><m-page class="page"></m-page></div>',
  css: '.plain{position:absolute;inset:0;color:#222}.side{position:absolute;inset:0 auto 0 0;width:240px;background:#eee}.box{position:absolute;left:10px;top:10px;width:60px;height:14px}.drag{position:absolute;inset:0 0 auto 80px;height:34px}.page{position:absolute;inset:0 0 0 240px;border-radius:0}',
};

for (const [name, engine] of ENGINES) {
  test(`the window's buttons in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    t.after(() => browser.close());
    const open = async (load: () => Promise<unknown> | unknown, use: (page: Awaited<ReturnType<typeof browser.newPage>>) => Promise<void>) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await use(page);
      assert.deepEqual(errors, []);
      await page.close();
    };
    // The three as drawn: their boxes, names, the box a drag moves the window by, what a press in their middle meets.
    const read = (page: Parameters<Parameters<typeof open>[1]>[0]) => page.evaluate(async ([names, labels]) => {
      await T.rtFrames(2);
      const drags = T.rtDrags();
      return names.map((action, i) => {
        const all = [...document.querySelectorAll<HTMLElement>('button[aria-label]')].filter((b) => labels[i].includes(b.getAttribute('aria-label')!) && b.getBoundingClientRect().width > 0 && getComputedStyle(b).visibility !== 'hidden');
        const b = all[0], r = b?.getBoundingClientRect();
        if (!r) return { action, count: 0 } as const;
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        return {
          action, count: all.length, name: b.getAttribute('aria-label'), x, y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, tab: b.tabIndex, bar: b.closest('.lid')?.getBoundingClientRect().left ?? 0,
          hit: b.contains(document.elementFromPoint(x, y)), dragged: drags.some(([dx, dy, w, h]) => x > dx && x < dx + w && y > dy && y < dy + h),
        };
      });
    }, [NAMES, LABELS] as const);
    const there = (now: Awaited<ReturnType<typeof read>>, at: string, third: string) => {
      assert.deepEqual(now.map((b) => b.count), [1, 1, 1], `${at}: all three, once each`);
      const found = now.filter((b): b is Extract<typeof b, { count: number, x: number }> => 'x' in b);
      assert.deepEqual(found.map((b) => b.name), ['Close Window', 'Minimize', third], `${at}: named`);
      for (const b of found) {
        assert.equal(b.hit, true, `${at}: ${b.action} can be pressed ${JSON.stringify(b)}`);
        assert.equal(b.dragged, false, `${at}: ${b.action} isn't where a drag moves the window`);
        assert.ok(b.left >= 0 && b.top >= 0 && b.right <= 1280 && b.tab >= 0, `${at}: ${b.action} whole in the window, reached by keyboard ${JSON.stringify(b)}`);
      }
      for (const [i, a] of found.entries()) for (const b of found.slice(i + 1)) assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${at}: ${a.action} and ${b.action} apart ${JSON.stringify([a, b])}`);
      return found;
    };

    for (const id of themesInScope(PACKAGE_THEMES, (t) => t)) await t.test(id, () => open(() => null, async (page) => {
      const pkg = themeForPage(themeDir(id));
      const width = JSON.parse(pkg.manifest).settings.sidebarWidth as { min: number, max: number, default: number };
      const loaded = await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [pkg, id] as const);
      assert.equal(loaded.ok, true);
      const mount = (o: { side?: string, mode?: string, wide?: number, kept?: boolean, look?: boolean } = {}) => page.evaluate((o) => {
        T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: o.mode ?? 'fullscreen', hosted: true, settings: { sidebarSide: o.side ?? 'left', sidebarPinnedOpen: o.kept !== false, ...(o.wide ? { sharedSidebarWidth: o.wide } : {}) },
          platform: { browser: 'safari', os: 'mac', app: true, features: { windowLook: o.look !== false } } } as any);
        T.rtSetUi({ sidebarDocked: false } as any);
      }, o);

      for (const side of ['left', 'right']) for (const mode of ['fullscreen', 'windowed']) for (const wide of [width.min, width.default, width.max]) {
        await mount({ side, mode, wide });
        there(await read(page), `${side}, ${mode}, ${wide} wide`, mode === 'fullscreen' ? 'Exit Full Screen' : 'Enter Full Screen');
      }
      // Out over the page.
      for (const side of ['left', 'right']) {
        await mount({ side, kept: false });
        await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' } as any));
        there(await read(page), `${side}, out over the page`, 'Exit Full Screen');
      }

      // The Library over the sidebar: there all the same, on the left where they were, clear of its rail in a low window too.
      for (const side of ['left', 'right']) for (const height of [800, 600]) {
        await page.setViewportSize({ width: 1280, height });
        await mount({ side });
        const before = there(await read(page), `${side}, ${height} high`, 'Exit Full Screen');
        await page.evaluate(() => { T.rtDispatch('library.open'); });
        await page.waitForFunction(() => { const l = document.querySelector('.library'); return !!l && getComputedStyle(l).visibility === 'visible'; });
        const now = there(await read(page), `${side}, ${height} high, the Library open`, 'Exit Full Screen');
        // (NeXTSTEP's miniaturize key is at the left end of the page's own title bar, which starts where the Library ends: as far from that.)
        const from = (b: typeof now[number]) => (id === 'nextstep' && b.action === 'window.minimize' ? b.x - b.bar : b.x);
        if (side === 'left') assert.deepEqual(now.map((b) => [from(b), b.y]), before.map((b) => [from(b), b.y]), `${height} high: as if the Library came in behind them`);
        const first = await page.evaluate(() => { const r = document.querySelector('.lib-section')!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top }; });
        for (const b of now) assert.ok(b.y + 6 <= first.top || b.right <= first.left || b.left >= first.right, `${side}, ${height} high: ${b.action} over the Library's rail ${JSON.stringify([b, first])}`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });

      // Pressed: each asks its own of the app. Its signs: none at rest, all three with the pointer on any.
      await mount();
      await page.mouse.move(700, 500);
      const rest = there(await read(page), 'at rest', 'Exit Full Screen');
      for (const b of rest) await page.mouse.click(b.x, b.y);
      assert.deepEqual(await page.evaluate(() => T.rtPerformed().filter((n) => n.startsWith('window.'))), NAMES);
      // (By what's drawn, however a theme draws it: the first two change as the pointer comes onto the third.)
      const seen = async (of: typeof rest) => { await page.evaluate(() => T.rtFrames(2)); const each = []; for (const b of of) each.push((await page.screenshot({ clip: { x: b.left, y: b.top, width: b.right - b.left, height: b.bottom - b.top } })).toString('base64')); return each.join(); };
      const two = rest.slice(0, 2);
      const over = await seen(two);
      await page.mouse.move(700, 500);
      // (Or at rest too, as Windows' are: then the buttons look different without them.)
      const without = over === await seen(two) ? await page.addStyleTag({ content: '[aria-label="Close Window"] > *, [aria-label="Minimize"] > * { visibility: hidden !important; }' }) : null;
      assert.notEqual(over, await seen(two), 'every sign shown with the pointer on one');
      await without?.evaluate((el) => (el as Element).remove());

      // Not in front: another look, there all the same.
      // (In Windows 95 and NeXTSTEP it's the title bar they're in that turns gray, the buttons staying as they are: a strip of it beside them too.)
      const end = id === 'gray' ? Math.min(...rest.map((b) => b.left)) : id === 'nextstep' ? rest[2].left : null;
      const bar = end === null ? rest : [...rest, { ...rest[0], left: end - 12, right: end - 4 }];
      const front = await seen(bar);
      await page.evaluate(() => { (__rt.host as unknown as { focused: boolean }).focused = false; T.rtSetUi({ sidebarDocked: false } as any); });
      there(await read(page), 'not in front', 'Exit Full Screen');
      assert.notEqual(await seen(bar), front, 'another look with the window not in front');

      // A new window there, smaller than the display yet (⌘N): Margin.app is asked to make it large.
      await mount({ look: false });
      await page.evaluate(() => { (__rt.host as unknown as { smallWindow: boolean }).smallWindow = true; T.rtSetUi({ sidebarDocked: false } as any); });
      const [, , small] = there(await read(page), 'a new one, small', 'Enter Full Screen');
      await page.mouse.click(small.x, small.y);
      assert.deepEqual(await page.evaluate(() => T.rtPerformed()), ['window.fullscreen'], 'asked of the app');

      // Where Margin always covers the display: the third leaves the page alone on it, and back.
      await mount({ look: false });
      const [, , third] = there(await read(page), 'always over the display', 'Enter Full Page');
      const kept = await page.evaluate(() => T.rtLayouts().at(-1)!);
      await page.mouse.click(third.x, third.y);
      await page.mouse.move(700, 500);
      const alone = await page.evaluate(async () => { await T.rtFrames(3); const r = document.querySelector('m-page')!.getBoundingClientRect(); return { box: [r.left, r.top, r.right, r.bottom], hidden: !document.querySelector('.margin-sidebar') || document.querySelector('.margin-sidebar')!.getBoundingClientRect().right <= 0 || getComputedStyle(document.querySelector('.margin-sidebar')!).visibility === 'hidden', asked: T.rtPerformed().filter((n) => n.startsWith('window.')) }; });
      assert.deepEqual([alone.box, alone.asked], [[0, 0, 1280, 800], []], 'the page to the display\'s edges, nothing asked of the app');
      // (Nothing of Margin's is in sight then: it says the way back.)
      const said = page.locator('m-toast');
      assert.match((await said.textContent())!, /Full page\. Press ⌃⌘F to go back\.\s*Go Back/);
      await page.evaluate(() => T.rtSetUi({ sidebar: 'peek' } as any));
      const [, , back] = there(await read(page), 'the page alone, the sidebar out over it', 'Exit Full Page');
      await page.mouse.click(back.x, back.y);
      const again = await page.evaluate(async () => { await T.rtFrames(3); return T.rtLayouts().at(-1)!; });
      assert.deepEqual(again, kept, 'as it was');
      await eventually(async () => assert.equal((await said.count()) ? (await said.textContent())!.trim() : '', '', 'and says it no more'));
      // Or by the button on what it said.
      await page.evaluate(async () => { T.rtDispatch('window.fullscreen'); await T.rtFrames(2); });
      await said.getByRole('button', { name: 'Go Back' }).click();
      assert.deepEqual(await page.evaluate(async () => { await T.rtFrames(3); return T.rtLayouts().at(-1)!; }), kept, 'back by its button');
      // Or by the sidebar's own button, out over the page.
      if (id !== 'arcadia') return;
      const toggled = await page.evaluate(async () => { T.rtDispatch('window.fullscreen'); await T.rtFrames(2); T.rtSentClear(); T.rtDispatch('sidebar.toggle'); await T.rtFrames(3); return { at: T.rtLayouts().at(-1)!, sent: T.rtSent().filter(([type]: any) => type === 'updateSettings') }; });
      assert.deepEqual(toggled, { at: kept, sent: [] }, 'as it was, Keep open not touched');
      // Or from the display's top edge, where a full-screen app's way back is on the Mac: the sidebar comes out, its buttons with it.
      await page.evaluate(() => { T.rtDispatch('window.fullscreen'); });
      // (Margin.app says where the pointer is over the page.)
      const point = (x: number, y: number) => page.evaluate(([px, py]) => { T.rtPointer(px, py); }, [x, y]);
      await point(700, 300);
      await point(700, 0);
      await page.waitForFunction(() => __rt.runtime.ui.sidebar === 'peek');
      await point(700, 300);
      const [, , out] = there(await read(page), 'out by the top edge', 'Exit Full Page');
      await page.mouse.move(out.x, out.y, { steps: 6 });
      await page.mouse.click(out.x, out.y);
      assert.deepEqual(await page.evaluate(async () => { await T.rtFrames(3); return T.rtLayouts().at(-1)!; }), kept, 'back by the sidebar\'s button');
      // (With Margin round the page the top edge is the page's own.)
      const left = (x: number, y: number) => page.evaluate(([px, py]) => { T.rtPointerLeft(px, py); }, [x, y]);
      await point(700, 0);
      await left(700, -12);
      await page.evaluate(() => T.rtFrames(3));
      assert.equal(await page.evaluate(() => __rt.runtime.ui.sidebar), null);
      // Where the menu bar keeps a strip of the display over the window, the edge is in that: the pointer went up out of the window.
      await page.evaluate(() => { T.rtDispatch('window.fullscreen'); });
      await point(700, 300);
      await left(700, 1100);
      await page.evaluate(() => T.rtFrames(3));
      assert.equal(await page.evaluate(() => __rt.runtime.ui.sidebar), null, 'not by another edge');
      await left(700, -12);
      await page.waitForFunction(() => __rt.runtime.ui.sidebar === 'peek');
    }));

    await t.test('a theme that says only where they are: Margin\'s plain ones there, in its own ink', () => open(() => null, async (page) => {
      const loaded = await page.evaluate((p) => T.loadPackage(p), PLAIN);
      assert.ok(loaded.ok, JSON.stringify(loaded));
      for (const mode of ['fullscreen', 'windowed']) {
        await page.evaluate((mode) => T.mountRuntime({ container: 'document', width: 1280, height: 800, mode, appWindow: true, platform: { browser: 'safari', os: 'mac', app: true, features: { windowLook: true } } } as any), mode);
        const found = there(await read(page), mode, mode === 'fullscreen' ? 'Exit Full Screen' : 'Enter Full Screen');
        assert.deepEqual(found.map((b) => [b.x, b.y, b.right - b.left]), [[20, 17, 12], [40, 17, 12], [60, 17, 12]], 'in the middle of its box, 12 points, 20 apart');
        for (const b of found) await page.mouse.click(b.x, b.y);
        assert.deepEqual(await page.evaluate(() => T.rtPerformed()), NAMES);
      }
      // Over a browser's window, no buttons of ours.
      await page.evaluate(() => T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'windowed' } as any));
      assert.deepEqual((await read(page)).map((b) => b.count), [0, 0, 0]);
    }));
  });
}
