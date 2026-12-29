// The page area as it's used: the command bar, the site's panel, a split, a drag over the page and the card in the page's
// place, in the sizes a window really has: full screen, half a screen, and as small as it goes. Everything of them is
// inside the window and can be pressed, and stays while it's in use. Drawn as the sheets are (scripts/theme-surfaces.ts),
// in WebKit alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { eventually } from '../support/wait.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const EXTENSIONS = [['Notes', 'ext.notes'], ['Tide', 'ext.tide'], ['Reading ruler', 'ext.ruler']].map(([name, id]) => ({ name, id }));
const pinned = (...names: string[]) => EXTENSIONS.filter((e) => names.includes(e.name)).map((e) => JSON.stringify({ profile: 's-default', ...e }));
const themes = (ids: readonly string[]) => themesInScope(ids.map((id) => [id, themeDir(id)] as const)).map(([id]) => id as string);
const FULL: [number, number] = [1710, 1107], SMALL: [number, number] = [700, 500], LEAST: [number, number] = [640, 420];

async function on(browser: Browser, id: string, what: (s: Stage) => Promise<unknown>, mode: 'light' | 'dark' = 'dark') {
  const s = await Stage.open(browser, id, mode);
  try { await what(s); } finally { await s.close(); }
}
/** An element's box in the window, null when there's none seen. */
const box = (s: Stage, what: string) => s.page.evaluate((q) => {
  const r = [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()).find((b) => b.width && b.height);
  return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
}, what);
const hide = async (s: Stage) => { await s.host({ sidebarDocked: false }); await s.dress(); };
/** What was pressed is saved, and comes back as the app's own state (as the app answers). */
const saved = (s: Stage) => s.page.evaluate(() => {
  const patch = T.rtSent().filter(([k]) => k === 'updateSettings').at(-1)![1].patch;
  T.rtSettings(patch);
  return Object.keys(patch);
});

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  const each = (name: string, ids: readonly string[], what: (s: Stage, id: string) => Promise<unknown>) => test(name, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try { for (const id of themes(ids)) await t.test(id, () => on(browser, id, (s) => what(s, id))); } finally { await browser.close(); }
  });

  each('the command bar is inside the window, all of it pressable, with the sidebar hidden and in a small window', ['aero', 'luna', 'one-ui', 'dos', 'arcadia'], async (s) => {
    for (const [where, size] of [['hidden', FULL], ['docked', FULL], ['docked', SMALL], ['docked', LEAST]] as const) for (const opens of ['tab.new', 'palette.open']) {
      await s.mount({ size, library: { full: true }, settings: { sidebarPinnedOpen: where === 'docked' } });
      if (where === 'hidden') await hide(s);
      await s.run(opens);
      await s.still();
      const said = `${where} ${size.join(' × ')} ${opens}`;
      const bar = (await box(s, '.palette'))!;
      assert.ok(bar.left >= 0 && bar.top >= 0 && bar.right <= size[0] && bar.bottom <= size[1], `${said}: ${JSON.stringify(bar)}`);
      if (where === 'hidden') assert.ok(Math.abs(bar.left + bar.right - size[0]) <= 2, `${said}: in the window's middle: ${JSON.stringify(bar)}`);
      const off = await s.page.evaluate(() => [...document.querySelectorAll('.start-more button')].filter((e) => { const r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map((e) => e.textContent!.trim()));
      assert.deepEqual(off, [], `${said}: the Start menu's places under something else`);
      // (A word cut in the middle of a letter has no dots to say so.)
      const cut = await s.page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.palette .result .badge')].filter((e) => e.offsetWidth && e.getBoundingClientRect().right > e.parentElement!.getBoundingClientRect().right + 1).map((e) => e.textContent!.trim()));
      assert.deepEqual(cut, [], `${said}: past its column`);
    }
  });

  each('the site\'s panel opens where it fits, says nothing twice, and stays open over what\'s changed in it', ['one-ui', 'arcadia'], async (s) => {
    const { page } = s;
    const panel = page.locator('m-site-panel');
    await s.mount({ library: { full: true }, settings: { pageToolbar: false }, answers: { pageTool: EXTENSIONS } });
    const opener = 'm-site-tools [data-tool=controls]';
    await page.locator(opener).click();
    await panel.waitFor();
    // ---- where it fits ----
    const fits = await panel.evaluate((e) => [e.scrollHeight, e.clientHeight]);
    assert.ok(fits[0] <= fits[1] + 1, `all of it seen, ${fits.join(' in ')}: there's room over or under its button`);
    // ---- a hint only where there are no words ----
    const twice = await panel.locator('button').evaluateAll((all) => all.filter((b) => b.querySelector('span')?.textContent?.trim() && b.hasAttribute('data-help')).map((b) => b.getAttribute('data-help')));
    assert.deepEqual(twice, [], 'a hint that says a row\'s own words again');
    // ---- Developer Mode, Picture in Picture ----
    const at = async () => { const b = (await panel.boundingBox())!; return [Math.round(b.x), Math.round(b.y)]; };
    const was = await at();
    const mode = panel.getByRole('button', { name: 'Developer Mode', exact: true });
    const pip = panel.getByRole('button', { name: 'Auto Picture in Picture', exact: true });
    if (await pip.count()) {
      assert.equal(await pip.getAttribute('aria-pressed'), 'true');
      await pip.click();
      assert.deepEqual(await saved(s), ['autoPip']);
      assert.equal(await pip.getAttribute('aria-pressed'), 'false', 'still open, its new state shown');
      assert.deepEqual(await at(), was, 'in its place');
    }
    await mode.click();
    assert.deepEqual(await saved(s), ['developerSites']);
    assert.equal(await mode.getAttribute('aria-pressed'), 'true', 'still open, though its button moved to the page\'s toolbar');
    assert.equal((await at())[0], was[0], 'where it was');
    await mode.click();
    await saved(s);
    assert.equal(await mode.getAttribute('aria-pressed'), 'false');
    // ---- pins ----
    await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click();
    await panel.getByText('Reading ruler').waitFor();
    const rows = () => panel.locator('button[data-tool=pin]').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    assert.deepEqual(await rows(), ['Pin Notes', 'Pin Tide', 'Pin Reading ruler']);
    const asks = () => page.evaluate(() => T.rtSent().filter(([k, p]) => k === 'pageTool' && p.action === 'extensions').length);
    const asked = await asks();
    await panel.getByRole('button', { name: 'Pin Tide', exact: true }).click();
    await saved(s);
    assert.deepEqual(await rows(), ['Pin Notes', 'Unpin Tide', 'Pin Reading ruler'], 'still open, pinned, each row where it was under the pointer');
    await panel.getByRole('button', { name: 'Pin Reading ruler', exact: true }).click();
    await saved(s);
    assert.deepEqual(await rows(), ['Pin Notes', 'Unpin Tide', 'Unpin Reading ruler']);
    assert.equal(await asks(), asked, 'the browser isn\'t asked again for each');
    await page.keyboard.press('Escape');
    assert.equal(await panel.count(), 0);
    // ---- another page: gone ----
    await page.locator(opener).click();
    await panel.waitFor();
    await page.evaluate(() => {
      const rt = (window as any).__rt, id = rt.runtime.vm.tab.id, now = rt.mock.state;
      rt.mock.state = { ...now, tabs: { ...now.tabs, [id]: { ...now.tabs[id], url: 'https://elsewhere.example/' } } };
      rt.host.setState(rt.mock.state);
    });
    await eventually(async () => assert.equal(await panel.count(), 0));
  });

  each('an extension that\'s pinned has a pin unlike the others\', in every theme', PACKAGE_THEMES, async (s, id) => {
    await s.mount({ library: { full: true }, settings: { pageToolbar: true, toolbarPins: pinned('Notes') }, answers: { pageTool: EXTENSIONS } });
    await s.page.locator('m-page-toolbar:not([m-face]) [data-tool=controls]').first().click();
    const panel = s.page.locator('m-site-panel');
    const manage = panel.getByRole('button', { name: /^(Manage Extensions|Extensions…)$/ });
    if (await manage.count()) await manage.click(); else await s.page.locator('m-page-toolbar [data-tool=extensions]').first().click();
    await panel.getByText('Reading ruler').waitFor();
    await s.page.mouse.move(2, 600);
    // (Its colour, its fill, a plate, a mask or a filter: each theme has its own way.)
    const looks = await panel.locator('button[data-tool=pin]').evaluateAll((all) => all.map((b) => {
      const of = (e: Element, pseudo?: string) => { const c = getComputedStyle(e, pseudo); return [c.color, c.backgroundColor, c.backgroundImage, c.boxShadow, c.clipPath, c.maskImage, c.filter, c.opacity, c.fill].join(' '); };
      return { name: b.getAttribute('aria-label'), look: [of(b), of(b, '::before'), ...[...b.querySelectorAll('svg, svg *')].map((e) => of(e))].join(' | ') };
    }));
    const of = (name: string) => looks.find((l) => l.name === name)!.look;
    assert.notEqual(of('Unpin Notes'), of('Pin Tide'), id);
    assert.equal(of('Pin Reading ruler'), of('Pin Tide'), `${id}: only for that`);
  });

  each('in a small window a split\'s panes end at the page\'s edge and a wide sidebar leaves the page its room', ['arcadia', 'dos'], async (s) => {
    await s.mount({ size: FULL, library: { full: true, split: 3, axis: 'horizontal' }, settings: { sidebarWidth: 495 } });
    const measured = () => s.page.evaluate(() => {
      const page = document.querySelector('m-page')!.getBoundingClientRect();
      const panes = [...document.querySelectorAll('m-page m-pane')].map((p) => p.getBoundingClientRect());
      return { page: [page.left, page.right].map(Math.round), panes: panes.map((r) => [Math.round(r.left), Math.round(r.right)]) };
    });
    const wide = await measured();
    assert.ok(wide.page[0] >= 480, `as wide as it was dragged: ${JSON.stringify(wide)}`);
    for (const size of [SMALL, LEAST]) {
      await s.page.setViewportSize({ width: size[0], height: size[1] });
      await eventually(async () => {
        const m = await measured();
        assert.ok(m.page[1] <= size[0] && m.page[0] <= size[0] * 0.45 + 24, `${size[0]}: the page has its half: ${JSON.stringify(m)}`);
        assert.equal(m.panes.length, 3);
        assert.ok(m.panes.every(([l, r]) => l >= m.page[0] - 1 && r <= m.page[1] + 1 && r - l > 40), `${size[0]}: ${JSON.stringify(m)}`);
      });
    }
    await s.page.setViewportSize({ width: FULL[0], height: FULL[1] });
    await eventually(async () => assert.deepEqual(await measured(), wide, 'and as it was again with room for it'));
  });

  each('a pane\'s narrow toolbar: the address after Forward, the site controls in the pane\'s menu', ['dos', 'one-ui', 'arcadia'], async (s) => {
    await s.mount({ size: [1000, 700], library: { full: true, split: 3, axis: 'horizontal' }, settings: { pageToolbar: true } });
    const bars = await s.page.locator('m-page-toolbar').evaluateAll((all) => all.map((bar) => {
      const b = (q: string) => { const r = bar.querySelector(q)?.getBoundingClientRect(); return r?.width ? r : null; };
      return { width: bar.getBoundingClientRect().width, forward: b('[data-tool=forward]')?.right ?? 0, address: b('.m-tool-url')?.left ?? null, controls: !!b('[data-tool=controls]') };
    }));
    const narrow = bars.filter((b) => b.width > 0 && b.width <= 308);
    assert.ok(narrow.length >= 2, `narrow ones to look at: ${JSON.stringify(bars)}`);
    for (const b of narrow) if (b.address != null) assert.ok(b.address >= b.forward - 1, `the address over Forward: ${JSON.stringify(b)}`);
    assert.ok(narrow.every((b) => !b.controls), 'no room for the site controls\' button');
    // The focused pane's, then another's (its pane gets the keys first).
    for (const other of [false, true]) {
      const tool = s.page.locator(`m-page-toolbar${other ? '[m-face]' : ':not([m-face])'} [data-tool=panes]`).first();
      await tool.click();
      await s.page.locator('m-menu').getByText('Site Controls', { exact: true }).click();
      // (Another pane's: the app gives it the keys first.)
      if (other) {
        const asked = () => s.page.evaluate(() => T.rtSent().filter(([k]) => k === 'activateTab').map(([, p]) => p.tabId));
        await eventually(async () => assert.equal((await asked()).length, 1));
        await s.page.evaluate((id) => T.rtApply('activate', Number(id)), (await asked())[0]);
      }
      await s.page.locator('m-site-panel').waitFor();
      const at = (await box(s, 'm-site-panel'))!;
      assert.ok(at.left >= 0 && at.right <= 1000 && at.bottom <= 700, JSON.stringify(at));
      await s.page.keyboard.press('Escape');
      await eventually(async () => assert.equal(await s.page.locator('m-site-panel').count(), 0));
    }
  });

  each('the sidebar\'s list stays where it is while a row is dragged over the page', ['arcadia'], async (s) => {
    const { page } = s;
    await s.mount({ size: [1100, 600], library: { full: true } });
    const [x, y] = await s.at('tab');
    const top = () => page.evaluate(() => [...document.querySelectorAll('.arcadia *')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => Math.round(e.scrollTop)));
    assert.ok((await top()).length, 'a list longer than its place');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y - 60, { steps: 4 });
    await page.mouse.move(700, 300, { steps: 4 });
    const before = await top();
    for (let i = 0; i < 12; i++) { await page.mouse.move(700 + i * 4, 590 + (i % 2), { steps: 2 }); await s.still(4); }
    assert.ok(await page.locator('.m-dragging').count(), 'the drag still under way');
    const during = await top();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(during, before);
  });

  each('the card in the page\'s place: its words whole, what to do under them, all inside the page in any window, in every theme', PACKAGE_THEMES, async (s) => {
    const LONG = 'Weekly planning notes and everything about the autumn trip to the mountains, with the map';
    for (const size of [FULL, SMALL, LEAST]) {
      await s.mount({ size, library: { full: true } });
      for (const [state, name, app, why] of [['failed', LONG, 'com.apple.Notes', 'window'], ['failed', 'Notes', 'com.apple.Notes', 'window'], ['outside', 'Google Chrome', 'com.google.Chrome', null], ['minimized', 'TextEdit', 'com.apple.TextEdit', null]] as const) {
        const card = await s.page.evaluate(async (a) => {
          T.rtPageState(a[0], a[1], a[2], null, true, a[3]);
          await T.rtFrames(2);
          const b = (q: string) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r?.height ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; };
          const words = document.querySelector<HTMLElement>('.opening-label')!;
          return { page: b('m-page-loader')!, words: b('.opening-label')!, cut: words.scrollWidth > words.clientWidth + 1 && getComputedStyle(words).display !== 'inline', detail: b('[m-restore-detail]'), button: b('[m-restore-action]') };
        }, [state, name, app, why] as const);
        const said = `${size.join(' × ')}, ${state} ${name.slice(0, 12)}: ${JSON.stringify(card)}`;
        assert.equal(card.cut, false, 'its words cut short, ' + said);
        const stack = [card.words, card.detail, card.button].filter((b) => b != null);
        stack.reduce((over, under) => { assert.ok(under.top >= over.bottom + 2, 'one over the other, ' + said); return under; });
        assert.ok(stack.at(-1)!.bottom <= card.page.bottom - 4, 'past the page\'s end, ' + said);
        for (const b of stack) assert.ok(b.left >= card.page.left - 1 && b.right <= card.page.right + 1, 'past its sides, ' + said);
      }
    }
  });
}
