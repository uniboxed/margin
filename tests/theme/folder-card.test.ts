// A closed folder's card (app/shared/ui/behaviors/folder-card.ts; decisions/2026-12-27-a-folders-card.md) in Arcadia, in
// real engines (Playwright's WebKit and Chromium, headless, every network request refused): the pointer resting on a
// closed folder shows its tabs beside the sidebar, passing over it doesn't, an open folder has none; it stays while the
// pointer is in it and goes once it's off both; its field finds, ↓ ↑ and the pointer choose, Return and a click open;
// pointing at a folder alone never takes the keys. A theme with no `<m-folder-card>`: nothing. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';
import { elapse, scaled } from '../support/wait.ts';

declare const T: Harness;

const script = harnessScript();
const REST = 400, LEAVE = 220; // folder-card.ts REST_MS, LEAVE_MS

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  for (const [id, dir] of themesInScope([['arcadia', ARCADIA]] as const)) {
    test(`${id}: a closed folder's card in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const pkg = themeForPage(dir);
        const mount = async (html: string, options: { appWindow: boolean, side?: 'left' | 'right' }) => {
          assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: { ...pkg, html }, i: id })).ok, true);
          await page.mouse.move(600, 690);
          await ev((o) => T.mountRuntime({ width: 1000, height: 700, container: 'document', mode: 'fullscreen', closed: false, appWindow: o.appWindow, hosted: o.appWindow, settings: { sidebarSide: o.side ?? 'left' } }), options);
          await page.waitForFunction(() => T.rtLayouts().length > 0);
          await ev(() => { for (const f of T.rtState().folders) T.rtApply('toggleFolder', f.id); });
          await page.waitForFunction(() => !document.querySelector('.folder.open'));
        };
        // (The card stands 4 px from the list its folder is in: at the sidebar's edge in Arcadia, further in where a look
        // frames its list.)
        const list = () => ev((i) => { const r = document.querySelectorAll('.folder')[i].closest('.tabs-section')!.getBoundingClientRect(); return [r.left, r.right]; }, folder);
        const box = async (s: string, i = 0) => (await page.locator(s).nth(i).boundingBox())!;
        const at = async (s: string, i = 0) => { await page.locator(s).nth(i).scrollIntoViewIfNeeded(); const b = await box(s, i); await page.mouse.move(b.x + 50, b.y + 8); await page.mouse.move(b.x + 52, b.y + 10); };
        const away = async () => { await page.mouse.move(600, 688); await page.mouse.move(600, 690); };
        const cards = () => ev(() => document.querySelectorAll('m-folder-card:not([m-closing]) .folder-card').length);
        const shown = () => page.waitForFunction(() => !!document.querySelector('m-folder-card:not([m-closing]) .folder-card'), null, { timeout: scaled(4000) });
        const gone = () => page.waitForFunction(() => !document.querySelector('.folder-card'), null, { timeout: scaled(4000) });
        const titles = () => ev(() => [...document.querySelectorAll('.folder-tab')].map((e) => e.querySelector('.folder-words > span')!.textContent!));
        const chosen = () => ev(() => [...document.querySelectorAll('.folder-tab')].flatMap((e, i) => (e.hasAttribute('m-chosen') ? [i] : [])));
        const focused = () => ev(() => document.activeElement?.getAttribute('m-input') ?? null);
        const opened = () => ev(() => T.rtSent().filter(([t]) => t === 'openPin').map(([, p]) => p.pinId as string));

        await mount(pkg.html, { appWindow: true });
        const pins = await ev(() => { const s = T.rtState(); const f = s.folders.find((x) => x.spaceId === 'personal' && x.name === 'Lisbon')!; return s.pins.filter((p) => p.folderId === f.id).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0)).map((p) => p.id); });
        const folder = await ev(() => [...document.querySelectorAll('.folder')].findIndex((e) => e.textContent!.includes('Lisbon')));

        // Passing over: nothing. Resting: its tabs, beside the sidebar, its middle at the row's where there's room.
        await at('.folder', folder);
        await away();
        await elapse(REST + 150, 'the pointer passed over a folder: no card comes after it');
        assert.equal(await cards(), 0, 'passing over it opens nothing');
        await at('.folder', folder);
        await shown();
        assert.equal((await titles()).length, pins.length, 'its tabs');
        assert.equal(await page.locator('.folder-find input').getAttribute('placeholder'), 'Search Lisbon…');
        assert.deepEqual(await chosen(), [0], 'the first chosen');
        assert.equal(await focused(), null, 'pointing at a folder takes no keys');
        await elapse(200, 'its open motion over');
        const row = await box('.folder', folder), card = await box('.folder-card');
        assert.ok(card.x >= row.x + row.width && Math.abs(card.x - (await list())[1] - 4) < 1, `beside the sidebar: ${card.x}`);
        assert.ok(card.y >= 8 && card.y + card.height <= 692, 'inside the window');

        // Across to it: it stays, and its field has the keys now (Margin.app's window).
        await page.mouse.move(card.x + 60, card.y + 20);
        await page.mouse.move(card.x + 62, card.y + 22);
        await elapse(LEAVE + 150, 'the pointer in the card: it stays');
        assert.equal(await cards(), 1);
        assert.equal(await focused(), 'folder-search');
        await at('.folder-tab', 2);
        assert.deepEqual(await chosen(), [2], 'the pointer chooses');
        await page.keyboard.press('ArrowDown');
        assert.deepEqual(await chosen(), [3]);
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowUp');
        assert.deepEqual(await chosen(), [1]);

        // Typed in: what it finds, the first chosen; it stays though the pointer leaves; Escape closes it.
        const all = await titles();
        const word = all[1].split(' ')[0].toLowerCase();
        await page.keyboard.type(word);
        const found = await titles();
        assert.ok(found.length && found.length < all.length && found.includes(all[1]), `${word}: ${found.join(' | ')}`);
        assert.deepEqual(await chosen(), [0]);
        await away();
        await elapse(LEAVE + 150, 'something typed: it stays with the pointer away');
        assert.equal(await cards(), 1);
        await page.keyboard.type(' zzqq');
        assert.equal(await page.locator('.folder-none').textContent(), 'No Tabs Found');
        await page.keyboard.press('Escape');
        await gone();

        // Off both without a word typed: it goes; the text typed before is gone too.
        await at('.folder', folder);
        await shown();
        assert.equal(await page.locator('.folder-find input').inputValue(), '');
        await away();
        await gone();

        // Return opens the one chosen, a click the one pressed.
        await at('.folder', folder);
        await shown();
        await at('.folder-tab', 1);
        await page.keyboard.press('Enter');
        await gone();
        assert.deepEqual(await opened(), [pins[1]]);
        await away();
        await at('.folder', folder);
        await shown();
        await elapse(200, 'its open motion over');
        await page.locator('.folder-tab').nth(3).click();
        await gone();
        assert.deepEqual(await opened(), [pins[1], pins[3]]);

        // One of its tabs renamed from the card's own right-click menu: the folder opens, its row there to type in.
        await away();
        await at('.folder', folder);
        await shown();
        await elapse(200, 'its open motion over');
        await page.locator('.folder-tab').nth(4).click({ button: 'right' });
        assert.deepEqual([await cards(), await page.locator('.folder-tab[m-menu-row]').count()], [1, 1], 'the card stays under its menu, that tab marked');
        await page.locator('.menu-item', { hasText: 'Rename Pin' }).click();
        await page.waitForFunction(() => T.rtSent().some(([t]) => t === 'setFolderOpen'), null, { timeout: scaled(3000) });
        await ev(() => { const f = T.rtState().folders.find((x) => x.spaceId === 'personal' && x.name === 'Lisbon')!; T.rtApply('toggleFolder', f.id); });
        await gone();
        await page.waitForFunction((p) => document.querySelector('.m-renaming')?.closest('.pin')?.getAttribute('data-pin-id') === p, pins[4], { timeout: scaled(3000) });
        await page.keyboard.press('Escape');
        await ev(() => { const f = T.rtState().folders.find((x) => x.spaceId === 'personal' && x.name === 'Lisbon')!; T.rtApply('toggleFolder', f.id); });
        await page.waitForFunction(() => !document.querySelector('.folder.open'), null, { timeout: scaled(3000) });

        // The folder pressed: it opens as ever, no card comes over it, nor over an open folder.
        await away();
        await at('.folder', folder);
        await shown();
        await page.mouse.down();
        await page.mouse.up();
        await gone();
        await page.mouse.move(row.x + 56, row.y + 12);
        await elapse(REST + 150, 'a folder just pressed: no card until the pointer has left it');
        assert.equal(await cards(), 0);

        // The sidebar on the right: the card on its left.
        await mount(pkg.html, { appWindow: true, side: 'right' });
        await at('.folder', folder);
        await shown();
        await elapse(200, 'its open motion over');
        const other = await box('.folder', folder), left = await box('.folder-card');
        assert.ok(left.x + left.width <= other.x && Math.abs((await list())[0] - 4 - left.x - left.width) < 1, `on its left: ${left.x}`);
        await away();
        await gone();

        // In a page's own document the pointer alone never takes the keys: its field, once pressed, has them.
        await mount(pkg.html, { appWindow: false });
        await at('.folder', folder);
        await shown();
        await elapse(200, 'its open motion over');
        await at('.folder-tab', 0);
        assert.equal(await focused(), null);
        await page.locator('.folder-find input').click();
        assert.equal(await focused(), 'folder-search');
        await away();
        await elapse(LEAVE + 150, 'its field pressed: it stays with the pointer away');
        assert.equal(await cards(), 1);
        await page.mouse.down();
        await page.mouse.up();
        await gone();

        // A theme without the slot has no card.
        await mount(pkg.html.replace('<m-folder-card></m-folder-card>', ''), { appWindow: true });
        await at('.folder', folder);
        await elapse(REST + 150, 'no slot: nothing to open');
        assert.equal(await cards(), 0);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
