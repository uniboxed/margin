// Arcadia's page toolbar laid out as Arc's (docs/ARC-SIDEBAR.md "The page toolbar"): where each button and the address
// sit, what gives way in a narrow bar, a split's panes, Stop while a page loads, and the page's corner as its colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import type { Page } from 'playwright';
import { buildSync } from 'esbuild';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, harnessScript, themeForPage } from './package.ts';
import { elapse, until } from '../support/wait.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
declare const tint: typeof import('../../extension/content/toolbar-tint.ts');
const script = harnessScript();
const tintScript = buildSync({ entryPoints: ['extension/content/toolbar-tint.ts'], bundle: true, write: false, format: 'iife', globalName: 'tint' }).outputFiles[0].text;
const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const SITE = 'https://www.example.org/a';

async function mount(page: Page, width: number, url = SITE, replies: Record<string, unknown> = {}, settings: Record<string, unknown> = {}) {
  await page.route('**/*', (route) => route.abort());
  await page.setContent('<!doctype html><body style="margin:0"></body>');
  await page.addScriptTag({ content: script });
  await page.evaluate((pkg) => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
  await page.evaluate(({ width, url, replies, settings }) => T.mountRuntime({ width, replies, height: 600, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen',
    platform: { browser: 'safari', os: 'mac', app: true, features: { newSplit: true } }, settings: { pageToolbar: true, sidebarPinnedOpen: true, ...settings },
    prepare(mock) { mock.state.tabs[1000].url = url; } }), { width, url, replies, settings });
  await page.locator('m-page-toolbar').first().waitFor();
}
// Each bar's seen buttons: their middles from its left edge, and from its right one.
const bars = (page: Page) => page.locator('m-page-toolbar').evaluateAll((all) => all.map((bar) => {
  const box = bar.getBoundingClientRect();
  const seen = [...bar.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetWidth && getComputedStyle(b).visibility !== 'hidden');
  const tool = (b: HTMLElement) => b.dataset.tool ?? (b.matches('.m-tool-url') ? 'address' : 'pin');
  const mid = (b: Element) => { const r = b.getBoundingClientRect(); return r.left + r.width / 2; };
  return {
    face: bar.hasAttribute('m-face'), width: box.width, tools: seen.map(tool),
    left: Object.fromEntries(seen.map((b) => [tool(b), mid(b) - box.left])) as Record<string, number>,
    right: Object.fromEntries(seen.map((b) => [tool(b), box.right - mid(b)])) as Record<string, number>,
    over: bar.scrollWidth - bar.clientWidth,
  };
}));
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.6, `${what}: ${a}, Arc's ${b}`);

