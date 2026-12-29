import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('Arcadia Library and menu navigation in ' + name, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 940, height: 580 }, colorScheme: 'dark', reducedMotion: 'reduce' });
      page.setDefaultTimeout(3500);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      await page.evaluate(() => {
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(opts) {
          return attach.call(this, this.matches('[data-library-content],[data-activity],[data-boosts],[data-easels]') ? { mode: 'open' } : opts);
        };
        T.mountRuntime({ width: 940, height: 580, container: 'document', hosted: true, appWindow: true,
          mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true },
          prepare(mock) { Object.assign(mock.state, { airTraffic: [{ id: 'rule-1', pattern: 'news.example', spaceId: 'work', enabled: true, order: 0 }] }); },
        });
        const rt = (window as any).__rt as HarnessRt;
        const send = rt.host.send.bind(rt.host);
        rt.host.send = async (type, p) => {
          if (type === 'easel.list') return [{ id: 'a', title: 'Ideas', count: 1, updated: Date.now() }];
          if (type === 'easel.read') return { id: 'a', title: 'Ideas', revision: 1, cards: [] };
          if (type === 'downloads') {
            // (Margin.app's: asked first; its folder's files then, the same ids at every reading.)
            const d = (window as any).__downloads ??= { allowed: false, refused: false, sent: [] as unknown[] };
            d.sent.push(p);
            if (p!.allow || p!.choose) d.allowed = true;
            if (p!.forget) d.allowed = false;
            if (p!.open || p!.reveal) return { ok: true };
            if (!d.allowed) return { allowed: false, rows: [] };
            return d.refused ? { allowed: true, folder: 'Downloads', error: 'refused', rows: [] } : { allowed: true, folder: 'Downloads', running: [], rows: [
              { id: 'd1', kind: 'file', title: 'Report.pdf', at: Date.now(), size: 3_369_141_000 },
              { id: 'd2', kind: 'image', title: 'Map.png', at: Date.now() - 1, size: 84_200 },
            ] };
          }
          if (type === 'media') {
            // (Margin.app's: asked to show the folders first; then two, each thumbnail a 1-pixel PNG.)
            const m = (window as any).__media ??= { allowed: false, sent: [] as unknown[] };
            m.sent.push(p);
            if (p!.allow) m.allowed = true;
            if (p!.forget) m.allowed = false;
            if (p!.thumbs) return { thumbs: Object.fromEntries((p!.thumbs as string[]).map(id => [id, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='])) };
            if (p!.open || p!.reveal) return { ok: true };
            if (m.hold) await m.hold;
            return m.allowed ? { allowed: true, refused: m.refused ?? [], rows: [
              { id: 'm1', kind: 'image', title: 'Beach.png', at: Date.now(), size: 10, folder: 'Desktop', local: true },
              { id: 'm2', kind: 'video', title: 'Clip.mov', at: Date.now() - 1, size: 10, folder: 'Downloads', local: true },
            ] } : { allowed: false, rows: [] };
          }
          if (type === 'history.activity') return rt.mock.state.settings.keepHistory === false ? { rows: [], off: true }
            : { rows: [{ kind: p!.kind, title: 'Page from ' + p!.kind, at: Date.now(), url: 'https://example.org/' }] };
          return send(type, p);
        };
      });
      await t.test('creation and context menus follow system appearance and share their surface', async () => {
        const menu = page.locator('m-menu .tab-menu');
        const shade = () => menu.evaluate(el => getComputedStyle(el).backgroundColor);
        const shades = [];
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
          await page.locator('.bar-button.add').click();
          const ground = await shade();
          shades.push(ground);
          assert.equal(await menu.locator('.menu-item').first().evaluate(el => el.clientHeight), 40);
          await page.keyboard.press('Escape');
          await page.locator('.tab').first().click({ button: 'right' });
          assert.equal(await shade(), ground);
          await page.keyboard.press('Escape');
        }
        assert.notEqual(shades[0], shades[1]);
        await page.locator('.tabs-section').evaluate(el => el.scrollTo(0, 0));
      });
      // Arc's: an arrow only while the tab shown has scrolled out of the list, on its side; a click brings it back.
      await t.test('the arrows show only while the tab shown is scrolled out of sight, on its side, and bring it back', async () => {
        const up = page.locator('.scroll-jump.up'), down = page.locator('.scroll-jump.down');
        const list = page.locator('.tabs-section');
        const ids = await page.locator('.tabs-section .tab[data-tab-id]').evaluateAll(els => els.map(el => el.getAttribute('data-tab-id')!));
        const show = (id: string) => page.evaluate((id) => {
          const rt = (window as any).__rt as HarnessRt;
          const tabs = Object.fromEntries(Object.entries(rt.mock.state.tabs as Record<string, any>).map(([k, t]) => [k, { ...t, active: String(k) === id }]));
          rt.mock.state = { ...rt.mock.state, tabs };
          rt.host.setState(rt.mock.state);
        }, id).then(() => page.waitForFunction((id) => document.querySelector(`.tabs-section .tab[data-tab-id="${id}"]`)?.classList.contains('active'), id));
        const shown = () => page.evaluate(() => {
          const row = document.querySelector('.tabs-section .tab.active')!.getBoundingClientRect(), box = document.querySelector('.tabs-section')!.getBoundingClientRect();
          return row.top >= box.top - 1 && row.bottom <= box.bottom + 1;
        });
        const hidden = async () => [await up.isHidden(), await down.isHidden()];
        // A tab well down the list (under the pinned rows) shown. In sight: no arrow.
        const id = ids[0];
        await show(id);
        await list.evaluate(el => { const row = el.querySelector('.tab.active')!.getBoundingClientRect(), box = el.getBoundingClientRect(); el.scrollTop += row.top - box.top - (box.height - row.height) / 2; });
        assert.ok(await shown());
        await down.waitFor({ state: 'hidden' });
        assert.deepEqual(await hidden(), [true, true], 'the tab shown in sight: no arrow');
        // The list at its top, the tab below it: ↓ alone; its click brings it back.
        await list.evaluate(el => el.scrollTo(0, 0));
        await down.waitFor();
        assert.equal(await up.isHidden(), true, 'below the list: only ↓');
        await down.click();
        await down.waitFor({ state: 'hidden' });
        assert.ok(await shown(), 'the click brought it back in sight');
        assert.equal(await up.isHidden(), true);
        // The list at its end, the tab above it: ↑ alone, and back.
        await list.evaluate(el => el.scrollTo(0, el.scrollHeight));
        await up.waitFor();
        assert.equal(await down.isHidden(), true, 'above the list: only ↑');
        await up.click();
        await up.waitFor({ state: 'hidden' });
        assert.ok(await shown(), 'brought back in sight');
        assert.equal(await down.isHidden(), true);
        await show(ids[0]);
        await list.evaluate(el => el.scrollTo(0, 0));
      });
      await t.test('the list\'s own scroller shows as it scrolls, over the resize edge, and gives way to the edge at once', async () => {
        const list = page.locator('.tabs-section');
        const gone = () => page.waitForFunction(() => !document.querySelector('.tab-scroller')!.hasAttribute('m-scrolling'));
        await gone(); // (of the scrolls just before)
        // (It shows for 0.9 s after a scroll, less than a word to a browser on a busy Mac may take: the page itself notes
        // each time it came, how it was then, and how faint the edge's bar got meanwhile.)
        await page.evaluate(() => {
          const bar = document.querySelector('.tab-scroller')!, seen = (window as any).__knob = { shown: [] as unknown[], edge: 1 };
          const edge = () => getComputedStyle(document.querySelector('.resizer')!, '::after').opacity;
          const look = () => { if (bar.hasAttribute('m-scrolling')) { seen.edge = Math.min(seen.edge, parseFloat(edge())); requestAnimationFrame(look); } };
          new MutationObserver(() => {
            if (!bar.hasAttribute('m-scrolling')) return;
            const side = document.querySelector('.margin-sidebar')!.getBoundingClientRect(), box = bar.getBoundingClientRect();
            seen.shown.push({ right: Math.round(side.right - box.right), width: box.width, size: parseFloat(getComputedStyle(bar, '::before').height),
              native: getComputedStyle(document.querySelector('.tabs-section')!).scrollbarWidth });
            look();
          }).observe(bar, { attributeFilter: ['m-scrolling'] });
        });
        const shows = (times: number) => page.waitForFunction((n) => (window as any).__knob.shown.length >= n, times);
        const box = (await list.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 200);
        await shows(1);
        const [shown] = await page.evaluate(() => (window as any).__knob.shown as { right: number, width: number, size: number, native: string }[]);
        assert.deepEqual([shown.right, shown.width, shown.native], [3, 4, 'none'], 'Arc\'s knob, 4 pt, 3 pt in; macOS\'s none');
        assert.ok(shown.size >= 24, 'a knob of its length: ' + shown.size);
        await gone();
        const edge = (await page.locator('.resizer').boundingBox())!;
        await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
        await page.evaluate(() => { (window as any).__knob.edge = 1; });
        await page.mouse.wheel(0, 120);
        await shows(2);
        // (Scrolling over the edge: the knob over it, the edge's bar faded out.)
        await page.waitForFunction(() => (window as any).__knob.edge === 0);
        await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2 + 6);
        await gone();
        await page.waitForFunction(() => Math.abs(parseFloat(getComputedStyle(document.querySelector('.resizer')!, '::after').opacity) - 0.22) < 0.005);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, -120);
        await shows(3);
        await gone();
        await list.evaluate(el => el.scrollTo(0, 0));
      });
      await t.test('the + control toggles and Escape dismisses only the open level', async () => {
        const button = page.locator('.bar-button.add');
        const main = page.locator('m-menu .tab-menu:not(.child)');
        const child = page.locator('m-menu .tab-menu.child');
        const more = main.locator('[data-icon=group-more]');
        await button.click();
        await main.waitFor();
        await button.click();
        await main.waitFor({ state: 'hidden' });
        await page.locator('.tab').first().click({ button: 'right' });
        await more.hover();
        await child.waitFor();
        assert.equal(await more.getAttribute('aria-expanded'), 'true');
        assert.equal(await child.getAttribute('aria-label'), 'More Actions');
        const a = await main.boundingBox(), b = await child.boundingBox();
        assert.ok(a && b && b.x >= a.x + a.width - 3 && b.x <= a.x + a.width, 'the next panel touches its parent');
        await child.locator('.menu-item:visible').first().hover();
        await page.keyboard.press('End');
        assert.equal(await child.locator('.menu-item:focus').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await child.count(), 0);
        assert.equal(await more.evaluate(el => el === document.activeElement), true);
        await page.keyboard.press('ArrowRight');
        await child.waitFor();
        assert.equal(await child.locator('.menu-item:focus').count(), 1);
        await page.keyboard.press('ArrowLeft');
        assert.equal(await more.getAttribute('aria-expanded'), 'false');
        await page.keyboard.press('Escape');
        await main.waitFor({ state: 'hidden' });
      });
      await t.test('a narrow menu offers a way back and a right-edge menu opens inward', async () => {
        const main = page.locator('m-menu .tab-menu:not(.child)');
        const child = page.locator('m-menu .tab-menu.child');
        const open = async (x: number) => {
          await page.evaluate(x => T.rtSetUi({ menu: { kind: 'tab', look: 'compact', id: T.rtTodayIds(1)[0], x, y: 565 } }), x);
          await main.locator('[data-icon=group-more]').click();
          await child.waitFor();
        };
        await open(930);
        const a = await main.boundingBox(), b = await child.boundingBox();
        assert.ok(a && b && b.x + b.width <= a.x + 3 && b.y + b.height <= 580, 'submenu stays on screen to the left');
        await page.evaluate(() => T.rtSetUi({ menu: null }));
        await page.setViewportSize({ width: 340, height: 580 });
        try {
          await open(140);
          assert.equal(await main.isVisible(), false);
          await child.getByRole('menuitem', { name: 'Back' }).click();
          assert.equal(await main.isVisible(), true);
          await page.keyboard.press('Escape');
        } finally {
          await page.evaluate(() => T.rtSetUi({ menu: null }));
          await page.setViewportSize({ width: 940, height: 580 });
        }
      });
      await t.test('confirmation focus stays inside the dialog and never starts on a destructive choice', async () => {
        const prior = page.locator('.bar-button.add');
        await prior.focus();
        await page.evaluate(() => T.rtSetUi({ prompt: { id: 'remove', title: 'Remove theme?', text: 'This cannot be undone.',
          actions: [{ id: 'delete', label: 'Remove', primary: true, danger: true }, { id: 'cancel', label: 'Cancel' }] } }));
        const card = page.getByRole('alertdialog');
        assert.equal(await card.getAttribute('aria-modal'), 'true');
        assert.equal(await card.locator('button:focus').textContent(), 'Cancel');
        await page.keyboard.press('Tab');
        assert.equal(await card.locator('button:focus').textContent(), 'Remove');
        await page.keyboard.press('Shift+Tab');
        assert.equal(await card.locator('button:focus').textContent(), 'Cancel');
        await page.keyboard.press('Escape');
        assert.equal(await card.count(), 0);
        assert.equal(await prior.evaluate(el => document.activeElement === el), true);
      });
      await t.test('simple hover and checked nested commands', async () => {
        await page.locator('.tab').first().click({ button: 'right' });
        const items = page.locator('m-menu .menu-item');
        const first = items.first();
        await first.waitFor();
        const labels = await items.allTextContents();
        assert.equal(await items.locator('.menu-icon svg path').count(), labels.length);
        assert.equal(await first.evaluate(el => el.clientHeight), 28);
        assert.ok(labels.length <= 11 && labels.includes('More Actions') && labels.includes('Move to Space'), JSON.stringify(labels));
        assert.ok(!labels.some(t => t.includes('Always Open') || t.includes('Reading')));
        const active = () => page.evaluate(() => document.activeElement?.localName);
        await first.hover();
        const fill = await first.evaluate(el => getComputedStyle(el).backgroundColor);
        await items.nth(1).hover();
        assert.equal(await active(), 'm-menu', 'pointer crossings do not move focus');
        assert.equal(await items.nth(1).evaluate(el => getComputedStyle(el).backgroundColor), fill);
        assert.notEqual(await first.evaluate(el => getComputedStyle(el).backgroundColor), fill);
        await items.filter({ hasText: 'More Actions' }).click();
        await items.filter({ hasText: 'Copy as Markdown' }).waitFor();
        await page.keyboard.press('ArrowLeft');
        await items.filter({ hasText: 'Move to Space' }).waitFor();
        await page.mouse.move(900, 10);
        await page.keyboard.press('ArrowDown');
        const folderIndex = labels.indexOf('Pin to Folder');
        for (let i = 0; i < folderIndex; i++) await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowRight');
        await items.filter({ hasText: 'Reading' }).waitFor();
        await page.keyboard.press('Escape');
        await items.filter({ hasText: 'Move to Space' }).click();
        await items.filter({ hasText: 'Work' }).click();
        assert.equal(await page.evaluate(() => T.rtSent().find(([k]) => k === 'moveTabToSpace')?.[1].spaceId), 'work');
      });
      await t.test('one site button, Library stays beside the page, no idle fetch or shadow data in the model', async () => {
        await page.keyboard.press('Escape');
        await page.evaluate(() => T.rtSettings({ sidebarSide: 'right' }));
        await page.locator('.address').hover();
        assert.equal(await page.locator('.address-tool.site:visible,m-site-tools [data-tool=controls]:visible').count(), 1);
        await page.locator('.bar-button.archive').click();
        const rail = page.locator('.lib-rail');
        const select = async (id: string) => rail.locator('[data-icon=' + id + ']').click();
        const panel = page.locator('[data-library-content]');
        const field = page.getByLabel('Find or add a site…'); // (the theme's own, as over every section)
        await rail.waitFor();
        assert.equal(await rail.locator('.lib-section').count(), 7);
        assert.equal(await rail.evaluate(el => el.scrollHeight <= el.clientHeight + 1), true);
        assert.equal(await panel.count(), 0);
        assert.equal(await rail.locator('.lib-section').first().getAttribute('data-icon'), 'routing');
        // Downloads: nothing read before a yes; then the folder's files, the pages they came from behind a filter.
        for (const id of ['downloads']) {
          await select(id);
          await panel.getByText('Your downloads, here', { exact: true }).waitFor();
          assert.equal(await panel.getByText('Report.pdf').count(), 0);
          await panel.getByRole('button', { name: 'Show My Downloads' }).click();
          const row = panel.locator('.row').filter({ hasText: 'Report.pdf' });
          await row.getByText('3.37 GB', { exact: false }).waitFor();
          await panel.locator('.row').filter({ hasText: 'Map.png' }).getByText('84 KB', { exact: false }).waitFor();
          await row.locator('button').first().click();
          await row.locator('button').first().click({ modifiers: ['Meta'] });
          await row.getByRole('button', { name: 'Show in Finder' }).click();
          assert.deepEqual((await page.evaluate(() => (window as any).__downloads.sent)).filter((x: any) => x.open || x.reveal), [{ open: 'd1' }, { reveal: 'd1' }, { reveal: 'd1' }]);
          await panel.getByRole('button', { name: 'Pages', exact: true }).click();
          const entry = panel.getByText('Page from ' + id, { exact: true });
          await entry.hover();
          assert.equal(await panel.locator('m-tool-hint').textContent(), 'Preview page');
          assert.equal(await page.evaluate(() => document.querySelectorAll('m-tool-hint').length), 0, 'panel hints stay private');
          await rail.locator('[data-icon=routing]').hover();
          assert.equal(await panel.locator('m-tool-hint').count(), 0);
          assert.equal(await rail.isVisible(), true);
          assert.equal(await page.locator('dialog:modal').count(), 0);
          assert.equal(await page.evaluate(() => JSON.stringify((window as any).__rt.runtime.vm.library).includes('Page from')), false);
          // Stopped, and one macOS doesn't let Margin read: said, with the way to its settings.
          await panel.getByRole('button', { name: 'Files', exact: true }).click();
          await panel.getByRole('button', { name: 'Folder options' }).click();
          await panel.getByRole('button', { name: 'Stop Showing' }).click();
          await panel.getByRole('button', { name: 'Show My Downloads' }).waitFor();
          await page.evaluate(() => { (window as any).__downloads.refused = true; });
          await panel.getByRole('button', { name: 'Show My Downloads' }).click();
          await panel.getByText('Margin can’t see your downloads', { exact: true }).waitFor();
          await panel.getByRole('button', { name: 'Open System Settings' }).click();
          assert.ok(await page.evaluate(() => T.rtSent().some(([k]) => k === 'folderPrivacy')));
          await page.evaluate(() => { (window as any).__downloads.refused = false; });
        }
        // Media, Arc's: the pictures and videos in Desktop, Documents and Downloads, once allowed; a grid, each its
        // thumbnail, its name as its tooltip; opened in its app, ⌘: shown in the Finder. Never a page from history.
        await page.evaluate(() => {
          const m = (window as any).__media ??= { allowed: false, sent: [] };
          m.hold = new Promise((done) => { m.go = done; });
        });
        await select('media');
        const mediaField = page.getByLabel('Search Media…');
        await page.keyboard.insertText('beach');
        assert.equal(await mediaField.inputValue(), 'beach', 'the keys before the first folder reading answers');
        assert.equal(await panel.getByRole('button', { name: 'Show My Media' }).count(), 0, 'nothing asks for access before the answer');
        await page.keyboard.press('Escape');
        assert.equal(await mediaField.inputValue(), '');
        await page.evaluate(() => { const m = (window as any).__media; m.go(); m.hold = null; });
        await panel.getByText('Your pictures and videos, here', { exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Show My Media' }).click();
        const tiles = panel.locator('.grid > button');
        await tiles.first().waitFor();
        assert.deepEqual(await tiles.evaluateAll(els => els.map(e => e.getAttribute('aria-label'))), ['Beach.png', 'Clip.mov, video']);
        await panel.locator('.grid img').first().waitFor();
        assert.equal(await panel.getByText('Page from media').count(), 0, 'no page from history');
        await tiles.first().hover();
        assert.equal(await panel.locator('m-tool-hint').textContent(), 'Beach.png');
        await tiles.first().click();
        await tiles.nth(1).click({ modifiers: ['Meta'] });
        const sent = await page.evaluate(() => (window as any).__media.sent);
        assert.deepEqual(sent.filter((x: any) => x.open || x.reveal), [{ open: 'm1' }, { reveal: 'm2' }]);
        assert.ok(sent.some((x: any) => x.thumbs?.includes('m1')), 'thumbnails asked for what shows');
        await page.locator('.lib-search input').fill('clip');
        assert.equal(await tiles.count(), 1, 'search: only what matches');
        assert.equal(sent.filter((x: any) => !x.thumbs && !x.open && !x.reveal).length, (await page.evaluate(() => (window as any).__media.sent)).filter((x: any) => !x.thumbs && !x.open && !x.reveal).length, 'searching never reads the folders again');
        // Back in it: the pictures there at once, while the folders are still being read again; a yes given is never asked
        // for again; a folder macOS refused is said.
        await page.evaluate(() => { const m = (window as any).__media; m.refused = ['Desktop']; m.hold = new Promise((done) => { m.go = done; }); });
        await select('downloads');
        await select('media');
        await tiles.first().waitFor();
        assert.equal(await panel.locator('.grid img').count(), 2, 'their thumbnails too');
        assert.equal(await panel.getByText('Show My Media').count(), 0);
        await page.evaluate(() => { const m = (window as any).__media; m.go(); m.hold = null; });
        await panel.getByText('macOS isn’t letting Margin read Desktop.', { exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Folder options' }).click();
        await panel.getByText('Stop Showing').click();
        await panel.getByText('Show My Media').waitFor();
        await page.evaluate(() => T.rtSettings({ keepHistory: false }));
        await select('downloads');
        await panel.getByRole('button', { name: 'Pages', exact: true }).click();
        await panel.getByText('Keep history is off in Settings', { exact: false }).waitFor();
        await select('routing');
        assert.equal(await field.evaluate(el => (el.getRootNode() as ShadowRoot).activeElement === el), true, 'a section chosen: its field has the keys');
        // (The list drawn again as the rule changes: the switch keeps the keys.)
        await panel.getByRole('switch').focus();
        await page.keyboard.press('Space');
        await page.evaluate(() => { const rt = (window as any).__rt as HarnessRt; const state = rt.mock.state as any; rt.mock.state = { ...state, airTraffic: [{ ...state.airTraffic[0], enabled: false }] }; rt.host.setState(rt.mock.state); });
        await panel.locator('[role=switch][aria-checked=false]').waitFor();
        assert.equal(await panel.getByRole('switch').evaluate(el => (el.getRootNode() as ShadowRoot).activeElement === el), true);
        // Its space, changed on the row: the same rule, still off.
        await panel.getByLabel('Space for news.example').selectOption('personal');
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'addAirTrafficRule' && p.pattern === 'news.example' && p.spaceId === 'personal' && p.enabled === false)));
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'toggleAirTrafficRule' && p.ruleId === 'rule-1')));
        await field.fill('invalid host');
        await panel.getByText('Add rule').click();
        await panel.getByText('Enter a domain', { exact: false }).waitFor();
        await field.fill('*.Example.com');
        await panel.getByLabel('Destination space').selectOption('work');
        await panel.getByText('Add rule').click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'addAirTrafficRule' && p.spaceId === 'work' && p.pattern === '*.example.com')));
        // A site that has a rule: moved, never refused.
        await field.fill('https://news.example/today');
        await page.waitForFunction(() => T.rtSent().some(([k,p]) => k === 'where.opens' && p.url === 'https://news.example/today'));
        await field.fill('news.example');
        await panel.getByText('Add rule').click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'addAirTrafficRule' && p.spaceId === 'work' && p.pattern === 'news.example')));
        // (At once, and had back from the note about it: nothing is asked.)
        await panel.getByLabel('Remove news.example').click();
        assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'removeAirTrafficRule').map(([,p]) => [p.ruleId, p.undo])), [['rule-1', { words: 'Removed Rule for news.example' }]]);
        await select('easels');
        await panel.getByRole('button', { name: /Ideas/ }).click();
        await page.locator('[data-easels]').getByLabel('Easel name').waitFor();
        await page.locator('[data-easels]').getByRole('button', { name: 'Easels', exact: true }).hover();
        assert.equal(await page.locator('[data-easels] dialog m-tool-hint').textContent(), 'Easels');
        await page.locator('[data-easels]').getByRole('button', { name: 'Easels', exact: true }).click();
        await panel.getByRole('button', { name: /Ideas/ }).waitFor();
        await select('boosts');
        await panel.getByText('New Boost', { exact: false }).click();
        await page.locator('[data-boosts]').waitFor({state:'attached'});
        await page.keyboard.press('Escape');
        await select('archive');
        assert.equal(await panel.count(), 0);
        assert.deepEqual(errors, []);
      });
    } finally { await browser.close(); }
  });
}
