// What's opened in a hidden sidebar brings it out first (behaviors/peek.ts `bringOut`): the command bar's New Space,
// Library, Rename Tab and New Folder opened out of sight, with nothing to be seen and no field to type in. And a new
// person's first start: the sidebar docked, their space's card in it, its name ready to be typed over
// (host/overlay.ts `edit-space`). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { mountOverlay, stored } from './overlay-fixture.ts';
import type { Harness } from './harness.ts';
import { elapse, scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = themesInScope(['arcadia', 'shadcn', 'gray', 'metro'], (t) => t);
const script = harnessScript();

for (const [name, engine] of ENGINES) test(`what opens in a hidden sidebar brings it out, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of THEMES) await t.test(id, async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    page.setDefaultTimeout(scaled(5000));
    await page.route('**/*', (route) => route.abort());
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
    await page.addScriptTag({ content: script });
    await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const);
    const mount = async (pinned = false) => {
      await page.mouse.move(900, 450);
      await page.evaluate((pinned) => T.mountRuntime({ container: 'document', closed: false, width: 1280, height: 900, settings: { sidebarPinnedOpen: pinned }, replies: { createFolder: 'f-made' } } as any), pinned);
    };
    const side = () => page.evaluate(() => T.rtVmFull().sidebar);
    const becomes = (want: string) => page.waitForFunction((want) => T.rtVmFull().sidebar === want, want);
    // (The field that has the keys, in view.)
    const field = () => page.evaluate(() => {
      const el = document.activeElement as HTMLElement, box = el.getBoundingClientRect();
      const seen = box.width > 0 && box.left >= 0 && box.right <= innerWidth && getComputedStyle(el).visibility === 'visible';
      return `${el.getAttribute('m-input') ?? (el.classList.contains('m-renaming') ? 'name' : el.localName)}${seen ? '' : ', out of sight'}`;
    });

    await t.test('New Space: out as long as it is open', async () => {
      await mount();
      assert.equal(await side(), 'hidden');
      await page.evaluate(() => T.rtDispatch('newSpace.open'));
      assert.equal(await side(), 'peek');
      assert.equal(await field(), 'new-space-name');
      // (The pointer over the page takes back only a sidebar it brought out itself.)
      await page.mouse.move(1000, 500, { steps: 3 });
      await elapse(400, 'longer than a hovered sidebar stays');
      assert.equal(await side(), 'peek');
      await page.keyboard.press('Escape');
      await becomes('hidden');
    });
    // (The Library's own box, whatever the theme calls it: the one with its section's search or cards in it, seen.)
    const library = () => page.evaluate(() => {
      const el = [...document.querySelectorAll<HTMLElement>('.library')].find((e) => e.getClientRects().length);
      if (!el) return 'not drawn';
      const box = el.getBoundingClientRect(), look = getComputedStyle(el);
      return look.visibility === 'visible' && box.width > 150 && box.right > 100 && box.left < innerWidth - 100 ? 'seen' : `${look.visibility}, ${Math.round(box.left)} to ${Math.round(box.right)}`;
    });
    await t.test('the Library: the sidebar docked as long as it is open, and drawn', async () => {
      for (const from of ['hidden', 'out under the pointer', 'toggled out']) {
        await mount();
        if (from === 'out under the pointer') { await page.mouse.move(2, 400); await becomes('peek'); await page.mouse.move(60, 400); }
        if (from === 'toggled out') { await page.evaluate(() => T.rtSidebarKey()); await becomes('peek'); }
        await page.evaluate(() => T.rtDispatch('library.open'));
        assert.equal(await side(), 'open', from);
        assert.equal(await library(), 'seen', from);
        await page.mouse.move(1000, 500, { steps: 3 });
        await elapse(400, 'longer than a hovered sidebar stays');
        assert.equal(await library(), 'seen', `${from}: the pointer over the page`);
        await page.evaluate(() => T.rtDispatch('library.close'));
        await becomes(from === 'toggled out' ? 'peek' : 'hidden');
      }
    });
    await t.test('the show/hide key takes the Library with the sidebar', async () => {
      for (const pinned of [false, true]) {
        await mount(pinned);
        await page.evaluate(() => T.rtDispatch('library.open'));
        assert.equal(await library(), 'seen');
        await page.evaluate(() => T.rtSidebarKey());
        await becomes('hidden');
        assert.equal(await page.evaluate(() => T.rtVmFull().library), false);
      }
    });
    await t.test('Create a Space from the Library: the sidebar still out for it', async () => {
      await mount();
      await page.evaluate(() => T.rtDispatch('library.open'));
      await page.evaluate(() => T.rtDispatch('newSpace.open'));
      assert.equal(await side(), 'peek');
      assert.equal(await field(), 'new-space-name');
      await page.keyboard.press('Escape');
      await becomes('hidden');
    });
    await t.test('Rename Tab: out until the name is saved', async () => {
      await mount();
      await page.evaluate(() => T.rtDispatch('tab.rename', T.rtTodayIds(1)[0]));
      assert.equal(await side(), 'peek');
      assert.equal(await field(), 'name');
      await elapse(400, 'longer than a hovered sidebar stays');
      assert.equal(await side(), 'peek', 'not while it is typed');
      await page.keyboard.type('Read later');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => T.rtSent().some(([, payload]) => JSON.stringify(payload).includes('Read later')));
      await becomes('hidden');
    });
    await t.test('Edit Space: out until its card closes', async () => {
      await mount();
      await page.evaluate(() => T.rtDispatch('space.edit', 'personal'));
      assert.equal(await side(), 'peek');
      assert.equal(await field(), 'space-name');
      await page.keyboard.press('Escape');
      await becomes('hidden');
    });
    await t.test('New Folder: out once it is made', async () => {
      await mount();
      await page.evaluate(() => T.rtDispatch('folder.new'));
      await becomes('peek');
    });
    await t.test('a sidebar kept open stays as it is', async () => {
      await mount(true);
      await page.evaluate(() => T.rtDispatch('newSpace.open'));
      assert.equal(await side(), 'open');
      await page.evaluate(() => T.rtDispatch('newSpace.cancel'));
      assert.equal(await side(), 'open');
    });
  });
});

for (const [name, engine] of ENGINES) test(`a new person's first start: the sidebar docked, the card for their space in it, ${name}`, { skip: absent(engine) }, async () => {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(scaled(5000));
    await mountOverlay(page);
    const hidden: any = stored(false);
    hidden.settings = { ...hidden.settings, sidebarPinnedOpen: false };
    await page.evaluate((state) => (window as any).send('state', { state }), hidden);
    await page.waitForFunction(() => document.querySelector('.arcadia')?.getAttribute('data-sidebar') === 'hidden');
    await page.evaluate(() => (window as any).send('command', { name: 'edit-space', spaceId: 'home' }));
    await page.waitForFunction(() => document.querySelector('.arcadia')?.getAttribute('data-sidebar') === 'open');
    const card = await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement, box = el.getBoundingClientRect();
      return { field: !!el.closest('m-editor'), selected: el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0) === el.value && el.value !== '', inView: box.left >= 0 && box.width > 0 };
    });
    assert.deepEqual(card, { field: true, selected: true, inView: true });
    // (Nothing said of its permission, or given: nothing to set up. Kept, by the settings' usual way: the next start has it too.)
    assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((r: any) => r.type === 'openLauncher').length), 0);
    assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((r: any) => r.type === 'updateSettings').map((r: any) => r.payload)), [{ patch: { sidebarPinnedOpen: true } }]);
  } finally { await browser.close(); }
});