for (const [name, engine] of ENGINES) {
  test('Safari\'s own warning over a page: the bar in the warning\'s colour, only the page under it to go back to, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [scheme, color] of [['dark', '#1e1e1e'], ['light', '#f6f6f6']] as const) {
        const page = await browser.newPage({ viewport: { width: 1200, height: 600 }, colorScheme: scheme });
        await mount(page, 1200, SITE, { pageWarns: true });
        const look = () => page.evaluate(() => {
          const bar = document.querySelector<HTMLElement>('m-page-toolbar')!;
          return [bar.style.getPropertyValue('--m-tab-color'), ...['back', 'forward'].map((t) => bar.querySelector<HTMLButtonElement>(`[data-tool=${t}]`)!.disabled)];
        });
        await page.waitForFunction(() => document.querySelector<HTMLButtonElement>('m-page-toolbar [data-tool=back]')!.disabled);
        assert.deepEqual(await look(), [color, true, true], scheme + ': a tab that had no page');
        await page.evaluate((url) => T.rtPageHistory(1000, url, false, true), SITE);
        assert.deepEqual(await look(), [color, false, true], scheme + ': back to the page under it');
        await page.close();
      }
    } finally { await browser.close(); }
  });
  test('a page that hasn\'t said its colour yet: as dark as Safari\'s empty page on a dark Mac, the theme\'s own on a light one, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [scheme, color] of [['dark', '#1e1e1e'], ['light', '']] as const) {
        const page = await browser.newPage({ viewport: { width: 1200, height: 600 }, colorScheme: scheme });
        await mount(page, 1200);
        const look = () => page.evaluate(() => document.querySelector<HTMLElement>('m-page-toolbar')!.style.getPropertyValue('--m-tab-color'));
        assert.equal(await look(), color, scheme);
        await page.evaluate((url) => T.rtPageHistory(1000, url, false, false), SITE);
        assert.equal(await look(), color, scheme + ': a page that hasn\'t said its colour yet');
        await page.evaluate((url) => T.rtToolbarTint(1000, url, null), SITE);
        assert.equal(await look(), '', scheme + ': a page there that says no colour');
        await page.close();
      }
    } finally { await browser.close(); }
  });
  test('Back and Forward fade and stop with nowhere to go, in the bar, the panel and the sidebar, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200);
      const look = () => page.evaluate(() => ['back', 'forward', 'reload'].map((t) => {
        const b = document.querySelector<HTMLButtonElement>(`m-page-toolbar [data-tool=${t}]`)!;
        return [b.disabled, b.hasAttribute('m-nowhere')].join();
      }));
      const lit = 'false,false', off = 'true,true';
      const say = (id: number, back: boolean, forward: boolean, url = SITE) => page.evaluate(([id, url, back, forward]) => T.rtPageHistory(id as number, url as string, back as boolean, forward as boolean), [id, url, back, forward]);
      assert.deepEqual(await look(), [lit, lit, lit], 'a page that says nothing');
      await say(1001, false, false);
      assert.deepEqual(await look(), [lit, lit, lit], 'another tab\'s');
      const kept = await page.locator('m-page-toolbar').elementHandle();
      await say(1000, false, false);
      assert.deepEqual(await look(), [off, off, lit]);
      await elapse(250, 'its fade');
      const opacity = await page.evaluate(() => getComputedStyle(document.querySelector('m-page-toolbar [data-tool=back]')!).opacity);
      assert.equal(opacity, '0.38');
      await page.mouse.click(...await page.locator('m-page-toolbar [data-tool=back]').evaluate((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as [number, number]; }));
      const went = () => page.evaluate(() => [...T.rtPerformed(), ...T.rtSent().map(([k]) => k)].filter((k) => /^(nav\.|go)/.test(k)));
      assert.deepEqual(await went(), []);
      await say(1000, true, false);
      assert.deepEqual(await look(), [lit, off, lit]);
      await page.locator('m-page-toolbar [data-tool=back]').click();
      assert.equal((await went()).length, 1);
      assert.ok(await kept!.evaluate((b) => b.isConnected), 'the bar never drawn again for it');
      // The toolbar off: the sidebar's own.
      await page.evaluate(() => T.rtSettings({ pageToolbar: false }));
      const side = () => page.evaluate(() => ['Back', 'Forward'].map((l) => document.querySelector<HTMLButtonElement>(`.margin-sidebar .nav[aria-label=${l}]`)!.disabled));
      assert.deepEqual(await side(), [false, true]);
      await say(1000, false, true);
      assert.deepEqual(await side(), [true, false]);
    } finally { await browser.close(); }
  });

  test('a pinned extension has its own icon, a plain one in the bar\'s ink, or its letter, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      await mount(page, 1200, SITE, { extensionIcons: { a: { src: png, plain: false }, b: { src: png, plain: true }, c: { src: 'https://example.org/x.png' } }, pageTool: 'no toolbar' });
      await page.evaluate(() => T.rtSettings({ toolbarPins: ['a', 'b', 'c', 'd'].map((id) => JSON.stringify({ id, name: 'pin ' + id, profile: '' })) }));
      await page.waitForFunction(() => document.querySelector('m-page-toolbar m-ext-icon[data-ext=d]')?.textContent === 'P');
      const marks = () => page.locator('m-page-toolbar m-ext-icon').evaluateAll((all) => all.map((el) => {
        const s = getComputedStyle(el), r = el.getBoundingClientRect(), has = (v: string) => v.startsWith('url("data:image/png');
        return [r.width, r.height, has(s.backgroundImage), has(s.maskImage), s.backgroundColor === s.color, el.textContent].join();
      }));
      const want = ['16,16,true,false,false,', '16,16,false,true,true,', '16,16,false,false,false,P', '16,16,false,false,false,P'];
      assert.deepEqual(await marks(), want);
      assert.equal(await page.locator('m-page-toolbar button[aria-label="pin a"]').count(), 1);
      // Drawn again: known at once, never asked again.
      await page.evaluate(() => T.rtSettings({ developerSites: ['www.example.org'] }));
      assert.deepEqual(await marks(), want);
      const asked = await page.evaluate(() => T.rtSent().filter(([k]) => k === 'extensionIcons').map(([, p]) => p.ids));
      assert.deepEqual(asked, [['a', 'b', 'c', 'd']]);
      await page.locator('m-page-toolbar [data-tool=extensions]').click();
      await page.locator('m-site-panel small', { hasText: 'Margin couldn’t read which extensions are on' }).waitFor();
    } finally { await browser.close(); }
  });

  test('a page of Chrome\'s or Edge\'s: its own browser\'s settings and extensions, pins of its own, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      const ext = { id: 'chrome-extension:' + 'a'.repeat(32), name: 'Reader' };
      await mount(page, 1200, SITE, { pageTool: [ext] });
      const bar = page.locator('m-page-toolbar'), panel = page.locator('m-site-panel');
      // (One page's own browser goes before its space's: a tab of another space's kept in a split.)
      const change = (what: { space?: string, tab?: string }) => page.evaluate((w) => {
        const rt = (window as any).__rt, state = rt.mock.state;
        rt.mock.state = { ...state, spaces: state.spaces.map((s: any) => ({ ...s, browser: w.space, profile: 'p-1' })),
          tabs: { ...state.tabs, 1000: { ...state.tabs[1000], browser: w.tab } } };
        rt.host.setState(rt.mock.state);
      }, what);
      const pins = () => page.evaluate(() => (T.rtSent().filter(([k]) => k === 'updateSettings').at(-1)?.[1].patch.toolbarPins as string[]).map((p) => JSON.parse(p).profile));
      const last = () => page.evaluate(() => T.rtSent().filter(([k]) => k === 'pageTool').at(-1)?.[1]);
      for (const [what, its, pin] of [[{ space: 'chrome' }, 'Chrome', 'chrome:p-1'], [{ space: 'edge' }, 'Edge', 'edge:p-1'], [{ tab: 'edge' }, 'Edge', 'edge:'], [{ space: 'chrome', tab: 'edge' }, 'Edge', 'edge:'], [{}, 'Safari', 'p-1']] as const) {
        await change(what);
        await bar.locator('[data-tool=controls]').click();
        await panel.getByRole('button', { name: 'Site Settings in ' + its, exact: true }).click();
        assert.equal((await last()).action, 'permissions');
        await bar.locator('[data-tool=controls]').click();
        await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
        await panel.getByText(its + ' extensions', { exact: true }).waitFor();
        await panel.getByText('Pin a button to this profile’s toolbar.').waitFor();
        await panel.getByRole('button', { name: 'Pin Reader', exact: true }).click();
        assert.deepEqual(await pins(), [pin], JSON.stringify(what));
        await page.keyboard.press('Escape');
        await page.evaluate(() => T.rtSettings({ toolbarPins: [] }));
      }
      // The browser says no: said of that browser, never of Safari.
      await page.reload();
      await mount(page, 1200, SITE, { pageTool: 'unread' });
      await change({ space: 'chrome' });
      await bar.locator('[data-tool=controls]').click();
      await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
      await panel.getByText('Choose Manage in Chrome…').waitFor();
      assert.ok(!(await panel.innerText()).includes('Safari'));
      await panel.getByRole('button', { name: 'Manage in Chrome…', exact: true }).click();
      assert.equal((await last()).action, 'settings');
      await page.getByText('Couldn’t open Chrome’s extensions page.').waitFor();
    } finally { await browser.close(); }
  });

  test('the site\'s panel hangs from an address at the top and stands on one at the window\'s bottom, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200);
      await page.evaluate(() => T.rtSettings({ pageToolbar: false }));
      const panel = page.locator('m-site-panel'), address = page.locator('.address-bar');
      const opened = async () => {
        await page.locator('m-site-tools [data-tool=controls]').click();
        await panel.waitFor();
        const at = (await panel.boundingBox())!, bar = (await address.boundingBox())!;
        await page.keyboard.press('Escape');
        return { top: at.y, bottom: at.y + at.height, bar: [bar.y, bar.y + bar.height] };
      };
      const hung = await opened();
      assert.ok(hung.top >= hung.bar[1], `under it: ${JSON.stringify(hung)}`);
      // (As a look with its address at the foot of the sidebar has it.)
      await page.addStyleTag({ content: '.address-bar { position: fixed !important; left: 8px; bottom: 120px; z-index: 9; width: 230px; }' });
      const stood = await opened();
      assert.ok(stood.bottom <= stood.bar[0] && stood.top >= 6, `over it, in the window: ${JSON.stringify(stood)}`);
    } finally { await browser.close(); }
  });

  test('one press of a browser\'s control at a time: a second one is no error, one while the extensions are read waits for them, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200);
      // (Answered when the test says so.)
      await page.evaluate(() => {
        const host = (window as any).__rt.host, send = host.send.bind(host);
        (window as any).asked = [];
        host.send = (type: string, payload: any) => type !== 'pageTool' ? send(type, payload)
          : new Promise((done) => (window as any).asked.push({ action: payload.action + (payload.id ? ' ' + payload.id : ''), tab: payload.tabId, at: payload.at, title: payload.title, done }));
      });
      await page.evaluate(() => T.rtSettings({ toolbarPins: [JSON.stringify({ id: 'org.a', name: 'Passwords', profile: '' })] }));
      const asked = () => page.evaluate(() => (window as any).asked.map((a: any) => a.action));
      const answer = (i: number, value: unknown) => page.evaluate(([i, value]) => (window as any).asked[i as number].done(value), [i, value]);
      const toast = page.locator('m-toast');
      const bar = page.locator('m-page-toolbar'), panel = page.locator('m-site-panel');
      const pin = bar.getByRole('button', { name: 'Passwords', exact: true });
      const look = () => pin.evaluate((el) => [el.getAttribute('aria-busy'), getComputedStyle(el).backgroundColor]);
      await pin.click();
      await page.mouse.move(600, 400);
      const [busy, ground] = await look();
      assert.equal(busy, 'true');
      assert.ok(!/rgba\(.*, 0\)|transparent/.test(ground!), 'seen as pressed: ' + ground);
      await pin.click();
      assert.deepEqual(await asked(), ['extension org.a'], 'asked once');
      assert.equal(await toast.innerText(), '', 'and nothing said of the second press');
      await answer(0, true);
      await page.waitForFunction(() => !document.querySelector('[aria-busy]'));
      // What the app is still busy with isn't an error either; a no is said, the button let go of.
      await pin.click();
      await answer(1, 'busy');
      await page.waitForFunction(() => !document.querySelector('[aria-busy]'));
      assert.equal(await toast.innerText(), '');
      await pin.click();
      await answer(2, false);
      await page.getByText('This button is unavailable in Safari’s current toolbar.').waitFor();
      assert.equal((await look())[0], null);
      // The extensions still being read as one is pressed: it's asked for as soon as they are.
      await bar.locator('[data-tool=controls]').click();
      await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
      await panel.getByRole('button', { name: 'Safari Settings…', exact: true }).click();
      assert.deepEqual((await asked()).slice(3), ['extensions']);
      await answer(3, []);
      await page.waitForFunction(() => (window as any).asked.length === 5);
      assert.equal((await asked())[4], 'settings');
      assert.equal(await panel.count(), 0);
      await answer(4, true);
      // Share hangs from the button its panel does; the page's text says what came of it.
      await bar.locator('[data-tool=controls]').click();
      await panel.getByRole('button', { name: 'Share', exact: true }).click();
      const share = await page.evaluate(() => (window as any).asked[5]);
      const box = (await bar.locator('[data-tool=controls]').boundingBox())!;
      assert.deepEqual([share.action, share.at], ['share', [box.x, box.y, box.width, box.height].map(Math.round)]);
      assert.equal(typeof share.title, 'string');
      await answer(5, true);
      for (const [i, value, said] of [[6, 'no text', 'No text found on this page'], [7, false, 'Couldn’t read the text on this page.'], [8, true, 'Text copied']] as const) {
        await bar.locator('[data-tool=controls]').click();
        await panel.getByRole('button', { name: 'Capture Text', exact: true }).click();
        await answer(i, value);
        await page.getByText(said, { exact: true }).waitFor();
      }
      // The list still being read as another tab comes in front: that one's own is asked for, after it, and never the other's shown.
      await bar.locator('[data-tool=controls]').click();
      await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
      await page.evaluate(() => T.rtApply('activate', 1001));
      await bar.locator('[data-tool=controls]').click();
      await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
      assert.equal((await asked()).length, 10);
      await answer(9, [{ id: 'org.other', name: 'The other tab’s' }]);
      await page.waitForFunction(() => (window as any).asked.length === 11);
      assert.deepEqual(await page.evaluate(() => (window as any).asked.slice(9).map((a: any) => [a.action, a.tab])), [['extensions', 1000], ['extensions', 1001]]);
      await answer(10, [{ id: 'org.this', name: 'This tab’s' }]);
      await panel.getByRole('button', { name: 'This tab’s', exact: true }).waitFor();
      assert.equal(await panel.getByRole('button', { name: 'The other tab’s', exact: true }).count(), 0);
    } finally { await browser.close(); }
  });

  test('more extensions pinned than the toolbar shows: a button for the rest, and the panel says which show, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200, SITE, { pageTool: [{ id: 'org.0', name: 'Pin 0' }] });
      const pin = (n: number) => page.evaluate((n) => T.rtSettings({ toolbarPins: Array.from({ length: n }, (_, i) => JSON.stringify({ id: 'org.' + i, name: 'Pin ' + i, profile: '' })) }), n);
      const bar = page.locator('m-page-toolbar'), panel = page.locator('m-site-panel');
      const end = async () => (await bars(page))[0].tools.slice(-7);
      await pin(4);
      assert.deepEqual(await end(), ['address', 'pin', 'pin', 'pin', 'pin', 'controls', 'panes']);
      await pin(6);
      assert.deepEqual((await end()).slice(-4), ['pin', 'extensions', 'controls', 'panes']);
      await bar.getByRole('button', { name: '2 more extensions', exact: true }).click();
      await panel.getByText('The first four pinned show in the toolbar, the rest here.').waitFor();
      assert.equal(await panel.getByRole('button', { name: /^Unpin Pin \d$/ }).count(), 6, 'all of them');
      await page.keyboard.press('Escape');
      await page.evaluate(() => T.rtSettings({ pageToolbar: false }));
      await page.locator('m-site-tools [data-tool=controls]').click();
      await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
      await panel.getByText('The first two pinned show in the sidebar where there’s room, the rest here.').waitFor();
    } finally { await browser.close(); }
  });

  test('the page toolbar sits as Arc\'s, whatever is pinned and however narrow, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      // (A sidebar of the usual width takes less in the smallest of these windows, and the bar is wider.)
      await mount(page, 1200, SITE, {}, { themes: { arcadia: { sidebarWidth: 220 } } });
      for (const pins of [0, 3]) {
        await page.evaluate((n) => T.rtSettings({ toolbarPins: Array.from({ length: n }, (_, i) => JSON.stringify({ id: 'org.' + i, name: 'Pin ' + i, profile: '' })) }), pins);
        const [bar] = await bars(page);
        near(bar.left.back, 21, 'Back');
        near(bar.left.forward, 58, 'Forward');
        near(bar.left.reload, 95, 'Reload');
        near(bar.right.panes, 21, 'Split View');
        near(bar.right.controls, 57, 'Site controls');
        near(bar.left.address, bar.width / 2, `the address, ${pins} pinned`);
        // (Copy URL's own 24 pt box, the address starting 20 pt into it.)
        const boxes = await page.evaluate(() => ['[data-tool=copy]', '.m-tool-url'].map((s) => { const r = document.querySelector('m-page-toolbar ' + s)!.getBoundingClientRect(); return [r.left, r.width, r.height]; }));
        near(boxes[1][0] - boxes[0][0], 20, 'the address from Copy URL');
        assert.deepEqual([boxes[0][1], boxes[0][2], boxes[1][2]], [24, 24, 24]);
      }
      const sidebar = 1200 - (await bars(page))[0].width;
      for (const [width, gone] of [[600, []], [420, []], [360, ['reload']], [290, ['reload', 'controls', 'copy']]] as const) {
        await page.setViewportSize({ width: Math.round(width + sidebar), height: 600 });
        const [bar] = await bars(page);
        near(bar.width, width, 'the bar');
        assert.deepEqual(['back', 'forward', 'reload', 'copy', 'address', 'controls', 'panes'].filter((t) => !bar.tools.includes(t)), ['reload', 'copy', 'controls'].filter((t) => (gone as readonly string[]).includes(t)));
        assert.equal(bar.over, 0, `nothing cut off at ${width}`);
        near(bar.right.panes, 21, `Split View at ${width}`);
      }
      await page.locator('m-page-toolbar [data-tool=panes]').click();
      assert.deepEqual(await page.locator('m-menu .menu-item').count(), 0, 'Split View adds one, no menu');
      await page.setViewportSize({ width: 1200, height: 600 });
      // An app's bar has it too; Margin's own pages have nothing to split.
      await page.evaluate(() => {
        const rt = (window as any).__rt, tabs = rt.mock.state.tabs;
        rt.mock.state = { ...rt.mock.state, apps: [{ bundleId: 'com.example.Notes', name: 'Notes', icon: null }], tabs: { ...tabs, 1001: { ...tabs[1001], url: 'app://com.example.Notes', title: 'Notes' } } };
        rt.host.setState(rt.mock.state);
        T.rtApply('activate', 1001);
      });
      assert.deepEqual((await bars(page))[0].tools, ['copy', 'address', 'panes']);
      // Its bar is light or dark as the app is (the system's), whatever the Space's own look; a page's keeps the Space's.
      const ground = () => page.locator('m-page-toolbar').evaluate((el) => getComputedStyle(el).backgroundColor);
      await page.evaluate((url) => T.rtToolbarTint(1000, url, null), SITE);
      for (const [dark, own] of [[true, 'light'], [false, 'dark']] as const) {
        await page.evaluate(([dark, appearance]) => {
          (window as any).__systemDark = dark;
          T.rtChange('setBackground', 'personal', { colors: ['#ddeedd'], intensity: 0.7, appearance });
          T.rtApply('activate', 1000);
        }, [dark, own] as const);
        assert.equal(await ground(), own === 'light' ? 'rgb(255, 255, 255)' : 'rgb(36, 36, 38)', 'a page with no colour yet');
        await page.evaluate(() => T.rtApply('activate', 1001));
        assert.equal(await ground(), dark ? 'rgb(36, 36, 38)' : 'rgb(255, 255, 255)', 'an app');
      }
      await page.evaluate(() => T.rtPageState('empty'));
      assert.deepEqual((await bars(page))[0].tools, ['copy', 'address']);
    } finally { await browser.close(); }
  });

  // The keys go with the pointer: a button gone or moved, or another name in one of the bars, blinked at every move from pane to
  // pane (2026-12-27: "why are we changing the toolbar").
  test('a split\'s toolbars hold the same whichever pane has the keys in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const kind of ['pages', 'pages, one loading', 'a developer site', 'apps', 'an app and a page', 'pages, narrow'] as const) {
        const page = await browser.newPage({ viewport: { width: kind.endsWith('narrow') ? 860 : 1300, height: 600 } });
        await mount(page, kind.endsWith('narrow') ? 860 : 1300);
        await page.mouse.move(700, 500);
        const ids = await page.evaluate((kind) => {
          const rt = (window as any).__rt, ids = T.rtTodayIds(2) as number[], [a, b] = ids, tabs = { ...rt.mock.state.tabs };
          const site = (id: number, host: string, loading = false) => { tabs[id] = { ...tabs[id], url: `https://${host}/page`, title: 'Page of ' + host, loading }; };
          const app = (id: number, name: string) => { tabs[id] = { ...tabs[id], url: 'app://com.example.' + name, title: name }; };
          site(a, 'www.example.org', kind.endsWith('loading')); site(b, 'news.example.com');
          if (kind.includes('app')) app(a, 'Notes');
          if (kind === 'apps') app(b, 'Maps');
          const pins = [{ profile: 'safari:', name: 'Reader Plus', id: 'com.example.reader' }, { profile: 'safari:', name: 'Notes Clipper', id: 'com.example.clip' }].map((p) => JSON.stringify(p));
          rt.mock.state = { ...rt.mock.state, tabs, apps: ['Notes', 'Maps'].map((name) => ({ bundleId: 'com.example.' + name, name, icon: null })),
            settings: { ...rt.mock.state.settings, toolbarPins: pins, developerSites: kind === 'a developer site' ? ['www.example.org'] : [] } };
          rt.host.setState(rt.mock.state);
          return ids;
        }, kind);
        await page.evaluate((ids) => T.rtSplit(ids), ids);
        await page.locator('m-page-toolbar[m-face]').waitFor();
        await elapse(700, 'a load is Stop by then, in both bars');
        const read = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('m-page > m-page-toolbar')].map((bar) => {
          const at = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 2) / 2).join(' '); };
          const look = getComputedStyle(bar);
          return [bar.getAttribute('m-tools-for')!, { at: at(bar), look: [look.backgroundColor, look.color, look.borderBottom].join(' | '), face: bar.hasAttribute('m-face'),
            buttons: [...bar.querySelectorAll<HTMLButtonElement>('button')].map((b) => {
              const c = getComputedStyle(b);
              return [b.getAttribute('aria-label'), b.textContent, at(b), c.visibility, c.opacity, c.color, b.disabled, [...b.querySelectorAll('svg')].map((s) => getComputedStyle(s).opacity + s.outerHTML.length)].join(' | ');
            }) }];
        })));
        const before = await read(), panes = Object.keys(before);
        assert.equal(panes.length, 2, kind);
        assert.ok(panes.every((id) => before[id].buttons.every((b) => !b.includes('hidden'))), `${kind}: nothing hidden: ${JSON.stringify(before, null, 1)}`);
        await page.evaluate((id) => T.rtApply('activate', id), ids[1]);
        await page.waitForFunction((id) => document.querySelector(`m-page > m-page-toolbar[m-tools-for="${id}"]:not([m-face])`), String(ids[1]));
        const after = await read();
        for (const id of panes) {
          assert.notEqual(after[id].face, before[id].face, `${kind}: the live bar went to the other pane`);
          assert.deepEqual({ ...after[id], face: 0 }, { ...before[id], face: 0 }, `${kind}: pane ${id}'s bar as it was`);
        }
        await page.close();
      }
    } finally { await browser.close(); }
  });

  test('a press on the toolbar of a split\'s pane without the keys is done once it has them in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200);
      const ids = await page.evaluate(() => T.rtTodayIds(2)) as number[];
      await page.evaluate((ids) => T.rtSplit(ids), ids);
      const performed = () => page.evaluate(() => T.rtPerformed());
      let front = 0;
      for (const [press, done] of [['[data-tool=copy]', async () => (await performed()).at(-1) === 'copyUrl'], ['[data-tool=reload]', async () => (await performed()).at(-1) === 'nav.reload'],
        ['[data-tool=controls]', async () => await page.locator('m-site-panel').count() === 1]] as const) {
        await page.locator('m-page-toolbar[m-face] ' + press).click();
        front = 1 - front;
        await page.evaluate((id) => T.rtApply('activate', id), ids[front]);
        await until(done, { what: press + ' done in the pane pressed' });
      }
      // The site controls open under that pane's own button.
      const at = await page.evaluate(() => { const b = document.querySelector('m-page-toolbar:not([m-face]) [data-tool=controls]')!; return [b.getAttribute('aria-expanded'), document.querySelector('m-page-toolbar[m-face] [data-tool=controls]')!.getAttribute('aria-expanded')]; });
      assert.deepEqual(at, ['true', 'false']);
    } finally { await browser.close(); }
  });

  test('a split\'s pane without the keys: its own options and close, a long name cut at its start in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200);
      await page.mouse.move(700, 500);
      const ids = await page.evaluate(() => T.rtTodayIds(2)) as number[];
      await page.evaluate(([id, url]) => {
        const rt = (window as any).__rt;
        rt.mock.state = { ...rt.mock.state, tabs: { ...rt.mock.state.tabs, [id]: { ...rt.mock.state.tabs[id], url } } };
        rt.host.setState(rt.mock.state);
      }, [ids[0], 'https://a-long-name-in-front.of-the-site-itself.example.org/'] as const);
      await page.evaluate((ids) => T.rtSplit(ids), ids);
      await page.locator('m-page-toolbar[m-face]').waitFor();
      const all = await bars(page), live = all.find((b) => !b.face)!, face = all.find((b) => b.face)!;
      assert.deepEqual(live.tools, ['back', 'forward', 'reload', 'copy', 'address', 'controls', 'panes', 'close']);
      assert.deepEqual(face.tools, live.tools);
      for (const bar of [live, face]) {
        near(bar.right.close, 21, 'Close');
        near(bar.right.panes, 53, 'the options beside it');
        near(bar.right.controls, 89, 'Site controls');
      }
      const other = await page.evaluate(() => T.rtPaneToolbars().panes.find((p) => !p.focused)!.id);
      const closed = () => page.evaluate(() => T.rtSent().filter(([type]) => type === 'closeSplitPane').map(([, p]) => String(p.tabId)));
      // The options, for that pane: the focus left where it is.
      await page.locator('m-page-toolbar[m-face] [data-tool=panes]').click();
      const items = page.locator('m-menu .menu-item');
      assert.deepEqual((await items.allInnerTexts()).map((t) => t.trim()), ['Separate from Split View', 'Swap Panes', 'Stacked', 'Close Split Pane']);
      await page.keyboard.press('Escape');
      // A long name is cut at its start: its end says whose it is.
      const cut = await page.locator('m-page-toolbar .m-tool-url').evaluateAll((all) => all.map((el) => {
        const span = el.querySelector('span')!, name = span.querySelector('bdi')!;
        const s = span.getBoundingClientRect(), n = name.getBoundingClientRect();
        return { text: el.textContent, long: span.scrollWidth > span.clientWidth, end: n.right - s.right, start: s.left - n.left };
      }));
      const long = cut.find((c) => c.text!.startsWith('a-long-name'))!;
      assert.ok(long.long && Math.abs(long.end) <= 1 && long.start > 10, JSON.stringify(long));

      await page.locator('m-page-toolbar[m-face] [data-tool=close]').click();
      assert.deepEqual(await closed(), [other], 'its close is that pane\'s');
    } finally { await browser.close(); }
  });

  test('Reload is Stop once a load has gone on for half a second in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
      await mount(page, 1200);
      const load = (loading: boolean) => page.evaluate((loading) => {
        const rt = (window as any).__rt;
        rt.mock.state = { ...rt.mock.state, tabs: { ...rt.mock.state.tabs, 1000: { ...rt.mock.state.tabs[1000], loading } } };
        rt.host.setState(rt.mock.state);
      }, loading);
      const reload = page.locator('m-page-toolbar [data-tool=reload]');
      const drawn = () => reload.locator('svg').evaluateAll((all) => all.map((s) => Number(getComputedStyle(s).opacity) > 0.5));
      const last = () => page.evaluate(() => T.rtPerformed().at(-1));
      assert.deepEqual(await drawn(), [true, false]);
      await load(true);
      assert.deepEqual(await drawn(), [true, false], 'a quick load never flashes it');
      // (The one gone, the other whole: past the fade between them.)
      await page.waitForFunction(() => {
        const [there, stop] = [...document.querySelectorAll('m-page-toolbar [data-tool=reload] svg')].map((el) => Number(getComputedStyle(el).opacity));
        return there === 0 && stop > 0.9;
      });
      await elapse(200, 'the fade between them');
      assert.deepEqual(await drawn(), [false, true]);
      assert.equal(await reload.getAttribute('aria-label'), 'Stop');
      await reload.click();
      assert.equal(await last(), 'nav.stop');
      await load(false);
      assert.equal(await reload.getAttribute('aria-label'), 'Reload');
      await reload.click();
      assert.equal(await last(), 'nav.reload');
    } finally { await browser.close(); }
  });

  test('a light page on a dark Mac asks for its corner to be looked at, others don\'t, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [scheme, body, want] of [['dark', 'background:#fff', ['#ffffff', true]], ['dark', '', [null, true]], ['dark', 'background:#222', ['#222222', false]],
        ['light', 'background:#fff', ['#ffffff', false]], ['dark', 'background:linear-gradient(red,blue)', [null, true, true]], ['light', 'background:linear-gradient(red,blue)', [null, true, true]],
        // (A page that says how it goes with a dark Mac: Safari leaves it as it is.)
        ['dark', 'background:#fff;color-scheme:light dark', ['#ffffff', false]], ['dark', 'background:#fff;color-scheme:only light', ['#ffffff', false]], ['dark', 'background:#fff;color-scheme:light', ['#ffffff', true]]] as const) {
        const page = await browser.newPage({ viewport: { width: 800, height: 400 }, colorScheme: scheme });
        await page.setContent(`<!doctype html><body style="${body}"><p>words</p></body>`);
        await page.addScriptTag({ content: tintScript });
        const got = await page.evaluate(() => new Promise<unknown>((done) => { tint.watchToolbarTint(() => true, async (_url, color, spot, pictured) => { done([color, spot ? spot[0] > 0.98 && spot[1] < 0.02 : false, ...(pictured ? [true] : [])]); return true; })(); }));
        assert.deepEqual(got, want, `${scheme} ${body}`);
        await page.close();
      }
    } finally { await browser.close(); }
  });

  test('the toolbar\'s colour is the page\'s top right corner as drawn in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
      const color = async (html: string) => { await page.setContent(html); await page.addScriptTag({ content: tintScript }); return page.evaluate(() => tint.toolbarTint(document, window)); };
      const head = '<!doctype html><meta name="theme-color" content="#ffffff"><style>body{margin:0;background:#0f0f0f}div{height:50px}</style>';
      assert.equal(await color(head + '<div></div>'), '#0f0f0f', 'a dark page that names white');
      assert.equal(await color(head + '<div style="background:linear-gradient(90deg,red,blue)"></div>'), '#ffffff', 'no one colour there: the one it names');
      assert.equal(await color(head + '<div style="display:flex"><div style="flex:7;background:#00f"></div><div style="flex:3;background:#0a0"></div></div>'), '#00aa00', 'the right end, not the most of it');
      assert.equal(await color(head + '<div style="background:rgba(255,255,255,.5);position:fixed;inset:0 0 auto"></div>'), '#878787', 'a see-through header over the page');
      assert.equal(await color(head + '<div style="background:#123456"></div><div style="position:absolute;inset:0 0 auto;height:2px;background:red"></div>'), '#123456', 'a thin line along the top is not its colour');
      // (The newer ways to write a colour, as the browser itself paints them. Colours sRGB has: past its edge browsers differ.)
      for (const c of ['oklch(0.95 0.005 220)', 'oklch(0.21 0.034 264.7)', 'oklch(0.62 0.12 150)', 'oklab(0.5 0.05 -0.1)', 'lab(40 20 -30)', 'lch(70 30 100)', 'color(srgb 0.2 0.4 0.6)', 'color(display-p3 0.4 0.5 0.3)', 'hsl(200 50% 40%)']) {
        const ours = await color(head + `<div style="background:${c}"></div>`);
        const painted = await page.evaluate((c) => {
          const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
          x.fillStyle = c;
          x.fillRect(0, 0, 1, 1);
          return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        }, c);
        const got = [1, 3, 5].map((i) => parseInt(String(ours).slice(i, i + 2), 16));
        assert.ok(got.every((n, i) => Math.abs(n - painted[i]) <= 1), `${c}: ${got}, painted ${painted}`);
      }
      assert.equal(await color(head + '<div style="background:oklch(1 0 0 / .5);position:fixed;inset:0 0 auto"></div>'), '#878787', 'a see-through one over the page');
    } finally { await browser.close(); }
  });
}
