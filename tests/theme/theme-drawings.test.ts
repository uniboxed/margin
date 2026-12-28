// A theme somebody else made, drawn for the theme store on this computer (ui/theme-store/drawing.ts, drawings.ts;
// decisions/2026-12-27-theme-drawings.md), in both engines: the theme itself over the invented library, in a frame no
// pointer or keys reach, under the app's own rule against frames that load anything; light and dark; whole again when
// its card moves; given back out of view and as the store closes; words where there's no picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage } from './package.ts';
import { mountStore, storePage } from './store-page.ts';
import { eventually } from '../support/wait.ts';
import type { Harness } from './harness.ts';
declare const T: Harness;

const script = harnessScript();
const ENGINES = [['webkit', webkit], ['chromium', chromium]] as const;
const store = (page: Page) => page.locator('[data-theme-store]');
const card = (page: Page, id: string) => store(page).locator(`.card[data-id=${id}]`);

/** A built-in theme as the app keeps one somebody imported: its package under an id of its own. */
function kept(from: string, id: string, change: (p: { html: string, css: string }) => void = () => {}) {
  const p = themeForPage(themeDir(from)) as unknown as { manifest: string, html: string, css: string, files: Record<string, string> };
  const out = { id, manifest: JSON.stringify({ ...JSON.parse(p.manifest), id }), html: p.html, css: p.css, files: p.files };
  change(out);
  return JSON.stringify(out);
}
const entry = (id: string, name: string) => ({ id, name, version: '1.0.0', author: 'Bo', tagline: `${name}, short`, description: 'x', licence: 'MIT', sides: ['left'], bytes: 1000, savedAt: 5 });
const PEOPLE = { userThemes: [entry('zed', 'Zed'), entry('mine', 'Mine'), entry('empty', 'Empty'), entry('odd', 'Odd')], themeStore: { state: 'ready', rows: [{ id: 'dusk', name: 'Dusk', description: 'Warm', version: '1.0.0', author: 'Ana', authorKey: '0123abcd', state: 'install' }] } };