for (const [name, engine] of ENGINES) test(`what Margin still needs is open beside a new person's card, and by the menu bar's Set Up Margin…, ${name}`, { skip: absent(engine) }, async () => {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(scaled(5000));
    await mountOverlay(page);
    const state: any = stored(false);
    state.settings = { ...state.settings, sidebarPinnedOpen: false, browserSetup: { chosen: 'safari', browsers: [{ id: 'safari', name: 'Safari', installed: true }], access: 'accessibility' } };
    await page.evaluate((state) => (window as any).send('state', { state }), state);
    const opened = () => page.evaluate(() => (window as any).requests.filter((r: any) => r.type === 'openLauncher').map((r: any) => r.payload));
    await page.evaluate(() => (window as any).send('command', { name: 'edit-space', spaceId: 'home' }));
    await page.waitForFunction(() => document.activeElement?.closest('m-editor'));
    assert.equal((await opened()).length, 1, 'Settings, at what it needs');
    await page.evaluate(() => (window as any).send('command', { name: 'set-up' }));
    assert.equal((await opened()).length, 2);
    // (Settings as it's drawn in the page area then: at its Browser page, the permission first.)
    await page.evaluate(() => { const w = window as any; w.send('marginPage', { page: 'settings' }); w.send('pageHosted', { on: false }); w.send('pageState', { state: 'empty' }); });
    await page.waitForFunction(() => /Let Margin show your apps and pages/.test(document.body.innerText));
    assert.match(await page.evaluate(() => document.body.innerText), /Open System Settings/);
  } finally { await browser.close(); }
});
