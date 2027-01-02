// A button that opens something (behaviors/menus.ts, palette.ts), in every theme: while it's open the button is marked and
// says so (`m-menu-row`, `aria-expanded`), and looks other than at rest with the pointer elsewhere; pressed again it closes
// what it opened and is as it was. A menu near the window's bottom stands over its button, never on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

type Case = { name: string, action: string, arg?: string, ui?: Record<string, unknown>, first?: (s: Stage) => Promise<unknown>, open: (page: Page) => Promise<boolean>, look?: false };
const menu = (page: Page) => page.evaluate(() => !!(window as any).__rt.runtime.ui.menu);
const CASES: Case[] = [
  { name: 'the space’s menu', action: 'menu.open', arg: 'space', open: menu },
  { name: 'the + menu', action: 'menu.open', arg: 'add', open: menu },
  { name: 'the front tab’s menu', action: 'menu.open', arg: 'tab', open: menu },
  { name: 'the space editor’s profiles', action: 'menu.open', arg: 'profile', first: (s) => s.run('space.edit', 'home'), open: menu },
  { name: 'Create a Space’s profiles', action: 'menu.open', arg: 'profile', first: (s) => s.run('newSpace.open'), open: menu },
  { name: 'Ask', action: 'ask.toggle', open: (page) => page.evaluate(() => !!(window as any).__rt.runtime.vm.ask?.open) },
  { name: 'the Library’s filter', action: 'library.filter', arg: 'toggle', ui: { library: { open: true, section: 'archive' } }, open: (page) => page.evaluate(() => !!(window as any).__rt.runtime.ui.library?.filtering) },
  // (Its panel over the page says it's open: no look of its own asked of the address or New Tab.)
  { name: 'the command bar from the address', action: 'palette.open', open: (page) => page.evaluate(() => !!(window as any).__rt.runtime.ui.palette.open), look: false },
];

/** The button as drawn: its middle, whether that's in reach, its marks, and its look with everything in it. */
const button = (page: Page, action: string, arg?: string) => page.evaluate(([action, arg]) => {
  const { view } = (window as any).__rt.runtime;
  const el = view.actionElements(action).find((e: HTMLElement) => (arg == null || view.actionOf(e)?.arg === arg) && e.getBoundingClientRect().width > 4 && getComputedStyle(e).visibility !== 'hidden') as HTMLElement | undefined;
  if (!el) return null;
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
  const look = [el, el.parentElement!, ...el.querySelectorAll('*')].flatMap((e) => [undefined, '::before', '::after'].map((part) => {
    const s = getComputedStyle(e, part);
    return part && s.content === 'none' ? '' : [s.backgroundColor, s.backgroundImage, s.color, s.boxShadow, s.filter, s.opacity, s.outline, s.borderColor, s.transform, s.rotate, s.textDecoration].join();
  })).join();
  return { x, y, mine: !!hit && (el.contains(hit) || view.actionAt(hit)?.el === el), marked: el.hasAttribute('m-menu-row'), expanded: el.getAttribute('aria-expanded'), look };
}, [action, arg ?? null] as const);
const still = (page: Page) => page.evaluate(() => T.rtFrames(2));