for (const [name, engine] of enginesInScope(ENGINES)) {
  test(`a theme from somebody else drawn in the theme store, ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const { page, errors } = await storePage(browser, script);
      const packages = {
        zed: kept('pixel', 'zed'), mine: kept('dots', 'mine', (p) => { p.html = p.html.replace('<m-page', '<img src="x" onerror="top.ran=1"><script>top.ran=1</script><m-page'); }),
        empty: '', odd: kept('pixel', 'odd', (p) => { p.html = '<div>'.repeat(9000); }),
      };
      await mountStore(page, 'arcadia', PEOPLE, packages);
      const only = () => store(page).getByRole('button', { name: 'From other people', exact: true }).click();
      /** What's drawn on a card: whether its frame has the theme and the sample in it, and its ground's colour. */
      const drawn = (id: string, at = '.front') => card(page, id).locator(at).evaluate((box) => {
        const d = box.querySelector('iframe')?.contentDocument;
        const rows = [...d?.querySelectorAll('.tab .title') ?? []].map((e) => e.textContent!.trim());
        return { frames: box.querySelectorAll('iframe').length, rows, ground: d ? getComputedStyle(d.querySelector('m-page')!.parentElement!).color : '', words: box.textContent };
      });
      const shown = (id: string) => eventually(async () => assert.ok((await drawn(id)).rows.length > 1, `${id} is drawn`));

      await t.test('the theme itself, over the sample and nothing of the person\'s; it runs nothing and takes no pointer, keys or focus', async () => {
        await only();
        await shown('zed');
        await shown('mine');
        assert.ok((await drawn('zed')).rows.includes('The quiet return of the film camera'), 'the invented library');
        const own = await page.evaluate(() => Object.values((window as any).__rt.host.getState().tabs as Record<string, { title: string }>).map((x) => x.title));
        assert.ok(!(await drawn('zed')).rows.some((x) => own.includes(x)), 'none of the person\'s tabs');
        const frame = await card(page, 'mine').locator('iframe').evaluate((f: HTMLIFrameElement) => ({ inert: f.inert, hidden: f.getAttribute('aria-hidden'), pointer: getComputedStyle(f).pointerEvents, tab: f.tabIndex, src: f.src,
          scripts: f.contentDocument!.querySelectorAll('script,[onerror]').length, moving: [...f.contentDocument!.querySelectorAll('*')].filter((e) => f.contentWindow!.getComputedStyle(e).animationName !== 'none').length }));
        assert.deepEqual(frame, { inert: true, hidden: 'true', pointer: 'none', tab: -1, src: '', scripts: 0, moving: 0 });
        assert.equal(await page.evaluate(() => (window as any).ran), undefined);
      });

      await t.test('words where there is none: not here yet, or it can\'t be drawn', async () => {
        assert.equal((await drawn('dusk')).words, 'Margin draws its picture once it’s here.');
        for (const id of ['empty', 'odd']) await eventually(async () => assert.deepEqual([(await drawn(id)).words, (await drawn(id)).frames], ['Margin couldn’t draw a picture of it.', 0], id));
      });

      await t.test('light and dark are the same drawing in other colours', async () => {
        await card(page, 'mine').locator('iframe').evaluate((f: any) => { f.contentDocument.kept = true; });
        const colours = () => card(page, 'mine').locator('iframe').evaluate((f: HTMLIFrameElement) => { const d = f.contentDocument!; return [f.contentWindow!.getComputedStyle(d.querySelector('.tab .title')!).color, (d as any).kept]; });
        const light = await colours();
        await store(page).getByRole('button', { name: 'Dark', exact: true }).click();
        const dark = await colours();
        assert.notEqual(dark[0], light[0]);
        assert.deepEqual([light[1], dark[1]], [true, true]);
        await store(page).getByRole('button', { name: 'Light', exact: true }).click();
      });

      await t.test('its card put elsewhere: drawn again there (a frame moved is an empty one), its package not asked for twice', async () => {
        await store(page).getByLabel('Order').selectOption('name');
        assert.deepEqual(await store(page).locator('.card').evaluateAll((all) => all.map((c) => (c as HTMLElement).dataset.id)), ['dusk', 'empty', 'mine', 'odd', 'zed']);
        await shown('zed');
        await shown('mine');
        assert.deepEqual((await page.evaluate(() => (window as any).__asked as string[])).sort(), ['empty', 'mine', 'odd', 'zed']);
        await store(page).getByLabel('Order').selectOption('margin');
      });

      await t.test('given back out of view, there again as it comes back', async () => {
        await store(page).getByRole('button', { name: 'All', exact: true }).click();
        const count = () => store(page).locator('iframe').count();
        await store(page).locator('.body').evaluate((b) => { b.scrollTop = 0; });
        await eventually(async () => assert.equal(await count(), 0, 'far below: none out'));
        await store(page).locator('.body').evaluate((b) => { b.scrollTop = 99999; });
        await shown('zed');
      });

      await t.test('its own page: its window, its sidebar near to, its command bar', async () => {
        await card(page, 'zed').locator('.cap').click();
        const big = () => store(page).locator('.big iframe').evaluate((f: HTMLIFrameElement) => { const d = f.contentDocument!, r = f.getBoundingClientRect(); return { wide: d.documentElement.clientWidth, k: Math.round(r.width / d.documentElement.clientWidth * 100) / 100, bar: !!d.querySelector('m-palette input,[m-palette] input,input') }; });
        assert.deepEqual(await store(page).locator('.th').allTextContents(), ['Window', 'Sidebar', 'Command bar']);
        await eventually(async () => assert.equal((await big()).wide, 1280));
        const window = await big();
        await store(page).getByRole('button', { name: 'Sidebar', exact: true }).click();
        await eventually(async () => assert.ok((await big()).k > window.k * 1.9, 'nearer'));
        await store(page).getByRole('button', { name: 'Command bar', exact: true }).click();
        await eventually(async () => assert.ok((await big()).bar, 'the bar is open in it'));
        await eventually(async () => assert.equal(await store(page).locator('iframe').count(), 4, 'the large one and three small'));
      });

      await t.test('all gone with the store', async () => {
        // (The store's parts are closed to the document: the frames themselves say whether they're gone.)
        assert.equal(await store(page).locator('iframe').evaluateAll((all) => ((window as any).__frames = all.map((f) => (f as HTMLIFrameElement).contentWindow)).length), 4);
        await page.evaluate(() => T.rtSetUi({ themesPage: false } as any));
        assert.deepEqual(await page.evaluate(() => (window as any).__frames.map((w: Window) => w.closed)), [true, true, true, true]);
        await page.evaluate(() => { (window as any).__asked.length = 0; T.rtSetUi({ themesPage: true } as any); });
        // (It comes back where it was left: on the theme's own page.)
        await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
        await only();
        await shown('zed');
        assert.ok((await page.evaluate(() => (window as any).__asked as string[])).includes('zed'), 'read anew: nothing was kept');
      });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

test('the store asks for a package only where the app gives one', () => {
  // (Windows' app has no theme store of other people's yet: its cards say there's no picture.)
  assert.match(readFileSync(new URL('../../app/shared/ui/host-app.ts', import.meta.url), 'utf8'), /themePackage: can\('themeStore'\)/);
});
