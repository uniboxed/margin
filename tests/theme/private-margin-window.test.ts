// A private window of Margin's own (⇧⌘N; app/shared/ui/private-window.ts, ui/themes/README.md "A private window") in every
// theme, its sidebar docked and out over the page: the word "Private" there and readable, its pages as tab rows that do what
// a tab's does, nothing left of what such a window doesn't do, the New Tab page's line once and clear of everything, the line
// about private windows and its two buttons; dark, and the same whatever the Mac is; and nothing asked of the app that it
// wouldn't take. Drawn as the sheets are (scripts/theme-surfaces.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { decodePng, type Pixels } from './page-card.ts';
import { ACTIONS } from '../../app/shared/ui/actions.ts';
import { KEEPS_NOTHING, privateMay } from '../../app/shared/ui/private-window.ts';
import { look, type Seen } from '../../app/shared/ui/theme-code/measure.ts';
import { OWN_TOOLBAR, PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { audit } from '../../scripts/theme-audit.ts';
import { elapse } from '../support/wait.ts';
import { SURFACES, Stage } from '../../scripts/theme-surfaces.ts';

const surface = (id: string) => SURFACES.find((s) => s.id === id)!;
const PAGES = ['The quiet return of the film camera', 'Slow roads through the Alentejo, a week with a borrowed car', 'Late-night focus set, two hours'];
// What no private window does, by the action a theme's button for it has. (`menu.open`: a row's alone.)
const NOT_HERE = Object.keys(ACTIONS).filter((name) => !privateMay(name, name === 'menu.open' ? 'tab' : undefined));
// The buttons that need a page in front, or something open there; and which are on by what's in front.
const OF_PAGE = [['reload', 'nav.reload', 'nav.reloadOrStop'], ['back', 'nav.back'], ['forward', 'nav.forward'], ['menu', 'menu.open'], ['copy', 'tab.copyUrl'], ['close', 'tab.close']];
const ON: Record<string, string[]> = {
  'private-window': ['reload', 'back', 'menu', 'copy', 'close'],
  'private-window-newtab': [],
  // (Not there yet: nothing to steer.)
  'private-window-opening': ['menu', 'copy', 'close'],
  'private-window-whole': ['close'],
};

/** What's drawn there: its rows, and what must not be. */
const read = (page: Page) => page.evaluate(([notHere, ofPage]) => {
  const { runtime } = (window as any).__rt, { view } = runtime;
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  return {
    rows: [...document.querySelectorAll('.margin-sidebar .tab[data-tab-id]')].map((e) => ({
      id: Number(e.getAttribute('data-tab-id')), title: e.querySelector('.title')?.textContent?.trim() ?? '', shown: shown(e), active: e.matches('.active'), box: box(e),
      icon: [...e.querySelectorAll('img,.avatar,.letter')].some(shown),
    })),
    left: notHere.filter((name) => view.actionElements(name).length),
    whole: document.querySelectorAll('.private-row').length,
    note: [...document.querySelectorAll('m-private-note')].map((e) => ({ words: e.textContent!.replace(/\s+/g, ' ').trim(), shown: shown(e.firstElementChild!), box: box(e.firstElementChild!) })),
    root: ['m-private-window', 'm-appearance'].map((a) => view.rootElement().getAttribute(a)),
    // The window's own buttons for the page in front, a row's not: whether each one drawn is on ('half': off, and not said so).
    buttons: Object.fromEntries(ofPage.map(([what, ...names]) => [what, [...new Set(names.flatMap((name) => view.actionElements(name) as HTMLButtonElement[])
      .filter((e) => shown(e) && !e.closest('[data-tab-id],[data-private-id]')).map((e) => (e.disabled === e.hasAttribute('m-nowhere') ? !e.disabled : 'half')))]])),
    // A path's "/" with nothing before it.
    loose: [...view.rootElement().querySelectorAll('*')].filter((e) => !e.children.length && e.textContent!.trim() === '/' && shown(e) && !(e.previousElementSibling && shown(e.previousElementSibling))).map((e) => e.className),
    page: box(document.querySelector('m-page') ?? view.rootElement()), window: [innerWidth, innerHeight],
  };
}, [NOT_HERE, OF_PAGE] as const);

/** What the page asked of the app since last looked at, and all it asked that the app wouldn't take. */
const asked = (page: Page) => page.evaluate(() => {
  const { host, runtime } = (window as any).__rt;
  return { sent: host.sent.splice(0).map((s: any) => [s.type, s.payload.id ?? null, s.payload.do ?? null]), refused: [...host.refused, ...runtime.refused] };
});
const words = (page: Page): Promise<Seen> => page.evaluate(look as () => Seen);

/** How light the middle of a picture is, 0 to 1 (half of it is darker). */
function middle(png: Buffer) {
  const at = decodePng(png), [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)], out: number[] = [];
  for (let y = 3; y < h; y += 7) for (let x = 3; x < w; x += 7) { const [r, g, b] = at(x, y); out.push((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255); }
  return out.sort((a, b) => a - b)[out.length >> 1];
}

/** How strong the words in a box are, by what's painted there: 1 where something lies over them. */
function strength(at: Pixels, { x, y, width, height }: { x: number, y: number, width: number, height: number }) {
  const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), all: number[] = [];
  for (let j = Math.round(y * 2); j < (y + height) * 2; j++) for (let i = Math.round(x * 2); i < (x + width) * 2; i++) { const [r, g, b] = at(i, j); all.push(0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)); }
  all.sort((a, b) => a - b);
  const [low, ground, high] = [0.015, 0.5, 0.985].map((k) => all[Math.floor(all.length * k)]! + 0.05);
  return Math.max(high! / ground!, ground! / low!);
}

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('a private window in every theme', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    const helper = await browser.newPage();
    try {
      for (const [id] of themesInScope([...PACKAGE_THEMES, 'blank'].map((id) => [id, themeDir(id)] as const))) {
        await t.test(id, async () => {
          const pictures: Buffer[][] = [];
          for (const mode of ['light', 'dark'] as const) {
            const stage = await Stage.open(browser, id, mode);
            (stage as { mode: string }).mode = 'light'; // (the page in it the same: only the window is looked at)
            const { page } = stage, mine: Buffer[] = [];
            pictures.push(mine);
            try {
              for (const which of ['private-window', 'private-window-over', 'private-window-newtab', 'private-window-opening', 'private-window-whole']) {
                mine.push(await stage.picture(surface(which)));
                if (mode === 'dark') continue; // (drawn the same, below)
                const at = await read(page), said = await words(page), here = `${id}, ${which}`;
                assert.deepEqual([at.root, at.left, stage.errors], [['', 'dark'], [], []], `${here}: private, dark, and no button for what it doesn't do`);

                // No button that does nothing: off, and drawn so.
                if (ON[which]) for (const [what, on] of Object.entries(at.buttons)) assert.ok(on.every((is) => is === ON[which].includes(what)), `${here}: ${what} is ${ON[which].includes(what) ? 'on' : 'off'}: ${on}`);

                assert.deepEqual(at.loose, [], `${here}: no path that starts with its line`);

                // The word, where the space's name is: there, and strong enough to read.
                assert.ok(said.words.some((w) => /\bPrivate\b/.test(w.words) && !/window/i.test(w.words)), `${here}: "Private" is said`);
                const found = (await audit(page, helper, null)).filter((f) => /\bPrivate\b/.test(f.words) || f.words.includes('Margin keeps') || PAGES.some((title) => f.words.includes(title.slice(0, 12))));
                // (Out over the page, the sidebar lies over what the page's window says.)
                assert.deepEqual(found.filter((f) => which !== 'private-window-over' || f.what === 'weak words' && /\bPrivate\b/.test(f.words)), [], here);

                if (which === 'private-window-opening') {
                  assert.deepEqual(at.rows.map((r) => [r.id, r.title, r.active, r.shown]), [[3, 'lantern.example', true, true], [2, PAGES[1], false, true], [1, PAGES[2], false, true]], `${here}: a tab in its place at once`);
                  assert.equal(at.whole, 0, `${here}: and not the browser's own whole window`);
                  // The page's own toolbar over it: the same.
                  await stage.settings({ themes: { [id]: { marginToolbar: 'shown' } } });
                  await stage.still();
                  // (A theme with a bar of its own has no other: its buttons are the ones looked at above.)
                  const bar = await page.locator('m-page-toolbar [data-tool]').evaluateAll((all) => all.map((e) => [(e as HTMLElement).dataset.tool, !(e as HTMLButtonElement).disabled]));
                  assert.deepEqual(Object.fromEntries(bar.filter(([tool]) => ['back', 'forward', 'reload', 'copy'].includes(tool as string))), OWN_TOOLBAR.includes(id) ? {} : { back: false, forward: false, reload: false, copy: true }, `${here}, its toolbar`);
                  // Hidden, and shown again, from this window too: the address in the sidebar, the same nothing to go back to.
                  await stage.settings({ themes: { [id]: { marginToolbar: 'hidden' } } });
                  await stage.still();
                  // (MS-DOS has its address on the command line under both panels, bar or no bar.)
                  const hid = await page.evaluate((line) => {
                    const side = document.querySelector('.margin-sidebar')!.getBoundingClientRect(), a = document.querySelector('.margin-sidebar .address')!.getBoundingClientRect();
                    return { bars: document.querySelectorAll('m-page-toolbar').length, inside: a.width > 0 && a.left >= side.left - 1 && (a.right <= side.right + 1 || line) };
                  }, id === 'dos');
                  assert.deepEqual(hid, { bars: 0, inside: true }, `${here}, its toolbar hidden`);
                } else if (which === 'private-window-whole') {
                  assert.deepEqual([at.rows.length, at.whole, at.note.length], [0, 1, 0], `${here}: one row for all of it`);
                  const button = page.getByRole('button', { name: 'Open Safari’s Settings' });
                  assert.equal(await button.count(), 1, `${here}: the line, and its button`);
                  await button.click();
                  assert.deepEqual((await asked(page)).sent, [['private.allow', null, null]]);
                  // (DOS's key bar.)
                  if (at.buttons.close.length) {
                    await stage.click('tab.close');
                    assert.deepEqual((await asked(page)).sent, [['private.close', 'private-9', null]], `${here}: Close Tab closes it`);
                  }
                  await stage.still();
                  assert.equal(await page.getByText('allow Margin in private windows').count(), 0, `${here}: answered, it goes`);
                } else {
                  assert.deepEqual(at.rows.map((r) => [r.id, r.title]), [[3, PAGES[0]], [2, PAGES[1]], [1, PAGES[2]]], here);
                  // (Metro's lists are words alone.)
                  for (const r of at.rows) assert.ok(r.shown && (r.icon || id === 'metro') && r.box.height >= 14, `${here}: ${r.title}, with its icon: ${JSON.stringify(r)}`);
                  assert.deepEqual([at.rows.map((r) => r.active), at.whole], [[which !== 'private-window-newtab', false, false], 0], here);
                }

                // (Its pages are at the side: only none is in front.)
                if (which === 'private-window-newtab') assert.deepEqual(said.words.map((w) => w.words).filter((w) => /\bno (open tabs|tabs? open)\b/i.test(w)), [], `${here}: it doesn't say none is open`);

                // The New Tab page's line: once, whole, in the page, with nothing else of its there.
                assert.equal(at.note.length, which === 'private-window-newtab' ? 1 : 0, `${here}: the line is the New Tab page's`);
                for (const n of at.note) {
                  assert.deepEqual([n.words, n.shown], [KEEPS_NOTHING, true], here);
                  assert.ok(n.box.x >= at.page.x && n.box.x + n.box.width <= at.page.x + at.page.width && n.box.y >= at.page.y && n.box.y + n.box.height <= at.window[1], `${here}: in the page: ${JSON.stringify([n.box, at.page])}`);
                  const over = said.words.filter((w) => !KEEPS_NOTHING.includes(w.words) && w.boxes.some((b) => b.x < n.box.x + n.box.width && b.x + b.width > n.box.x && b.y < n.box.y + n.box.height && b.y + b.height > n.box.y));
                  assert.deepEqual(over.map((w) => w.words), [], `${here}: over nothing`);
                }
                if (which === 'private-window') {
                  // Its ground.
                  const side = await page.locator('.margin-sidebar').first().boundingBox();
                  const light = middle(await page.screenshot({ animations: 'disabled', clip: { x: Math.max(0, side!.x), y: at.rows[2].box.y, width: Math.min(side!.width, 200), height: at.window[1] - at.rows[2].box.y } }));
                  assert.ok(light < 0.34, `${here}: a dark sidebar: ${light.toFixed(2)}`);

                  // A row does what a tab's does: its ×, the speaker, a press.
                  const row = page.locator('.margin-sidebar .tab[data-tab-id="1"]');
                  await row.hover();
                  await stage.still();
                  const close = row.locator('[aria-label^="Close"]').first();
                  assert.ok(await close.isVisible(), `${here}: its ×, under the pointer`);
                  await asked(page);
                  await row.locator('[aria-label="Mute Tab"]').first().click();
                  await row.locator('.title').first().click({ position: { x: 4, y: 4 } });
                  await close.click();
                  const did = await asked(page);
                  assert.deepEqual(did.sent, [['private.act', 'private-1', 'mute'], ['private.show', 'private-1', null], ['private.close', 'private-1', null]], here);
                }
                assert.deepEqual((await asked(page)).refused, [], `${here}: nothing asked that isn't taken`);
              }
            } finally { await stage.close(); }
          }
          // Whatever the Mac is.
          for (const [i, png] of pictures[0].entries()) {
            const other = pictures[1][i];
            if (png.equals(other)) continue;
            const [a, b] = [decodePng(png), decodePng(other)], [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
            let apart = 0;
            for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const p = a(x, y), q = b(x, y); if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 24) apart++; }
            assert.ok(apart < 20, `${id}: the same in a light and a dark Mac: ${apart} points apart, picture ${i}`);
          }
        });
      }
    } finally { await browser.close(); }
  });

  // (The command bar is up from the start, some themes' over the whole window: at the sizes such a window comes in.)
  test('a private window as it opens, in every theme: "Private" and what it keeps can be read', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id] of themesInScope([...PACKAGE_THEMES, 'blank'].map((id) => [id, themeDir(id)] as const))) {
        await t.test(id, async () => {
          const stage = await Stage.open(browser, id, 'light'), { page } = stage;
          try {
            for (const size of [[1037, 684], [1231, 816]] as [number, number][]) {
              await stage.mount({ library: { privateWindow: 0 }, over: 'own', size });
              await stage.run('palette.open');
              await stage.still();
              assert.deepEqual(await page.evaluate(() => { const { palette: p } = (window as any).__rt.runtime.vm; return [p.open, p.query, p.newTab, p.noMatches]; }), [true, '', true, false], `${id}: an empty field`);
              const at = decodePng(await page.screenshot({ animations: 'disabled' })), { words: all } = await words(page), here = `${id} at ${size[0]} wide`;
              const best = (is: RegExp) => Math.max(1, ...all.filter((w) => is.test(w.words) && !/window/i.test(w.words)).flatMap((w) => w.boxes.map((b) => strength(at, b))));
              for (const is of [/\bPrivate\b/, /^Margin keeps/, /^Files you download/]) assert.ok(best(is) >= 4.5, `${here}: ${is}: ${best(is).toFixed(2)}`);
            }
          } finally { await stage.close(); }
        });
      }
    } finally { await browser.close(); }
  });

  test('its keys, wheel and drags in Arcadia and a look: no other space, nothing carried off, nothing asked for on a timer or on focus', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of ['arcadia', 'ubuntu']) {
        await t.test(id, async () => {
          const stage = await Stage.open(browser, id, 'light'), { page } = stage;
          try {
            await surface('private-window').draw(stage);
            await stage.still();
            assert.deepEqual(await asked(page), { sent: [], refused: [] }, 'as it starts');
            await page.evaluate(() => { for (const what of ['blur', 'focus', 'pageshow', 'online']) window.dispatchEvent(new Event(what)); document.dispatchEvent(new Event('visibilitychange')); });
            await elapse(1500, 'a negative check: nothing asked for a while after');
            assert.deepEqual(await asked(page), { sent: [], refused: [] }, 'on focus, and a while after');
            const [x, y] = await stage.at('tab', 1);
            await page.mouse.move(x, y);
            await page.mouse.wheel(400, 0);
            await page.mouse.wheel(0, 300);
            for (const keys of ['Meta+d', 'Meta+k', 'Meta+Shift+k', 'Meta+Shift+d', 'Control+1', 'Meta+z', 'Meta+a', 'Delete']) await page.keyboard.press(keys);
            await elapse(300, 'a negative check: a swipe, or a key of what isn\'t there');
            assert.deepEqual(await asked(page), { sent: [], refused: [] }, 'a swipe, and the keys of what isn\'t there');
            await page.mouse.down();
            await page.mouse.move(x + 5, y - 40, { steps: 6 });
            assert.equal(await page.evaluate(() => (window as any).__rt.runtime.vm.dragging ?? null), null);
            await page.mouse.move(x + 500, y - 40, { steps: 6 });
            await page.mouse.up();
            await elapse(200, 'a negative check: a row carried off');
            assert.ok((await asked(page)).sent.every(([type]: [string]) => type === 'private.show'), 'a drag moves nothing');
            assert.deepEqual((await read(page)).rows.map((r) => r.id), [3, 2, 1]);
            // Typed: gone to or searched for here, and nothing learned.
            await stage.run('palette.open');
            await page.keyboard.type('tides at noon');
            await elapse(400, 'a negative check: what\'s typed looked up somewhere');
            assert.deepEqual(await asked(page), { sent: [], refused: [] }, 'nothing goes out while it\'s typed');
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => (window as any).__rt.host.sent.length > 0);
            const did = await asked(page);
            assert.deepEqual([did.sent.length, did.refused], [1, []], JSON.stringify(did));
            assert.ok(['search', 'private.open', 'newTab'].includes(did.sent[0][0]), JSON.stringify(did.sent));
            assert.deepEqual(await page.evaluate(() => { const { host } = (window as any).__rt; return [host.picks.length, host.historyAsked.length]; }), [0, 0]);
          } finally { await stage.close(); }
        });
      }
    } finally { await browser.close(); }
  });

  test('its sidebar dragged wider stays as wide, once the app says its settings again and long after', { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const stage = await Stage.open(browser, 'arcadia', 'light'), { page } = stage;
      // (Its clock runs: what's drawn ahead of the app's answer ends after a few seconds.)
      await page.evaluate(() => { const was = Date.now(); Date.now = () => was + performance.now(); });
      await surface('private-window-rows').draw(stage);
      await stage.still();
      const wide = () => page.evaluate(() => (window as any).__rt.host.layouts.at(-1).insets.left);
      const edge = await page.locator('[m-resize="sidebar"]').first().boundingBox(), was = await wide();
      const [x, y] = [edge!.x + edge!.width / 2, edge!.y + edge!.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 60, y, { steps: 6 });
      await page.mouse.up();
      await stage.still();
      const dragged = await wide();
      assert.ok(dragged > was + 40, `${was} to ${dragged}`);
      const patch = await page.evaluate(() => (window as any).__rt.host.sent.at(-1).payload.patch);
      await stage.settings(patch);
      await elapse(3500, 'what\'s drawn ahead of the app\'s answer is over');
      await stage.settings({});
      await stage.still();
      assert.equal(await wide(), dragged, JSON.stringify(patch));
    } finally { await browser.close(); }
  });

  test('a normal window\'s Settings: the line under where private windows open, and its button', { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const stage = await Stage.open(browser, 'arcadia', 'light');
      await surface('settings-browsing').draw(stage);
      await stage.settings({ browserSetup: { access: 'on', chosen: 'safari', browsers: [{ id: 'safari', name: 'Safari', installed: true, state: 'ready', tabbed: true, privateAccess: false }] } });
      await stage.still();
      await stage.page.getByRole('button', { name: 'Open Safari’s Settings' }).click();
      assert.deepEqual(await stage.page.evaluate(() => (window as any).__rt.host.sent.at(-1)), { type: 'private.allow', payload: { browser: 'safari' } });
    } finally { await browser.close(); }
  });
}
