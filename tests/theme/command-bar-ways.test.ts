// The command bar and what stands beside it, as a person goes through them (headless, Playwright's WebKit and Chromium):
// a row chosen by key or pointer stays under the hand as the engine's answers come late; the list keeps its height while
// typing goes on; no bar behind a question of Margin's; what's marked in the field never closes it; an Undo comes back
// after a word without a button; the players keep their places under the pointer; a long address in a hint is one line;
// Quick Tab says why it opens nothing. In every theme: a notice's button, and a toast's, pressed over the bar, which stays
// with what's typed. And in the themes whose bar is their own (Windows 7, Windows XP, One UI): all of it in the window,
// whatever the sidebar does, each button of the Start menu pressed. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA } from './package.ts';
import { eventually, scaled } from '../support/wait.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
const script = harnessScript();
const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const dirOf = (id: string) => ARCADIA.replace(/arcadia(?=[^/]*\/?$)/, id);

type Size = { width: number, height: number };
async function open(page: Page, id: string, size: Size, hidden = false) {
  page.setDefaultTimeout(scaled(4000));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => route.abort());
  await page.setContent('<!doctype html><body style="margin:0"></body>');
  await page.addScriptTag({ content: script });
  assert.ok((await page.evaluate(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dirOf(id)), i: id })).ok);
  await mount(page, size, hidden);
  return errors;
}
async function mount(page: Page, size: Size, hidden = false) {
  await page.evaluate(({ width, height, hidden }) => {
    T.mountRuntime({ width, height, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true, features: { history: true } },
      prepare(mock) {
        const at = Date.now() - 60_000;
        const tabs = Object.fromEntries(Object.entries(mock.state.tabs as Record<string, any>).map(([key, t], i) => [key, i === 1 ? { ...t, title: 'Lisbon trip' } : i === 2 ? { ...t, title: 'Flights to Lisbon', lastActive: at } : t]));
        Object.assign(mock.state, { tabs, search: { query: '', items: [], engine: { id: 'google', name: 'Google' } } });
      } });
    const rt = (window as any).__rt as HarnessRt;
    (rt.host as any).suggest = () => {};
    if (hidden) { Object.assign(rt.host, { pageOutside: false, sidebarDocked: false }); T.rtSettings({ sidebarPinnedOpen: false }); }
  }, { ...size, hidden });
  if (hidden) await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'hidden');
}
const bar = (page: Page, options: object = { newTab: true }) => page.evaluate((o) => (window as any).__rt.runtime.openPalette(o), options);
const answer = (page: Page, query: string, items: string[]) => page.evaluate((search) => T.rtPatch({ search: { ...search, engine: { id: 'google', name: 'Google' } } }), { query, items });
const chosen = (page: Page) => page.evaluate(() => { const rows = (window as any).__rt.runtime.vm.palette.rows; const i = rows.findIndex((r: { selected: boolean }) => r.selected); return [i, rows[i]?.title]; });
const palette = (page: Page) => page.evaluate(() => (window as any).__rt.runtime.ui.palette);

/** Letters and the answers to them, all at once in the page (a slow Mac's turns between them aren't the person's pauses). */
async function holdsHeight(page: Page) {
  const seen = await page.evaluate(() => {
    const { runtime } = (window as any).__rt;
    const field = () => document.querySelector('[m-input="palette"]') as HTMLInputElement;
    const height = () => Math.round(document.querySelector('.palette')!.getBoundingClientRect().height);
    const type = (q: string) => { field().value = q; field().dispatchEvent(new InputEvent('input', { bubbles: true })); return height(); };
    const answer = (query: string, items: string[]) => { T.rtPatch({ search: { query, items, engine: { id: 'google', name: 'Google' } } }); return height(); };
    runtime.openPalette({ newTab: true });
    const heights = [type('zeb'), answer('zeb', ['zebra crossing', 'zebra fish', 'zebra print', 'zebra finch', 'zebra tail'])];
    const rows = runtime.vm.palette.rows.length;
    heights.push(type('zebra x'), answer('zebra x', []));
    return { heights, rows, left: runtime.vm.palette.rows.length };
  });
  const [, full, letter, answered] = seen.heights;
  assert.ok(seen.rows > 4 && seen.left === 1, `fewer rows: ${JSON.stringify(seen)}`);
  assert.deepEqual([letter, answered], [full, full], 'the next letter, and its answer with fewer rows');
  await page.waitForFunction((h) => document.querySelector('.palette')!.getBoundingClientRect().height < h - 40, full);
  await page.evaluate(() => (window as any).__rt.runtime.closePalette());
}

