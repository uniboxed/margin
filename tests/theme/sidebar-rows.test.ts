// The sidebar's rows in use, in Arcadia and real engines (Playwright's WebKit and Chromium, headless, every network
// request refused): whose menu is open stays in sight, a folder's card stays under its tab's menu, names are saved,
// limited and brought into sight, a folder doesn't fold as it's renamed, the page in front stays in sight among folded
// pins, a new pin is never lost, the lists by the keyboard alone, right-to-left names, and what a drag draws.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { decodePng } from './page-card.ts';
import { contrast } from '../../app/shared/ui/color.ts';
import { ARCADIA, harnessScript, themeForPage } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { elapse, eventually } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;
const script = harnessScript();
const viewport = { width: 1200, height: 860 };
type Names = Record<number, string>;

// Tabs 1 to `count` in Personal (tab 1 pinned as p-1), the pins p-2 and p-3 not open, a closed folder with two pins and
// an open one with one.
async function mount(page: Page, { count = 8, front = 5, names = {}, settings = {} }: { count?: number, front?: number, names?: Names, settings?: Record<string, unknown> } = {}) {
  await page.goto('about:blank');
  await page.setContent('<!doctype html><body style="margin:0"></body>');
  await page.addScriptTag({ content: script });
  await page.evaluate((pkg) => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
  await page.evaluate(({ size, count, front, names, settings }) => T.mountRuntime({
    ...size, container: 'document', mode: 'fullscreen', closed: false, appWindow: true, hosted: true, settings,
    platform: { os: 'mac', browser: 'safari', app: true },
    replies: { closeTab: true, pinTab: 'p-made', createFolder: 'f-made', deleteSpace: true },
    prepare(mock) {
      const s = mock.state;
      s.tabs = {};
      s.tabSpace = {};
      for (let n = 1; n <= count; n++) {
        s.tabs[n] = { id: n, mid: `t-${n}`, windowId: 1, index: n, active: n === front, lastActive: n, title: names[n] ?? `Example ${n}`, url: `https://example.org/${n}`, favIconUrl: '' };
        s.tabSpace[n] = 'personal';
      }
      const pin = (id: string, pos: number, folderId: string | undefined = undefined, n = 90 + pos) => ({ id, title: `Pin ${id}`, url: `https://pins.example/${n}`, spaceId: 'personal', pos, folderId });
      s.pins = [{ ...pin('p-1', 0), url: s.tabs[1].url }, pin('p-2', 1), pin('p-3', 2), pin('p-4', 0, 'f-shut', 94), pin('p-5', 1, 'f-shut', 95), pin('p-6', 0, 'f-open', 96)];
      s.tabs[1].pinnedBy = 'p-1';
      s.folders = [{ id: 'f-shut', name: 'Shut', open: false, spaceId: 'personal', pos: 3 }, { id: 'f-open', name: 'Open', open: true, spaceId: 'personal', pos: 4 }];
    },
  }), { size: viewport, count, front, names, settings });
  await page.evaluate(() => T.rtFrames(2));
  await page.evaluate(() => T.rtSentClear());
  page.setDefaultTimeout(4000);
}
const sent = (page: Page, type: string) => page.evaluate((t) => T.rtSent().filter(([n]) => n === t).map(([, p]) => p), type);
const at = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });
const inSight = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect(), l = el.closest('.tabs-section')!.getBoundingClientRect();
  return r.height > 0 && r.top >= l.top - 1 && r.bottom <= l.bottom + 1;
});

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`the sidebar's rows in use, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => (route.request().url().startsWith('about:') ? route.continue() : route.abort()));

      await t.test('the row whose menu is open is marked until it closes', async () => {
        await mount(page);
        const row = page.locator('[data-tab-id="3"]'), fill = () => row.evaluate((el) => getComputedStyle(el).backgroundColor);
        const rest = await fill();
        await row.hover();
        const lit = await fill();
        assert.notEqual(lit, rest);
        await row.click({ button: 'right' });
        await page.mouse.move(900, 600);
        assert.equal(await fill(), lit, 'still lit while the pointer is off the row');
        assert.deepEqual(await page.locator('[m-menu-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab-id'))), ['3']);
        await page.locator('[data-pin-id="p-2"]').click({ button: 'right' });
        await eventually(async () => assert.deepEqual(await page.locator('[m-menu-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pin-id'))), ['p-2'], 'another row\'s now'), { timeout: 2000 });
        assert.equal(await fill(), rest, 'its menu gone');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('[m-menu-row]').count(), 0);
      });

      await t.test('a menu\'s own words are whole, a long site name shortened', async () => {
        await mount(page);
        await page.evaluate(() => { const s = T.rtState(); T.rtPatch({ tabs: { ...s.tabs, 3: { ...s.tabs[3], url: 'https://the-very-long-name-of-a-site.breadnotes.example/a' } } }); });
        await page.locator('[data-tab-id="3"]').click({ button: 'right' });
        await page.locator('.menu-label', { hasText: 'More Actions' }).click();
        const label = page.locator('.menu-label', { hasText: 'Always Open' });
        const got = await label.evaluate((el) => ({ text: el.textContent!, cut: el.scrollWidth > el.clientWidth + 1 }));
        assert.match(got.text, /^Always Open \S+…\S+ in This Space$/);
        assert.equal(got.cut, false, got.text);
        await page.keyboard.press('Escape');
      });

      await t.test('a closed folder\'s card stays while the menu of one of its tabs is open, and goes after', async () => {
        await mount(page);
        const folder = await at(page, '[data-folder-id="f-shut"]');
        await page.mouse.move(folder.x + 50, folder.y + 8);
        await page.mouse.move(folder.x + 52, folder.y + 10);
        const card = page.locator('m-folder-card:not([m-closing]) .folder-card');
        await card.waitFor();
        await elapse(250, 'its open motion over');
        await page.locator('.folder-tab').first().click({ button: 'right' });
        assert.equal(await page.locator('m-menu .menu-item').count() > 0, true, 'its menu');
        assert.deepEqual([await card.count(), await page.locator('.folder-tab[m-menu-row]').count()], [1, 1], 'the card under it, that tab marked');
        await page.mouse.move(900, 600);
        await elapse(400, 'long after the pointer left the card');
        assert.equal(await card.count(), 1);
        await page.keyboard.press('Escape');
        await eventually(async () => assert.equal(await card.count(), 0, 'gone with the menu'), { timeout: 3000 });
      });

      await t.test('a name typed is saved when another space is shown, at 80 characters the field takes no more', async () => {
        await mount(page);
        await page.locator('[data-tab-id="3"] .title').dblclick();
        await page.locator('.m-renaming').waitFor();
        await page.keyboard.insertText('n'.repeat(70));
        await page.keyboard.type('m'.repeat(20));
        assert.equal(await page.locator('.m-renaming').evaluate((el) => el.textContent!.length), 80);
        await page.evaluate(() => T.rtChange('switchSpace', 'work'));
        await eventually(async () => assert.deepEqual((await sent(page, 'renameTab')).map((p) => p.name ?? p.title), ['n'.repeat(70) + 'm'.repeat(10)]), { timeout: 2000 });
      });

      await t.test('a page\'s title longer than a name is edited, as much of it as a name keeps; a letter too many is said', async () => {
        await mount(page, { names: { 3: 'The complete and unabridged history of the film camera, part one: shutters, lenses, and light meters' } });
        const field = page.locator('.m-renaming');
        const start = async () => { await page.locator('[data-tab-id="3"] .title').dblclick(); await field.waitFor(); };
        const caret = (from: number | null, to = from) => field.evaluate((el, [a, b]) => { const text = el.firstChild as Text; getSelection()!.setBaseAndExtent(text, a ?? text.length, text, b ?? text.length); }, [from, to] as const);
        await start();
        assert.equal(await field.textContent(), 'The complete and unabridged history of the film camera, part one: shutters', 'whole words of it');
        await page.keyboard.press('Enter');
        assert.deepEqual(await sent(page, 'renameTab'), [], 'left as it was: still the page\'s own title');
        await start();
        await caret(4, 12);
        await page.keyboard.type('whole');
        assert.equal(await field.textContent(), 'The whole and unabridged history of the film camera, part one: shutters');
        await caret(null);
        await page.keyboard.type(' (read)');
        assert.equal(await page.locator('m-toast', { hasText: 'up to 80' }).count(), 0);
        await page.keyboard.type(' again');
        await eventually(async () => assert.equal(await page.locator('m-toast', { hasText: 'up to 80 characters' }).count(), 1, 'the limit said'), { timeout: 2000 });
        await page.keyboard.press('Enter');
        const kept = 'The whole and unabridged history of the film camera, part one: shutters (read) again'.slice(0, 80).trim();
        await eventually(async () => assert.deepEqual((await sent(page, 'renameTab')).map((p) => p.title), [kept]), { timeout: 2000 });
      });

      await t.test('a long pin title can be edited without splitting an emoji at its limit', async () => {
        await mount(page);
        const title = 'x'.repeat(79) + '🌕' + 'y'.repeat(20);
        await page.evaluate((title) => T.rtPatch({ pins: T.rtState().pins.map((p) => p.id === 'p-2' ? { ...p, title } : p) }), title);
        await page.locator('[data-pin-id="p-2"] .title').dblclick();
        const field = page.locator('.m-renaming');
        assert.equal(await field.textContent(), 'x'.repeat(79));
        await page.keyboard.press('ArrowRight');
        await page.keyboard.type('!');
        assert.equal(await field.textContent(), 'x'.repeat(79) + '!');
        await page.keyboard.press('Enter');
        await eventually(async () => assert.deepEqual((await sent(page, 'renamePin')).map((p) => p.title), ['x'.repeat(79) + '!']), { timeout: 2000 });
      });

      await t.test('a double-click on a folder\'s name renames it, the folder still; one click opens it', async () => {
        await mount(page);
        const words = { position: { x: 5, y: 6 } };
        await page.locator('[data-folder-id="f-open"] .title').dblclick(words);
        await page.locator('.m-renaming').waitFor();
        await elapse(400, 'long enough for a folding to be asked for');
        assert.deepEqual(await sent(page, 'setFolderOpen'), [], 'nothing folded');
        await page.keyboard.press('Escape');
        await page.locator('[data-folder-id="f-shut"] .title').click(words);
        await eventually(async () => assert.deepEqual((await sent(page, 'setFolderOpen')).map((p) => [p.folderId, p.open]), [['f-shut', true]]), { timeout: 2000 });
        // A double-click straight after leaves it so; one whose second click is slow puts back what its first did.
        await page.locator('[data-folder-id="f-shut"] .title').dblclick(words);
        await page.locator('.m-renaming').waitFor();
        await elapse(400, 'long enough for a folding to be asked for');
        assert.equal((await sent(page, 'setFolderOpen')).length, 1, 'as the click left it');
        await page.keyboard.press('Escape');
        await elapse(900, 'the click long over');
        const name = await at(page, '[data-folder-id="f-shut"] .title');
        await page.mouse.move(name.x + 5, name.y + 6);
        for (const clickCount of [1, 2]) {
          await page.mouse.down({ clickCount });
          await page.mouse.up({ clickCount });
          await elapse(300, 'a slow double-click');
        }
        await page.locator('.m-renaming').waitFor();
        const folds = (await sent(page, 'setFolderOpen')).map((p) => p.open);
        assert.deepEqual([folds.length, folds[2]], [3, !folds[1]], `opened or closed, and back: ${folds}`);
        await page.keyboard.press('Escape');
        // The room after the words is the row's, not the name's: nothing waits there.
        const end = await page.locator('[data-folder-id="f-shut"] .title').evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; });
        const room = await at(page, '[data-folder-id="f-shut"] .title');
        assert.ok(room.right - end > 60, 'room after a short name');
        await page.evaluate(() => T.rtSentClear());
        await page.mouse.click(room.right - 10, room.y + 6);
        assert.equal((await sent(page, 'setFolderOpen')).length, 1, 'at once');
      });

      await t.test('pins folded: the one in front stays; pinning a tab unfolds them', async () => {
        await mount(page, { front: 1 });
        await page.evaluate(() => __rt.runtime.dispatch('pins.toggle', undefined, 'behavior'));
        assert.deepEqual(await page.locator('.pins .pin').evaluateAll((els) => els.filter((e) => e.getClientRects().length && !e.closest('[m-closing]')).map((e) => e.getAttribute('data-pin-id'))), ['p-1']);
        assert.ok((await at(page, '[data-pin-id="p-1"]')).h > 20, 'drawn');
        await page.evaluate(() => __rt.runtime.dispatch('tab.pin', 3, 'behavior'));
        await eventually(async () => assert.equal(await page.locator('[data-pin-id="p-2"]').count(), 1, 'unfolded'), { timeout: 2000 });
      });

      await t.test('Pin Tab with the pinned area out of sight says so, with Undo; New Folder goes to its name', async () => {
        await mount(page, { count: 40 });
        await page.evaluate(() => T.rtSetScroll('.tabs-section', 1e6));
        await page.evaluate(() => T.rtFrames(2));
        await page.evaluate(() => __rt.runtime.dispatch('tab.pin', 3, 'behavior'));
        // (The library shows the words with its Undo.)
        await eventually(async () => assert.deepEqual((await sent(page, 'pinTab')).map((p) => p.undo?.words), ['Pinned Tab']), { timeout: 2000 });
        await page.evaluate(() => { __rt.runtime.dispatch('folder.new', undefined, 'behavior'); });
        await eventually(async () => assert.equal((await sent(page, 'createFolder')).length, 1), { timeout: 2000 });
        await page.evaluate(() => { const s = T.rtState(); T.rtPatch({ folders: [...s.folders, { id: 'f-made', name: 'New Folder', open: true, spaceId: 'personal', pos: 5 }] }); });
        await page.locator('[data-folder-id="f-made"] .m-renaming').waitFor();
        assert.equal(await inSight(page, '[data-folder-id="f-made"]'), true);
      });

      await t.test('Rename Space for a space that isn\'t shown: its editor, the name selected', async () => {
        await mount(page);
        const other = await page.evaluate(() => T.rtState().spaces.find((s) => s.id !== 'personal')!.id);
        await page.evaluate((id) => { __rt.runtime.dispatch('space.rename', id, 'behavior'); T.rtChange('switchSpace', id); }, other);
        assert.deepEqual((await sent(page, 'setSpace')).map((p) => p.spaceId), [other]);
        assert.equal((await page.evaluate(() => T.rtUi())).editor?.spaceId, other);
        assert.equal((await page.evaluate(() => T.rtFocus()))?.input, 'space-name');
      });

      await t.test('by the keyboard alone: one stop for each list, the arrows inside, opened, renamed, its menu', async () => {
        await mount(page);
        const focused = () => page.evaluate(() => { const e = document.activeElement!; return e.getAttribute('data-favorite-id') ? 'favorite' : e.getAttribute('data-pin-id') ?? e.getAttribute('data-folder-id') ?? e.getAttribute('data-tab-id') ?? (e.classList.contains('new-tab-row') ? 'new' : e.localName); });
        const stops: string[] = [];
        for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); stops.push(await focused()); if (stops.at(-1) === '5') break; }
        assert.ok(stops.includes('5'), `the tab in front reached: ${stops}`);
        assert.ok(stops.filter((s) => s.startsWith('p-') || s.startsWith('f-')).length === 1, `the pins, one stop: ${stops}`);
        await page.keyboard.press('ArrowDown');
        assert.equal(await focused(), '4');
        assert.ok(await page.evaluate(() => { const s = getComputedStyle(document.activeElement!); return s.boxShadow !== 'none' || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0); }), 'a ring');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent(page, 'activateTab')).map((p) => p.tabId), [4]);
        await page.keyboard.press('Home');
        assert.equal(await focused(), 'new');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Control+Enter');
        assert.ok(await page.locator('m-menu .menu-item').count() > 0, 'its menu');
        await page.keyboard.press('Escape');
        await page.keyboard.press('F2');
        assert.equal(await page.locator('.m-renaming').count(), 1);
        await page.keyboard.press('Escape');
        await page.locator('[data-tab-id="3"]').click();
        assert.equal(await page.locator('[data-tab-id][tabindex="0"]').count(), 0, 'a press takes no keys from where they are');
        assert.equal(await focused(), 'body', 'and the row that had them lets go');
      });

      await t.test('the row in a closed one\'s place has the keys only while the closed one had them', async () => {
        const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-tab-id') ?? null);
        const reach = async () => { for (let i = 0; i < 40 && (await focused()) !== '5'; i++) await page.keyboard.press('Tab'); assert.equal(await focused(), '5'); };
        const closed = async () => { await page.evaluate(() => { const tabs = { ...T.rtState().tabs }; delete tabs[5]; T.rtPatch({ tabs }); }); await page.evaluate(() => T.rtFrames(3)); };
        await mount(page);
        await reach();
        await closed();
        assert.equal(await focused(), '4', 'closed with the keys on it');
        // Its own menu, opened and used by the keys, gives them back.
        await page.keyboard.press('Control+Enter');
        await page.locator('m-menu .menu-item', { hasText: 'Copy URL' }).first().focus();
        await page.keyboard.press('Enter');
        await eventually(async () => assert.equal(await focused(), '4', 'after an item of its menu'), { timeout: 2000 });
        await mount(page);
        await reach();
        await page.mouse.click(900, 500);
        await closed();
        assert.equal(await focused(), null, 'a press on the page since: nothing takes the keys');
        await page.evaluate(() => T.rtSentClear());
        await page.keyboard.press('Space');
        assert.deepEqual(await sent(page, 'activateTab'), []);
        await mount(page);
        await reach();
        await page.locator('[data-tab-id="3"]').click();
        await page.evaluate(() => T.rtChange('switchSpace', 'work'));
        await page.evaluate(() => T.rtFrames(3));
        assert.equal(await page.evaluate(() => document.activeElement?.localName), 'body', 'no new ring after a mouse switch');
      });

      await t.test('the ring on a favorite is the rows\' own', async () => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await mount(page);
        await page.evaluate(() => {
          const s = T.rtState();
          T.rtPatch({
            spaces: s.spaces.map((sp) => ({ ...sp, color: '#a9d8bf' })),
            favorites: [{ id: 'fav-1', scope: 'global', url: s.tabs[5].url, title: 'One', pos: 0 }, { id: 'fav-2', scope: 'global', url: 'https://two.example/', title: 'Two', pos: 1 }],
          });
        });
        const rings: Record<string, string> = {};
        for (let i = 0; i < 40 && !(rings.favorite && rings.tab); i++) {
          await page.keyboard.press('Tab');
          // A favorite in front leaves the tab list's stop on New Tab. Go down to its first tab.
          if (await page.evaluate(() => document.activeElement?.matches('.new-tab-row'))) await page.keyboard.press('ArrowDown');
          const kind = await page.evaluate(() => { const e = document.activeElement!; return e.matches('.favorite-tile') ? 'favorite' : e.matches('.tab') ? 'tab' : ''; });
          // (A tile's comes in over a few frames.)
          if (kind) await eventually(async () => { rings[kind] = await page.evaluate(() => getComputedStyle(document.activeElement!).boxShadow); assert.match(rings[kind], / 2px inset$/, kind); }, { timeout: 2000 });
          if (kind === 'favorite') {
            // The active tile's fill is lightest. Sample the ring and the tile just inside it, away from the icon.
            const box = await at(page, '.favorite-tile.active:focus-visible');
            const px = decodePng(await page.screenshot({ animations: 'disabled', clip: { x: Math.round(box.x), y: Math.round(box.y + box.h / 2), width: 10, height: 1 } }));
            const color = (x: number) => { const [r, g, b] = px(x, 0); return { r: r / 255, g: g / 255, b: b / 255 }; };
            const ratio = contrast(color(1), color(7));
            assert.ok(ratio >= 3, `ring against the active favorite: ${ratio}`);
          }
        }
        assert.ok(rings.tab, 'both reached');
        assert.equal(rings.favorite, rings.tab);
        await page.emulateMedia({ colorScheme: 'light' });
      });

      await t.test('a name written from right to left keeps its beginning, and a short one stands where the others do', async () => {
        const long = 'خبز العجين المخمر: كل ما تحتاج إلى معرفته عن الترطيب والتخمير البطيء والخبز في المنزل';
        await mount(page, { names: { 3: long, 4: 'خبز' } });
        const text = (n: number) => page.locator(`[data-tab-id="${n}"] .title`).evaluate((el) => {
          const range = document.createRange(), node = el.firstChild as Text, box = el.getBoundingClientRect();
          range.setStart(node, 0); range.setEnd(node, 1);
          const first = range.getBoundingClientRect();
          return { firstInside: first.left >= box.left - 1 && first.right <= box.right + 1, left: Math.round(range.startContainer.parentElement!.getBoundingClientRect().left), first: first.right - box.left, dir: getComputedStyle(el).direction };
        });
        assert.deepEqual([(await text(3)).firstInside, (await text(3)).dir], [true, 'rtl'], 'its first letter in sight');
        assert.ok((await text(4)).first < 60, `a short one at the left: ${(await text(4)).first}`);
        assert.equal((await text(5)).dir, 'ltr');
      });

      await t.test('a drag near the list\'s end scrolls no further than its last row', async () => {
        await mount(page, { count: 40 });
        const list = await at(page, '.tabs-section'), row = await at(page, '[data-tab-id="38"]');
        await page.mouse.move(row.x + 60, row.y + 10);
        await page.mouse.down();
        await page.mouse.move(row.x + 60, row.y + 30, { steps: 4 });
        await page.mouse.move(list.x + 80, list.bottom - 6, { steps: 6 });
        await eventually(async () => assert.equal(await inSight(page, '[data-tab-id="2"]'), true, 'the last row comes in sight'), { timeout: 8000 });
        await elapse(500, 'the pointer still near the end');
        const last = await at(page, '[data-tab-id="2"]');
        assert.ok(last.bottom > list.bottom - last.h * 2.5, `and stays at the end: ${last.bottom} of ${list.bottom}`);
        await page.keyboard.press('Escape');
        await page.mouse.up();
      });

      await t.test('a drag past the list, down to a space\'s icon, leaves a list whose rows are all in sight where it is', async () => {
        await mount(page, { count: 8 });
        // (Every row in sight, some of the room under them not.)
        for (let height = 860; height > 400 && await page.locator('.tabs-section').first().evaluate((el) => el.scrollHeight - el.clientHeight) < 30; height -= 20) {
          await page.setViewportSize({ width: viewport.width, height });
          await page.evaluate(() => T.rtFrames(2));
        }
        const list = page.locator('.tabs-section').first(), row = await at(page, '[data-tab-id="6"]');
        const space = await page.evaluate(() => { const el = __rt.runtime.view.actionElements('space.switch').filter((e: Element) => e.getClientRects().length)[1], r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        assert.ok(await list.evaluate((el) => el.scrollHeight - el.clientHeight) >= 30, 'room to scroll');
        assert.ok(space.y > (await at(page, '.tabs-section')).bottom, 'the icon is under the list');
        await page.mouse.move(row.x + 60, row.y + 10);
        await page.mouse.down();
        await page.mouse.move(row.x + 64, row.y + 24, { steps: 3 });
        await page.mouse.move(space.x, space.y, { steps: 20 });
        await elapse(500, 'the pointer held on the icon, long enough for the engine\'s own scrolling');
        assert.equal(await list.evaluate((el) => el.scrollTop), 0, 'during the drag');
        await page.mouse.up();
        await eventually(async () => assert.deepEqual((await sent(page, 'moveTabToSpace')).map((p) => p.tabId), [6]), { timeout: 2000 });
        assert.equal(await list.evaluate((el) => el.scrollTop), 0, 'after the drop');
        await page.setViewportSize(viewport);
      });

      await t.test('the copy dragged is beside the pointer, smaller, off the line it points at', async () => {
        await mount(page);
        const row = await at(page, '[data-tab-id="6"]'), to = await at(page, '[data-tab-id="3"]');
        await page.mouse.move(row.x + 60, row.y + row.h / 2);
        await page.mouse.down();
        await page.mouse.move(row.x + 60, row.y + 30, { steps: 4 });
        await page.mouse.move(to.x + 60, to.bottom - 4, { steps: 6 });
        await page.locator('.m-drop-after[data-tab-id="3"]').waitFor();
        const copy = await at(page, '.m-drag-ghost');
        assert.ok(copy.y > to.bottom + 2 && copy.w < row.w, `below the line: ${JSON.stringify({ copy, to })}`);
        await page.keyboard.press('Escape');
        await page.mouse.up();
      });

      await t.test('a pin dragged onto the page makes a split there', async () => {
        await mount(page);
        const pin = await at(page, '[data-pin-id="p-2"]'), box = await at(page, 'm-page');
        await page.mouse.move(pin.x + 60, pin.y + 10);
        await page.mouse.down();
        await page.mouse.move(pin.x + 60, pin.y + 24, { steps: 4 });
        await page.mouse.move(box.right - 30, box.y + box.h / 2, { steps: 8 });
        await page.locator('m-drop-zone').waitFor();
        await page.mouse.up();
        await eventually(async () => assert.deepEqual((await sent(page, 'newTab')).map((p) => [p.split, p.pinId, p.nextTo, p.axis, p.at]), [[true, 'p-2', 5, 'horizontal', 1]]), { timeout: 2000 });
      });

      await t.test('the mark on the page lies under the sidebar pulled out over it', async () => {
        await mount(page, { settings: { sidebarPinnedOpen: false } });
        await page.evaluate(() => { Object.assign(__rt.host, { sidebarDocked: false }); T.rtSetUi({ sidebar: 'peek' }); });
        await page.evaluate(() => T.rtFrames(2));
        await eventually(async () => assert.equal(await page.evaluate(() => T.rtVmFull().sidebar), 'peek'), { timeout: 2000 });
        await elapse(500, 'the sidebar out');
        const row = await at(page, '[data-tab-id="3"]'), bar = await at(page, '.margin-sidebar');
        await page.mouse.move(row.x + 60, row.y + 10);
        await page.mouse.down();
        await page.mouse.move(row.x + 60, row.y + 24, { steps: 4 });
        await page.mouse.move(bar.right + 30, 320, { steps: 8 });
        await page.locator('m-drop-zone').waitFor();
        const over = await page.evaluate(({ x, y }) => {
          const zone = document.querySelector<HTMLElement>('m-drop-zone')!, z = zone.getBoundingClientRect();
          zone.style.setProperty('pointer-events', 'auto', 'important');
          return { covers: z.left < x && z.right > x, top: document.elementFromPoint(x, y)?.localName };
        }, { x: bar.right - 12, y: 320 });
        assert.equal(over.covers, true, 'the mark reaches under the sidebar');
        assert.notEqual(over.top, 'm-drop-zone');
        await page.keyboard.press('Escape');
        await page.mouse.up();
      });

      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
