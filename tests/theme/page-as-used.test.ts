// The page area as it's used: the command bar, the site's panel, a split, a drag over the page and the card in the page's
// place, in the sizes a window really has: full screen, half a screen, and as small as it goes. Everything of them is
// inside the window and can be pressed, and stays while it's in use. Drawn as the sheets are (scripts/theme-surfaces.ts),
// in WebKit alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { OWN_TOOLBAR, PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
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
/** A split with a bar in each pane: a theme with a toolbar of its own has them with the sidebar hidden. */
const inPanes = async (s: Stage, id: string, o: Parameters<Stage['mount']>[0] & object) => {
  const own = OWN_TOOLBAR.includes(id);
  await s.mount({ ...o, toolbar: 'shown', settings: { ...o.settings, ...(own && { sidebarPinnedOpen: false }) } });
  if (own) await hide(s);
};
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

  // Pressed twice in the same place, Developer Mode is as it was: nothing comes between the row and the pointer.
  each('a second press on the same spot takes back the first in the site\'s panel', ['arcadia', 'linear', 'aero', 'luna', 'metro', 'one-ui', 'dos'], async (s, id) => {
    const { page } = s;
    const under = (at: [number, number]) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label') ?? null, at);
    for (const [where, settings, split] of [['the sidebar out', { sidebarPinnedOpen: false, pageToolbar: false }, 0], ['the toolbar shown', { themes: { [id]: { marginToolbar: 'shown' } } }, 0], ['the toolbar hidden', { themes: { [id]: { marginToolbar: 'hidden' } } }, 0], ['in a split', { pageToolbar: false }, 2]] as const) {
      await s.mount({ size: FULL, library: { full: true, ...(split ? { split } : {}) }, settings });
      if (where === 'the sidebar out') { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.still(); }
      await page.locator(':is(m-site-tools, m-page-toolbar:not([m-face])) [data-tool=controls]').first().click();
      const mode = page.locator('m-site-panel').getByRole('button', { name: 'Developer Mode', exact: true });
      await mode.waitFor();
      await s.still();
      const b = (await mode.boundingBox())!;
      const spot: [number, number] = [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)];
      for (const on of ['true', 'false']) {
        await page.mouse.click(...spot);
        assert.deepEqual(await saved(s), ['developerSites']);
        await s.still();
        assert.equal(await under(spot), 'Developer Mode', `${where}, pressed ${on === 'true' ? 'on' : 'off'}`);
        assert.equal(await mode.getAttribute('aria-pressed'), on, where);
      }
      await page.keyboard.press('Escape');
    }
  });

  each('the site\'s panel opens where it fits, says nothing twice, and stays open over what\'s changed in it', ['one-ui', 'dos', 'arcadia'], async (s) => {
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
    const apart = () => pip.evaluate((b) => {
      const state = b.querySelector('small')!, words = document.createRange();
      words.selectNodeContents(state.parentElement!);
      words.setEndBefore(state);
      const [w, d] = [words.getBoundingClientRect(), state.getBoundingClientRect()];
      return d.top >= w.bottom - 1 || d.left >= w.right + 4;
    });
    if (await pip.count()) {
      assert.equal(await pip.getAttribute('aria-pressed'), 'true');
      await pip.click();
      assert.deepEqual(await saved(s), ['autoPip']);
      assert.equal(await pip.getAttribute('aria-pressed'), 'false', 'still open, its new state shown');
      assert.ok(await apart(), 'its name and its state run together');
      assert.deepEqual(await at(), was, 'in its place');
    }
    await mode.click();
    assert.deepEqual(await saved(s), ['developerSites']);
    assert.equal(await mode.getAttribute('aria-pressed'), 'true', 'still open, though its button moved to the page\'s toolbar');
    assert.deepEqual(await at(), was, 'where it was');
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
    await s.page.locator(':is(m-site-tools, m-page-toolbar:not([m-face])) [data-tool=controls]').first().click();
    const panel = s.page.locator('m-site-panel');
    const manage = panel.getByRole('button', { name: /^(Manage Extensions|Extensions…)$/ });
    if (await manage.count()) await manage.click(); else await s.page.locator('m-page-toolbar [data-tool=extensions]').first().click();
    await panel.getByText('Reading ruler').waitFor();
    await s.page.addStyleTag({ content: 'm-site-panel *{transition:none!important}' });
    // (Its colour, its fill, a plate, a mask or a filter: each theme has its own way.)
    const looks = async (over?: string) => {
      if (over) await panel.getByRole('button', { name: over, exact: true }).hover(); else await s.page.mouse.move(2, 600);
      await s.still();
      const all = await panel.locator('button[data-tool=pin]').evaluateAll((all) => all.map((b) => {
        const of = (e: Element, pseudo?: string) => { const c = getComputedStyle(e, pseudo); return [c.color, c.backgroundColor, c.backgroundImage, c.boxShadow, c.borderColor, c.clipPath, c.maskImage, c.filter, c.opacity, c.fill].join(' '); };
        const [box, mark] = [b, b.querySelector('svg')!].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
        return { name: b.getAttribute('aria-label')!, look: [of(b), of(b, '::before'), ...[...b.querySelectorAll('svg, svg *')].map((e) => of(e))].join(' | '), off: mark[2] ? [mark[0] - box[0], mark[1] - box[1]] : [0, 0] };
      }));
      for (const l of all) assert.ok(l.off.every((d) => Math.abs(d) <= 1), `${id}: ${l.name}: its pin isn't in the middle: ${l.off.join(', ')}`);
      return (name: string) => all.find((l) => l.name === name)!.look;
    };
    const rest = await looks();
    assert.notEqual(rest('Unpin Notes'), rest('Pin Tide'), id);
    assert.equal(rest('Pin Reading ruler'), rest('Pin Tide'), `${id}: only for that`);
    // (Pressed, the pointer is still on it: what it is now is seen there too.)
    const plain = (await looks('Pin Tide'))('Pin Tide'), full = (await looks('Unpin Notes'))('Unpin Notes');
    assert.notEqual(full, plain, `${id}: under the pointer`);
    assert.notEqual(rest('Unpin Notes'), plain, `${id}: not pinned, the pointer on it, as one that is`);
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
    // One of them opened by its arrow has nearly all the room, the others a strip with an arrow of their own.
    await s.host({ paneMinimums: Object.fromEntries((await s.page.locator('m-pane').evaluateAll((all) => all.map((p) => p.getAttribute('m-pane-id')!))).map((id) => [id, [500, 300]])), paneTiles: true });
    const arrows = s.page.locator('m-pane-open');
    await eventually(async () => assert.equal(await arrows.count(), 3, 'an arrow on each'));
    for (const i of [1, 2]) {
      await s.page.locator('m-pane').nth(i).locator('m-pane-open').click();
      await eventually(async () => {
        const m = await measured();
        const [a, b] = m.page, wide = m.panes.map(([l, r]) => r - l);
        assert.ok(wide[i] >= (b - a) - 2 * 64 - 40, `the one opened: ${JSON.stringify(m)}`);
        assert.ok(wide.every((w) => w >= 60) && m.panes.at(-1)![1] <= b + 1, `the others in reach: ${JSON.stringify(m)}`);
      });
    }
    await s.page.locator('m-pane-open[m-opened]').click();
    await s.page.setViewportSize({ width: FULL[0], height: FULL[1] });
    await eventually(async () => assert.deepEqual(await measured(), wide, 'and as it was again with room for it'));
  });

  each('a pane as narrow as a small window makes it keeps its options and its close, and an address only with room for a word', ['arcadia', 'liquid-glass', 'raycast', 'metro', 'one-ui', 'dos'], async (s, id) => {
    for (const [size, split, sidebarWidth] of [[SMALL, 3, 260], [LEAST, 3, 260], [SMALL, 2, 495], [LEAST, 2, 495], [[900, 600], 3, 260], [[980, 600], 3, 260]] as const) {
      await inPanes(s, id, { size: [...size], library: { full: true, split, axis: 'horizontal' }, settings: { sidebarWidth } });
      const bars = await s.page.locator('m-page-toolbar').evaluateAll((all) => all.map((bar) => {
        const { left, right, width } = bar.getBoundingClientRect();
        const seen = [...bar.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetWidth).map((b) => {
          const r = b.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
          return { tool: b.dataset.tool ?? 'address', inside: r.left >= left - 1 && r.right <= right + 1, hit: x > left && x < right && b.contains(document.elementFromPoint(x, y)), width: r.width };
        });
        return { width, seen };
      }).filter((b) => b.width));
      const said = `${id} ${size.join(' × ')}, ${split} panes: ${JSON.stringify(bars)}`;
      assert.equal(bars.length, split, said);
      for (const bar of bars) {
        for (const b of bar.seen) assert.ok(b.inside && b.hit, `${b.tool} cut away, ${said}`);
        for (const tool of ['panes', 'close']) assert.ok(bar.seen.some((b) => b.tool === tool), `no ${tool}, ${said}`);
        const address = bar.seen.find((b) => b.tool === 'address');
        assert.ok(!address || address.width >= 60, `an address of a letter, ${said}`);
      }
    }
  });

  each('a split\'s names in the window\'s frame: each over its own pane, however small the window, and none of a letter', ['dos', 'beos'], async (s, id) => {
    for (const pageToolbar of [true, false]) for (const [size, ratios] of [[LEAST, [0.7, 0.15, 0.15]], [SMALL, [0.15, 0.7, 0.15]], [[900, 600], [0.15, 0.15, 0.7]], [[1400, 800], [0.6, 0.2, 0.2]]] as const) {
      await s.mount({ size: [...size], library: { full: true, split: 3, axis: 'horizontal', ratios: [...ratios] }, settings: { pageToolbar } });
      const at = (q: string) => s.page.locator(q).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
      const panes = await at('m-pane'), names = await at(id === 'dos' ? '.pane-heads .head-title' : '.b-pane-top .b-tab');
      const said = `${id} ${size.join(' × ')}, ${pageToolbar ? 'with' : 'without'} toolbars: panes ${JSON.stringify(panes)}, names ${JSON.stringify(names)}`;
      assert.deepEqual([panes.length, names.length], [3, 3], said);
      // (BeOS's tab stands on its window's frame, 5 round the pane.)
      names.forEach(([left, right], i) => {
        assert.ok(right - left < 1 || right - left >= 60, `a name of a letter, ${said}`);
        assert.ok(right - left < 1 || left >= panes[i][0] - 6 && right <= panes[i][1] + 6, `over another pane, ${said}`);
      });
    }
  });

  each('a pane\'s narrow toolbar: the address after Forward, the site controls in the pane\'s menu', ['dos', 'one-ui', 'arcadia'], async (s, id) => {
    const wide = id === 'one-ui' ? 880 : 1000;
    await inPanes(s, id, { size: [wide, 700], library: { full: true, split: 3, axis: 'horizontal' } });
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
      assert.ok(at.left >= 0 && at.right <= wide && at.bottom <= 700, JSON.stringify(at));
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

  each('the loader after a card is where it was before it', ['arcadia', 'aero', 'metro', 'one-ui'], async (s) => {
    const words = () => s.page.evaluate(async () => {
      T.rtPageState('loading', 'Google Chrome', 'com.google.Chrome');
      await T.rtFrames(2);
      const [w, p] = ['.opening-label', 'm-page-loader'].map((q) => document.querySelector(q)!.getBoundingClientRect());
      return Math.round((w.top + w.bottom - p.top - p.bottom) / 2);
    });
    await s.mount({ size: LEAST, library: { full: true } });
    const before = await words();
    await s.page.evaluate(async () => { T.rtPageState('outside', 'Google Chrome', 'com.google.Chrome', null, true); await T.rtFrames(2); });
    assert.ok(await s.page.locator('m-page-restore').count(), 'the card there');
    assert.equal(await words(), before, 'the card pushed it up');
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
