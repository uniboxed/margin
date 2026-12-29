// Check feedback on the actual row in both engines. A timer-based assertion
// would miss a fade that finished while the test process was waiting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Locator } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, EXAMPLE, harnessScript, themeForPage, themesInScope } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
const themes = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const delayedHighlights = (elements: Locator) => elements.evaluateAll((els) => els.filter((el) => {
  const style = getComputedStyle(el);
  const durations = style.transitionDuration.split(',').map(parseFloat);
  return style.transitionProperty.split(',').some((key, i) =>
    ['all', 'background', 'background-color', 'color'].includes(key.trim()) && durations[i % durations.length] > 0);
}).map((el) => el.className));

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`sidebar input in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body></body>');
      await page.addScriptTag({ content: script });
      for (const [id, dir] of themesInScope(themes)) await t.test(`${id} paints the row fill without a delayed transition`, async () => {
        const loaded = await page.evaluate(([pkg, id]) => T.loadBuiltin(pkg, id), [themeForPage(dir), id] as const);
        assert.ok(loaded.ok);
        await page.evaluate(() => T.mountRuntime({ container: 'document', mode: 'inpage' }));
        try {
          const selector = '.tabs .tab:not(.on,.active,.behind,.pin)';
          const row = page.locator(selector).first();
          // (Windows 95's rows have no fill: the name is underlined. Macintosh's have a dotted line inside: black means chosen. NeXTSTEP's come up, a raised edge round them: white means chosen. Transit Map's is its name's plate.)
          const fill = () => row.evaluate((el, id) => {
            const name = id === 'gray' && el.querySelector('.title');
            return name ? `${getComputedStyle(name).color} ${getComputedStyle(name).backgroundColor} ${getComputedStyle(name).textDecorationLine}` : getComputedStyle(id === 'crowd' ? el.querySelector('.plate')! : el)[id === 'macintosh' ? 'backgroundImage' : id === 'nextstep' ? 'boxShadow' : 'backgroundColor'];
          }, id as string);
          const instant = () => row.evaluate((el) => {
            const s = getComputedStyle(el);
            const durations = s.transitionDuration.split(',').map(parseFloat);
            return s.transitionProperty.split(',').every((key, i) =>
              !['all', 'background', 'background-color'].includes(key.trim()) || durations[i % durations.length] === 0);
          });
          await page.mouse.move(1000, 500);
          // A long list needn't lay out hundreds of Close buttons that only appear on hover or focus.
          const close = arcadiaBuilt(id) ? row.locator('.icon.close') : null;
          if (close) assert.equal(await close.evaluate((el) => el.getClientRects().length), 0);
          const plain = await fill();
          assert.ok(await instant(), 'leaving a row clears the fill at once');
          await row.hover({ timeout: 4000 });
          assert.ok(await instant(), 'entering a row lights it at once');
          assert.notEqual(await fill(), plain);
          if (close) assert.ok(await close.isVisible(), 'Close appears on hover');
          await page.mouse.move(1000, 500);
          assert.equal(await fill(), plain);
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
      for (const [id, dir] of themesInScope(themes)) await t.test(`${id} tracks the pointer and keys in menus and the command bar`, async () => {
        assert.ok((await page.evaluate(([pkg, id]) => T.loadBuiltin(pkg, id), [themeForPage(dir), id] as const)).ok);
        await page.evaluate(() => T.mountRuntime({ container: 'document', mode: 'inpage', platform: { browser: 'safari', os: 'mac', features: { history: true } } }));
        try {
          await page.locator('.tabs .tab:not(.on,.active,.behind,.pin)').first().click({ button: 'right', timeout: 4000 });
          const menu = page.locator('m-menu .menu-item');
          assert.deepEqual(await delayedHighlights(menu), []);
          const focused = () => menu.evaluateAll((els) => els.findIndex((el) => el === document.activeElement));
          const fills = () => menu.evaluateAll(els => els.slice(0, 2).map(el => getComputedStyle(el).backgroundColor));
          await page.mouse.move(1000, 500);
          const plain = await fills();
          await menu.nth(1).hover({ timeout: 4000 });
          if (arcadiaBuilt(id)) {
            assert.equal(await focused(), -1, 'pure pointer movement leaves focus on the menu');
            assert.notEqual((await fills())[1], plain[1]);
          } else assert.equal(await focused(), 1);
          await page.mouse.move(1000, 500);
          assert.equal(await focused(), -1);
          assert.deepEqual(await fills(), plain, 'leaving the menu clears the highlight');
          await menu.first().hover({ timeout: 4000 });
          if (arcadiaBuilt(id)) assert.notEqual((await fills())[0], plain[0]);
          else assert.equal(await focused(), 0);
          await page.keyboard.press('ArrowDown');
          assert.equal(await focused(), 1);
          assert.notEqual(await menu.first().evaluate((el) => getComputedStyle(el).backgroundColor),
            await menu.nth(1).evaluate((el) => getComputedStyle(el).backgroundColor), 'one highlight even with the pointer still on the first item');
          await page.keyboard.press('Escape');
          await page.evaluate(() => T.rtDispatch('palette.open'));
          await page.keyboard.type('github');
          const website = page.locator('.result, .palette-row').filter({ hasText: 'github.com' }).last();
          await website.hover({ timeout: 4000 });
          const selected = () => page.evaluate(() => T.rtVmFull().selected);
          assert.equal(await selected(), 'website:github:com');
          const field = page.locator('[m-input="palette"]');
          assert.deepEqual(await field.evaluate((el: HTMLInputElement) => [el.value, el.selectionStart, el.selectionEnd]), ['github.com', 6, 10]);
          await page.keyboard.press('ArrowUp');
          assert.notEqual(await selected(), 'website:github:com');
          await page.keyboard.press('ArrowDown');
          assert.equal(await selected(), 'website:github:com');
          await page.evaluate(() => T.rtHistory('github', [{ url: 'https://github.com/pulls', title: 'GitHub pulls',
            key: 'hist:000000000000000a', visits: 4, last: Date.now(), searchPage: false }]));
          assert.equal(await selected(), 'website:github:com', 'a history reply keeps the chosen destination');
          assert.deepEqual(await delayedHighlights(page.locator('.result, .palette-row, .top button, .toolbar button, .favorite-tile')), []);
          await page.keyboard.press('Enter');
          const result = await page.evaluate(() => ({ sent: T.rtSent(), refused: T.rtRefused(), ui: T.rtUi().palette }));
          assert.ok(result.sent.some(([type, args]) => type === 'newTab' && args.url === 'https://github.com/'), JSON.stringify(result));
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
      for (const [id, dir] of themesInScope(themes)) await t.test(`${id} keeps navigation beside the page and the toggle at the outer edge`, async () => {
        const pkg = themeForPage(dir);
        const loaded = await page.evaluate(([pkg, id]) => T.loadBuiltin(pkg, id), [pkg, id] as const);
        assert.ok(loaded.ok);
        const read = () => page.evaluate(async () => {
          await T.rtFrames(2);
          // (Macintosh's page is a window by itself: these are in its title and its bar, between what else that has. NeXTSTEP's
          // sidebar is one: the toggle in its title, the arrows under it.)
          // (MS-DOS's are in the lines round its two frames: the arrows in the page's, the toggle in the panel's. Duolingo's arrows
          // are in its page's head, the way back at a lesson's left end, the toggle in the sidebar's row.)
          const lines = document.querySelector(':is(.dos, .duolingo) .margin-sidebar'), own = lines ?? document.querySelector('.macintosh .lid, .nextstep .nx-viewer'), bar = own ?? document.querySelector('.margin-sidebar .top, .toolbar')!;
          // (Omarchy's row holds the bar across the window too, and has no height: the arrows are in the sidebar's head, the
          // toggle at the bar's end over it, next to the window's own buttons on the right.)
          const tiled = !!bar.closest('.omarchy'), theirs = tiled ? 100 : 0;
          // (Reload can be in the address beside the row, as in Ubuntu's path.)
          const late = own || bar.querySelector('[aria-label=Reload]') ? null : document.querySelector('.margin-sidebar .address-bar [aria-label=Reload]');
          // (KDE Plasma's is a whole toolbar, the address and New in it, under a title bar with a pin.)
          const buttons = [...bar.querySelectorAll(own || tiled || bar.closest('.plasma') ? '.nav, .keep-open' : 'button'), ...(late ? [late] : [])].map((el) => {
            const b = el.getBoundingClientRect();
            const label = el.matches('.keep-open, .side-toggle, .sidebar-toggle') ? 'Toggle' : el.getAttribute('aria-label');
            return { el, label, x: b.left + b.width / 2, y: b.top + b.height / 2, left: b.left, right: b.right };
          }).sort((a, b) => a.x - b.x);
          // (In a strip across the window, looks/across.css, the row is the strip's: it has no box of its own.)
          const box = (lines ? document.documentElement : tiled ? bar.closest('.margin-sidebar')! : getComputedStyle(bar).display === 'contents' ? bar.parentElement! : bar).getBoundingClientRect();
          const visible = buttons.filter((b) => b.y >= box.top && b.y < box.bottom && b.right > b.left);
          // (A look's toggle in a row of its own, Windows 7's under its arrows: the first or the last where it's at that edge of it.)
          const toggle = visible.find((b) => b.label === 'Toggle'), others = visible.filter((b) => b !== toggle);
          const apart = !!toggle && others.length > 0 && others.every((b) => Math.abs(b.y - toggle.y) > 20);
          if (apart && toggle.left - box.left < 32) visible.splice(0, visible.length, toggle, ...others);
          if (apart && box.right - theirs - toggle.right < 32) visible.splice(0, visible.length, ...others, toggle);
          const before = (b: typeof visible[number], i: number) => i && Math.abs(visible[i - 1].y - b.y) <= 20 ? visible[i - 1].right : box.left;
          return {
            // (A look's bar has New Tab at its end; BeOS's tray has a key for the downloads, what plays and the Library too.)
            labels: visible.map((b) => b.label).filter((l) => !['New Tab', 'Downloads', 'Jump to playing media', 'Library'].includes(l!)),
            hits: visible.every((b) => document.elementFromPoint(b.x, b.y)?.closest('button') === b.el), // (itself, in whichever row it is)
            fits: visible.every((b, i) => b.left >= before(b, i) && b.right <= box.right),
            side: document.querySelector('[m-sidebar-side]')?.getAttribute('m-sidebar-side'),
          };
        });
        // (NeXTSTEP's toggle is its window's miniaturize key: at its title's left end on either side.)
        const right = { side: 'right', labels: String(id) === 'nextstep' ? ['Toggle', 'Back', 'Forward', 'Reload'] : ['Back', 'Forward', 'Reload', 'Toggle'], fits: true, hits: true };
        // (Its toggle is that window's zoom box: at its right end on either side.)
        const left = { ...right, side: 'left', ...(String(id) !== 'macintosh' && { labels: ['Toggle', 'Back', 'Forward', 'Reload'] }) };
        await page.evaluate((id) => T.mountRuntime({ container: 'document', settings: { sidebarSide: 'left', sidebarSides: { [id]: 'right' } } }), id);
        try {
          assert.deepEqual(await read(), right, 'the theme overrides the left default');
          for (const label of ['Back', 'Forward', 'Reload']) {
            const inRow = page.locator(`.margin-sidebar .top [aria-label="${label}"], .toolbar [aria-label="${label}"], :is(.macintosh, .dos, .duolingo) .lid .nav[aria-label="${label}"]`);
            await (await inRow.count() ? inRow : page.locator(`.margin-sidebar .address-bar [aria-label="${label}"]`)).click({ timeout: 3000 });
          }
          assert.deepEqual(await page.evaluate(() => T.rtPerformed()), ['nav.back', 'nav.forward', 'nav.reload']);
          await page.mouse.move(1000, 500);
          await page.evaluate((id) => T.rtSettings({ sidebarSide: 'right', sidebarSides: { [id]: 'left' } }), id);
          assert.deepEqual(await read(), left, 'the theme overrides the right default without a remount');
          await page.evaluate(() => T.rtSettings({ sidebarSides: {} }));
          assert.deepEqual(await read(), right, 'returning to the global setting');
        } finally { await page.evaluate(() => T.unmountRuntime()); }
        const min = JSON.parse(pkg.manifest).settings.sidebarWidth.min;
        await page.evaluate((width) => T.mountRuntime({ container: 'document', mode: 'windowed', settings: { sidebarSide: 'right', sharedSidebarWidth: width } }), min);
        try {
          const bar = await read();
          assert.ok(bar.fits && bar.hits && bar.labels[0] === right.labels[0] && bar.labels.at(-1) === right.labels.at(-1), JSON.stringify(bar));
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
      await t.test('an imported theme can keep its sidebar button or use the page toolbar fallback', async () => {
        const pkg = themeForPage(ARCADIA);
        pkg.manifest = JSON.stringify({ ...JSON.parse(pkg.manifest), id: 'sidebar-button', name: 'Sidebar button' });
        pkg.css = 'm-page { position:absolute; inset:8px 8px 8px 240px }';
        for (const own of [false, true]) {
          const toggle = own ? '<button class="m-toolbar-toggle" m-action="sidebar.toggle">Sidebar</button>' : '';
          pkg.html = '<main><aside>' + toggle + '</aside><m-page></m-page></main>';
          assert.ok((await page.evaluate(p => T.loadPackage(p), pkg)).ok);
          await page.evaluate(() => T.mountRuntime({ container: 'document', hosted: true,
            platform: { os: 'mac', browser: 'safari', app: true }, settings: { pageToolbar: true, sidebarPinnedOpen: true } }));
          try {
            const selector = own ? '.m-toolbar-toggle' : 'm-page-toolbar [data-tool=sidebar]';
            assert.equal(await page.locator('m-page-toolbar [data-tool=sidebar]').count(), own ? 0 : 1);
            await page.locator(selector).click({ timeout: 3000 });
            assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'updateSettings').at(-1)?.[1].patch),
              { sidebarPinnedOpen: false });
          } finally { await page.evaluate(() => T.unmountRuntime()); }
        }
      });
      await t.test('an imported theme can use both directions without binding data-side', async () => {
        const pkg = themeForPage(ARCADIA);
        pkg.manifest = JSON.stringify({ ...JSON.parse(pkg.manifest), id: 'side-vars', name: 'Side variables' });
        pkg.html = '<main><aside></aside><m-page></m-page></main>';
        pkg.css = 'aside { position: absolute; left: calc(40px + var(--m-toward-page) * 6px); top: calc(20px + var(--m-toward-sidebar) * 3px); }';
        const loaded = await page.evaluate((p) => T.loadPackage(p), pkg);
        assert.ok(loaded.ok);
        await page.evaluate(() => T.mountRuntime({ mode: 'inpage', settings: { sidebarSide: 'left' } }));
        try {
          const offsets = () => page.evaluate(() => [T.rtComputed('aside', 'left'), T.rtComputed('aside', 'top')]);
          assert.deepEqual(await offsets(), ['46px', '17px']);
          await page.evaluate(() => T.rtSettings({ sidebarSides: { 'side-vars': 'right' } }));
          assert.deepEqual(await offsets(), ['34px', '23px']);
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
      await t.test('a user theme keeps nested panes intact and the copies inert', async () => {
        const pkg = themeForPage(ARCADIA);
        pkg.manifest = JSON.stringify({ ...JSON.parse(pkg.manifest), id: 'nested-swipe', name: 'Nested swipe' });
        pkg.html = '<main><m-page></m-page><aside m-swipe="spaces"><div class="swipes"><div class="swipes"><button m-action="tab.new">{{space.name}}</button></div></div></aside></main>';
        pkg.css = 'aside { width: 240px; --m-swipe-feel: dia; } .swipes { height: 40px; }';
        const loaded = await page.evaluate((p) => T.loadPackage(p), pkg);
        assert.ok(loaded.ok, JSON.stringify(loaded.errors));
        const touch = await page.evaluate(() => {
          const at = performance.now();
          T.mountRuntime({ container: 'document', mode: 'inpage' });
          return at;
        });
        try {
          // A touch queued while the theme mounted reaches the fresh tracker
          // with its original timestamp. Its first move must start a gesture.
          await page.evaluate(async (at) => {
            document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase: 'began', at } }));
            await T.rtTrackpadRun('aside button', [20, 20, 20]);
          }, touch);
          // Moves are drawn on the next animation frame, independently of the wheel timer.
          await page.waitForSelector('aside > .m-swipe-ghost', { state: 'attached', timeout: 2000 });
          const copies = await page.evaluate(() => [...document.querySelectorAll('aside > .m-swipe-ghost')].map((el) =>
            [el.textContent, el.hasAttribute('inert'), el.getAttribute('aria-hidden')]));
          assert.deepEqual(copies, [['Work', true, 'true'], ['Work', true, 'true']]);
          assert.equal(await page.locator('aside > .swipes:not(.m-swipe-ghost) button').textContent(), 'Personal');
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
    } finally { await browser.close(); }
  });
}
