// Material (app/shared/ui/themes/material/): Material 3 on Arcadia's template, in WebKit and Chromium. The package loads
// with nothing removed and its bundled Google Sans Flex; colour comes from the space's colour (dynamic colour, light and
// dark); the drawer's parts are Material's (a 48 px search bar, pill rows with the secondary container as the active
// indicator, "New Tab" as an extended FAB, round icon buttons); menus, the command bar and dialogs at Material's
// corners; its own loader (Material 3 Expressive's morphing shape); Settings as its own page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, MATERIAL } from './package.ts';
import { pageLoaderChecks } from './page-card.ts';
import { settingsPageChecks } from './settings-page.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const pkg = themeForPage(MATERIAL);

for (const [name, engine] of ENGINES) {
  test(`Material in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const seen: { requests: string[], errors: string[] } = { requests: [], errors: [] };
      page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) seen.requests.push(r.url()); });
      page.on('pageerror', (e) => seen.errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      const count = (s: string) => ev((x) => T.rtCount(x), s);
      const computed = (s: string, p: string) => ev(([x, y]) => T.rtComputed(x, y), [s, p] as const);
      const rect = async (s: string, nth = 0) => (await ev(([x, n]) => T.rtRect(x, n), [s, nth] as const))!;
      const mount = (o = {}) => ev((x) => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac' }, ...x }), o);

      await t.test('loads with nothing removed, as a package and as a built-in theme, with Google Sans Flex', async () => {
        const raw = await ev((p) => T.loadNeo(p), pkg);
        assert.equal(raw.ok, true);
        assert.deepEqual([raw.removed, raw.errors], [[], []], 'the sanitizer removes nothing');
        const r = await ev((p) => T.loadBuiltin(p, 'material', ['Google Sans Flex']), pkg);
        assert.deepEqual([r.ok, r.id, r.fontErrors], [true, 'material', []]);
        assert.deepEqual(r.fonts, [true], 'its font loaded from its own bytes');
      });

      await t.test('the drawer: a search bar, pill rows, the active one on the secondary container, New Tab as an extended FAB', async () => {
        await mount();
        assert.equal(await count('[m-action], m-for, m-if'), 0, 'no template syntax left');
        assert.ok(await count('.tabs .tab') > 0 && await count('.chip') > 0);
        const address = await rect('.address');
        assert.deepEqual([address.height, await computed('.address', 'border-top-left-radius')], [48, '24px'], 'a full-pill search bar');
        assert.equal(await count('.address .search-icon'), 1, 'a search icon leading');
        assert.match(await computed('.address', 'font-family') ?? '', /^"?Google Sans Flex/);
        const row = await rect('.tabs .tab');
        assert.deepEqual([row.height, await computed('.tabs .tab', 'border-top-left-radius')], [44, '22px'], 'rows as full pills');
        const fab = await rect('.new-tab-row');
        assert.deepEqual([fab.height, await computed('.new-tab-row', 'border-top-left-radius')], [48, '16px'], 'New Tab: an extended FAB');
        assert.ok(fab.width < row.width, 'as wide as its words');
        assert.notEqual(await computed('.new-tab-row', 'box-shadow'), 'none', 'raised');
        const active = await computed('.tabs .tab.active, .pins .pin.active', 'background-color');
        const fabFill = await computed('.new-tab-row', 'background-color');
        assert.ok(active && fabFill && active !== fabFill, `the active indicator (secondary container) apart from the FAB (primary container): ${active} ${fabFill}`);
        assert.deepEqual([(await rect('.bar-button')).width, await computed('.bar-button', 'border-top-left-radius')], [36, '50%'], 'round icon buttons');
        // Dynamic colour: the ground is the space's colour in a neutral surface, an sRGB colour Margin.app can read.
        assert.match(await computed('.margin-sidebar', 'background-color') ?? '', /^rgba?\(|^color\(srgb/);
        await ev(() => T.unmountRuntime());
      });

      // Settings › Appearance: Sidebar position (ui/sidebar-side.ts). On the right, the layout mirrored as a whole: the
      // drawer at the window's right edge, the page card left of it with its insets swapped; hidden, the frame alone
      // and the drawer past the right edge, its hover zone there; out over the page from the right; resized by its left
      // edge. The left as it always was.
      await t.test('the sidebar on the right: the whole layout mirrored, docked, hidden and out over the page', async () => {
        const W = 1440;
        const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} vs ${b}`);
        const sidebarNow = () => ev(() => (window as any).__rt.runtime.vm.window.sidebar as string);
        const settle = () => page.waitForFunction(() => document.querySelector('.margin-sidebar')!.getAnimations().length === 0);
        const insets = async () => { await page.waitForFunction(() => T.rtLayouts().length > 0); return (await ev(() => T.rtLayouts())).at(-1)!; };
        const drawn = async (side: 'left' | 'right', pinned: boolean) => {
          await mount({ settings: { sidebarSide: side, sidebarPinnedOpen: pinned } });
          await settle();
          assert.deepEqual(await ev(() => [(window as any).__rt.runtime.vm.window.side, document.querySelector('.m3')!.getAttribute('data-side')]), [side, side]);
          return { page: await rect('m-page'), sidebar: await rect('.margin-sidebar'), insets: await insets() };
        };

        // Docked.
        const left = await drawn('left', true);
        assert.deepEqual([left.sidebar.left, left.sidebar.width, left.insets.left, left.insets.right, left.insets.top, left.insets.bottom], [0, 280, 280, 8, 8, 8], 'the left as it was');
        const leftResizer = await rect('.resizer');
        const right = await drawn('right', true);
        assert.deepEqual([right.sidebar.right, right.sidebar.width], [W, 280], 'at the window\'s right edge');
        for (const k of ['top', 'bottom'] as const) near(right.insets[k], left.insets[k], k);
        near(right.insets.left, left.insets.right, 'the card\'s left inset: the left layout\'s right one');
        near(right.insets.right, left.insets.left, 'its right inset: the left layout\'s left one');
        near(right.page.left, W - left.page.right, '<m-page> mirrored (its left)');
        near(right.page.right, W - left.page.left, '<m-page> mirrored (its right)');
        assert.equal(right.insets.radius, left.insets.radius, 'its corners');
        const resizer = await rect('.resizer');
        near(resizer.left, W - leftResizer.right, 'the resize edge: the sidebar\'s left one');
        assert.ok(resizer.left < right.sidebar.left && resizer.right > right.sidebar.left, 'straddling the edge to the page');
        // Dragged leftward: wider, the card narrower by as much, saved.
        await page.mouse.move(resizer.x, resizer.y);
        await page.mouse.down();
        await page.mouse.move(resizer.x - 40, resizer.y, { steps: 4 });
        await page.waitForFunction(() => T.rtLayouts().at(-1)!.right === 320, null, { timeout: 5000 });
        await page.mouse.up();
        assert.deepEqual((await ev(() => T.rtSent())).filter(([k]) => k === 'updateSettings').at(-1)?.[1], { patch: { sharedSidebarWidth: 320 } });
        assert.deepEqual([(await rect('.margin-sidebar')).left, (await rect('.margin-sidebar')).right], [W - 320, W], 'grown from its left edge');
        assert.equal(await computed('.margin-sidebar .toggle-icon', 'transform'), 'matrix(-1, 0, 0, 1, 0, 0)', 'the toggle\'s panel at its right');
        assert.equal(await computed('.margin-sidebar .top', 'direction'), 'ltr', 'its rows read left to right');

        // Hidden: the frame alone around the page (the same both sides), the drawer past the right edge.
        const hiddenLeft = await drawn('left', false);
        const hiddenRight = await drawn('right', false);
        for (const k of ['left', 'right', 'top', 'bottom'] as const) near(hiddenRight.insets[k], hiddenLeft.insets[k], `hidden: the ${k} inset`);
        assert.equal(hiddenRight.insets.left, 8);
        assert.ok(hiddenRight.sidebar.left >= W, `hidden: off-screen right (${hiddenRight.sidebar.left})`);
        const zone = await rect('.peek-zone');
        assert.ok(zone.width > 0 && zone.right === W, `the hover zone at the right edge: ${JSON.stringify(zone)}`);

        // Out over the page: from the right, the pointer at the right edge (over the zone; and handed in by the host).
        await page.mouse.move(W - 1, 450);
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'peek');
        await settle();
        const out = await rect('.margin-sidebar');
        assert.deepEqual([out.right, out.width, out.top], [W - 8, 280, 8], 'out over the page in the frame, at the right');
        assert.equal((await insets()).right, 8, 'moving nothing');
        await page.mouse.move(700, 450);
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'hidden', null, { timeout: 5000 });
        await settle();
        assert.ok((await rect('.margin-sidebar')).left >= W, 'back past the right edge');
        await ev(() => T.rtPointer(2, 450));
        assert.equal(await sidebarNow(), 'hidden', 'not from the left edge');
        await ev((x) => T.rtPointer(x, 450), W - 1);
        assert.equal(await sidebarNow(), 'peek', 'from the right edge, handed in');
        await ev(() => T.rtSetUi({ sidebar: null }));
        await ev(() => T.unmountRuntime());
        await page.mouse.move(700, 450);
      });

      await t.test('the command bar: a search view with Material\'s extra-large corner; a dialog\'s 28 px corner', async () => {
        await mount();
        await ev(() => T.rtSetUi({ palette: { open: true, query: '', selected: 0 } }));
        assert.equal(await computed('.palette', 'border-top-left-radius'), '28px');
        assert.equal(await computed('.palette .result', 'border-top-left-radius'), '24px', 'pill rows');
        await ev(() => T.rtSetUi({ palette: { open: false }, prompt: { id: 'p', title: 'Remove theme', text: 'Remove it?', actions: [{ id: 'remove', label: 'Remove', danger: true }, { id: 'cancel', label: 'Cancel' }] } }));
        assert.equal(await computed('.prompt', 'border-top-left-radius'), '28px');
        assert.equal(await computed('.prompt-title', 'font-size'), '24px', 'a headline');
        await ev(() => T.rtSetUi({ prompt: null, notice: { id: 'n', text: 'That tab is no longer open.', actions: [{ id: 'ok', label: 'OK' }] } }));
        const notice = await rect('.notice');
        const bottom = await ev(() => document.documentElement.clientHeight);
        assert.ok(notice.y + notice.height > bottom / 2, 'a snackbar at the bottom');
        await ev(() => T.unmountRuntime());
      });

      await t.test('Settings: Material\'s switches (52 × 32)', async () => {
        await mount({ appWindow: true, platform: { browser: 'safari', os: 'mac', features: { sleepTabs: 'close', blockGestures: true, newTabHint: true, search: 'app' } } });
        await ev(() => T.rtSetUi({ settingsPage: true, settingsCategory: 'browsing' }));
        const toggle = await rect('.settings-form input.toggle');
        assert.deepEqual([toggle.width, toggle.height, await computed('.settings-form input.toggle', 'appearance')], [52, 32, 'none']);
        await ev(() => T.unmountRuntime());
      });

      await t.test('dedicated Settings: its own page, as System Settings (the categories beside the chosen one\'s settings); never under the search field in Margin.app\'s window', async () => {
        await settingsPageChecks(page);
      });

      await pageLoaderChecks(t, browser, {
        id: 'material', dir: MATERIAL, script,
        label: '.opening-label', mark: '.opening-mark',
        animations: ['m3-morph'],
        icon: { size: 32 },
        skeleton: [['.space-title .title', ''], ['.space-title .emoji', ''], ['.tabs', '::after'], ['.spaces', '::before']],
        starting: ['m3-morph', 'm3-breathe'],
      });

      assert.deepEqual(seen.errors, []);
      assert.deepEqual(seen.requests, []);
    } finally {
      await browser.close();
    }
  });
}
