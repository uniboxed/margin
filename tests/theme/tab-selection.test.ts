// Real presses, clicks and drag events. No browser profile or network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, EXAMPLE, harnessScript, themeForPage, themesInScope } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
declare const __rt: HarnessRt;
const script = harnessScript();
const viewport = { width: 1400, height: 900 };
const themes = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;

async function mount(page: Page, theme = 'arcadia', dir = ARCADIA, os = 'mac', windowed = false) {
  await page.route('**/*', route => route.abort());
  await page.setContent('<!doctype html><body style="margin:0"></body>');
  await page.addScriptTag({ content: script });
  const pkg = themeForPage(dir);
  if (windowed) {
    pkg.html = pkg.html.replace('<m-for each="space.rows" as="t">', '<m-for each="space.rows" as="t" window>');
    pkg.css += '\n.margin-sidebar .tabs {height:480px!important;flex:0 0 480px!important;overflow-y:auto!important}';
  }
  await page.evaluate(([pkg, id]) => T.loadBuiltin(pkg, id), [pkg, theme] as const);
  await page.evaluate(({ size, os, count }) => T.mountRuntime({
    ...size, container: 'document', closed: false, hosted: true, staysOnScreen: true,
    platform: { os, browser: os === 'mac' ? 'safari' : 'chrome', app: true },
    replies: { closeTab: true, moveTab: true, moveTabToSpace: true, pinTab: true, createSplit: 'spv-test', createFolder: 'f-made' },
    prepare(mock) {
      const s = mock.state;
      s.tabs = {};
      s.tabSpace = {};
      for (let n = 1; n <= count; n++) {
        s.tabs[n] = { id: n, mid: 't-' + n, windowId: 1, index: n, active: n === 5, lastActive: n,
          title: 'Example ' + n, url: 'https://example.org/' + n, favIconUrl: '' };
        s.tabSpace[n] = 'personal';
      }
      s.pins = [{ id: 'p-1', title: 'Example 1', url: s.tabs[1].url, spaceId: 'personal', pos: 0 }];
      s.tabs[1].pinnedBy = 'p-1';
      s.folders = [{ id: 'f-read', name: 'Reading', open: true, spaceId: 'personal', pos: 1 }];
    },
  }), { size: viewport, os, count: windowed ? 401 : 7 });
  await page.evaluate(() => T.rtSentClear());
  page.setDefaultTimeout(3000);
}

const selected = (page: Page) => page.locator('[m-selected]').evaluateAll(els =>
  els.map(e => e.getAttribute('data-tab-id') ?? e.getAttribute('data-pin-id')));
const edits = (page: Page) => page.evaluate(() => T.rtSent().filter(([, p]) => !!p.selection));
const click = (page: Page, n: number, modifiers: ('Meta' | 'Shift' | 'Control')[] = ['Meta']) =>
  page.locator('[data-tab-id="' + n + '"]').click({ modifiers });
