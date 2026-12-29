// The theme store's page (docs/THEME-STORE.md; ui/theme-store/page.ts) as it's drawn, in four built-in themes' windows and
// both engines: its cards, turning over for a pointer that rests on one and for the keyboard, never for one passing;
// search, groups and orders; a theme's own page; one used, tried, put back; narrow windows; gone with its pictures as it's
// left; kept over the change of theme it makes. Its list: tests/theme-store.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { EXAMPLE_THEME, harnessScript, themesInScope } from './package.ts';
import { mountStore, openRoots, storePage } from './store-page.ts';
import { home, mountOverlay, stored } from './overlay-fixture.ts';
import { themePackage } from '../../scripts/build.ts';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../../app/shared/ui/themes/packages.ts';
import { optionKey, resetPatch, themeOptions } from '../../app/shared/ui/theme-options.ts';
import { ownOptions } from '../../app/shared/ui/theme-own-options.ts';
import { elapse, eventually } from '../support/wait.ts';
import type { Harness } from './harness.ts';
declare const T: Harness;

const script = harnessScript();
const ENGINES = [['webkit', webkit], ['chromium', chromium]] as const;
const NAMES = PACKAGE_THEMES.map((id) => (PACKAGE_THEME_NAMES as Record<string, string>)[id]);
const DRAWN = ['arcadia', 'pixel', 'liquid-glass', 'material'].map((id) => [id] as const);

const store = (page: Page) => page.locator('[data-theme-store]');
const card = (page: Page, id: string) => store(page).locator(`.card[data-id=${id}]`);
const ids = (page: Page) => store(page).locator('.card').evaluateAll((all) => all.map((c) => (c as HTMLElement).dataset.id));
const turned = (page: Page) => store(page).locator('.card.turned').evaluateAll((all) => all.map((c) => (c as HTMLElement).dataset.id));
const asSent = (page: Page, type: string) => page.evaluate((t) => T.rtSent().filter(([k]) => k === t).map(([, payload]) => payload), type);
/** What was asked for, without which undo it's a step of (`steps`). */
const sent = async (page: Page, type: string) => (await asSent(page, type)).map(({ undo: _, ...payload }) => payload);
/** How many ⌘Zs take back what was asked for: the different steps. */
const steps = async (page: Page, type: string) => new Set((await asSent(page, type)).map((p) => p.undo?.group)).size;
/** The library's answer to a theme asked for: the space has it now. */
const give = (page: Page, themes: Record<string, string | null>) => page.evaluate((t) => {
  const { host } = (window as any).__rt;
  const state = host.getState();
  host.setState({ ...state, spaces: state.spaces.map((s: any) => (s.id in t ? { ...s, theme: t[s.id] ?? undefined } : s)) });
}, themes);
/** The library's answer to settings changed: they're these now, over the ones it began with. */
const save = (page: Page, settings: Record<string, unknown>) => page.evaluate((s) => {
  const { host } = (window as any).__rt;
  const state = host.getState();
  const first = ((window as any).__first ??= state.settings);
  host.setState({ ...state, settings: { ...first, ...s } });
  return new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); });
}, settings);
/** On a theme's own page: Remove… asks, the question has the keys, and gives them back; the store stays as it was. */
async function removeAsked(page: Page) {
  const shown = await store(page).locator('.one h1').textContent();
  await store(page).getByRole('button', { name: 'Remove…' }).focus();
  // (Margin.app asks; its question as it puts it.)
  await page.evaluate(() => T.rtSetUi({ prompt: { id: 'themeRemove:mine', title: 'Remove “Mine”?', text: 'Spaces that use it go back to Arcadia.',
    actions: [{ id: 'remove', label: 'Remove', primary: true, danger: true }, { id: 'cancel', label: 'Cancel' }] } }));
  const question = page.locator('m-prompt [role=alertdialog]');
  await eventually(async () => assert.equal(await question.locator('button:focus').textContent(), 'Cancel'));
  await page.keyboard.press('Escape');
  assert.equal(await question.count(), 0);
  assert.equal(await store(page).locator('.one h1').textContent(), shown, 'the question closed, not the page behind it');
  assert.equal(await store(page).locator('button:focus').textContent(), 'Remove…');
}
const middle = async (page: Page, id: string) => { const r = (await card(page, id).locator('.pic').boundingBox())!; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };

for (const [engineName, engine] of enginesInScope(ENGINES)) {
  for (const [id] of themesInScope(DRAWN)) {
    test(`the theme store in ${id}: cards, their turning, search, a theme's page, used and tried, ${engineName}`, { skip: absent(engine) }, async (t) => {
      const browser = await engine.launch({ headless: true });
      try {
        const { page, errors, pictures } = await storePage(browser, script);
        await mountStore(page, id);
        const space = await page.evaluate(() => (window as any).__rt.runtime.vm.space.id) as string;
        const other = await page.evaluate((s) => (window as any).__rt.host.getState().spaces.find((x: any) => x.id !== s).id, space) as string;

        await t.test('every theme on a card: its picture, name and tagline; the one in use said; it fills the page area', async () => {
          assert.deepEqual(await ids(page), [...PACKAGE_THEMES]);
          assert.deepEqual(await store(page).locator('.cap b').allTextContents(), NAMES);
          assert.ok((await store(page).locator('.cap .line').allTextContents()).every((x) => x.length > 10));
          assert.match(await store(page).locator('.store').evaluate((e) => getComputedStyle(e).fontFamily), /(sans-serif|monospace)$/, 'in the theme\'s letters, or the system\'s: never the browser\'s own');
          assert.deepEqual(await store(page).locator('.used.now').evaluateAll((all) => all.map((u) => u.closest<HTMLElement>('.card')!.dataset.id)), [id]);
          await page.waitForFunction(() => { const i = document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('img')!; return i.complete && i.naturalWidth > 0; });
          assert.ok(pictures.every((p) => /^\/pictures\/[a-z0-9-]+\.card\.light\.webp$/.test(p)), `only the cards' own, light: ${pictures.filter((p) => !p.includes('.card.light'))}`);
          const [box, slot] = await page.evaluate(() => [document.querySelector('[data-theme-store]')!, document.querySelector('m-launcher')!].map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; }));
          assert.ok(box[0] > 700 && Math.abs(box[0] - slot[0]) < 9 && Math.abs(box[1] - slot[1]) < 9, JSON.stringify([box, slot]));
        });

        await t.test('a card turns for a pointer that rests on it, not for one passing over, and back as it leaves', async () => {
          const a = await middle(page, PACKAGE_THEMES[0]), b = await middle(page, PACKAGE_THEMES[1]);
          await page.mouse.move(a.x, a.y);
          await page.mouse.move(b.x, b.y);
          await page.mouse.move(b.x, 5);
          await elapse(300, 'a card the pointer only passed over must not turn afterwards');
          assert.deepEqual(await turned(page), []);
          await page.mouse.move(a.x, a.y);
          await eventually(async () => assert.deepEqual(await turned(page), [PACKAGE_THEMES[0]]));
          // Its back is what's there to press, and says what the theme is.
          await eventually(async () => assert.equal(await page.evaluate(([x, y]) => document.querySelector('[data-theme-store]')!.shadowRoot!.elementFromPoint(x, y)?.closest('.back') != null, [a.x, a.y]), true));
          assert.ok(((await card(page, PACKAGE_THEMES[0]).locator('.back p').textContent()) ?? '').length > 60);
          await page.mouse.move(b.x, b.y);
          await eventually(async () => assert.deepEqual(await turned(page), [PACKAGE_THEMES[1]], 'the next instead: one at a time'));
          await page.mouse.move(b.x, 5);
          await eventually(async () => assert.deepEqual(await store(page).locator('.card.live').count(), 0, 'flat again'));
        });

        await t.test('the keyboard alone: Tab to a card, which turns; the arrow keys; Return for its page; Escape back to it', async () => {
          // (From the last control above the list, whichever a theme's own arrangement puts there.)
          await store(page).evaluate((el) => {
            const root = el.shadowRoot!, list = root.querySelector('.body')!;
            [...root.querySelectorAll<HTMLElement>('button,select,input')].filter((c) => c.compareDocumentPosition(list) & 4 /* before it */).pop()!.focus();
          });
          await page.keyboard.press('Tab');
          await eventually(async () => assert.deepEqual(await turned(page), [PACKAGE_THEMES[0]]));
          await page.keyboard.press('ArrowRight');
          await eventually(async () => assert.deepEqual(await turned(page), [PACKAGE_THEMES[1]]));
          await page.keyboard.press('Enter');
          assert.equal(await store(page).locator('.one h1').textContent(), NAMES[1]);
          await page.keyboard.press('Escape');
          assert.equal(await store(page).locator('.one').count(), 0);
          assert.equal(await page.evaluate(() => (document.querySelector('[data-theme-store]')!.shadowRoot!.activeElement as HTMLElement)?.dataset.key), `cap:${PACKAGE_THEMES[1]}`);
        });

        await t.test('search, groups and orders; words when there is nothing', async () => {
          const find = store(page).getByRole('searchbox');
          await find.fill('luna');
          assert.equal((await ids(page))[0], 'luna');
          await find.fill('zzzz');
          assert.deepEqual([await ids(page), await store(page).locator('.say').textContent()], [[], 'No theme matches “zzzz”.']);
          await find.press('Escape');
          assert.equal((await ids(page)).length, PACKAGE_THEMES.length);
          await store(page).getByRole('button', { name: 'In use', exact: true }).click();
          assert.deepEqual(await ids(page), [id]);
          // Typed in a group: every group is looked in; a group pressed then has what it has, the others' a press away.
          const elsewhere = PACKAGE_THEMES.find((x) => x !== id && x !== 'arcadia')!, its = (PACKAGE_THEME_NAMES as Record<string, string>)[elsewhere];
          const pressed = () => store(page).locator('[data-group][aria-pressed=true]').textContent();
          await find.fill(its);
          assert.deepEqual([(await ids(page))[0], await pressed()], [elsewhere, 'All']);
          await store(page).getByRole('button', { name: 'In use', exact: true }).click();
          assert.deepEqual([await ids(page), await store(page).locator('.say p').textContent()], [[], `No theme in “In use” matches “${its}”.`]);
          await store(page).locator('.say').getByRole('button').click();
          assert.equal((await ids(page))[0], elsewhere);
          assert.equal(await find.evaluate((e) => (e.getRootNode() as ShadowRoot).activeElement === e), true, 'the keys stay in the field');
          await find.fill('');
          assert.deepEqual([await ids(page), await pressed()], [[id], 'In use'], 'emptied: the group it was in');
          await store(page).getByRole('button', { name: 'From other people', exact: true }).click();
          assert.match((await store(page).locator('.say').textContent())!, /aren’t offered here yet/);
          await store(page).getByRole('button', { name: 'All', exact: true }).click();
          await store(page).getByLabel('Order').selectOption('name');
          assert.deepEqual(await store(page).locator('.cap b').allTextContents(), [...NAMES].sort((a, b) => a.localeCompare(b, 'en')));
          await store(page).getByLabel('Order').selectOption('margin');
        });

        await t.test('⌘F: the search field, what\'s in it selected; from a theme\'s page, back on the list', async () => {
          const find = store(page).getByRole('searchbox');
          const selected = () => find.evaluate((e: HTMLInputElement) => (e.getRootNode() as ShadowRoot).activeElement === e ? e.value.slice(e.selectionStart!, e.selectionEnd!) : null);
          await find.fill('a');
          await store(page).getByLabel('Order').focus();
          await page.keyboard.press('Meta+f');
          assert.equal(await selected(), 'a');
          await store(page).locator('.card .cap').first().click();
          assert.equal(await store(page).locator('.one').count(), 1);
          await page.keyboard.press('Meta+f');
          assert.equal(await store(page).locator('.one').count(), 0);
          await eventually(async () => assert.equal(await selected(), 'a'));
          await find.fill('');
        });

        const pick = PACKAGE_THEMES.find((x) => x !== id)!, name = (PACKAGE_THEME_NAMES as Record<string, string>)[pick];
        await t.test('used from a card\'s back, for the space chosen above the list', async () => {
          const at = await middle(page, pick);
          await page.mouse.move(at.x, at.y);
          await card(page, pick).locator('.acts .go').click();
          assert.deepEqual(await sent(page, 'setSpaceTheme'), [{ spaceId: space, theme: pick }]);
          await give(page, { [space]: pick });
          assert.match((await card(page, pick).locator('.used').textContent())!, /In use/);
          await store(page).getByLabel('The space the theme is for').selectOption(other);
          await page.mouse.move(at.x, 5);
          await page.mouse.move(at.x, at.y);
          await card(page, pick).locator('.acts .go').click();
          assert.deepEqual((await sent(page, 'setSpaceTheme')).at(-1), { spaceId: other, theme: pick });
          await store(page).getByLabel('The space the theme is for').selectOption(space);
          await give(page, { [space]: null });
          await page.mouse.move(at.x, 5);
        });

        await t.test('a theme\'s own page: its pictures, light and dark, what\'s known of it, and every space', async () => {
          await card(page, pick).locator('.cap').click();
          const big = () => store(page).locator('.big img').getAttribute('src');
          assert.equal(await big(), `pictures/${pick}.window.light.webp`);
          await store(page).getByRole('button', { name: 'Split', exact: true }).click();
          await store(page).getByRole('button', { name: 'Dark', exact: true }).click();
          assert.equal(await big(), `pictures/${pick}.split.dark.webp`);
          await store(page).getByRole('button', { name: 'Light', exact: true }).click();
          const facts = await store(page).locator('.facts').evaluate((dl) => Object.fromEntries([...dl.querySelectorAll('dt')].map((d) => [d.textContent, d.nextElementSibling!.textContent])));
          for (const k of ['Made by', 'Version', 'Comes from', 'Works in', 'Sidebar', 'Icons', 'Letters', 'Used now in']) assert.ok(facts[k], k);
          assert.equal(facts['Comes from'], 'Built into Margin');
          const spaces = await page.evaluate(() => (window as any).__rt.host.getState().spaces.length);
          assert.equal(await store(page).locator('.spaces li').count(), spaces);
          await store(page).getByLabel('Use it for new spaces').check();
          assert.deepEqual((await sent(page, 'updateSettings')).at(-1), { patch: { newSpaceTheme: pick } });
          await page.evaluate(() => T.rtSentClear());
          await store(page).getByRole('button', { name: 'Use in Every Space' }).click();
          assert.equal((await sent(page, 'setSpaceTheme')).filter((p) => p.theme === pick).length, spaces);
          assert.equal(await steps(page, 'setSpaceTheme'), 1, 'one ⌘Z for them all');
        });

        await t.test('used in every space: Margin\'s bar says so and takes it back, but not a space given another theme since', async () => {
          const all = await page.evaluate(() => (window as any).__rt.host.getState().spaces.map((s: any) => s.id)) as string[];
          const bar = page.locator('[data-theme-try]');
          assert.equal(await bar.getByRole('status').textContent(), `Every space uses ${name} now`);
          await bar.getByRole('button', { name: 'Done' }).click();
          assert.equal(await bar.count(), 0);
          await give(page, Object.fromEntries(all.map((s, i) => [s, [null, 'metro', 'carbon'][i % 3]])));
          await store(page).getByRole('button', { name: 'Use in Every Space' }).click();
          await give(page, Object.fromEntries(all.map((s) => [s, pick])));
          await give(page, { [all[1]]: 'aqua' });
          await page.evaluate(() => T.rtSentClear());
          await bar.getByRole('button', { name: 'Undo' }).click();
          assert.deepEqual(await sent(page, 'setSpaceTheme'), all.flatMap((s, i) => (i === 1 ? [] : [{ spaceId: s, theme: [null, 'metro', 'carbon'][i % 3] }])));
          assert.equal(await bar.count(), 0);
          await give(page, Object.fromEntries(all.map((s) => [s, null])));
          // Taken back with ⌘Z instead: the bar has nothing left to say.
          await store(page).getByRole('button', { name: 'Use in Every Space' }).click();
          await give(page, Object.fromEntries(all.map((s) => [s, pick])));
          assert.equal(await bar.count(), 1);
          await give(page, Object.fromEntries(all.map((s) => [s, null])));
          assert.equal(await bar.count(), 0);
        });

        await t.test('its options: said how many, saved one by one as they change, seen at once, put back', async () => {
          await page.evaluate(() => { (window as any).__rt.host.platform.features.themeScheme = true; T.rtSentClear(); });
          await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
          await card(page, id).locator('.cap').click();
          const part = store(page).locator('.options'), option = (o: string) => part.locator(`[data-option=${o}]`);
          const all = await part.locator('.opt').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.option));
          assert.deepEqual(all, [...themeOptions(id, { scheme: true }).map((o) => o.id), 'side', 'width'], 'every one there is, light and dark among them where the app can');
          assert.match((await store(page).locator('.facts').textContent())!, new RegExp(`Options${all.length} to change`));
          assert.match((await part.locator('p').textContent())!, /^For every space that uses .+\. Each change shows at once\.$/);
          // Each says what's chosen: the theme's own, to begin with. Nothing to reset yet.
          assert.ok((await part.locator('.seg').evaluateAll((els) => els.map((e) => e.querySelectorAll('[aria-pressed=true]').length))).every((n) => n === 1));
          assert.equal(await part.getByRole('button', { name: 'Reset Options' }).isVisible(), false);
          // (A text screen has one size of letters: the lines on it are fewer, each row higher.)
          const sized = all.includes('text') ? { id: 'text', name: 'Larger', patch: { marginText: 'larger' }, of: 'fontSize' } : { id: 'lines', name: '25', patch: { marginLines: '25' }, of: 'height' };
          const size = () => page.evaluate((of) => { const root = (window as any).__rt.runtime.view.rootElement(), el = root.querySelector(of === 'height' ? '.tab' : '.tab .title, .tab'); return parseFloat((getComputedStyle(el) as any)[of]); }, sized.of);
          const own = await size();
          await option(sized.id).getByRole('button', { name: sized.name }).click();
          assert.deepEqual((await sent(page, 'updateThemeSettings')).at(-1), { themeId: id, patch: sized.patch });
          await save(page, { themes: { [id]: sized.patch } });
          assert.equal(await option(sized.id).getByRole('button', { name: sized.name }).getAttribute('aria-pressed'), 'true');
          assert.ok((await size()) > own, 'its window is drawn with it, the page still open');
          // An accent, and one from the system's own picker; the page takes it too.
          await option('accent').getByRole('button', { name: 'Green' }).click();
          await eventually(async () => assert.deepEqual((await sent(page, 'updateThemeSettings')).at(-1), { themeId: id, patch: { marginAccent: '#00b894' } }));
          await option('accent').locator('input[type=color]').fill('#aa3366');
          await eventually(async () => assert.deepEqual((await sent(page, 'updateThemeSettings')).at(-1), { themeId: id, patch: { marginAccent: '#aa3366' } }));
          await save(page, { themes: { [id]: { ...sized.patch, marginAccent: '#aa3366' } } });
          assert.ok(await store(page).locator('.store').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--m-key').startsWith('light-dark(')));
          // One of its own: a color scheme takes Margin's page along, till it's put back.
          const mine = ownOptions(id)[0], other = mine.choices.find((c) => c.value !== null)!, paper = () => store(page).locator('.store').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--m-paper'));
          await option(mine.id).getByRole('button', { name: other.name, exact: true }).click();
          await eventually(async () => assert.deepEqual((await sent(page, 'updateThemeSettings')).at(-1), { themeId: id, patch: { [optionKey(mine.id)]: other.value } }));
          assert.equal(await paper(), '');
          await save(page, { themes: { [id]: { [optionKey(mine.id)]: other.value } } });
          assert.equal(await option(mine.id).getByRole('button', { name: other.name, exact: true }).getAttribute('aria-pressed'), 'true');
          // (The theme's own word first: its sheet is painted already.)
          assert.equal((await paper()).startsWith('var(--own-paper,light-dark('), !!other.paint);
          await save(page, { themes: {} });
          assert.equal(await paper(), '');
          // A slider by the keyboard, and its own Reset. The sidebar's width is every theme's.
          await option('width').locator('input').focus();
          await page.keyboard.press('ArrowRight');
          const [last] = (await sent(page, 'updateSettings')).slice(-1) as { patch: { sharedSidebarWidth: number } }[];
          assert.ok(last.patch.sharedSidebarWidth > 0, JSON.stringify(last));
          await save(page, { sharedSidebarWidth: last.patch.sharedSidebarWidth, themes: { [id]: { ...sized.patch, marginAccent: '#aa3366' } } });
          await option('width').getByRole('button', { name: 'Reset Sidebar width' }).click();
          assert.deepEqual((await sent(page, 'updateSettings')).at(-1), { patch: { sharedSidebarWidth: null } });
          await option('side').getByRole('button', { name: 'Right' }).click();
          await eventually(async () => assert.deepEqual((await sent(page, 'updateSettings')).at(-1), { patch: { sidebarSides: { [id]: 'right' } } }));
          // All of them put back: every one this theme has, and its side.
          await save(page, { sidebarSides: { [id]: 'right', [pick]: 'left' }, themes: { [id]: { ...sized.patch, sidebarWidth: 240 } } });
          await part.getByRole('button', { name: 'Reset Options' }).click();
          await eventually(async () => assert.deepEqual((await sent(page, 'updateThemeSettings')).at(-1), { themeId: id, patch: resetPatch(id) }));
          await eventually(async () => assert.deepEqual((await sent(page, 'updateSettings')).at(-1), { patch: { sidebarSides: { [pick]: 'left' } } }));
          await save(page, { themes: {} });
          assert.equal(await size(), own);
          // Done at once, so there's a way back beside the words: what they were, and its side.
          const back = part.getByRole('button', { name: 'Undo Reset' });
          assert.deepEqual([await part.locator('.again .soft').textContent(), await back.evaluate((e) => (e.getRootNode() as ShadowRoot).activeElement === e)], ['They’re its own again.', true]);
          await back.click();
          await eventually(async () => assert.deepEqual((await sent(page, 'updateThemeSettings')).at(-1), { themeId: id, patch: { ...sized.patch, ...(Object.hasOwn(resetPatch(id), 'sidebarWidth') ? { sidebarWidth: 240 } : {}) } }));
          await eventually(async () => assert.deepEqual((await sent(page, 'updateSettings')).at(-1), { patch: { sidebarSides: { [id]: 'right' } } }));
          assert.equal(await part.locator('.again').isVisible(), false, 'one undo');
          // Another theme's, which this space doesn't use: said, and tried from there.
          await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
          await card(page, pick).locator('.cap').click();
          assert.match((await part.locator('p').textContent())!, /Try it in .+ to see each change as you make it\.$/);
        });

        await t.test('tried: used for real, with Margin\'s own bar to put the one before back, or keep it', async () => {
          const bar = page.locator('[data-theme-try]');
          await page.evaluate(() => T.rtSentClear());
          await store(page).getByRole('button', { name: `Try ${name} in` }).click();
          assert.deepEqual(await sent(page, 'setSpaceTheme'), [{ spaceId: space, theme: pick }]);
          await give(page, { [space]: pick });
          assert.match((await bar.getByRole('status').textContent())!, new RegExp(`^Trying ${name} in `));
          // (Over the page's foot, whatever a theme keeps below it at the window's.)
          const low = await page.evaluate(() => { const root = (window as any).__rt.runtime.view.rootElement(); return [document.querySelector('[data-theme-try]')!.getBoundingClientRect().bottom, root.querySelector('m-page').getBoundingClientRect().bottom]; });
          assert.ok(low[0] <= low[1], `the bar ends at ${low[0]}, the page at ${low[1]}`);
          await bar.getByRole('button', { name: 'Put Back' }).click();
          assert.deepEqual((await sent(page, 'setSpaceTheme')).at(-1), { spaceId: space, theme: null }, 'it had none of its own');
          assert.equal(await steps(page, 'setSpaceTheme'), 1, 'tried and put back: nothing left for ⌘Z');
          assert.equal(await bar.count(), 0);
          await give(page, { [space]: null });
          await store(page).getByRole('button', { name: `Try ${name} in` }).click();
          await give(page, { [space]: pick });
          // (Over every page, not only the store.)
          await page.evaluate(() => T.rtSetUi({ themesPage: false } as any));
          assert.equal(await store(page).count(), 0);
          await page.evaluate(() => T.rtSentClear());
          await bar.getByRole('button', { name: 'Keep It' }).click();
          assert.deepEqual([await bar.count(), await sent(page, 'setSpaceTheme')], [0, []]);
          await page.evaluate(() => T.rtSetUi({ themesPage: true } as any));
        });

        await t.test('tried in a space not shown: that space comes in front; each space tried in keeps its own way back', async () => {
          const bar = page.locator('[data-theme-try]');
          // (The library's answer to the switch, the themes given kept.)
          const front = (id: string) => page.evaluate((s) => { const { host } = (window as any).__rt; const state = host.getState(); host.setState({ ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [host.windowId]: s } }); return T.rtFrames(2); }, id);
          await page.emulateMedia({ reducedMotion: 'reduce' }); // (the switch at once, no slide to wait out)
          await give(page, { [space]: null, [other]: 'metro' });
          await store(page).getByRole('button', { name: `Try ${name} in` }).click();
          await give(page, { [space]: pick });
          // (The space above the list is the one it's for.)
          await store(page).locator('.crumb').click();
          await store(page).getByLabel('The space the theme is for').selectOption(other);
          await card(page, pick).locator('.cap').click();
          await page.evaluate(() => T.rtSentClear());
          await store(page).getByRole('button', { name: `Try ${name} in` }).click();
          await eventually(async () => assert.deepEqual([await sent(page, 'setSpaceTheme'), (await sent(page, 'setSpace')).map((p) => p.spaceId)], [[{ spaceId: other, theme: pick }], [other]]));
          await give(page, { [other]: pick });
          await front(other);
          await page.evaluate(() => T.rtSentClear());
          await bar.getByRole('button', { name: 'Put Back' }).click();
          await give(page, { [other]: 'metro' });
          await front(space);
          await page.evaluate(() => T.rtSetUi({ themesPage: true } as any));
          assert.match((await bar.getByRole('status').textContent())!, new RegExp(`^Trying ${name} in `), 'the first one\'s, still there');
          await bar.getByRole('button', { name: 'Put Back' }).click();
          assert.deepEqual(await sent(page, 'setSpaceTheme'), [{ spaceId: other, theme: 'metro' }, { spaceId: space, theme: null }], 'each what it had');
          await give(page, { [space]: null, [other]: null });
          await page.emulateMedia({ reducedMotion: 'no-preference' });
        });

        await t.test('a theme somebody else made: what\'s known of it, and saved as a file, its line saying how that went', async () => {
          const now = Date.UTC(2026, 11, 27, 12);
          await page.evaluate((at) => {
            const { host, runtime } = (window as any).__rt, f = host.platform.features;
            f.themeStore = { state: 'ready', rows: [] };
            f.userThemes = [{ id: 'mine', name: 'Mine <b>', version: '1.0.0', author: 'Me', tagline: 'Short', description: 'Longer words', licence: 'MIT', sides: ['left'], bytes: 541_199, savedAt: at }];
            host.perform = (name: string, arg: unknown) => { ((window as any).__asked ??= []).push([name, arg]); return true; };
            runtime.setUi({});
          }, now);
          await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
          await card(page, 'mine').locator('.cap').click();
          assert.deepEqual([await store(page).locator('.one h1').textContent(), await store(page).locator('.head p').textContent(), await store(page).locator('.lead').textContent()], ['Mine <b>', 'Short', 'Longer words']);
          assert.match((await store(page).locator('.facts').textContent())!, /AddedDec 27, 2026Size541 KB.*SidebarLeft only.*LicenseMIT/);
          await store(page).getByRole('button', { name: 'Save a Copy…' }).click();
          assert.deepEqual(await page.evaluate(() => (window as any).__asked), [['theme.export', { id: 'mine' }]]);
          assert.equal(await store(page).locator('.lines').textContent(), 'Choose where to save it…');
          await page.evaluate(() => T.rtSetUi({ settingsStatus: { 'themeExport:mine': { text: 'Saved. Import Theme… reads that file back.', error: false } } } as any));
          assert.equal(await store(page).locator('.lines').textContent(), 'Saved. Import Theme… reads that file back.');
          await removeAsked(page);
          await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
          await card(page, pick).locator('.cap').click();
          assert.equal(await store(page).getByRole('button', { name: 'Save a Copy…' }).count(), 0, 'never one of Margin\'s own');
          await page.evaluate(() => { const { host, runtime } = (window as any).__rt; delete host.platform.features.themeStore; delete host.platform.features.userThemes; delete host.perform; runtime.setUi({}); });
        });

        await t.test('nothing runs over its edges, from a wide window to a narrow one', async () => {
          assert.equal(await store(page).locator('.one h1').textContent(), name, 'come back to: the page it was left on');
          await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
          for (const width of [1500, 900, 620]) {
            await page.setViewportSize({ width, height: 700 });
            for (const at of ['list', 'theme']) {
              if (at === 'theme') await store(page).locator('.cap').first().click();
              const over = await page.evaluate(() => {
                const root = document.querySelector('[data-theme-store]')!.shadowRoot!;
                const edge = root.querySelector('.store')!.getBoundingClientRect();
                return [...root.querySelectorAll<HTMLElement>('.top *,.head *,.facts *,.strip *,.spaces *,.cap,.pic,.foot *')].filter((e) => {
                  const r = e.getBoundingClientRect();
                  return r.width && !e.closest('.sr') && (r.left < edge.left - 1 || r.right > edge.right + 1);
                }).map((e) => `${e.tagName}.${e.className} ${e.textContent?.slice(0, 20)}`);
              });
              assert.deepEqual(over, [], `${at} at ${width}`);
              if (at === 'theme') await page.keyboard.press('Escape');
            }
          }
        });
        assert.deepEqual(await page.evaluate(() => T.rtRefused()), []);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }

  test(`the preview bar stays in the same undo step when the theme is used in every space, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const { page, errors } = await storePage(browser, script, { reduce: true });
      await mountStore(page, 'arcadia');
      await card(page, 'luna').locator('.cap').click();
      await store(page).getByRole('button', { name: /^Try Windows XP in/ }).click();
      await give(page, { personal: 'luna' });
      await store(page).getByRole('button', { name: 'Use in Every Space' }).click();
      await give(page, { work: 'luna', studio: 'luna' });
      assert.equal((await sent(page, 'setSpaceTheme')).length, 3);
      assert.equal(await steps(page, 'setSpaceTheme'), 1, 'one undo puts all three back');
      await page.locator('[data-theme-try]').getByRole('button', { name: 'Undo' }).click();
      assert.equal((await sent(page, 'setSpaceTheme')).length, 6);
      assert.equal(await steps(page, 'setSpaceTheme'), 1, 'the bar takes that same step back');
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test(`the preview bar stays inside the page with the sidebar on either side, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of ['dos', 'material']) {
        const { page, errors } = await storePage(browser, script, { width: 900, height: 620, reduce: true });
        await mountStore(page, id);
        await card(page, 'luna').locator('.cap').click();
        await store(page).getByRole('button', { name: /^Try Windows XP in/ }).click();
        const bar = page.locator('[data-theme-try]');
        for (const [side, width] of [['left', 900], ['right', 640]] as const) {
          await page.setViewportSize({ width, height: 520 });
          await page.evaluate((sidebarSide) => { T.rtSettings({ sidebarSide }); return T.rtFrames(2); }, side);
          const fits = await bar.evaluate((el) => {
            const page = document.querySelector('m-page')!.getBoundingClientRect();
            return [el, ...el.shadowRoot!.querySelectorAll('span,button')].every((part) => {
              const r = part.getBoundingClientRect();
              return r.width > 0 && r.left >= page.left && r.right <= page.right && r.bottom <= page.bottom && part.scrollWidth <= part.clientWidth + 1;
            });
          });
          assert.ok(fits, `${id}, sidebar at the ${side}, ${width} px`);
        }
        await bar.getByRole('button', { name: 'Put Back' }).click();
        assert.equal(await bar.count(), 0);
        assert.deepEqual(errors, []);
        await page.close();
      }
    } finally { await browser.close(); }
  });

  test(`the theme store with Reduce Motion: a card's back fades in, nothing turns, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const { page, errors } = await storePage(browser, script, { reduce: true, mode: 'dark' });
      await mountStore(page, 'arcadia');
      const at = await middle(page, 'arcadia');
      await page.mouse.move(at.x, at.y);
      await eventually(async () => assert.deepEqual(await turned(page), ['arcadia']));
      const look = () => card(page, 'arcadia').evaluate((c) => { const f = getComputedStyle(c.querySelector('.flip')!), b = getComputedStyle(c.querySelector('.back')!); return { turn: f.transform, back: b.transform, opacity: b.opacity }; });
      await eventually(async () => assert.deepEqual(await look(), { turn: 'none', back: 'none', opacity: '1' }));
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  // Every built-in theme's colours, light and dark: what the store says can be read on what it's drawn on.
  test(`the theme store's words can be read in every built-in theme, light and dark, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const { page, errors } = await storePage(browser, script);
      const poor: string[] = [];
      for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id] as const))) {
        for (const mode of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: mode });
          await mountStore(page, id);
          poor.push(...(await page.evaluate(() => {
            const root = document.querySelector('[data-theme-store]')!.shadowRoot!;
            const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
            // (Painted one over the other, as they are, then read back: whatever way the colour is written.)
            const over = (list: string[]) => { paint.clearRect(0, 0, 1, 1); for (const c of list) { paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); } return [...paint.getImageData(0, 0, 1, 1).data]; };
            const grounds = (el: Element | null): string[] => { const all: string[] = []; for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e), sign = /^linear-gradient\((rgba?\([^)]+\)) 0/.exec(c.backgroundImage); if (sign) all.unshift(sign[1]); all.unshift(c.backgroundColor); } return all; }; // (a sheet of one color drawn as a picture, Transit Map's sign, is a ground too)
            const lum = (p: number[]) => { const [r, g, b] = p.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
            const out: string[] = [];
            for (const s of ['h1', '.cap b', '.cap .line', '.groups button', '.groups button[aria-pressed=true]', '.seg button[aria-pressed=true]', '.find input', '.back p', '.back .b', '.back .b.go', '.foot p', '.foot .b', '.used.now']) {
              const el = root.querySelector(s);
              if (!el) { out.push(`${s} isn't there`); continue; }
              const ground = grounds(el), ink = lum(over([...ground, getComputedStyle(el).color])), paper = lum(over(ground));
              const ratio = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
              if (ratio < 4.5) out.push(`${s} ${ratio.toFixed(2)}`);
            }
            return out;
          })).map((x) => `${id}, ${mode}: ${x}`));
        }
      }
      assert.deepEqual(poor, []);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  test(`a theme from outside asks as Margin's own do: its question has the keys, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const { page, errors } = await storePage(browser, script);
      await mountStore(page, EXAMPLE_THEME, { userThemes: [{ id: 'mine', name: 'Mine', version: '1.0.0' }] });
      await card(page, 'mine').locator('.cap').click();
      await removeAsked(page);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  // The theme used is drawn round the store: another runtime, in Margin.app's page. The store comes back where it was.
  test(`the theme store over the change of theme it makes: the same page, place and focus, and the bar of one tried, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await mountOverlay(page);
      await openRoots(page);
      const state = stored(false);
      const show = (theme: unknown) => page.evaluate(({ state, theme }) => {
        const w = window as any;
        w.send('state', { state });
        if (theme) w.send('theme', { theme });
      }, { state, theme });
      await page.evaluate(() => {
        const w = window as any;
        w.send('marginPage', { page: 'themes' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
      });
      const drawn = () => page.evaluate(() => (window as any).marginApp.stats().themeDrawn);
      const payloads = () => page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'setSpaceTheme').map((m: any) => m.payload)) as Promise<any[]>;
      const asked = async () => (await payloads()).map(({ undo: _, ...payload }) => payload);
      await store(page).locator('.body').evaluate((b) => { b.scrollTop = 160; });
      await card(page, 'material').locator('.cap').click();
      await store(page).getByRole('button', { name: 'Split', exact: true }).click();
      await store(page).getByRole('button', { name: /^Try Material in / }).click();
      assert.deepEqual(await asked(), [{ spaceId: state.spaces![0].id, theme: 'material' }]);
      Object.assign(state.spaces![0], { theme: 'material' });
      await show(themePackage('material'));
      await eventually(async () => assert.equal(await drawn(), 'material'));
      await eventually(async () => assert.equal(await store(page).count(), 1));
      assert.equal(await store(page).locator('.one h1').textContent(), 'Material');
      assert.equal(await store(page).getByRole('button', { name: 'Split', exact: true }).getAttribute('aria-pressed'), 'true');
      const bar = page.locator('[data-theme-try]');
      assert.match((await bar.getByRole('status').textContent())!, /^Trying Material in /);
      // Down to its page's end: nothing of it under the bar, and there still when the theme's put back.
      const body = store(page).locator('.body');
      await eventually(async () => { // (its room for the bar comes with the bar)
        await body.evaluate((b) => { b.scrollTop = b.scrollHeight; });
        const [last, over] = [await store(page).getByText('Use it for new spaces').boundingBox(), await bar.boundingBox()];
        assert.ok(last!.y + last!.height < over!.y, `the last line ends at ${last!.y + last!.height}, the bar starts at ${over!.y}`);
      });
      const down = await body.evaluate((b) => b.scrollTop);
      await bar.getByRole('button', { name: 'Put Back' }).click();
      assert.deepEqual((await asked()).at(-1), { spaceId: state.spaces![0].id, theme: home.id }, 'the theme it had of its own');
      const steps = (await payloads()).map((p) => p.undo?.group);
      assert.ok(steps[0] && steps.every((g) => g === steps[0]), `tried and put back, one step for ⌘Z over the change of theme too: ${steps}`);
      Object.assign(state.spaces![0], { theme: home.id });
      await show(home);
      await eventually(async () => assert.equal(await drawn(), home.id));
      assert.equal(await bar.count(), 0);
      // (Less only the room the bar took; or at the end, where this theme's own layout has it sooner.)
      await eventually(async () => { const [top, end] = await body.evaluate((b) => [b.scrollTop, b.scrollHeight - b.clientHeight]); assert.ok(top <= down && (top > down - 50 || top > end - 2), `${top}, ${down} before, the end ${end}`); });
      await store(page).getByRole('button', { name: 'Themes', exact: true }).click();
      await eventually(async () => assert.ok(await store(page).locator('.body').evaluate((b) => b.scrollTop) > 100, 'the list as far down as it was'));
      // Left for a page: gone. Opened again: its list.
      await page.evaluate(() => { const w = window as any; w.send('marginPage', { page: null }); w.send('pageHosted', { on: true }); w.send('pageState', { state: 'shown' }); });
      assert.equal(await store(page).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}

// Answered by the library's own rules: the cases margin-core is held to say what each ask of the store's makes of a space
// (tests/fixtures/library/cases/space-backgrounds.json), one after another. Every ask must be the next one there.
type Case = { about: string, values: { settings: Record<string, unknown>, spaces: Record<string, Record<string, any>> }, steps: { payload: { spaceId: string, theme: string | null }, expect: { changes: { id: string, value: Record<string, any> }[] } }[] };
const CASES = JSON.parse(readFileSync(new URL('../fixtures/library/cases/space-backgrounds.json', import.meta.url), 'utf8')).cases as Case[];
/** A space as the library tells the page of it. */
const told = (id: string, { order: _, backgrounds: __, ...value }: Record<string, any>) => ({ id, ...value });
for (const [engineName, engine] of enginesInScope(ENGINES)) {
  test(`tried and put back, used in every space and taken back: every space as it was, its background with it, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const play = async (about: string, run: (at: { page: Page, bar: ReturnType<Page['locator']>, answer: (n: number) => Promise<unknown> }) => Promise<unknown>) => {
        const { values, steps } = CASES.find((c) => c.about.includes(about))!;
        const start = Object.entries(values.spaces).map(([id, v]) => told(id, v));
        const { page, errors } = await storePage(browser, script, { reduce: true });
        await mountStore(page, 'arcadia');
        await page.evaluate(([spaces, settings]) => {
          const { host } = (window as any).__rt, state = host.getState();
          host.setState({ ...state, spaces, pins: [], folders: [], archive: [], settings: { ...state.settings, ...settings }, activeSpaceByWindow: { [host.windowId]: spaces[0].id },
            tabSpace: Object.fromEntries(Object.keys(state.tabSpace).map((id) => [id, spaces[0].id])) });
          return T.rtFrames(2);
        }, [start, values.settings] as const);
        const spaces = () => page.evaluate(() => (window as any).__rt.host.getState().spaces);
        let done = 0;
        const answer = async (n: number) => {
          assert.deepEqual((await sent(page, 'setSpaceTheme')).slice(done), steps.slice(done, done + n).map((s) => s.payload));
          const now = steps.slice(done, done + n).flatMap((s) => s.expect.changes).map((c) => told(c.id, c.value));
          done += n;
          await page.evaluate((now) => {
            const { host } = (window as any).__rt, state = host.getState(), shown = T.rtSent().filter(([type]) => type === 'setSpace').at(-1)?.[1]?.spaceId;
            host.setState({ ...state, spaces: state.spaces.map((s: any) => (now as any[]).findLast((x) => x.id === s.id) ?? s), ...(shown && { activeSpaceByWindow: { [host.windowId]: shown } }) });
            return T.rtFrames(2);
          }, now);
        };
        await run({ page, bar: page.locator('[data-theme-try]'), answer });
        assert.equal(done, steps.length, 'each of them asked');
        assert.deepEqual(await spaces(), start, 'every space as it was');
        assert.equal(await page.locator('[data-theme-try]').count(), 0);
        assert.deepEqual(errors, []);
        await page.close();
      };
      await play('Try and Put Back', async ({ page, bar, answer }) => {
        for (const [space, pick] of [['a', 'liquid-glass'], ['b', 'gray']] as const) {
          await page.evaluate(() => T.rtSetUi({ themesPage: true } as any));
          if (await store(page).locator('.crumb').isVisible()) await store(page).locator('.crumb').click();
          await store(page).getByLabel('The space the theme is for').selectOption(space);
          await card(page, pick).locator('.cap').click();
          await store(page).getByRole('button', { name: `Try ${PACKAGE_THEME_NAMES[pick]} in` }).click();
          if (space === 'b') await eventually(async () => assert.equal((await sent(page, 'setSpace')).at(-1)?.spaceId, space));
          await answer(1);
          await bar.getByRole('button', { name: 'Put Back' }).click();
          await answer(1);
        }
      });
      await play('Use in Every Space', async ({ page, bar, answer }) => {
        await card(page, 'gray').locator('.cap').click();
        await store(page).getByRole('button', { name: 'Use in Every Space' }).click();
        await answer(3);
        await bar.getByRole('button', { name: 'Undo' }).click();
        await answer(3);
      });
    } finally {
      await browser.close();
    }
  });
}
