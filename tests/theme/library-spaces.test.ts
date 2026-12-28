// The Library's Spaces and its Archived Tabs as a person uses them: a space edited on its card, opened from it, cleared,
// put in order by its handle, its menu under its •••; an archived tab deleted; Escape and the keys. In Arcadia, both engines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('the Library\'s Spaces and Archived Tabs in ' + name, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1180, height: 720 }, colorScheme: 'light', reducedMotion: 'reduce' });
      page.setDefaultTimeout(4000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate((pkg) => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      await page.evaluate(() => {
        T.mountRuntime({ width: 1180, height: 720, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true } });
        const rt = (window as any).__rt;
        rt.mock.state = { ...rt.mock.state, archive: [
          { id: 'a1', title: 'One', url: 'https://one.example/', spaceId: 'personal', closedAt: Date.now() - 60_000 },
          { id: 'a2', title: 'Two', url: 'https://two.example/', spaceId: 'personal', closedAt: Date.now() - 120_000 },
        ] };
        rt.host.setState(rt.mock.state);
      });
      const ev = page.evaluate.bind(page);
      const sent = (type: string) => ev((type) => T.rtSent().filter(([k]) => k === type).map(([, p]) => p), type);
      const vm = () => ev(() => { const v = (window as any).__rt.runtime.vm; return { open: v.library.open, section: v.library.section, editor: v.editor?.id ?? null, menu: v.menu ? { kind: v.menu.kind, id: v.menu.id } : null, space: v.space.id, spaces: v.spaces.map((s: any) => s.id) as string[], palette: v.palette?.open ?? false, query: v.palette?.query ?? '' }; });
      const focused = () => ev(() => { const a = document.activeElement as HTMLElement | null; return a?.getAttribute('m-input') ?? a?.className ?? null; });
      const openAt = async (section: string) => {
        await ev((s) => { if (!(window as any).__rt.runtime.vm.library.open) T.rtDispatch('library.open'); T.rtDispatch('library.section', s); T.rtSentClear(); }, section);
        await page.waitForFunction((s) => { const l = (window as any).__rt.runtime.vm.library; return l.open && l.section === s; }, section);
      };

      await t.test('opened by its button, the archive\'s search has the keys; Escape clears it, then closes the Library', async () => {
        await page.locator('.bar-button.archive').click();
        assert.equal(await focused(), 'library-search');
        await page.keyboard.type('two');
        assert.equal(await page.locator('.lib-row').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.lib-row').count(), 2);
        await page.keyboard.press('Escape');
        assert.equal((await vm()).open, false);
        // One with no field of its own: Escape all the same.
        await openAt('spaces');
        assert.equal(await focused(), 'lib-main');
        await page.keyboard.press('Escape');
        assert.equal((await vm()).open, false);
      });

      await t.test('an archived tab\'s ✕ deletes it, never opens it; its menu; a search with nothing goes on in the command bar', async () => {
        await openAt('archive');
        const row = page.locator('.lib-row').first();
        await row.hover();
        await row.getByRole('button', { name: 'Delete' }).click();
        assert.deepEqual([await sent('removeArchive'), await sent('restoreArchive')], [[{ archiveId: 'a1' }], []]);
        await row.locator('.lib-link').click();
        assert.deepEqual((await sent('restoreArchive')).map((p: any) => p.archiveId), ['a1']);
        await row.click({ button: 'right' });
        const item = page.locator('m-menu .menu-item');
        assert.deepEqual(await item.locator('.menu-label').allTextContents(), ['Restore Tab', 'Delete', 'Clear Archive']);
        await item.last().click();
        assert.equal((await sent('removeArchive')).length, 1, 'all of it: asked first');
        await item.last().click();
        assert.deepEqual((await sent('removeArchive')).at(-1), { all: true });
        await page.fill('.lib-search input', 'kestrel');
        await page.locator('.lib-further').click();
        const v = await vm();
        assert.deepEqual([v.open, v.palette, v.query], [false, true, 'kestrel']);
        await ev(() => T.rtDispatch('palette.close'));
      });

      await t.test('the pencil edits the space on its card, in sight, its name with the keys; Save; another section takes it away', async () => {
        await openAt('spaces');
        const card = page.locator('.lib-card').nth(1), id = (await vm()).spaces[1];
        await card.locator('.lc-edit').click();
        const editor = page.locator('.editor');
        assert.equal(await editor.count(), 1, 'one editor: none in the sidebar behind');
        assert.equal(await card.locator('.editor').evaluate((el) => getComputedStyle(el).visibility), 'visible');
        assert.equal(await focused(), 'space-name');
        const inside = await card.evaluate((c) => { const a = c.getBoundingClientRect(), b = c.querySelector('.editor')!.getBoundingClientRect(); return b.left >= a.left && b.right <= a.right && b.bottom <= a.bottom; });
        assert.ok(inside, 'inside the card');
        await page.keyboard.type('Renamed');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent('renameSpace')).map((p: any) => [p.spaceId, p.name]), [[id, 'Renamed']]);
        await card.locator('.lc-edit').click();
        await openAt('archive');
        assert.equal((await vm()).editor, null);
      });

      await t.test('its ••• opens that space\'s menu, Rename Space types on the card; Clear is that space\'s', async () => {
        await openAt('spaces');
        const card = page.locator('.lib-card').nth(1), id = (await vm()).spaces[1];
        await card.getByRole('button', { name: 'Space options' }).click();
        assert.deepEqual((await vm()).menu, { kind: 'space', id });
        await page.locator('m-menu .menu-item').filter({ hasText: 'Rename Space' }).click();
        assert.ok(await card.locator('.lc-name.m-renaming').isVisible());
        await page.keyboard.press('Escape');
        assert.equal((await vm()).open, true, 'Escape ends the name first');
        await card.locator('.lc-clear').click();
        assert.deepEqual((await sent('clearToday')).map((p: any) => p.spaceId), [id]);
      });

      await t.test('a card dragged by its handle goes where it\'s let go; Escape puts it back; Move Left does the same', async () => {
        await openAt('spaces');
        const { spaces } = await vm();
        const center = async (i: number, sel = '.lc-move') => { const b = (await page.locator('.lib-card').nth(i).locator(sel).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
        const drag = async (from: number, by: number) => { const p = await center(from); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + by, p.y, { steps: 6 }); };
        await drag(0, 300);
        assert.equal(await page.locator('.arcadia.m-drag-space').count(), 1);
        assert.match(await page.locator('.lib-card').nth(1).evaluate((el) => (el as HTMLElement).style.transform), /translateX\(-/, 'the next one makes room');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        assert.deepEqual([await sent('orderSpaces'), (await vm()).open], [[], true]);
        assert.equal(await page.locator('.lib-card').nth(1).evaluate((el) => (el as HTMLElement).style.transform), '');
        await drag(0, 300);
        await page.mouse.up();
        assert.deepEqual(await sent('orderSpaces'), [{ spaceIds: [spaces[1], spaces[0], ...spaces.slice(2)] }]);
        await page.locator('.lib-card').nth(1).locator('.lc-more').click();
        await page.locator('m-menu .menu-item').filter({ hasText: 'Move Left' }).click();
        assert.deepEqual((await sent('orderSpaces')).at(-1), { spaceIds: [spaces[1], spaces[0], ...spaces.slice(2)] });
      });

      await t.test('a tab, a pin or a space picked on a card: asked for, and the Library goes', async () => {
        for (const [row, type] of [['a.lc-row', null], ['.lc-split ~ .lc-row', 'activateTab'], ['.lc-open', null]] as const) {
          await openAt('spaces');
          await page.locator('.lib-card.active').locator(row).first().click();
          if (type) assert.equal((await sent(type)).length, 1);
          await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open);
        }
        await openAt('spaces');
        const { spaces } = await vm();
        await page.locator('.lib-card').nth(1).locator('.lc-open').click();
        assert.deepEqual((await sent('setSpace')).map((p: any) => p.spaceId), [spaces[1]]);
        assert.equal((await vm()).open, false);
      });

      await t.test('nothing on it that does nothing', async () => {
        await openAt('spaces');
        assert.equal(await page.locator('.library .inert, .library [title*="not in Margin"]').count(), 0);
        await ev(() => T.rtDispatch('library.close'));
        assert.deepEqual(errors, []);
      });
    } finally { await browser.close(); }
  });
}