for (const [name, engine] of ENGINES) {
  test(`the command bar and what stands beside it, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
      const errors = await open(page, 'arcadia', { width: 1200, height: 800 });
      const field = page.locator('[m-input="palette"]');
      const rows = page.locator('.palette .result');
      const closed = () => page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open);

      await t.test('a row chosen with the arrows stays where it is as the answers come late, and is the one Return opens', async () => {
        await bar(page);
        await field.fill('lis');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        const [at, title] = await chosen(page);
        const y = (await rows.nth(at).boundingBox())!.y;
        await answer(page, 'lis', ['lisbon weather', 'lisbon tram 28', 'lisa', 'listen']);
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows.some((r: { title: string }) => r.title === 'lisbon weather'));
        assert.deepEqual(await chosen(page), [at, title]);
        assert.equal((await rows.nth(at).boundingBox())!.y, y);
        // One of the answers chosen, and another answer without it: it stays too, till something else is typed.
        await page.keyboard.press('ArrowDown');
        const [next, said] = await chosen(page);
        assert.equal(said, 'lisbon weather');
        await answer(page, 'lis', ['lisbon map']);
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows.some((r: { title: string }) => r.title === 'lisbon map'));
        assert.deepEqual(await chosen(page), [next, said]);
        await page.evaluate(() => T.rtSentClear());
        await page.keyboard.press('Enter');
        await closed();
        assert.equal((await page.evaluate(() => T.rtSent())).find(([type]) => type === 'search')?.[1].query, 'lisbon weather');
      });

      await t.test('the row under the pointer the same: a click as the answers come lands on the one that was seen', async () => {
        await bar(page);
        await answer(page, '', []);
        await field.fill('lis');
        const row = rows.nth(2), title = (await page.evaluate(() => (window as any).__rt.runtime.vm.palette.rows[2]));
        const box = (await row.boundingBox())!;
        await page.mouse.move(box.x + 40, 20); // (its first place only says where it lies)
        await page.mouse.move(box.x + 40, box.y + 12);
        await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.selected === 2);
        await answer(page, 'lis', ['lisbon weather', 'lisbon tram 28']);
        await page.evaluate(() => T.rtSentClear());
        await page.mouse.click(box.x + 40, box.y + 12);
        await closed();
        const sent = await page.evaluate(() => T.rtSent());
        assert.deepEqual([title.kind, sent.some(([type]) => type === 'activateTab'), sent.some(([type]) => type === 'search')], ['tab', true, false]);
      });

      await t.test('the list holds its height while typing goes on, and settles once', () => holdsHeight(page));

      await t.test('what\'s marked in the field and let go over the sidebar leaves the bar open; a press on the sidebar closes it', async () => {
        await bar(page);
        await field.fill('lisbon');
        const box = (await field.boundingBox())!;
        await page.mouse.move(box.x + 60, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(120, box.y + box.height / 2, { steps: 4 });
        await page.mouse.up();
        assert.deepEqual([(await palette(page)).open, (await palette(page)).query], [true, 'lisbon']);
        const { x, y } = (await page.locator('.margin-sidebar').boundingBox())!;
        await page.mouse.click(x + 100, y + 700);
        await closed();
      });

      await t.test('a question of Margin\'s up: neither the bar nor Quick Tab opens behind it', async () => {
        await page.evaluate(() => T.rtSetUi({ prompt: { id: 'remove', title: 'Remove this theme?', text: 'It goes for good.', actions: [{ id: 'ok', label: 'Remove', primary: true }, { id: 'no', label: 'Cancel' }] } }));
        await bar(page);
        await bar(page, { address: true });
        await page.evaluate(() => (window as any).__rt.runtime.card.openLittleArc());
        assert.deepEqual(await page.evaluate(() => { const { ui } = (window as any).__rt.runtime; return [ui.palette.open, !!ui.peek]; }), [false, false]);
        await page.evaluate(() => T.rtSetUi({ prompt: null }));
      });

      await t.test('an Undo comes back after a word that came over it, for the rest of its time; a newer Undo takes its place', async () => {
        const toast = () => page.evaluate(() => (window as any).__rt.runtime.vm.toast?.text ?? null);
        const change = (id: number, words: string) => page.evaluate((u) => T.rtPatch({ undo: { ...u, window: 1, at: Date.now() } }), { id, words });
        await change(1, 'Closed 15 Tabs');
        await eventually(async () => assert.equal(await toast(), 'Closed 15 Tabs'));
        await page.evaluate(() => { (window as any).__rt.runtime.showToast('Copied Current URL', 300); });
        assert.equal(await toast(), 'Copied Current URL');
        await eventually(async () => assert.equal(await toast(), 'Closed 15 Tabs'));
        await change(2, 'Deleted Folder');
        await eventually(async () => assert.equal(await toast(), 'Deleted Folder'));
        await page.evaluate(() => { T.rtSentClear(); T.rtDispatch('toast.run'); });
        assert.equal(await toast(), null, 'the older one is gone for good');
        assert.deepEqual((await page.evaluate(() => T.rtSent())).filter(([type]) => type === 'undo').map(([, p]) => p.id), [2]);
      });

      await t.test('two players: one paused under the pointer keeps its place, so the next press plays it again', async () => {
        const source = (tabId: number, extra = {}) => ({ id: `tab:${tabId}`, source: 'tab', tabId, title: `Song ${tabId}`, subtitle: 'The Band', playing: true, muted: false, canPrev: true, canNext: true, updatedAt: 1000 + tabId, pausedAt: null, ...extra });
        const ids = await page.evaluate(() => { const { front, today } = T.rtMedia(); return today.filter((id) => id !== front).slice(0, 2) as number[]; });
        const media = (list: object[]) => page.evaluate((m) => T.rtSetUi({ media: m as never }), list);
        await media(ids.map((id) => source(id)));
        const player = page.locator('.mini-player');
        await player.hover();
        const [first] = await page.evaluate(() => (window as any).__rt.runtime.vm.mediaDeck.map((m: { tabId: number }) => m.tabId));
        await media(ids.map((id) => source(id, id === first ? { playing: false, pausedAt: Date.now(), updatedAt: 9000 } : {})));
        const deck = () => page.evaluate(() => (window as any).__rt.runtime.vm.mediaDeck.map((m: { tabId: number }) => m.tabId));
        assert.equal((await deck())[0], first);
        await page.mouse.move(800, 400);
        await media(ids.map((id) => source(id, id === first ? { playing: false, pausedAt: Date.now(), updatedAt: 9001 } : {})));
        assert.notEqual((await deck())[0], first, 'left: the one that plays is in front');
        await media([]);
      });

      await t.test('a hint shows a long address as its site and the start of its path', async () => {
        const url = `https://www.shop.example/signin?next=${'a1b2c3'.repeat(80)}`;
        await page.evaluate((url) => {
          const rt = (window as any).__rt as HarnessRt;
          const button = rt.runtime!.view.rootElement()!.querySelector<HTMLElement>('.margin-sidebar .bar-button')!;
          button.dataset.help = url;
        }, url);
        await page.locator('.margin-sidebar .bar-button').first().hover();
        const hint = page.locator('m-tool-hint');
        await hint.waitFor();
        const text = (await hint.textContent())!;
        assert.ok(text.startsWith('shop.example/signin?next=') && text.endsWith('…') && text.length <= 60, text);
        assert.ok((await hint.boundingBox())!.height < 60);
        await page.mouse.move(800, 400);
      });

      await t.test('Quick Tab: a browser\'s own page is refused in words, its field kept; half an address is searched', async () => {
        await page.evaluate(() => { const rt = (window as any).__rt as HarnessRt; const w = window as any; w.__went = []; rt.host.perform = (name: string, arg: unknown) => { if (name === 'peek.go') w.__went.push(arg); return true; }; rt.runtime!.card.openLittleArc(); });
        const quick = page.locator('[m-input="preview"]');
        await quick.fill('chrome://settings');
        await page.keyboard.press('Enter');
        assert.deepEqual(await page.evaluate(() => { const { runtime } = (window as any).__rt; return [runtime.vm.toast?.text, runtime.vm.preview?.quickTab, (window as any).__went.length]; }), ['Margin can’t open a browser’s own pages', true, 0]);
        await quick.fill('https://');
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => (window as any).__went[0]?.query), 'https://');
        assert.equal(await page.locator('.preview-host').first().textContent(), 'https://', 'the words searched for till the page answers');
        await page.evaluate(() => (window as any).__rt.runtime.card.show(null));
      });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test(`One UI, DOS and Linear, rows of their own height: the list holds still the same, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of ['one-ui', 'dos', 'linear']) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
        assert.deepEqual(await open(page, id, { width: 1280, height: 800 }), []);
        await holdsHeight(page);
        await page.close();
      }
    } finally { await browser.close(); }
  });

  test(`every theme: a notice's button and a toast's are pressed over the bar, which stays as it was, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    const size = { width: 1280, height: 800 };
    try {
      for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id] as const))) await t.test(id, async () => {
        const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
        const errors = await open(page, id, size);
        const press = async (what: string) => {
          const button = page.locator(what).last();
          await button.waitFor();
          const at = await button.evaluate((el) => { const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, hit: el.contains(document.elementFromPoint(x, y)) }; });
          assert.ok(at.hit, `${what}: nothing over it`);
          await page.mouse.click(at.x, at.y);
          const now = await page.evaluate(() => { const { ui, vm } = (window as any).__rt.runtime; return [ui.palette.open, ui.palette.query, document.activeElement === document.querySelector('[m-input="palette"]'), !!vm.notice, !!vm.toast]; });
          assert.deepEqual(now, [true, 'lisbon', true, false, false], `${what}: pressed, and the bar as it was, the keys in its field`);
        };
        const notice = (id: string) => page.evaluate((id) => {
          T.rtSetUi({ notice: { id, text: 'Margin can’t reach Safari.', actions: [{ id: 'never', label: 'Don’t show again' }, { id: 'ok', label: 'OK', primary: true }] } });
          return document.querySelector('m-notice > *')!.getBoundingClientRect().top;
        }, id);
        const top = await notice('n1');
        await bar(page);
        await page.locator('[m-input="palette"]').fill('lisbon');
        // (Nor over the field: where its corner is the bar's too, it's at the window's foot meanwhile.)
        assert.ok(await page.evaluate(() => {
          const [a, b] = ['m-notice > *', '[m-input="palette"]'].map((s) => document.querySelector(s)!.getBoundingClientRect());
          return a.bottom <= innerHeight && (a.left >= b.right || a.right <= b.left || a.top >= b.bottom || a.bottom <= b.top);
        }), 'the field in sight');
        await press('m-notice button:not([aria-label])');
        await page.evaluate(() => { const w = window as any; w.__rt.runtime.showToast('Download finished', { ms: 60_000, action: { label: 'Open', run: () => { w.__opened = true; } } }); });
        await press('m-toast:not([hidden]) button:not([aria-label])');
        assert.equal(await page.evaluate(() => (window as any).__opened), true);
        await notice('n2');
        await page.keyboard.press('Escape');
        assert.deepEqual(await page.evaluate(() => [(window as any).__rt.runtime.ui.palette.open, document.querySelector('m-notice > *')!.getBoundingClientRect().top]), [false, top], 'the bar closed: the notice in its own place');
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });

  for (const id of ['aero', 'luna']) {
    test(`${id}: each button of its Start menu does what it says and closes it, in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      const size = { width: 1280, height: 720 };
      try {
        const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
        const errors = await open(page, id, size);
        const seen: Record<string, unknown> = {};
        for (let i = 0; ; i++) {
          await mount(page, size);
          await bar(page);
          const at = await page.evaluate((i) => {
            T.rtSentClear();
            const el = document.querySelectorAll('.start-more button')[i], r = el?.getBoundingClientRect();
            return el ? { name: (window as any).__rt.runtime.view.actionOf(el).name as string, x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
          }, i);
          if (!at) break;
          await page.mouse.click(at.x, at.y);
          await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open);
          // (What it asked for, or what's drawn now.)
          seen[at.name] = await page.evaluate(() => { const { ui, vm } = (window as any).__rt.runtime; const [type, p] = T.rtSent().at(-1) ?? []; return vm.library.open ? 'library' : ui.editor ? 'editor' : ui.newSpace ? 'newSpace' : [type, p?.page ?? p?.settings ?? p?.spaceId].filter((x) => x != null).join(' '); });
        }
        assert.deepEqual(seen, id === 'aero'
          ? { 'space.edit': 'editor', 'library.open': 'library', 'activity.downloads': 'downloads', 'activity.media': 'media', 'archive.open': 'openLauncher', 'newSpace.open': 'newSpace', 'themes.open': 'openMarginPage themes', 'settings.open': 'openLauncher true', 'window.new': 'newWindow' }
          : { 'space.switch': 'setSpace studio', 'library.open': 'library', 'settings.open': 'openLauncher true', 'themes.open': 'openMarginPage themes', 'newSpace.open': 'newSpace', 'palette.close': '' });
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  }

  for (const id of ['aero', 'luna', 'one-ui']) {
    test(`${id}: its command bar in the window at every size, the sidebar away or not, on either side, in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        for (const size of [{ width: 700, height: 500 }, { width: 1280, height: 720 }]) for (const hidden of [true, false]) {
          const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
          const errors = await open(page, id, size, hidden);
          for (const side of ['left', 'right']) {
            await page.evaluate((side) => T.rtSettings({ sidebarSide: side }), side);
            for (const how of [{ newTab: true }, { address: true }]) {
              const said = `${id} ${size.width}×${size.height} ${hidden ? 'hidden' : 'docked'} ${side} ${JSON.stringify(how)}`;
              await bar(page, how);
              const seen = await page.evaluate(() => {
                const inside = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; };
                const hit = (el: Element) => { const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && (el.contains(at) || at.contains(el)); };
                const box = document.querySelector('.palette')!, field = document.querySelector('[m-input="palette"]')!, r = box.getBoundingClientRect();
                const places = [...document.querySelectorAll('.start-more button')].filter((p) => p.getBoundingClientRect().width > 0);
                return { box: [r.x, r.y, r.right, r.bottom].map(Math.round), inside: inside(box), field: inside(field) && hit(field), places: places.length, dead: places.filter((p) => !p.contains(document.elementFromPoint(p.getBoundingClientRect().x + p.getBoundingClientRect().width / 2, p.getBoundingClientRect().y + p.getBoundingClientRect().height / 2))).map((p) => p.textContent!.trim()) };
              });
              assert.ok(seen.inside && seen.field, `${said}: ${JSON.stringify(seen)}`);
              assert.deepEqual(seen.dead, [], said);
              if (id !== 'one-ui' && 'newTab' in how && size.height > 600) assert.ok(seen.places > 4, `${said}: the Start menu's places`);
              await page.evaluate(() => (window as any).__rt.runtime.closePalette());
            }
          }
          assert.deepEqual(errors, []);
          await page.close();
        }
      } finally { await browser.close(); }
    });
  }
}