const command = (page: Page, name: string) => page.evaluate(key => __rt.runtime.selectionCommand(key), name);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('Tab selection, ranges, menu targets and keyboard commands in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [theme, dir] of themesInScope(themes)) {
        const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
        await mount(page, theme, dir);
        const tabs = page.locator('[m-drag=tab]');
        assert.equal(await tabs.count(), 6, theme);
        await tabs.first().click({ modifiers: ['Meta'] });
        await tabs.nth(2).click({ modifiers: ['Meta'] });
        assert.equal(await page.locator('[m-selected]').count(), 2, theme);
        // (An outline round the row, or its title filled as the active row's is, unlike a row that isn't chosen. Or the whole row
        // filled, as GNOME's lists have it: another fill, or a line in it, than the same row's without the mark. Arcadia and the example keep their outline.)
        assert.ok(await page.locator('[m-selected]').evaluateAll((els, whole) => {
          const fill = (el: Element) => getComputedStyle(el.querySelector('.title') ?? el).backgroundColor;
          const plain = fill(document.querySelector('[m-drag=tab]:not([m-selected]):not(.active)')!);
          const filled = (el: Element) => {
            const look = () => { const s = getComputedStyle(el); return `${s.backgroundColor} ${s.boxShadow}`; };
            const mark = el.getAttribute('m-selected')!, now = look();
            el.removeAttribute('m-selected');
            const without = look();
            el.setAttribute('m-selected', mark);
            return now !== without;
          };
          return els.every(el => {
            const style = getComputedStyle(el);
            return ((parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== 'none') || fill(el) !== plain || (whole && filled(el)))
              && el.getAttribute('aria-selected') === 'true';
          });
        }, !themes.some(([id]) => id === theme)), theme + ' marks both rows, including the active one');
        assert.equal(await page.evaluate(() => T.rtSent().filter(([n]) => n === 'activateTab').length), 0);
        await tabs.nth(2).click({ modifiers: ['Meta'] });
        assert.equal(await page.locator('[m-selected]').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('[m-selected]').count(), 0);
        await page.close();
      }
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page);
      await click(page, 3, ['Shift']);
      assert.deepEqual(await selected(page), ['5', '4', '3']);
      await click(page, 4, ['Shift']);
      await click(page, 7);
      assert.deepEqual(await selected(page), ['7', '5', '4']);
      await click(page, 6, ['Meta', 'Shift']);
      assert.deepEqual(await selected(page), ['7', '6', '5', '4']);
      await command(page, 'copy-url');
      assert.deepEqual(await page.evaluate(() => T.rtPerformedFull().filter(([n]) => n === 'copyUrl')),
        [['copyUrl', { url: [7, 6, 5, 4].map(n => 'https://example.org/' + n).join('\n') }]]);
      await page.locator('[data-tab-id="6"]').click({ button: 'right' });
      assert.equal(await page.getByText('Close 4 Tabs', { exact: true }).count(), 1);
      await page.getByText('Close 4 Tabs', { exact: true }).click();
      assert.deepEqual(await edits(page), [['closeTab', { windowId: 1, sourceSpace: 'personal',
        selection: [7, 6, 5, 4].map(n => ({ tabId: 't-' + n })) }]]);
      assert.deepEqual(await selected(page), []);
      await click(page, 4);
      await click(page, 6);
      await page.locator('[data-tab-id="2"]').click({ button: 'right' });
      assert.deepEqual(await selected(page), []);
      assert.equal(await page.getByText('Close Tab', { exact: true }).count(), 1);
      await page.keyboard.press('Escape');
      await click(page, 6);
      await click(page, 3);
      await command(page, 'add-split');
      assert.equal((await edits(page)).at(-1)?.[0], 'createSplit');
      await click(page, 6);
      await click(page, 3);
      await command(page, 'close-selection');
      assert.equal((await edits(page)).length, 3);
      assert.equal((await edits(page)).at(-1)?.[0], 'closeTab');
      await command(page, 'close-selection');
      assert.equal((await edits(page)).length, 3);
      await click(page, 6);
      await click(page, 3);
      // (A row that can't be chosen, pressed as one is added: they stay chosen. Pressed plainly: they aren't any more.)
      const folder = page.locator('[data-folder-id="f-read"], .folder').first();
      await folder.click({ modifiers: ['Meta'] });
      await folder.click({ modifiers: ['Shift'] });
      assert.deepEqual(await selected(page), ['6', '3']);
      assert.equal(await page.evaluate(() => T.rtSent().filter(([n]) => n === 'toggleFolder').length), 0);
      await click(page, 3, []);
      assert.deepEqual(await selected(page), []);
      assert.equal(await page.evaluate(() => T.rtSent().filter(([n]) => n === 'activateTab').length), 1);
    } finally { await browser.close(); }
  });

  test('Control-click selects on Windows and secondary click keeps its own target on macOS in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page, 'arcadia', ARCADIA, 'windows');
      // macOS turns a real Control-click into a context click before the
      // browser sees it. Send the primary-button sequence a Windows host gets.
      const ctrlClick = async (n: number) => {
        const row = page.locator('[data-tab-id="' + n + '"]');
        const mouse = { ctrlKey: true, pointerType: 'mouse', isPrimary: true, button: 0, detail: 1 };
        await row.dispatchEvent('pointerdown', { ...mouse, buttons: 1 });
        await row.dispatchEvent('pointerup', mouse);
        await row.dispatchEvent('click', mouse);
      };
      await ctrlClick(7);
      await ctrlClick(2);
      assert.deepEqual(await selected(page), ['7', '2']);
      await command(page, 'toggle-pin');
      assert.deepEqual(await edits(page), [['pinTab', { windowId: 1, sourceSpace: 'personal',
        selection: [{ tabId: 't-7' }, { tabId: 't-2' }] }]]);
      await ctrlClick(7);
      await ctrlClick(2);
      await command(page, 'next-tab');
      assert.deepEqual(await selected(page), []);
      await command(page, 'close-selection');
      assert.equal((await edits(page)).length, 1);
      const other = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(other);
      await click(other, 4, ['Control']);
      assert.deepEqual(await selected(other), []);
      assert.equal(await other.evaluate(() => T.rtSent().some(([n]) => n === 'activateTab')), false);
    } finally { await browser.close(); }
  });

  test('A long windowed list selects the range beyond its mounted rows in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page, 'arcadia', ARCADIA, 'mac', true);
      const list = page.locator('.margin-sidebar .tabs');
      await click(page, 401);
      assert.ok(await list.locator('.tab').count() < 150);
      await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await click(page, 2, ['Shift']);
      await list.evaluate(el => { el.scrollTop = el.scrollHeight / 2; });
      await page.locator('[data-tab-id="200"][m-selected]').waitFor({ state: 'attached' });
      await command(page, 'close-selection');
      assert.deepEqual(await edits(page), [['closeTab', { windowId: 1, sourceSpace: 'personal',
        selection: Array.from({ length: 400 }, (_, i) => ({ tabId: 't-' + (401 - i) })) }]]);
    } finally { await browser.close(); }
  });

  test('A group drag never activates a row or turns into a single edit in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page);
      await click(page, 4);
      await click(page, 6);
      const rect = async (n: number) => (await page.locator('[data-tab-id="' + n + '"]').boundingBox())!;
      const a = await rect(6), b = await rect(2);
      await page.mouse.move(a.x + 60, a.y + 12);
      await page.mouse.down();
      await page.mouse.move(b.x + 60, b.y + 4, { steps: 5 });
      assert.equal(await page.locator('[m-drag-count]').textContent(), '2');
      await page.mouse.up();
      assert.deepEqual(await edits(page), [['moveTab', { windowId: 1, sourceSpace: 'personal', nextTo: 't-2', side: 'before',
        selection: [{ tabId: 't-6' }, { tabId: 't-4' }] }]]);
      assert.equal(await page.evaluate(() => T.rtSent().some(([n]) => n === 'activateTab')), false);
      await click(page, 6);
      await click(page, 4);
      await page.evaluate(() => __rt.host.update(s => ({ ...s, activeSpaceByWindow: { 1: s.spaces[1].id } })));
      assert.deepEqual(await selected(page), []);
      await command(page, 'close-selection');
      assert.equal((await edits(page)).length, 1);
    } finally { await browser.close(); }
  });

  test('Selection follows pins and sleeping tabs through the palette and submenus in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await mount(page);
      await page.locator('[data-pin-id="p-1"]').click({ modifiers: ['Meta'] });
      await click(page, 6, ['Shift']);
      assert.deepEqual(await selected(page), ['p-1', '7', '6']);
      await page.evaluate(() => __rt.runtime.openPalette({ newTab: true, query: 'new folder' }));
      await page.getByText('New Folder with 3 Tabs', { exact: true }).click();
      assert.deepEqual(await edits(page), [['createFolder', { windowId: 1, sourceSpace: 'personal',
        selection: [{ pinId: 'p-1', tabId: 't-1' }, { tabId: 't-7' }, { tabId: 't-6' }] }]]);
      await click(page, 7);
      await click(page, 4);
      await page.evaluate(() => __rt.host.update(s => {
        const { 4: tab, ...tabs } = s.tabs;
        return { ...s, tabs, keptTabs: { 't-4': { ...tab, id: tab.mid, spaceId: 'personal', order: 4 } } };
      }));
      assert.deepEqual(await selected(page), ['7', 't-4']);
      await page.locator('[data-tab-id="7"]').click({ button: 'right' });
      await page.getByText('Move to Space', { exact: true }).click();
      await page.locator('.tab-menu.child .menu-item').filter({ hasText: 'Work' }).click();
      assert.deepEqual((await edits(page)).at(-1), ['moveTabToSpace', { windowId: 1, sourceSpace: 'personal',
        selection: [{ tabId: 't-7' }, { tabId: 't-4' }], spaceId: 'work' }]);
      await click(page, 7);
      await click(page, 6);
      await page.evaluate(() => __rt.runtime.openPalette({ newTab: true, query: 'copy urls' }));
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => T.rtPerformedFull().some(([key, p]) =>
        key === 'copyUrl' && p.url === 'https://example.org/7\nhttps://example.org/6')), true);
      await page.locator('[data-tab-id="7"]').click({ button: 'right' });
      await page.evaluate(() => __rt.host.update(s => {
        const tabs = { ...s.tabs };
        delete tabs[6];
        return { ...s, tabs };
      }));
      assert.deepEqual(await selected(page), []);
      assert.equal(await page.locator('m-menu .menu-item:visible').count(), 0);
      await command(page, 'close-selection');
      assert.equal((await edits(page)).length, 2);
    } finally { await browser.close(); }
  });
}
