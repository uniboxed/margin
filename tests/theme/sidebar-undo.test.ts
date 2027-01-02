// What a person does to the sidebar can be taken back, and it says what it did (2026-12-28), in real engines (Playwright's
// WebKit and Chromium, headless, every network request refused), real mouse and keys, on Margin.app's own window hosting
// a page:
// - the library's last change (`undo` in the state) is a toast with an Undo button, for this window's own only, not one
//   from before the page was drawn, none for a change with no words; ⌘Z undoes the last one, never while a field has it;
// - a tab dropped on the favorites goes to the place pointed at and lands in its tile at once; a full grid says so;
// - the row brought in front by a key or the command bar is scrolled into sight, just enough; not one the person pressed,
//   nor a space's switch;
// - a split's panes and a favorite's tile show the speaker, and mute it; a split's tabs are what Clear closes too.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import type { Harness } from './harness.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import { elapse, eventually } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const soon = { timeout: 3000 };

for (const [name, engine] of ENGINES) for (const [id, dir] of themesInScope(THEMES)) {
  test(`${id}: the sidebar's undo, its drops and what plays, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
      const mount = async (prepare = '') => {
        await ev((code) => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, hosted: true, platform: { browser: 'safari', os: 'mac', app: true }, prepare: code ? new Function('mock', code) as (mock: unknown) => void : null }), prepare);
        await eventually(async () => assert.ok((await ev(() => T.rtTodayIds(1))).length), soon);
        await ev(() => T.rtSentClear());
      };
      const said = (words: string, id: number, window: number | null = 1) => ev((u) => T.rtPatch({ undo: { ...u, at: Date.now() } }), { id, window, words });
      const asked = async (type: string) => (await ev(() => T.rtSent())).filter(([k]) => k === type).map(([, p]) => p);
      const toast = () => ev(() => T.rtToast());

      await t.test('a change is said with an Undo that takes it back', async () => {
        await mount();
        await said('Closed 15 Tabs', 1);
        await eventually(async () => assert.deepEqual(await toast(), { text: 'Closed 15 Tabs', button: 'Undo', reached: true, own: !arcadiaBuilt(id) }), soon);
        const box = (await ev(() => T.rtRect('m-toast:not([hidden]) button')))!;
        await page.mouse.click(box.x, box.y);
        await eventually(async () => assert.deepEqual(await asked('undo'), [{ windowId: 1, id: 1 }]), soon);
        await eventually(async () => assert.equal(await toast(), null), soon);
        // Undone another way (⌘Z): its toast goes with it.
        await said('Unpinned Tab', 2);
        await eventually(async () => assert.equal((await toast())?.text, 'Unpinned Tab'), soon);
        await ev(() => T.rtPatch({ undo: undefined }));
        await eventually(async () => assert.equal(await toast(), null), soon);
      });

      await t.test('no toast for a change with no words, another window\'s, or one from before this page was drawn', async () => {
        await mount('mock.state = { ...mock.state, undo: { id: 4, window: 1, words: "Closed 2 Tabs", at: Date.now() - 60000 } }');
        assert.equal(await toast(), null, 'an old one');
        await said('', 5);
        await said('Closed 2 Tabs', 6, 2);
        await said('Closed 3 Tabs', 7);
        await eventually(async () => assert.equal((await toast())?.text, 'Closed 3 Tabs', 'the first one seen is this window\'s own'), soon);
        // Drawn anew (another theme's) a moment after a change: said again, for what's left of its time.
        await mount('mock.state = { ...mock.state, undo: { id: 8, window: 1, words: "Deleted Folder", at: Date.now() - 1000 } }');
        await eventually(async () => assert.equal((await toast())?.text, 'Deleted Folder'), soon);
      });

      await t.test('⌘Z undoes the last change, words or not; never while a field has the keys', async () => {
        await mount();
        await page.keyboard.press('Meta+z');
        assert.deepEqual(await asked('undo'), [], 'nothing to undo');
        await said('', 9);
        await page.keyboard.press('Meta+Shift+z');
        await page.keyboard.press('Meta+z');
        await eventually(async () => assert.deepEqual(await asked('undo'), [{ windowId: 1 }]), soon);
        await ev(() => T.rtSentClear());
        await ev(() => T.rtDispatch('palette.open'));
        await eventually(async () => assert.equal(await ev(() => T.rtActive()), 'palette'), soon);
        await page.keyboard.press('Meta+z');
        assert.deepEqual(await asked('undo'), [], 'the field\'s own');
        await ev(() => T.rtClosePalette());
      });

      // (Closed to the page around it: a key there names the panel alone, never its field.)
      if (id === 'arcadia') await t.test('⌘Z in the theme store\'s search is the field\'s own', async () => {
        await ev(() => { T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'windowed', appWindow: true, settings: { sidebarPinnedOpen: true }, platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, importThemes: true } } } as any); T.rtSetUi({ themesPage: true } as any); });
        await page.locator('[data-theme-store]').waitFor();
        await said('', 21);
        await ev(() => T.rtSentClear());
        const at = await ev(() => (window as any).__rt.runtime.themeStoreParts().querySelector('[type=search], input').getBoundingClientRect().toJSON());
        await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
        await page.keyboard.type('blue');
        await page.keyboard.press('Meta+z');
        assert.deepEqual(await asked('undo'), [], 'in its field');
        await ev(() => (window as any).__rt.runtime.themeStoreParts().activeElement.blur());
        await page.keyboard.press('Meta+z');
        assert.equal((await asked('undo')).length, 1, 'beside it');
      });

      if (id === 'arcadia') {
        const favorites = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `fav-${i}`, scope: 'global', url: `https://fav${i}.example/`, title: `Favorite ${i}`, pos: i }));
        // A tab's row picked up and brought to a point.
        const carry = async (to: { x: number, y: number }) => {
          const [tabId] = await ev(() => T.rtTodayIds(1));
          const row = (await ev((i) => T.rtRowBox(i), tabId))!;
          await page.mouse.move(row.x, row.y);
          await page.mouse.down();
          await page.mouse.move(row.x + 4, row.y + 12, { steps: 4 });
          await page.mouse.move(to.x, to.y, { steps: 6 });
          return tabId;
        };
        const ghosts = async () => (await ev(() => T.rtMarked())).find(([c]) => c === 'm-drag-ghost')?.[1] ?? 0;
        const tile = (n: number) => ev((i) => T.rtRect('.favorite-tile', i), n);

        await t.test('a tab dropped among the favorites goes where it\'s pointed, and its copy lands there at once', async () => {
          await mount();
          await ev((list) => T.rtPatch({ favorites: list }), favorites(3));
          const second = (await tile(1))!;
          const tabId = await carry({ x: second.x - second.width / 2 + 6, y: second.y });
          await eventually(async () => assert.deepEqual((await ev(() => T.rtClasses('.favorite-tile', 1)))?.filter((c) => c.startsWith('m-drop')), ['m-drop-before', 'm-drop-beside']), soon);
          await page.mouse.up();
          await eventually(async () => assert.deepEqual(await asked('addFavorite'), [{ tabId, beforeId: 'fav-1', windowId: 1 }]), soon);
          await ev((list) => T.rtPatch({ favorites: [list[0], { ...list[0], id: 'fav-new', url: 'https://new.example/', pos: 0.5 }, ...list.slice(1)] }), favorites(3));
          const from = Date.now();
          await eventually(async () => assert.equal(await ghosts(), 0, 'the copy gone into its tile'), { timeout: 900 });
          t.diagnostic(`${name}: the copy landed ${Date.now() - from} ms after the tile came`);
        });

        await t.test('a full grid isn\'t lit, and letting go says why', async () => {
          await mount();
          await ev((list) => T.rtPatch({ favorites: list }), favorites(12));
          const third = (await tile(2))!;
          await carry({ x: third.x, y: third.y });
          assert.deepEqual((await ev(() => T.rtMarked())).filter(([c]) => c !== 'm-dragging' && c !== 'm-drag-ghost'), [], 'no mark');
          await page.mouse.up();
          await eventually(async () => assert.equal((await toast())?.text, 'Favorites Are Full (12)'), soon);
          await eventually(async () => assert.equal(await ghosts(), 0), { timeout: 900 });
          assert.deepEqual(await asked('addFavorite'), []);
        });

        await t.test('the row brought in front by a key is scrolled into sight, just enough; not a space\'s switch', async () => {
          await mount();
          const ids = await ev(() => T.rtTodayIds(200)) as number[];
          const list = '.tabs-section';
          const inSight = (i: number) => ev((n) => {
            const r = T.rtRect(`[data-tab-id="${n}"]`), l = T.rtRect('.tabs-section');
            return !!r && !!l && r.y - r.height / 2 >= l.y - l.height / 2 - 1 && r.y + r.height / 2 <= l.y + l.height / 2 + 1;
          }, i);
          const far = ids[60];
          assert.equal(await inSight(far), false);
          await ev((i) => T.rtApply('activate', i), far);
          await eventually(async () => assert.equal(await inSight(far), true, 'in sight'), soon);
          await eventually(async () => { const a = await ev((l) => T.rtScrollTop(l), list); await elapse(60, 'the smooth scroll\'s end'); assert.equal(await ev((l) => T.rtScrollTop(l), list), a); }, soon);
          const top = await ev((l) => T.rtScrollTop(l), list);
          // The next one is in sight already: nothing moves.
          await ev((i) => T.rtApply('activate', i), ids[59]);
          await ev(() => T.rtFrames(6));
          assert.equal(await ev((l) => T.rtScrollTop(l), list), top);
          // Scrolled away by the person: it stays where they put it, whatever is drawn again.
          await ev((l) => T.rtSetScroll(l, 0), list);
          await ev(() => T.rtApply('retitle', 1010, 'Another title'));
          await ev(() => T.rtFrames(6));
          assert.equal(await ev((l) => T.rtScrollTop(l), list), 0);
          // Another space: from its top, as ever.
          await ev(() => T.rtApply('switchSpace', 'work'));
          await ev(() => T.rtFrames(6));
          assert.equal(await ev((l) => T.rtScrollTop(l), list), 0);
        });

        await t.test('a split\'s pane and a favorite show the speaker and mute it; Clear is there for a split alone', async () => {
          await mount();
          await ev(() => T.rtApply('switchSpace', 'work'));
          const ids = await ev(() => T.rtTodayIds(3)) as number[];
          await ev((list) => {
            const s = T.rtState();
            const tabs = { ...s.tabs };
            for (const id of list) tabs[id] = { ...tabs[id], audible: false } as typeof tabs[number];
            tabs[list[1]] = { ...tabs[list[1]], audible: true } as typeof tabs[number];
            delete tabs[list[2]];
            T.rtPatch({ tabs, splits: [{ id: 'spv', spaceId: 'work', axis: 'horizontal', panes: [String(list[0]), String(list[1])], ratios: [0.5, 0.5] }],
              favorites: [{ id: 'fav-0', scope: 'global', url: 'https://fav.example/', title: 'Radio', pos: 0 }] });
          }, ids);
          await eventually(async () => assert.equal(await ev(() => T.rtCount('.split-pane-btn .row-sound')), 1), soon);
          // (Its row slides to its place first.)
          const still = async (selector: string) => {
            let last = '';
            return eventually(async () => { const r = await ev((s) => T.rtRect(s), selector); const now = JSON.stringify(r); const was = last; last = now; assert.equal(now, was); return r!; }, soon);
          };
          const sound = await still('.split-pane-btn .row-sound');
          await page.mouse.click(sound.x, sound.y);
          await eventually(async () => assert.deepEqual(await asked('muteTab'), [{ tabId: ids[1], windowId: 1 }], JSON.stringify([sound, await ev(({ x, y }) => T.rtHitClasses(x, y), sound), await ev(() => T.rtSent())])), soon);
          assert.deepEqual(await asked('activateTab'), [], 'the press is the speaker\'s alone');
          // The favorite's page plays.
          await ev((i) => { const s = T.rtState(); T.rtPatch({ tabs: { ...s.tabs, 990: { ...s.tabs[i], id: 990, url: 'https://fav.example/', audible: true, active: false } }, tabSpace: { ...s.tabSpace, 990: 'work' } }); }, ids[0]);
          await eventually(async () => assert.equal(await ev(() => T.rtCount('.fav-sound')), 1), soon);
          const speaker = await still('.fav-sound');
          await ev(() => T.rtSentClear());
          await page.mouse.click(speaker.x, speaker.y);
          await eventually(async () => assert.deepEqual(await asked('muteTab'), [{ tabId: 990, windowId: 1 }]), soon);
          assert.deepEqual(await asked('openFavorite'), []);
          // A split and nothing else in the list: Clear is there, and its row goes at the press.
          assert.equal(await ev(() => T.rtCount('.clear')), 1);
          await ev(() => T.rtDispatch('today.clear'));
          await eventually(async () => assert.equal(await ev(() => T.rtCount('.split-row')), 0, 'gone at once, before the app\'s answer'), soon);
        });
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
