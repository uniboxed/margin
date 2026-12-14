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
          if (type === 'downloads') return {};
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
      await t.test('overflow controls follow the scroll position and respect reduced motion', async () => {
        const up = page.locator('.scroll-jump.up'), down = page.locator('.scroll-jump.down');
        await down.click();
        await down.waitFor({ state: 'hidden' });
        await up.click();
        await up.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('.tabs-section').evaluate(el => el.scrollTop), 0);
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
        await rail.waitFor();
        assert.equal(await rail.locator('.lib-section').count(), 7);
        assert.equal(await rail.evaluate(el => el.scrollHeight <= el.clientHeight + 1), true);
        assert.equal(await panel.count(), 0);
        assert.equal(await rail.locator('.lib-section').first().getAttribute('data-icon'), 'routing');
        for (const id of ['downloads', 'media']) {
          await select(id);
          const entry = panel.getByText('Page from ' + id, { exact: true });
          await entry.hover();
          assert.equal(await panel.locator('m-tool-hint').textContent(), 'Preview page');
          assert.equal(await page.evaluate(() => document.querySelectorAll('m-tool-hint').length), 0, 'panel hints stay private');
          await rail.locator('[data-icon=routing]').hover();
          assert.equal(await panel.locator('m-tool-hint').count(), 0);
          assert.equal(await rail.isVisible(), true);
          assert.equal(await page.locator('dialog:modal').count(), 0);
          assert.equal(await page.evaluate(() => JSON.stringify((window as any).__rt.runtime.vm.library).includes('Page from')), false);
        }
        await page.evaluate(() => T.rtSettings({ keepHistory: false }));
        await panel.getByText('Keep history is off.', { exact: true }).waitFor();
        assert.equal(await panel.getByText('Page from media').count(), 0);
        await select('routing');
        await panel.getByRole('switch').click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'toggleAirTrafficRule' && p.ruleId === 'rule-1')));
        await panel.getByLabel('Link pattern').fill('invalid host');
        await panel.getByText('Add rule').click();
        await panel.getByText('Enter a domain', { exact: false }).waitFor();
        await panel.getByLabel('Link pattern').fill('*.Example.com');
        await panel.getByLabel('Destination space').selectOption('work');
        await panel.getByText('Add rule').click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'addAirTrafficRule' && p.spaceId === 'work' && p.pattern === '*.example.com')));
        const remove = panel.getByLabel('Remove news.example');
        const removed = () => page.evaluate(() => T.rtSent().some(([k,p]) => k === 'removeAirTrafficRule' && p.ruleId === 'rule-1'));
        await remove.click();
        assert.equal(await removed(), false);
        await remove.click();
        assert.equal(await removed(), true);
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