for (const [name, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test(`a button that opens something looks open, and closes it pressed again, in every theme, in ${name}`, { skip: absent(engine), concurrency: 6 }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const themes = themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const)).map(([id]) => id);
      const one = async (id: string) => {
        const stage = await Stage.open(browser, id, 'light'), { page } = stage;
        try {
          for (const c of CASES) {
            const what = `${id}, ${c.name}`;
            const away = async () => { await page.mouse.move(700, 798); await still(page); };
            await stage.mount({ library: { full: true }, features: { ask: true }, ...(c.ui && { ui: c.ui }) });
            await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important}' });
            await c.first?.(stage);
            await away();
            // (Some themes show a button only with the pointer on the space's name.)
            const over = async () => {
              const at = await page.evaluate(() => { const r = (window as any).__rt.runtime.view.marked('m-rename', 'space').find((e: Element) => e.getClientRects().length)?.getBoundingClientRect(); return r ? [r.left + Math.min(30, r.width / 2), r.top + r.height / 2] : null; });
              if (at) await page.mouse.move(at[0], at[1]);
              await still(page);
            };
            const shy = !(await button(page, c.action, c.arg));
            if (shy) await over();
            const rest = await button(page, c.action, c.arg);
            if (!rest?.mine) continue; // (a theme without it)
            await page.mouse.click(rest.x, rest.y);
            await still(page);
            assert.ok(await c.open(page), `${what}: opened`);
            await away();
            const open = await button(page, c.action, c.arg);
            if (c.look !== false) {
              assert.ok(open, `${what}: its button stays in sight`);
              assert.ok(open.marked, `${what}: its button is marked`);
              if (c.action === 'menu.open') assert.equal(open.expanded, 'true', `${what}: its button says it’s open`);
              if (!shy) assert.notEqual(open.look, rest.look, `${what}: its button looks open`);
            }
            if (!open?.mine) { assert.equal(c.look, false, `${what}: what it opened covers its button`); continue; }
            await page.mouse.click(open.x, open.y);
            await still(page);
            assert.ok(!await c.open(page), `${what}: closed, pressed again`);
            if (shy) continue;
            await away();
            const after = await button(page, c.action, c.arg);
            assert.deepEqual([after?.marked, after?.expanded, after?.look], [false, rest.expanded, rest.look], `${what}: as it was`);
          }
          assert.deepEqual(stage.errors, [], id);
        } finally { await stage.close(); }
      };
      // (Several at a time: each mostly waits for its frames.)
      await Promise.all(themes.map((id) => t.test(id, () => one(id))));
    } finally { await browser.close(); }
  });

  test(`the choices under the Library's filter aren't marked with it, and another button's menu opens in one press, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    const stage = await Stage.open(browser, 'arcadia', 'light'), { page } = stage;
    try {
      await stage.mount({ library: { full: true }, ui: { library: { open: true, section: 'archive', filtering: true } } });
      await still(page);
      assert.deepEqual(await page.evaluate(() => { const { view } = (window as any).__rt.runtime; return view.actionElements('library.filter').filter((e: Element) => e.hasAttribute('m-menu-row')).map((e: Element) => view.actionOf(e).arg); }), ['toggle']);

      await stage.mount({ library: { full: true } });
      // (The space's name, at the top: its menu doesn't reach down to "+".)
      const at = await page.evaluate(() => { const r = (window as any).__rt.runtime.view.marked('m-rename', 'space').find((e: Element) => e.getClientRects().length).getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; });
      await page.mouse.click(at[0], at[1], { button: 'right' });
      assert.equal(await page.evaluate(() => (window as any).__rt.runtime.ui.menu?.kind), 'space');
      await stage.click('menu.open', 'add');
      assert.equal(await page.evaluate(() => (window as any).__rt.runtime.ui.menu?.kind), 'add', 'over a row’s menu');
      await page.keyboard.press('Escape');
      await still(page);
      assert.equal(await page.evaluate(() => document.querySelectorAll('[m-menu-row]').length), 0, 'no mark is left');
      assert.deepEqual(stage.errors, []);
    } finally { await stage.close(); await browser.close(); }
  });

  test(`each thing that opens closes from its own button only, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    const press = async (stage: Stage, at: [number, number]) => { await stage.page.mouse.click(...at); await still(stage.page); };
    const bar = (page: Page) => page.evaluate(() => { const p = (window as any).__rt.runtime.ui.palette; return p.open ? p.by : null; });
    const library = (page: Page) => page.evaluate(() => !!(window as any).__rt.runtime.ui.library?.open);
    const kind = (page: Page) => page.evaluate(() => (window as any).__rt.runtime.ui.menu?.kind ?? null);
    const open = async (id: string, run: (s: Stage, page: Page) => Promise<unknown>) => {
      const stage = await Stage.open(browser, id, 'light');
      try { await run(stage, stage.page); assert.deepEqual(stage.errors, [], id); } finally { await stage.close(); }
    };
    try {
      await Promise.all([
        // The address of an app: no tab to edit in place, and still its own button's to close.
        open('arcadia', async (s, page) => {
          await s.mount({ library: { full: true, appInFront: true } });
          const at = await s.at('palette.open');
          await press(s, at);
          assert.equal(await bar(page), 'address');
          await press(s, at);
          assert.equal(await bar(page), null, 'the address pressed again');
          // The options of a pane, its bar drawn anew with its page's title.
          await s.mount({ library: { full: true, split: 2 }, settings: { pageToolbar: true }, size: [1500, 800] } as any);
          const options = () => page.evaluate(() => { const r = [...document.querySelectorAll('m-page-toolbar[m-face] [data-tool=panes]')].at(-1)!.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as [number, number]; });
          await still(page);
          await press(s, await options());
          assert.equal(await kind(page), 'pane');
          await page.evaluate(() => { const rt = (window as any).__rt, { tabs } = rt.mock.state; rt.mock.state = { ...rt.mock.state, tabs: { ...tabs, 101: { ...tabs[101], title: 'Other words' } } }; rt.host.setState(rt.mock.state); });
          await still(page);
          await press(s, await options());
          assert.equal(await kind(page), null, 'a pane’s options pressed again');
        }),
        // The address open, Search pressed: a search, in one press.
        open('linear', async (s, page) => {
          await s.mount({ library: { full: true } });
          await press(s, await s.at('palette.open'));
          assert.equal(await bar(page), 'address');
          const search = await page.evaluate(() => { const r = (window as any).__rt.runtime.view.actionElements('palette.open').find((e: Element) => !e.matches('.address')).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as [number, number]; });
          await press(s, search);
          assert.equal(await bar(page), 'palette.open');
          // A space's card in the Library, its button at the card's head: no room above it.
          await s.mount({ library: { full: true }, ui: { library: { open: true, section: 'spaces' } } });
          const card = await s.at('space.menu', 'home');
          await press(s, card);
          assert.equal(await kind(page), 'space');
          await press(s, card);
          assert.deepEqual([await kind(page), await library(page), await page.evaluate(() => !!(window as any).__rt.runtime.ui.editor)], [null, true, false], 'the card’s button pressed again');
        }),
        // The Library pressed as it slides out: back. From a Start menu: there, open or not.
        open('luna', async (s, page) => {
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await s.mount({ library: { full: true, archive: true } });
          const at = await s.at('library.open');
          // (Open and at rest: a slide begins a moment after what asks for it, so "nothing slides" alone is true before it too.)
          const opened = () => page.waitForFunction(() => !!(window as any).__rt.runtime.ui.library?.open && !document.querySelector('[m-library-swipe]'), undefined, { polling: 'raf' });
          await s.run('library.open');
          await opened();
          await s.run('library.close');
          await page.waitForFunction(([x, y]) => (window as any).__rt.runtime.view.actionAt(document.elementFromPoint(x, y))?.name === 'library.open', at, { polling: 'raf' });
          await page.mouse.click(...at);
          await opened().catch(() => assert.fail('asked back as it goes'));
          await page.evaluate(() => (window as any).__rt.runtime.openPalette({ newTab: true }));
          await still(page);
          const entry = await page.evaluate(() => { const { view } = (window as any).__rt.runtime, e = view.actionElements('library.open').find((e: Element) => { const r = e.getBoundingClientRect(); return e.matches('.start-place') && r.width > 4 && r.height > 4; }); const r = e?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] as [number, number] : null; });
          assert.ok(entry, 'the Start menu’s Library');
          await press(s, entry);
          assert.deepEqual([await library(page), await bar(page)], [true, null], 'from the Start menu');
        }),
      ]);
    } finally { await browser.close(); }
  });
}
